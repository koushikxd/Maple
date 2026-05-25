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
/// Returns [`PercentileError`] when `p` is outside `0..=100`, values are empty, or a value is not
/// finite.
pub fn percentile(values: &[f64], p: f64) -> Result<Statistic, PercentileError> {
    if !(0.0..=100.0).contains(&p) {
        return Err(PercentileError::InvalidPercentile(p));
    }

    if values.is_empty() {
        return Err(PercentileError::EmptySample);
    }

    if values.iter().any(|value| !value.is_finite()) {
        return Err(PercentileError::NonFiniteSample);
    }

    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);

    let rank = (p / 100.0) * (sorted.len().saturating_sub(1)) as f64;
    let lower = rank.floor() as usize;
    let upper = rank.ceil() as usize;

    if lower == upper {
        return Ok(Statistic {
            value: sorted[lower],
        });
    }

    let lower_value = sorted[lower];
    let upper_value = sorted[upper];
    let weight = rank - lower as f64;

    Ok(Statistic {
        value: lower_value + (upper_value - lower_value) * weight,
    })
}

/// Errors produced by deterministic statistic helpers.
#[derive(Clone, Copy, Debug, PartialEq, thiserror::Error)]
pub enum PercentileError {
    /// Requested percentile was outside the accepted range.
    #[error("invalid percentile: {0}")]
    InvalidPercentile(f64),
    /// A percentile cannot be computed for an empty sample.
    #[error("sample is empty")]
    EmptySample,
    /// Inputs must be finite `f64` values.
    #[error("sample contains a non-finite value")]
    NonFiniteSample,
}

#[cfg(test)]
mod tests {
    use super::{PercentileError, percentile};

    #[test]
    fn percentile_interpolates_rank() -> Result<(), PercentileError> {
        let value = percentile(&[118.4, 124.7, 141.2, 420.9, 611.3], 95.0)?.value;

        assert!((value - 573.22).abs() < 0.000_001);
        Ok(())
    }

    #[test]
    fn percentile_rejects_empty_samples() {
        assert_eq!(percentile(&[], 50.0), Err(PercentileError::EmptySample));
    }
}
