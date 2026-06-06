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
