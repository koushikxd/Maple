use axum::{
    Json, Router,
    extract::DefaultBodyLimit,
    routing::{get, post},
};
use cruize_analysis::{AnalysisOutput, AnalysisRequest, analyze as analyze_run};
use cruize_ingest::{
    GatlingAdapter, IngestOutput, JmeterAdapter, K6Adapter, OtlpAdapter, PrometheusAdapter,
    RunSource, SourceAdapter, SourceInput, parse_k6_streaming,
};
use flate2::bufread::MultiGzDecoder;

use crate::{
    error::WorkerError,
    schema::{HealthResponse, IngestPayload, IngestRequest, WorkerResponse},
};
use std::{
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
const DEFAULT_HTTP_PORT: u16 = 80;
const DEFAULT_HTTPS_PORT: u16 = 443;

type WorkerResult<T> = Result<WorkerResponse<T>, WorkerError>;

struct ArtifactHost {
    name: String,
    addrs: Vec<SocketAddr>,
}

/// Caps the bytes pulled through an inner reader, aborting mid-stream once the
/// decompressed limit is exceeded. This is the real raw-artifact ceiling and
/// the zip-bomb guard: a tiny gzip blob can inflate past `MAX_ARTIFACT_BYTES`.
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
                std::io::ErrorKind::InvalidData,
                "decompressed artifact exceeds maximum allowed size",
            ));
        }

        Ok(count)
    }
}

/// Wraps fetched bytes in a line reader, inflating gzip lazily when the magic
/// bytes are present so the full decompressed artifact never materializes.
/// Plain JSONL passes through untouched. The decompressed-size guard wraps the
/// stream either way.
pub(crate) fn decoded_reader(bytes: Vec<u8>) -> Box<dyn BufRead> {
    if bytes.starts_with(&GZIP_MAGIC) {
        let decoder = MultiGzDecoder::new(BufReader::new(std::io::Cursor::new(bytes)));

        Box::new(BufReader::new(LimitedReader::new(
            decoder,
            MAX_DECOMPRESSED_BYTES,
        )))
    } else {
        Box::new(BufReader::new(LimitedReader::new(
            std::io::Cursor::new(bytes),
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
            // Inline/fixture payloads are small UTF-8 bodies bounded by the
            // request limit; never gzip and never streamed.
            validate_artifact_size(content.len() as u64)?;
            parse_source(request.source, content.as_bytes(), &request.name)?
        }
        IngestPayload::Url { url } => {
            // The fetched blob may be gzipped: decode lazily so a 1-2 GB raw
            // k6 artifact streams line-by-line rather than buffering in full.
            let bytes = fetch_artifact(&url).await?;
            let reader = decoded_reader(bytes);

            ingest_decoded(request.source, reader, &request.name)?
        }
    };

    Ok(WorkerResponse::ok(output))
}

fn ingest_decoded(
    source: RunSource,
    mut reader: Box<dyn BufRead>,
    name: &str,
) -> Result<IngestOutput, WorkerError> {
    if source == RunSource::K6 {
        // k6 line-streams: the dominant 1-2 GB text buffer never materializes.
        return parse_k6_streaming(reader, name).map_err(WorkerError::from);
    }

    // Non-k6 adapters parse from a full slice (prometheus uses serde_json over
    // the whole body). Read the decoded bytes through the same size guard.
    let mut bytes = Vec::new();
    reader
        .read_to_end(&mut bytes)
        .map_err(|error| WorkerError::invalid_artifact(&io_detail(&error)))?;

    parse_source(source, &bytes, name)
}

fn parse_source(source: RunSource, bytes: &[u8], name: &str) -> Result<IngestOutput, WorkerError> {
    let input = SourceInput { bytes, name };
    let output = match source {
        RunSource::K6 => K6Adapter.parse(input),
        RunSource::Jmeter => JmeterAdapter.parse(input),
        RunSource::Gatling => GatlingAdapter.parse(input),
        RunSource::Prometheus => PrometheusAdapter.parse(input),
        RunSource::Otlp => OtlpAdapter.parse(input),
    };

    output.map_err(WorkerError::from)
}

fn io_detail(error: &std::io::Error) -> String {
    if error.kind() == std::io::ErrorKind::InvalidData {
        "decompressed artifact exceeds maximum allowed size".to_owned()
    } else {
        "artifact could not be decoded".to_owned()
    }
}

async fn analyze(Json(request): Json<AnalysisRequest>) -> WorkerResult<AnalysisOutput> {
    analyze_run(&request)
        .map(WorkerResponse::ok)
        .map_err(WorkerError::from)
}

async fn fetch_artifact(url: &str) -> Result<Vec<u8>, WorkerError> {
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
    let response = client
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

    // Size-check the compressed/transfer bytes; the decompressed ceiling is
    // enforced separately while the artifact streams through decoded_reader.
    let bytes = response
        .bytes()
        .await
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be read"))?;

    validate_artifact_size(bytes.len() as u64)?;

    Ok(bytes.to_vec())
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
        return if is_public_addr(ip) {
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
        if !is_public_addr(addr.ip()) {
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

fn is_public_addr(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            !(ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_broadcast()
                || ip.is_documentation()
                || ip.is_unspecified())
        }
        IpAddr::V6(ip) => {
            if let Some(mapped) = ip.to_ipv4_mapped() {
                return is_public_addr(IpAddr::V4(mapped));
            }

            !(ip.is_loopback()
                || ip.is_unspecified()
                || ip.is_unique_local()
                || ip.is_unicast_link_local()
                || ip.segments()[0] == 0x2001 && ip.segments()[1] == 0x0db8)
        }
    }
}
