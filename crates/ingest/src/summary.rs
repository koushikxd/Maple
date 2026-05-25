//! Summary helpers shared by source adapters.

use crate::{Extract, Point, Series};

/// Maximum extracted fragments returned for one artifact.
pub const MAX_EXTRACTS: usize = 8;
/// Maximum bytes stored in one extracted fragment.
pub const MAX_EXTRACT_BYTES: usize = 2_048;
/// Maximum points stored in one series chunk.
pub const MAX_POINTS_PER_SERIES: usize = 256;

pub(crate) fn mean(values: &[f64]) -> Option<f64> {
    if values.is_empty() {
        return None;
    }

    Some(values.iter().sum::<f64>() / values.len() as f64)
}

pub(crate) fn percentile(values: &[f64], percentile: f64) -> Option<f64> {
    if values.is_empty() {
        return None;
    }

    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);

    let rank = (percentile / 100.0) * (sorted.len().saturating_sub(1)) as f64;
    let lower = rank.floor() as usize;
    let upper = rank.ceil() as usize;

    if lower == upper {
        return sorted.get(lower).copied();
    }

    let lower_value = sorted.get(lower).copied()?;
    let upper_value = sorted.get(upper).copied()?;
    let weight = rank - lower as f64;

    Some(lower_value + (upper_value - lower_value) * weight)
}

pub(crate) fn build_series(metric_index: u64, points: Vec<Point>) -> Vec<Series> {
    points
        .chunks(MAX_POINTS_PER_SERIES)
        .enumerate()
        .map(|(index, chunk)| Series {
            metric_index,
            index: index as u64,
            points: chunk.to_vec(),
        })
        .collect()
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
