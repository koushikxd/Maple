//! Shared analysis error types.

/// Errors produced by deterministic analysis operations.
#[derive(Clone, Debug, Eq, PartialEq, thiserror::Error)]
pub enum AnalysisError {
    /// At least one baseline run is required.
    #[error("not enough baseline runs")]
    NotEnoughBaseline,
    /// At least one baseline run is too old to trust for a stable comparison.
    #[error("baseline is stale: {0}")]
    StaleBaseline(String),
    /// The requested metric was not available in the candidate or baseline set.
    #[error("metric is missing: {0}")]
    MissingMetric(String),
    /// A metric exists but does not have enough samples for deterministic analysis.
    #[error("insufficient samples: {0}")]
    InsufficientSamples(String),
    /// Analysis data contained a non-finite number.
    #[error("non-finite metric value: {0}")]
    NonFiniteMetric(String),
}
