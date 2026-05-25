//! Numeric adapters for deterministic analysis algorithms.

use ndarray::Array2;
use ndarray_stats::CorrelationExt;
use statrs::distribution::{ContinuousCDF, StudentsT};

/// Result of a two-sided Welch t-test.
#[derive(Clone, Copy, Debug, PartialEq)]
#[must_use]
pub struct WelchTTest {
    /// Welch t statistic.
    pub t: f64,
    /// Welch-Satterthwaite degrees of freedom.
    pub degrees_of_freedom: f64,
    /// Two-sided p-value.
    pub p_value: f64,
}

/// Errors produced by deterministic math helpers.
#[derive(Clone, Copy, Debug, PartialEq, thiserror::Error)]
pub enum MathError {
    /// At least two samples are required for variance-based statistics.
    #[error("at least two samples are required")]
    NotEnoughSamples,
    /// Paired samples must have matching lengths.
    #[error("samples must have matching lengths")]
    MismatchedLength,
    /// Inputs must be finite `f64` values.
    #[error("sample contains a non-finite value")]
    NonFiniteSample,
    /// A requested statistic cannot be computed for constant samples.
    #[error("sample variance is zero")]
    ZeroVariance,
    /// The downstream math crate rejected the distribution parameters.
    #[error("invalid distribution parameters")]
    InvalidDistribution,
}

/// Computes Pearson correlation for two equal-length finite samples.
///
/// # Errors
///
/// Returns [`MathError`] when either sample is too small, non-finite, constant, or has mismatched
/// length.
pub fn pearson_correlation(left: &[f64], right: &[f64]) -> Result<f64, MathError> {
    let pair = SamplePair::new(left, right)?;

    if pair.left.variance() == 0.0 || pair.right.variance() == 0.0 {
        return Err(MathError::ZeroVariance);
    }

    let matrix = pair.matrix();

    matrix
        .pearson_correlation()
        .map(|correlations| correlations[[0, 1]])
        .map_err(|_| MathError::NotEnoughSamples)
}

/// Computes a two-sided Welch t-test for two finite samples.
///
/// # Errors
///
/// Returns [`MathError`] when samples are too small, non-finite, both samples have zero variance,
/// or the derived Student's t distribution parameters are invalid.
pub fn welch_t_test(candidate: &[f64], baseline: &[f64]) -> Result<WelchTTest, MathError> {
    let candidate = Sample::new(candidate)?;
    let baseline = Sample::new(baseline)?;

    let candidate_n = candidate.len_as_f64();
    let baseline_n = baseline.len_as_f64();
    let candidate_term = candidate.variance() / candidate_n;
    let baseline_term = baseline.variance() / baseline_n;
    let denominator = (candidate_term + baseline_term).sqrt();

    if denominator == 0.0 {
        return Err(MathError::ZeroVariance);
    }

    let t = (candidate.mean() - baseline.mean()) / denominator;
    let degrees_of_freedom =
        welch_degrees_of_freedom(candidate_term, baseline_term, candidate_n, baseline_n)?;
    let distribution =
        StudentsT::new(0.0, 1.0, degrees_of_freedom).map_err(|_| MathError::InvalidDistribution)?;
    let p_value = 2.0 * (1.0 - distribution.cdf(t.abs()));

    Ok(WelchTTest {
        t,
        degrees_of_freedom,
        p_value,
    })
}

#[derive(Clone, Copy, Debug)]
struct Sample<'a> {
    values: &'a [f64],
}

impl<'a> Sample<'a> {
    fn new(values: &'a [f64]) -> Result<Self, MathError> {
        if values.len() < 2 {
            return Err(MathError::NotEnoughSamples);
        }

        if values.iter().any(|value| !value.is_finite()) {
            return Err(MathError::NonFiniteSample);
        }

        Ok(Self { values })
    }

    fn len(self) -> usize {
        self.values.len()
    }

    fn len_as_f64(self) -> f64 {
        self.len() as f64
    }

    fn mean(self) -> f64 {
        self.values.iter().sum::<f64>() / self.len_as_f64()
    }

    fn variance(self) -> f64 {
        let mean = self.mean();
        let sum_squared_error = self
            .values
            .iter()
            .map(|value| {
                let delta = value - mean;
                delta * delta
            })
            .sum::<f64>();

        sum_squared_error / ((self.len() - 1) as f64)
    }
}

#[derive(Clone, Copy, Debug)]
struct SamplePair<'a> {
    left: Sample<'a>,
    right: Sample<'a>,
}

impl<'a> SamplePair<'a> {
    fn new(left: &'a [f64], right: &'a [f64]) -> Result<Self, MathError> {
        if left.len() != right.len() {
            return Err(MathError::MismatchedLength);
        }

        Ok(Self {
            left: Sample::new(left)?,
            right: Sample::new(right)?,
        })
    }

    fn matrix(self) -> Array2<f64> {
        Array2::from_shape_fn((2, self.left.len()), |(row, column)| {
            if row == 0 {
                self.left.values[column]
            } else {
                self.right.values[column]
            }
        })
    }
}

fn welch_degrees_of_freedom(
    candidate_term: f64,
    baseline_term: f64,
    candidate_n: f64,
    baseline_n: f64,
) -> Result<f64, MathError> {
    let numerator = (candidate_term + baseline_term).powi(2);
    let denominator =
        candidate_term.powi(2) / (candidate_n - 1.0) + baseline_term.powi(2) / (baseline_n - 1.0);

    if denominator == 0.0 {
        return Err(MathError::ZeroVariance);
    }

    Ok(numerator / denominator)
}

#[cfg(test)]
mod tests {
    use super::{MathError, WelchTTest, pearson_correlation, welch_t_test};

    const EPSILON: f64 = 0.000_001;

    #[test]
    fn pearson_correlation_returns_one_for_matching_trends() {
        let score = pearson_correlation(&[1.0, 2.0, 3.0], &[2.0, 4.0, 6.0]).unwrap_or(f64::NAN);

        assert_approx_eq(score, 1.0);
    }

    #[test]
    fn pearson_correlation_rejects_constant_samples() {
        let result = pearson_correlation(&[1.0, 1.0, 1.0], &[1.0, 2.0, 3.0]);

        assert_eq!(result, Err(MathError::ZeroVariance));
    }

    #[test]
    fn pearson_correlation_rejects_mismatched_lengths() {
        let result = pearson_correlation(&[1.0, 2.0], &[1.0, 2.0, 3.0]);

        assert_eq!(result, Err(MathError::MismatchedLength));
    }

    #[test]
    fn welch_t_test_returns_low_p_value_for_separated_samples() {
        let result = welch_t_test(&[10.0, 11.0, 12.0], &[1.0, 2.0, 3.0]).unwrap_or(WelchTTest {
            t: f64::NAN,
            degrees_of_freedom: f64::NAN,
            p_value: f64::NAN,
        });

        assert!(result.p_value < 0.01);
    }

    #[test]
    fn welch_t_test_accepts_one_constant_sample() {
        let result = welch_t_test(&[3.0, 3.0, 3.0], &[1.0, 2.0, 3.0]);

        assert!(result.is_ok());
    }

    fn assert_approx_eq(actual: f64, expected: f64) {
        assert!((actual - expected).abs() <= EPSILON);
    }
}
