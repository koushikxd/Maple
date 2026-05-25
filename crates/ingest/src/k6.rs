//! k6 source adapter.

use crate::{IngestError, IngestOutput, RunSource, SourceAdapter, SourceInput};

/// Parses k6 artifacts into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct K6Adapter;

impl SourceAdapter for K6Adapter {
    fn source(&self) -> RunSource {
        RunSource::K6
    }

    fn parse(&self, _input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        Err(IngestError::NotImplemented(self.source()))
    }
}
