//! Source adapter boundary types.

use std::io;

use crate::schema::{IngestOutput, RunSource};

const ARTIFACT_DECODE_DETAIL: &str = "artifact could not be decoded";
const DECOMPRESSED_LIMIT_DETAIL: &str = "decompressed artifact exceeds maximum allowed size";

/// Parser boundary implemented by each supported artifact source.
pub trait SourceAdapter {
    /// Returns the source handled by this adapter.
    fn source(&self) -> RunSource;

    /// Parses one source artifact into normalized ingest output.
    ///
    /// # Errors
    ///
    /// Returns [`IngestError`] when the source is unsupported, malformed, unreachable, or still
    /// scaffolded.
    fn parse(&self, input: SourceInput<'_>) -> Result<IngestOutput, IngestError>;
}

/// Borrowed input passed to source adapters.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SourceInput<'a> {
    /// Artifact bytes.
    pub bytes: &'a [u8],
    /// Stable artifact name for diagnostics and citations.
    pub name: &'a str,
}

/// Errors produced while parsing source artifacts.
#[derive(Clone, Debug, Eq, PartialEq, thiserror::Error)]
pub enum IngestError {
    /// Source type is not supported by this adapter.
    #[error("unsupported source")]
    UnsupportedSource,
    /// Artifact syntax could not be parsed.
    #[error("{source_kind:?} parse error: {detail}")]
    ParseError {
        /// Source adapter that produced the error.
        source_kind: RunSource,
        /// Safe, user-facing detail.
        detail: String,
    },
    /// Artifact parsed but failed source-specific validation.
    #[error("{source_kind:?} schema error: {detail}")]
    SchemaError {
        /// Source adapter that produced the error.
        source_kind: RunSource,
        /// Safe, user-facing detail.
        detail: String,
    },
    /// Artifact could not be parsed or validated.
    #[error("invalid artifact: {0}")]
    InvalidArtifact(String),
    /// Remote source could not be reached by a network-backed adapter.
    #[error("source is unreachable")]
    SourceUnreachable,
    /// Temporary scaffold marker for adapters that have not landed yet.
    #[error("{0:?} adapter is not implemented")]
    NotImplemented(RunSource),
}

/// Sniffs an artifact prefix to pick a streaming adapter, or `None` if it matches
/// neither k6 nor Prometheus. Tolerates a truncated head.
pub fn detect_source(bytes: &[u8]) -> Option<RunSource> {
    let text = std::str::from_utf8(bytes).ok()?;

    // `"resultType":` is a Prometheus key, never a k6 one.
    if text.contains("\"resultType\":") {
        return Some(RunSource::Prometheus);
    }

    match first_json_line(text) {
        Some(serde_json::Value::Object(head))
            if head.contains_key("type") && head.contains_key("metric") =>
        {
            Some(RunSource::K6)
        }
        _ => None,
    }
}

fn first_json_line(text: &str) -> Option<serde_json::Value> {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .and_then(|line| serde_json::from_str(line).ok())
}

pub(crate) fn read_error_detail(error: &io::Error) -> String {
    // The decompressed-size guard reports InvalidData with this exact phrase. A
    // streaming JSON parser surfaces the same guard wrapped by serde, which keeps
    // the phrase but may prefix it, so match on substring rather than equality.
    if error.kind() == io::ErrorKind::InvalidData
        && error.to_string().contains(DECOMPRESSED_LIMIT_DETAIL)
    {
        DECOMPRESSED_LIMIT_DETAIL.to_owned()
    } else {
        ARTIFACT_DECODE_DETAIL.to_owned()
    }
}
