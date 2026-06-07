use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use maple_ingest::RunSource;
use serde::{Deserialize, Serialize};

/// Request accepted by the worker ingest endpoint.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestRequest {
    /// Source adapter to use, or `None` to auto-detect from the artifact bytes.
    #[serde(default)]
    pub source: Option<RunSource>,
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
    /// Small fixture content for local contract tests.
    Fixture {
        /// Raw fixture content.
        content: String,
    },
    /// Artifact available at a private worker-readable URL.
    Url {
        /// Private artifact URL.
        url: String,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WorkerResponse<T> {
    ok: bool,
    data: T,
}

impl<T> WorkerResponse<T> {
    pub(crate) const fn ok(data: T) -> Self {
        Self { ok: true, data }
    }
}

impl<T> IntoResponse for WorkerResponse<T>
where
    T: Serialize,
{
    fn into_response(self) -> Response {
        (StatusCode::OK, Json(self)).into_response()
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthResponse {
    ok: bool,
    status: &'static str,
}

impl HealthResponse {
    pub(crate) const fn ready() -> Self {
        Self {
            ok: true,
            status: "ready",
        }
    }
}
