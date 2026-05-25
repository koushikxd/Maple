//! Change-point detection contracts.

use crate::error::AnalysisError;
use serde::{Deserialize, Serialize};

/// Candidate point where a metric changed materially.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangePoint {
    /// Timestamp for the candidate change.
    pub timestamp: u64,
    /// Metric that changed.
    pub metric_name: String,
    /// Detection score assigned by the analysis algorithm.
    pub score: f64,
}

/// Detects material changes in bounded metric windows.
///
/// # Errors
///
/// This scaffold returns [`AnalysisError::NotImplemented`] until the algorithm lands.
pub fn detect() -> Result<Vec<ChangePoint>, AnalysisError> {
    Err(AnalysisError::NotImplemented("change point detection"))
}
