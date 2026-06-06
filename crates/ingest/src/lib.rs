//! Source adapter contracts for turning performance artifacts into normalized runs.

use std::io::BufRead;

pub mod gatling;
pub mod jmeter;
pub mod k6;
pub mod otlp;
pub mod prometheus;
pub mod schema;
mod source;
mod summary;
mod time;

pub use gatling::GatlingAdapter;
pub use jmeter::JmeterAdapter;
pub use k6::{K6Adapter, parse_k6_streaming};
pub use otlp::OtlpAdapter;
pub use prometheus::PrometheusAdapter;
pub use schema::{
    Extract, ExtractKind, IngestOutput, Labels, Metric, MetricKind, MetricStats, Point, Run,
    RunSource, RunSummary, Series,
};
pub use source::{IngestError, SourceAdapter, SourceInput};

/// Parses one decoded source artifact from borrowed bytes.
///
/// # Errors
///
/// Returns [`IngestError`] when the selected source adapter rejects the artifact.
pub fn parse_source(
    source: RunSource,
    input: SourceInput<'_>,
) -> Result<IngestOutput, IngestError> {
    match source {
        RunSource::K6 => K6Adapter.parse(input),
        RunSource::Jmeter => JmeterAdapter.parse(input),
        RunSource::Gatling => GatlingAdapter.parse(input),
        RunSource::Prometheus => PrometheusAdapter.parse(input),
        RunSource::Otlp => OtlpAdapter.parse(input),
    }
}

/// Parses one decoded source artifact from a buffered reader.
///
/// # Errors
///
/// Returns [`IngestError::InvalidArtifact`] if the stream cannot be read, or
/// the selected source adapter's error when parsing fails.
pub fn parse_source_streaming(
    source: RunSource,
    mut reader: impl BufRead,
    name: &str,
) -> Result<IngestOutput, IngestError> {
    if source == RunSource::K6 {
        return parse_k6_streaming(reader, name);
    }

    let mut bytes = Vec::new();
    reader
        .read_to_end(&mut bytes)
        .map_err(|error| IngestError::InvalidArtifact(source::read_error_detail(&error)))?;

    parse_source(
        source,
        SourceInput {
            bytes: &bytes,
            name,
        },
    )
}
