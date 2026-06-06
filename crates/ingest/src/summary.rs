use crate::{Extract, Point, Series};

/// Maximum extracted fragments returned for one artifact.
pub const MAX_EXTRACTS: usize = 8;
/// Maximum bytes stored in one extracted fragment.
pub const MAX_EXTRACT_BYTES: usize = 2_048;
/// Maximum points stored in one series chunk.
pub const MAX_POINTS_PER_SERIES: usize = 256;
const MAX_SERIES_CHUNKS: usize = 128;
/// Upper bound on points retained for one metric's stored series.
pub const MAX_SERIES_POINTS: usize = MAX_SERIES_CHUNKS * MAX_POINTS_PER_SERIES;

/// Splits a bounded point set into ordered `MAX_POINTS_PER_SERIES` chunks.
fn chunk_series(metric_index: u64, points: Vec<Point>) -> Vec<Series> {
    let mut series = Vec::with_capacity(points.len().div_ceil(MAX_POINTS_PER_SERIES));
    let mut chunk = Vec::with_capacity(MAX_POINTS_PER_SERIES);

    for point in points {
        chunk.push(point);

        if chunk.len() == MAX_POINTS_PER_SERIES {
            series.push(Series {
                metric_index,
                index: series.len() as u64,
                points: chunk,
            });
            chunk = Vec::with_capacity(MAX_POINTS_PER_SERIES);
        }
    }

    if !chunk.is_empty() {
        series.push(Series {
            metric_index,
            index: series.len() as u64,
            points: chunk,
        });
    }

    series
}

/// Selects the tail-preserving representative of a bucket: the peak value,
/// keeping its own timestamp so spikes survive downsampling.
fn bucket_point(bucket: &[Point]) -> Option<Point> {
    bucket
        .iter()
        .copied()
        .reduce(|peak, point| if point.v > peak.v { point } else { peak })
}

/// Online, fixed-memory series builder. Points stream in one at a time; the
/// reducer holds at most `2 * MAX_SERIES_POINTS` before compacting back to
/// `MAX_SERIES_POINTS`, so peak memory is bounded by output, not by input length.
/// Compaction keeps the peak of each merged pair, so latency spikes survive.
pub struct SeriesReducer {
    points: Vec<Point>,
    stride: usize,
    bucket: Option<Point>,
    filled: usize,
}

impl SeriesReducer {
    /// Creates an empty reducer.
    #[must_use]
    pub fn new() -> Self {
        Self {
            points: Vec::new(),
            stride: 1,
            bucket: None,
            filled: 0,
        }
    }

    /// Feeds one point through the reducer.
    pub fn push(&mut self, point: Point) {
        self.bucket = Some(match self.bucket {
            Some(peak) if peak.v >= point.v => peak,
            _ => point,
        });
        self.filled += 1;

        if self.filled == self.stride {
            if let Some(peak) = self.bucket.take() {
                self.points.push(peak);
            }
            self.filled = 0;

            if self.points.len() == 2 * MAX_SERIES_POINTS {
                self.compact();
            }
        }
    }

    /// Halves resolution in place: merges adjacent point pairs by peak value and
    /// doubles the stride, so subsequent points aggregate at the coarser scale.
    fn compact(&mut self) {
        let mut merged = Vec::with_capacity(self.points.len().div_ceil(2));

        for pair in self.points.chunks(2) {
            if let Some(point) = bucket_point(pair) {
                merged.push(point);
            }
        }

        self.points = merged;
        self.stride *= 2;
    }

    /// Finalizes the stored series, flushing any partial bucket without changing
    /// retained point timestamps.
    #[must_use]
    pub fn finish(mut self, metric_index: u64) -> Vec<Series> {
        if let Some(peak) = self.bucket.take() {
            self.points.push(peak);
        }

        if self.points.len() > MAX_SERIES_POINTS {
            self.compact();
        }

        chunk_series(metric_index, self.points)
    }
}

impl Default for SeriesReducer {
    fn default() -> Self {
        Self::new()
    }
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

#[cfg(test)]
mod tests {
    use super::{MAX_SERIES_POINTS, SeriesReducer};
    use crate::Point;

    #[test]
    fn finish_preserves_peak_timestamp_after_compaction() {
        let mut reducer = SeriesReducer::new();

        for index in 0..(2 * MAX_SERIES_POINTS + 2) {
            reducer.push(Point {
                t: index as u64,
                v: if index == 1 { 10_000.0 } else { 1.0 },
            });
        }

        let series = reducer.finish(0);

        assert!(
            series
                .iter()
                .flat_map(|chunk| chunk.points.iter())
                .any(|point| point.t == 1 && point.v == 10_000.0)
        );
    }
}
