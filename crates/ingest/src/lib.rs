//! Source adapter contracts for turning performance artifacts into normalized runs.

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
