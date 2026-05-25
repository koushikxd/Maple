//! Shared analysis error types.

/// Errors produced by deterministic analysis operations.
#[derive(Clone, Debug, Eq, PartialEq, thiserror::Error)]
pub enum AnalysisError {
    /// At least one baseline run is required.
    #[error("not enough baseline runs")]
    NotEnoughBaseline,
    /// The requested metric was not available in the candidate or baseline set.
    #[error("metric is missing: {0}")]
    MissingMetric(String),
    /// Temporary scaffold marker for analysis work that has not landed yet.
    #[error("{0} is not implemented")]
    NotImplemented(&'static str),
}
