use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use cruize_analysis::AnalysisError;
use cruize_ingest::IngestError;
use serde::Serialize;

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WorkerError {
    ok: bool,
    error: ErrorBody,
}

impl WorkerError {
    pub(crate) fn source_unreachable(detail: &str) -> Self {
        Self {
            ok: false,
            error: ErrorBody {
                code: "source_unreachable",
                message: "source is unreachable",
                detail: Some(detail.to_owned()),
            },
        }
    }

    pub(crate) fn invalid_artifact(detail: &str) -> Self {
        Self {
            ok: false,
            error: ErrorBody {
                code: "invalid_artifact",
                message: "artifact is invalid",
                detail: Some(detail.to_owned()),
            },
        }
    }

    pub(crate) fn internal(detail: &str) -> Self {
        Self {
            ok: false,
            error: ErrorBody {
                code: "internal_error",
                message: "worker failed",
                detail: Some(detail.to_owned()),
            },
        }
    }
}

impl IntoResponse for WorkerError {
    fn into_response(self) -> Response {
        let status = match self.error.code {
            "source_unreachable" => StatusCode::BAD_GATEWAY,
            "not_enough_baseline" | "insufficient_samples" | "non_finite_metric" => {
                StatusCode::UNPROCESSABLE_ENTITY
            }
            "internal_error" => StatusCode::INTERNAL_SERVER_ERROR,
            _ => StatusCode::BAD_REQUEST,
        };

        (status, Json(self)).into_response()
    }
}

impl From<IngestError> for WorkerError {
    fn from(error: IngestError) -> Self {
        let (code, message, detail) = match error {
            IngestError::UnsupportedSource => ("unsupported_source", "unsupported source", None),
            IngestError::ParseError {
                source_kind,
                detail,
            } => (
                "parse_error",
                "artifact could not be parsed",
                Some(format!("{source_kind:?}: {detail}")),
            ),
            IngestError::SchemaError {
                source_kind,
                detail,
            } => (
                "schema_error",
                "artifact failed source validation",
                Some(format!("{source_kind:?}: {detail}")),
            ),
            IngestError::InvalidArtifact(detail) => {
                ("invalid_artifact", "artifact is invalid", Some(detail))
            }
            IngestError::SourceUnreachable => ("source_unreachable", "source is unreachable", None),
            IngestError::NotImplemented(source) => (
                "not_implemented",
                "source adapter is not implemented",
                Some(format!("{source:?}")),
            ),
        };

        Self {
            ok: false,
            error: ErrorBody {
                code,
                message,
                detail,
            },
        }
    }
}

impl From<AnalysisError> for WorkerError {
    fn from(error: AnalysisError) -> Self {
        let (code, message, detail) = match error {
            AnalysisError::NotEnoughBaseline => (
                "not_enough_baseline",
                "at least one baseline run is required",
                None,
            ),
            AnalysisError::StaleBaseline(run_id) => (
                "stale_baseline",
                "baseline is too old",
                Some(format!("run `{run_id}` is outside the baseline window")),
            ),
            AnalysisError::MissingMetric(metric) => {
                ("missing_metric", "metric is missing", Some(metric))
            }
            AnalysisError::InsufficientSamples(metric) => (
                "insufficient_samples",
                "metric has insufficient samples",
                Some(metric),
            ),
            AnalysisError::NonFiniteMetric(metric) => (
                "non_finite_metric",
                "metric contains a non-finite value",
                Some(metric),
            ),
        };

        Self {
            ok: false,
            error: ErrorBody {
                code,
                message,
                detail,
            },
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ErrorBody {
    code: &'static str,
    message: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
}
