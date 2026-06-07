use axum::{
    Json, Router,
    extract::DefaultBodyLimit,
    routing::{get, post},
};
use bytes::{Bytes, BytesMut};
use flate2::bufread::MultiGzDecoder;
use maple_analysis::{AnalysisOutput, AnalysisRequest, analyze as analyze_run};
use maple_ingest::{
    IngestOutput, RunSource, SourceInput, detect_source, parse_source, parse_source_streaming,
};

use crate::{
    error::WorkerError,
    schema::{HealthResponse, IngestPayload, IngestRequest, WorkerResponse},
};
use std::{
    cmp, io,
    io::{BufRead, BufReader, Read},
    net::{IpAddr, SocketAddr, ToSocketAddrs},
    time::Duration,
};

// Per-chunk idle timeouts replace a total deadline so a healthy-but-slow 1-2 GB
// fetch succeeds while a stalled connection fails fast.
const CONNECT_TIMEOUT_SECONDS: u64 = 10;
const READ_TIMEOUT_SECONDS: u64 = 30;
// Compressed/transfer ceiling: the size of the fetched (gzipped) blob.
pub(crate) const MAX_ARTIFACT_BYTES: u64 = 250 * 1024 * 1024;
// Decompressed ceiling: the inflated artifact may legitimately be far larger
// than the compressed blob. Enforced per-read so a zip bomb aborts mid-stream.
pub(crate) const MAX_DECOMPRESSED_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_REQUEST_BYTES: usize = 2 * MAX_ARTIFACT_BYTES as usize + 4096;
const GZIP_MAGIC: [u8; 2] = [0x1f, 0x8b];
// Decoded prefix sniffed to pick a source adapter when none is declared.
const DETECT_HEAD_BYTES: usize = 8 * 1024;
const DEFAULT_HTTP_PORT: u16 = 80;
const DEFAULT_HTTPS_PORT: u16 = 443;

type WorkerResult<T> = Result<WorkerResponse<T>, WorkerError>;

struct ArtifactHost {
    name: String,
    addrs: Vec<SocketAddr>,
}

// Enforces the decompressed ceiling while decoded data is read.
pub(crate) struct LimitedReader<R> {
    inner: R,
    read: u64,
    limit: u64,
}

impl<R: Read> LimitedReader<R> {
    pub(crate) const fn new(inner: R, limit: u64) -> Self {
        Self {
            inner,
            read: 0,
            limit,
        }
    }
}

impl<R: Read> Read for LimitedReader<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let count = self.inner.read(buf)?;
        self.read = self.read.saturating_add(count as u64);

        if self.read > self.limit {
            return Err(std::io::Error::new(
                io::ErrorKind::InvalidData,
                "decompressed artifact exceeds maximum allowed size",
            ));
        }

        Ok(count)
    }
}

// Lazily inflates gzip while applying the decompressed-size guard.
pub(crate) fn decoded_reader(bytes: Bytes) -> Box<dyn BufRead> {
    if bytes.starts_with(&GZIP_MAGIC) {
        let decoder = MultiGzDecoder::new(BufReader::new(io::Cursor::new(bytes)));

        Box::new(BufReader::new(LimitedReader::new(
            decoder,
            MAX_DECOMPRESSED_BYTES,
        )))
    } else {
        Box::new(BufReader::new(LimitedReader::new(
            io::Cursor::new(bytes),
            MAX_DECOMPRESSED_BYTES,
        )))
    }
}

pub(crate) fn router() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/ingest", post(ingest))
        .route("/analyze", post(analyze))
        .layer(DefaultBodyLimit::max(MAX_REQUEST_BYTES))
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse::ready())
}

async fn ingest(Json(request): Json<IngestRequest>) -> WorkerResult<IngestOutput> {
    let output = match request.payload {
        IngestPayload::Inline { content } | IngestPayload::Fixture { content } => {
            ingest_inline(request.source, content, request.name).await?
        }
        IngestPayload::Url { url } => {
            let bytes = fetch_artifact(&url).await?;

            ingest_decoded(request.source, bytes, request.name).await?
        }
    };

    Ok(WorkerResponse::ok(output))
}

async fn ingest_inline(
    source: Option<RunSource>,
    content: String,
    name: String,
) -> Result<IngestOutput, WorkerError> {
    tokio::task::spawn_blocking(move || {
        validate_artifact_size(content.len() as u64)?;
        let bytes = content.as_bytes();
        let source = resolve_source(source, &bytes[..bytes.len().min(DETECT_HEAD_BYTES)])?;

        parse_source(source, SourceInput { bytes, name: &name }).map_err(WorkerError::from)
    })
    .await
    .map_err(|_| WorkerError::internal("artifact parsing task failed"))?
}

async fn ingest_decoded(
    source: Option<RunSource>,
    bytes: Bytes,
    name: String,
) -> Result<IngestOutput, WorkerError> {
    tokio::task::spawn_blocking(move || {
        // Sniff a decoded head; the fetched bytes may be gzipped. Bytes clones are cheap.
        let source = resolve_source(source, &decoded_head(bytes.clone())?)?;

        parse_source_streaming(source, decoded_reader(bytes), &name).map_err(WorkerError::from)
    })
    .await
    .map_err(|_| WorkerError::internal("artifact parsing task failed"))?
}

