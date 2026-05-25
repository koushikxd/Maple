//! HTTP worker scaffold for Rust-backed ingest and analysis calls.

use axum::{
    Json, Router,
    routing::{get, post},
};
use cruize_analysis::AnalysisRequest;
use cruize_ingest::RunSource;
use serde::{Deserialize, Serialize};

/// Builds the worker router.
pub fn app() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/ingest", post(ingest))
        .route("/analyze", post(analyze))
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { ok: true })
}

async fn ingest(Json(_request): Json<IngestRequest>) -> Json<ScaffoldResponse> {
    Json(ScaffoldResponse::not_implemented())
}

async fn analyze(Json(_request): Json<AnalysisRequest>) -> Json<ScaffoldResponse> {
    Json(ScaffoldResponse::not_implemented())
}

/// Request accepted by the worker ingest endpoint.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestRequest {
    /// Source adapter to use for this artifact.
    pub source: RunSource,
    /// Stable artifact name.
    pub name: String,
    /// Artifact payload.
    pub payload: IngestPayload,
}

/// Payload accepted by the worker ingest endpoint.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum IngestPayload {
    /// Inline artifact content.
    Inline {
        /// Raw artifact content.
        content: String,
    },
    /// Artifact available at a private worker-readable URL.
    FileUrl {
        /// Private artifact URL.
        url: String,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthResponse {
    ok: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScaffoldResponse {
    status: &'static str,
}

impl ScaffoldResponse {
    const fn not_implemented() -> Self {
        Self {
            status: "not_implemented",
        }
    }
}
