//! Change-point detection contracts.

use cruize_ingest::Point;

use crate::{error::AnalysisError, schema::ChangePoint};

const MIN_WINDOW_POINTS: usize = 3;
const MIN_EFFECT_SIZE: f64 = 0.10;

/// Detects material changes in one bounded metric window.
///
/// # Errors
///
/// Returns [`AnalysisError`] when the series has too few samples or non-finite values.
pub fn detect(metric_name: &str, points: &[Point]) -> Result<Option<ChangePoint>, AnalysisError> {
    if points.len() < MIN_WINDOW_POINTS * 2 {
        return Err(AnalysisError::InsufficientSamples(metric_name.to_owned()));
    }

    if points.iter().any(|point| !point.v.is_finite()) {
        return Err(AnalysisError::NonFiniteMetric(metric_name.to_owned()));
    }

    let mut best = None;

    for split in MIN_WINDOW_POINTS..=(points.len() - MIN_WINDOW_POINTS) {
        let before = mean(&points[..split]);
        let after = mean(&points[split..]);
        let effect_size = relative_change(after, before);
        let score = effect_size.abs();

        if score < MIN_EFFECT_SIZE {
            continue;
        }

        if best
            .as_ref()
            .is_none_or(|change: &ChangePoint| score > change.score)
        {
            best = Some(ChangePoint {
                timestamp: points[split].t,
                metric_name: metric_name.to_owned(),
                window_start: points[0].t,
                window_end: points[points.len() - 1].t,
                before_value: before,
                after_value: after,
                effect_size,
                score,
            });
        }
    }

    Ok(best)
}

fn mean(points: &[Point]) -> f64 {
    points.iter().map(|point| point.v).sum::<f64>() / points.len() as f64
}

fn relative_change(candidate: f64, baseline: f64) -> f64 {
    if baseline.abs() < f64::EPSILON {
        return 0.0;
    }

    (candidate - baseline) / baseline.abs()
}

#[cfg(test)]
mod tests {
    use cruize_ingest::Point;

    use super::detect;

    #[test]
    fn detects_change_point_on_shifted_series() -> Result<(), Box<dyn std::error::Error>> {
        let points = [10.0, 11.0, 10.0, 29.0, 31.0, 30.0]
            .iter()
            .enumerate()
            .map(|(index, value)| Point {
                t: index as u64 * 1_000,
                v: *value,
            })
            .collect::<Vec<_>>();

        let change = detect("http_req_duration", &points)?.ok_or("missing change point")?;

        assert_eq!(change.timestamp, 3_000);
        assert!(change.effect_size > 1.0);
        Ok(())
    }
}
