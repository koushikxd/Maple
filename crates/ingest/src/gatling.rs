//! Gatling source adapter.

use crate::{IngestError, IngestOutput, RunSource, SourceAdapter, SourceInput};

/// Parses Gatling artifacts into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct GatlingAdapter;

impl SourceAdapter for GatlingAdapter {
    fn source(&self) -> RunSource {
        RunSource::Gatling
    }

    fn parse(&self, _input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        Err(IngestError::NotImplemented(self.source()))
    }
}
