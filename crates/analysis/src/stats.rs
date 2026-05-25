//! Deterministic statistics contracts.

/// Numeric statistic produced by the analysis engine.
#[derive(Clone, Copy, Debug, PartialEq)]
#[must_use]
pub struct Statistic {
    /// Statistic value.
    pub value: f64,
}

/// Computes a deterministic percentile for a bounded sample.
///
/// # Errors
///
/// Returns [`PercentileError::InvalidPercentile`] when `p` is outside `0..=100`.
/// The percentile algorithm itself is scaffolded and returns [`PercentileError::NotImplemented`].
pub fn percentile(_values: &[f64], p: f64) -> Result<Statistic, PercentileError> {
    if !(0.0..=100.0).contains(&p) {
        return Err(PercentileError::InvalidPercentile(p));
    }

    Err(PercentileError::NotImplemented)
}

/// Errors produced by deterministic statistic helpers.
#[derive(Clone, Copy, Debug, PartialEq, thiserror::Error)]
pub enum PercentileError {
    /// Requested percentile was outside the accepted range.
    #[error("invalid percentile: {0}")]
    InvalidPercentile(f64),
    /// Scaffold marker for statistic work that has not been implemented yet.
    #[error("percentile computation is not implemented")]
    NotImplemented,
}
