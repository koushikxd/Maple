use crate::{Extract, Point, Series};

/// Maximum extracted fragments returned for one artifact.
pub const MAX_EXTRACTS: usize = 8;
/// Maximum bytes stored in one extracted fragment.
pub const MAX_EXTRACT_BYTES: usize = 2_048;
/// Maximum points stored in one series chunk.
pub const MAX_POINTS_PER_SERIES: usize = 256;
/// Maximum chunks one metric's series may occupy (mirrors the persist layer's
/// cap). The product with `MAX_POINTS_PER_SERIES` bounds a stored series.
pub const MAX_SERIES_CHUNKS: usize = 128;

pub(crate) fn mean(values: &[f64]) -> Option<f64> {
    if values.is_empty() {
        return None;
    }

    Some(values.iter().sum::<f64>() / values.len() as f64)
}

/// Linear-interpolated percentile over already-sorted values. Callers that need
/// several percentiles sort once and reuse, avoiding a clone-sort per call.
pub(crate) fn percentile_sorted(sorted: &[f64], percentile: f64) -> Option<f64> {
    if sorted.is_empty() {
        return None;
    }

    let rank = (percentile / 100.0) * (sorted.len().saturating_sub(1)) as f64;
    let lower = rank.floor() as usize;
    let upper = rank.ceil() as usize;

    if lower == upper {
        return sorted.get(lower).copied();
    }

    let lo = sorted.get(lower).copied()?;
    let hi = sorted.get(upper).copied()?;
    let weight = rank - lower as f64;

    Some(lo + (hi - lo) * weight)
}

pub(crate) fn build_series(metric_index: u64, points: Vec<Point>) -> Vec<Series> {
    downsample(&points)
        .chunks(MAX_POINTS_PER_SERIES)
        .enumerate()
        .map(|(index, chunk)| Series {
            metric_index,
            index: index as u64,
            points: chunk.to_vec(),
        })
        .collect()
}

// Reported statistics are derived from the full points before this runs, so
// downsampling the persisted series never affects the numbers.
fn downsample(points: &[Point]) -> Vec<Point> {
    let limit = MAX_SERIES_CHUNKS * MAX_POINTS_PER_SERIES;

    if points.len() <= limit {
        return points.to_vec();
    }

    points
        .chunks(points.len().div_ceil(limit))
        .filter_map(|bucket| {
            Some(Point {
                t: bucket.first()?.t,
                v: mean(&values(bucket))?,
            })
        })
        .collect()
}

fn values(points: &[Point]) -> Vec<f64> {
    points.iter().map(|point| point.v).collect()
}

pub(crate) fn truncate_text(value: &str) -> String {
    if value.len() <= MAX_EXTRACT_BYTES {
        return value.to_owned();
    }

    value
        .char_indices()
        .take_while(|(index, _)| *index < MAX_EXTRACT_BYTES)
        .map(|(_, character)| character)
        .collect()
}

pub(crate) fn push_extract(extracts: &mut Vec<Extract>, extract: Extract) {
    if extracts.len() < MAX_EXTRACTS {
        extracts.push(extract);
    }
}
