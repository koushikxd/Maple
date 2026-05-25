//! Correlation contracts for related metric windows.

use cruize_ingest::Point;

use crate::{
    error::AnalysisError,
    math::{MathError, pearson_correlation},
    schema::Correlation,
};

const MIN_CORRELATION_POINTS: usize = 3;
const MIN_CORRELATION_SCORE: f64 = 0.80;

/// Correlates one regressed application metric with one infrastructure metric.
///
/// # Errors
///
/// Returns [`AnalysisError`] when finite paired samples cannot be built.
pub fn correlate(
    metric_name: &str,
    metric_points: &[Point],
    related_metric_name: &str,
    related_points: &[Point],
) -> Result<Option<Correlation>, AnalysisError> {
    let pairs = paired_values(metric_name, metric_points, related_points)?;

    if pairs.len() < MIN_CORRELATION_POINTS {
        return Err(AnalysisError::InsufficientSamples(format!(
            "{metric_name}:{related_metric_name}"
        )));
    }

    let (left, right) = pairs.iter().copied().unzip::<_, _, Vec<_>, Vec<_>>();
    let score = match pearson_correlation(&left, &right) {
        Ok(value) => value,
        Err(MathError::ZeroVariance) => return Ok(None),
        Err(_) => {
            return Err(AnalysisError::InsufficientSamples(format!(
                "{metric_name}:{related_metric_name}"
            )));
        }
    };

    if score.abs() < MIN_CORRELATION_SCORE {
        return Ok(None);
    }

    Ok(Some(Correlation {
        metric_name: metric_name.to_owned(),
        related_metric_name: related_metric_name.to_owned(),
        window_start: first_timestamp(metric_points, related_points),
        window_end: last_timestamp(metric_points, related_points),
        score,
        label: format!("{metric_name} correlates with {related_metric_name}"),
    }))
}

fn paired_values(
    metric_name: &str,
    left: &[Point],
    right: &[Point],
) -> Result<Vec<(f64, f64)>, AnalysisError> {
    let len = usize::min(left.len(), right.len());

    if len < MIN_CORRELATION_POINTS {
        return Err(AnalysisError::InsufficientSamples(metric_name.to_owned()));
    }

    let mut pairs = Vec::with_capacity(len);

    for (left_point, right_point) in left.iter().zip(right.iter()) {
        if !left_point.v.is_finite() || !right_point.v.is_finite() {
            return Err(AnalysisError::NonFiniteMetric(metric_name.to_owned()));
        }

        pairs.push((left_point.v, right_point.v));
    }

    Ok(pairs)
}

fn first_timestamp(left: &[Point], right: &[Point]) -> u64 {
    left.first()
        .into_iter()
        .chain(right.first())
        .map(|point| point.t)
        .min()
        .unwrap_or_default()
}

fn last_timestamp(left: &[Point], right: &[Point]) -> u64 {
    left.last()
        .into_iter()
        .chain(right.last())
        .map(|point| point.t)
        .max()
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use cruize_ingest::Point;

    use super::correlate;

    #[test]
    fn correlates_matching_metric_windows() -> Result<(), Box<dyn std::error::Error>> {
        let latency = points(&[100.0, 120.0, 180.0, 260.0]);
        let cpu = points(&[20.0, 30.0, 60.0, 90.0]);
        let correlation =
            correlate("http_req_duration", &latency, "cpu", &cpu)?.ok_or("missing correlation")?;

        assert!(correlation.score > 0.95);
        assert_eq!(correlation.window_start, 0);
        assert_eq!(correlation.window_end, 3_000);
        Ok(())
    }

    fn points(values: &[f64]) -> Vec<Point> {
        values
            .iter()
            .enumerate()
            .map(|(index, value)| Point {
                t: index as u64 * 1_000,
                v: *value,
            })
            .collect()
    }
}
