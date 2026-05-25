//! Correlation contracts for related metric windows.

use crate::error::AnalysisError;
use serde::{Deserialize, Serialize};

/// Relationship between two metric windows.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Correlation {
    /// Primary regressed metric.
    pub metric_name: String,
    /// Related metric that moved in the same window.
    pub related_metric_name: String,
    /// Correlation score assigned by the analysis algorithm.
    pub score: f64,
}

/// Correlates application and infrastructure metric windows.
///
/// # Errors
///
/// This scaffold returns [`AnalysisError::NotImplemented`] until the algorithm lands.
pub fn correlate() -> Result<Vec<Correlation>, AnalysisError> {
    Err(AnalysisError::NotImplemented("metric correlation"))
}
