//! Streaming latency summary: exact for small runs, bounded-memory above a
//! threshold where holding every sample would no longer be free.

use sketches_ddsketch::{Config, DDSketch};

/// DDSketch relative-accuracy bound used once a run crosses [`EXACT_LIMIT`].
/// Percentile estimates are then within this fraction of the true value, and the
/// analysis gate widens its decision band by the same bound so a near-threshold
/// result is reported inconclusive rather than guessed.
pub const RELATIVE_ERROR: f64 = 0.01;
/// Maximum bins the sketch grows to. The crate grows in steps of 128; this cap
/// is ample for a 1% relative-error latency distribution.
const MAX_BINS: u32 = 2_048;
/// Smallest latency the sketch resolves. Non-positive samples clamp to this floor
/// before insertion (DDSketch requires positive input); the exact value still
/// counts toward the mean.
const MIN_VALUE: f64 = 1e-6;
/// Sample count below which percentiles are computed exactly. Up to this many
/// raw samples cost less memory than the sketch itself, so small runs keep exact,
/// deterministic percentiles. Past it the buffer drains into the sketch and the
/// summary streams in bounded memory. The analysis gate reads the same threshold
/// off a metric's `count` to know whether its percentiles are approximate.
pub const EXACT_LIMIT: usize = 4_096;

/// Accumulates latency samples in one streaming pass. While the sample count is
/// within [`EXACT_LIMIT`] it retains raw samples for exact percentiles; once it
/// grows past that, it switches to a fixed-size DDSketch. The mean is always
/// exact via a running sum.
pub struct LatencySummary {
    mode: Mode,
    sum: f64,
    count: u64,
}

enum Mode {
    /// Small run: raw samples retained, percentiles exact.
    Exact(Vec<f64>),
    /// Large run: bounded sketch, percentiles within [`RELATIVE_ERROR`].
    Sketch(DDSketch),
}

impl LatencySummary {
    /// Creates an empty summary.
    #[must_use]
    pub fn new() -> Self {
        Self {
            mode: Mode::Exact(Vec::new()),
            sum: 0.0,
            count: 0,
        }
    }

    /// Adds one latency sample.
    pub fn add(&mut self, value: f64) {
        self.sum += value;
        self.count += 1;

        match &mut self.mode {
            Mode::Exact(samples) => {
                samples.push(value);

                if samples.len() > EXACT_LIMIT {
                    let mut sketch =
                        DDSketch::new(Config::new(RELATIVE_ERROR, MAX_BINS, MIN_VALUE));

                    for sample in samples.drain(..) {
                        sketch.add(sample.max(MIN_VALUE));
                    }

                    self.mode = Mode::Sketch(sketch);
                }
            }
            Mode::Sketch(sketch) => sketch.add(value.max(MIN_VALUE)),
        }
    }

    /// Number of samples added.
    #[must_use]
    pub const fn count(&self) -> u64 {
        self.count
    }

    /// Exact arithmetic mean, or `None` when no samples were added.
    #[must_use]
    pub fn mean(&self) -> Option<f64> {
        (self.count > 0).then(|| self.sum / self.count as f64)
    }

    /// Percentile (`q` in 0.0 to 1.0): exact for a small run, within
    /// [`RELATIVE_ERROR`] once the run crossed [`EXACT_LIMIT`]. `None` when empty.
    #[must_use]
    pub fn quantile(&self, q: f64) -> Option<f64> {
        if !(0.0..=1.0).contains(&q) {
            return None;
        }

        match &self.mode {
            Mode::Exact(samples) => exact_quantile(samples, q),
            Mode::Sketch(sketch) => sketch.quantile(q).ok().flatten(),
        }
    }
}

impl Default for LatencySummary {
    fn default() -> Self {
        Self::new()
    }
}

/// Linear-interpolated percentile over an unsorted sample set. Clones and sorts,
/// which is acceptable because this path runs only for runs within [`EXACT_LIMIT`].
fn exact_quantile(samples: &[f64], q: f64) -> Option<f64> {
    if samples.is_empty() {
        return None;
    }

    let mut sorted = samples.to_vec();
    sorted.sort_by(f64::total_cmp);

    let rank = q * (sorted.len().saturating_sub(1)) as f64;
    let lower = rank.floor() as usize;
    let upper = rank.ceil() as usize;

    if lower == upper {
        return sorted.get(lower).copied();
    }

    let lo = sorted.get(lower).copied()?;
    let hi = sorted.get(upper).copied()?;

    Some(lo + (hi - lo) * (rank - lower as f64))
}

#[cfg(test)]
mod tests {
    use super::{EXACT_LIMIT, LatencySummary};

    #[test]
    fn quantile_rejects_invalid_q_in_exact_mode() {
        let mut summary = LatencySummary::new();
        summary.add(1.0);

        assert_eq!(summary.quantile(f64::NAN), None);
        assert_eq!(summary.quantile(-0.1), None);
        assert_eq!(summary.quantile(1.1), None);
    }

    #[test]
    fn quantile_rejects_invalid_q_in_sketch_mode() {
        let mut summary = LatencySummary::new();

        for value in 0..=EXACT_LIMIT {
            summary.add(value as f64 + 1.0);
        }

        assert_eq!(summary.quantile(f64::NAN), None);
        assert_eq!(summary.quantile(-0.1), None);
        assert_eq!(summary.quantile(1.1), None);
    }
}
