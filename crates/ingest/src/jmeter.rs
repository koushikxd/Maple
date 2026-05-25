//! JMeter source adapter.

use crate::{IngestError, IngestOutput, RunSource, SourceAdapter, SourceInput};

/// Parses JMeter JTL artifacts into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct JmeterAdapter;

impl SourceAdapter for JmeterAdapter {
    fn source(&self) -> RunSource {
        RunSource::Jmeter
    }

    fn parse(&self, _input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        Err(IngestError::NotImplemented(self.source()))
    }
}
