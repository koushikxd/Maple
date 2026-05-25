//! Regression gate entry point.

use crate::{
    error::AnalysisError,
    schema::{AnalysisOutput, AnalysisRequest},
};

/// Analyzes a candidate run against one or more baselines.
///
/// # Errors
///
/// Returns [`AnalysisError::NotEnoughBaseline`] when no baseline runs are provided.
/// The deterministic gate itself is scaffolded and returns [`AnalysisError::NotImplemented`].
pub fn analyze(request: &AnalysisRequest) -> Result<AnalysisOutput, AnalysisError> {
    if request.baseline_run_ids.is_empty() {
        return Err(AnalysisError::NotEnoughBaseline);
    }

    Err(AnalysisError::NotImplemented("regression gate"))
}

#[cfg(test)]
mod tests {
    use super::{AnalysisError, analyze};
    use crate::schema::AnalysisRequest;

    mod analyze_tests {
        use super::{AnalysisError, AnalysisRequest, analyze};

        #[test]
        fn returns_not_enough_baseline_when_baselines_are_absent() {
            let request = AnalysisRequest {
                candidate_run_id: "run_candidate".to_owned(),
                baseline_run_ids: Vec::new(),
            };

            assert_eq!(analyze(&request), Err(AnalysisError::NotEnoughBaseline));
        }
    }
}