/// Declared source, else sniffed from `head`, else a precise client error.
fn resolve_source(source: Option<RunSource>, head: &[u8]) -> Result<RunSource, WorkerError> {
    source.or_else(|| detect_source(head)).ok_or_else(|| {
        WorkerError::invalid_artifact("could not detect artifact source from its contents")
    })
}

/// Bounded decoded prefix for source sniffing.
fn decoded_head(bytes: Bytes) -> Result<Vec<u8>, WorkerError> {
    let mut head = Vec::new();
    decoded_reader(bytes)
        .take(DETECT_HEAD_BYTES as u64)
        .read_to_end(&mut head)
        .map_err(|_| WorkerError::invalid_artifact("artifact could not be decoded"))?;

    Ok(head)
}

async fn analyze(Json(request): Json<AnalysisRequest>) -> WorkerResult<AnalysisOutput> {
    analyze_run(&request)
        .map(WorkerResponse::ok)
        .map_err(WorkerError::from)
}

async fn fetch_artifact(url: &str) -> Result<Bytes, WorkerError> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| WorkerError::invalid_artifact("artifact URL is invalid"))?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(WorkerError::invalid_artifact(
            "artifact URL must use http or https",
        ));
    }

    let host = resolve_artifact_host(&parsed)?;

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(CONNECT_TIMEOUT_SECONDS))
        .read_timeout(Duration::from_secs(READ_TIMEOUT_SECONDS))
        .redirect(reqwest::redirect::Policy::none())
        .resolve_to_addrs(&host.name, &host.addrs)
        .build()
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be fetched"))?;
    let mut response = client
        .get(parsed)
        .send()
        .await
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be fetched"))?;

    if !response.status().is_success() {
        return Err(WorkerError::source_unreachable(
            "artifact URL returned an unsuccessful status",
        ));
    }

    if let Some(size) = response.content_length() {
        validate_artifact_size(size)?;
    }

    collect_limited_response(&mut response).await
}

pub(crate) async fn collect_limited_response(
    response: &mut reqwest::Response,
) -> Result<Bytes, WorkerError> {
    let capacity = response
        .content_length()
        .map(|size| cmp::min(size, MAX_ARTIFACT_BYTES) as usize)
        .unwrap_or_default();
    let mut bytes = BytesMut::with_capacity(capacity);
    let mut total = 0_u64;

    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be read"))?
    {
        total = total.saturating_add(chunk.len() as u64);
        validate_artifact_size(total)?;
        bytes.extend_from_slice(&chunk);
    }

    Ok(bytes.freeze())
}

fn resolve_artifact_host(url: &reqwest::Url) -> Result<ArtifactHost, WorkerError> {
    let host = url
        .host_str()
        .ok_or_else(|| WorkerError::invalid_artifact("artifact URL host is invalid"))?;
    let port = url.port_or_known_default().unwrap_or_else(|| {
        if url.scheme() == "https" {
            DEFAULT_HTTPS_PORT
        } else {
            DEFAULT_HTTP_PORT
        }
    });

    if let Ok(ip) = host.trim_matches(['[', ']']).parse::<IpAddr>() {
        return if is_allowed_artifact_addr(ip) {
            Ok(ArtifactHost {
                name: host.to_owned(),
                addrs: vec![SocketAddr::new(ip, port)],
            })
        } else {
            Err(WorkerError::invalid_artifact(
                "artifact URL host is not allowed",
            ))
        };
    }

    let mut addrs = Vec::new();

    for addr in (host, port)
        .to_socket_addrs()
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be resolved"))?
    {
        if !is_allowed_artifact_addr(addr.ip()) {
            return Err(WorkerError::invalid_artifact(
                "artifact URL host is not allowed",
            ));
        }

        addrs.push(addr);
    }

    if addrs.is_empty() {
        return Err(WorkerError::source_unreachable(
            "artifact URL could not be resolved",
        ));
    }

    Ok(ArtifactHost {
        name: host.to_owned(),
        addrs,
    })
}

fn validate_artifact_size(size: u64) -> Result<(), WorkerError> {
    if size > MAX_ARTIFACT_BYTES {
        return Err(WorkerError::invalid_artifact(
            "artifact exceeds maximum allowed size",
        ));
    }

    Ok(())
}

pub(crate) fn is_allowed_artifact_addr(ip: IpAddr) -> bool {
    // Local-only deployment: Convex storage serves artifacts from loopback,
    // so allow it. The rest of the SSRF guard below still applies.
    if ip.is_loopback() {
        return true;
    }

    match ip {
        IpAddr::V4(ip) => {
            let octets = ip.octets();

            !(ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_broadcast()
                || ip.is_documentation()
                || ip.is_unspecified()
                || ip.is_multicast()
                || octets[0] == 0
                || octets[0] >= 240
                || octets[0] == 100 && (64..=127).contains(&octets[1])
                || octets[0] == 198 && (18..=19).contains(&octets[1]))
        }
        IpAddr::V6(ip) => {
            if let Some(mapped) = ip.to_ipv4_mapped() {
                return is_allowed_artifact_addr(IpAddr::V4(mapped));
            }

            !(ip.is_loopback()
                || ip.is_unspecified()
                || ip.is_unique_local()
                || ip.is_unicast_link_local()
                || ip.is_multicast()
                || ip.segments()[0] == 0x2001 && ip.segments()[1] == 0x0db8)
        }
    }
}
