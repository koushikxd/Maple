//! Deterministic performance regression analysis.
//!
//! Owns statistics, regression gates, change-point contracts, correlation contracts, and verdict
//! shapes. It has no Convex, auth, HTTP, UI, or LLM dependency.

pub mod change;
pub mod correlation;
pub mod error;
pub mod gate;
pub mod math;
pub mod schema;
pub mod stats;

pub use change::detect;
pub use correlation::correlate;
pub use error::AnalysisError;
pub use gate::analyze;
pub use math::{MathError, WelchTTest, pearson_correlation, welch_t_test};
pub use schema::{
    AnalysisFinding, AnalysisOutput, AnalysisRequest, ChangePoint, Confidence, Correlation,
    Evidence, FindingKind, Guard, NormalizedRun, ReportedValue, Severity, Verdict,
};
pub use stats::{PercentileError, Statistic, percentile};
