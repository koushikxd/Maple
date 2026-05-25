//! Source adapter contracts for turning performance artifacts into normalized runs.

pub mod gatling;
pub mod jmeter;
pub mod k6;
pub mod otlp;
pub mod prometheus;
pub mod schema;
mod source;

pub use gatling::GatlingAdapter;
pub use jmeter::JmeterAdapter;
pub use k6::K6Adapter;
pub use otlp::OtlpAdapter;
pub use prometheus::PrometheusAdapter;
pub use schema::{
    Extract, ExtractKind, IngestOutput, Labels, Metric, MetricKind, MetricStats, Point, RunSource,
    RunSummary,
};
pub use source::{IngestError, SourceAdapter, SourceInput};
