//! Prometheus source adapter.

use crate::{IngestError, IngestOutput, RunSource, SourceAdapter, SourceInput};

/// Converts Prometheus snapshots into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct PrometheusAdapter;

impl SourceAdapter for PrometheusAdapter {
    fn source(&self) -> RunSource {
        RunSource::Prometheus
    }

    fn parse(&self, _input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        Err(IngestError::NotImplemented(self.source()))
    }
}
