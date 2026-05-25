//! OpenTelemetry source adapter.

use crate::{IngestError, IngestOutput, RunSource, SourceAdapter, SourceInput};

/// Converts OpenTelemetry payloads into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct OtlpAdapter;

impl SourceAdapter for OtlpAdapter {
    fn source(&self) -> RunSource {
        RunSource::Otlp
    }

    fn parse(&self, _input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        Err(IngestError::NotImplemented(self.source()))
    }
}
