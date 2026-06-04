use axum::{
    Json, Router,
    extract::DefaultBodyLimit,
    routing::{get, post},
};
use cruize_analysis::{AnalysisOutput, AnalysisRequest, analyze as analyze_run};
use cruize_ingest::{
    GatlingAdapter, IngestOutput, JmeterAdapter, K6Adapter, OtlpAdapter, PrometheusAdapter,
    RunSource, SourceAdapter, SourceInput,
};

use crate::{
    error::WorkerError,
    schema::{HealthResponse, IngestPayload, IngestRequest, WorkerResponse},
};
use std::{
    net::{IpAddr, SocketAddr, ToSocketAddrs},
    time::Duration,
};

const FETCH_TIMEOUT_SECONDS: u64 = 30;
pub(crate) const MAX_ARTIFACT_BYTES: u64 = 250 * 1024 * 1024;
const MAX_REQUEST_BYTES: usize = 2 * MAX_ARTIFACT_BYTES as usize + 4096;
const DEFAULT_HTTP_PORT: u16 = 80;
const DEFAULT_HTTPS_PORT: u16 = 443;

type WorkerResult<T> = Result<WorkerResponse<T>, WorkerError>;

struct ArtifactHost {
    name: String,
    addrs: Vec<SocketAddr>,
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
    let content = match request.payload {
        IngestPayload::Inline { content } | IngestPayload::Fixture { content } => content,
        IngestPayload::Url { url } => fetch_artifact(&url).await?,
    };

    validate_artifact_size(content.len() as u64)?;

    let input = SourceInput {
        bytes: content.as_bytes(),
        name: &request.name,
    };
    let output = match request.source {
        RunSource::K6 => K6Adapter.parse(input),
        RunSource::Jmeter => JmeterAdapter.parse(input),
        RunSource::Gatling => GatlingAdapter.parse(input),
        RunSource::Prometheus => PrometheusAdapter.parse(input),
        RunSource::Otlp => OtlpAdapter.parse(input),
    }
    .map_err(WorkerError::from)?;

    Ok(WorkerResponse::ok(output))
}

async fn analyze(Json(request): Json<AnalysisRequest>) -> WorkerResult<AnalysisOutput> {
    analyze_run(&request)
        .map(WorkerResponse::ok)
        .map_err(WorkerError::from)
}

async fn fetch_artifact(url: &str) -> Result<String, WorkerError> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| WorkerError::invalid_artifact("artifact URL is invalid"))?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(WorkerError::invalid_artifact(
            "artifact URL must use http or https",
        ));
    }

    let host = resolve_artifact_host(&parsed)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(FETCH_TIMEOUT_SECONDS))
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

    let bytes = response
        .bytes()
        .await
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be read"))?;

    validate_artifact_size(bytes.len() as u64)?;

    String::from_utf8(bytes.to_vec())
        .map_err(|_| WorkerError::invalid_artifact("artifact is not valid UTF-8"))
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
