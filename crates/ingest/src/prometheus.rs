//! Prometheus source adapter.

use std::{
    collections::BTreeMap,
    fmt, io,
    io::{BufRead, Cursor},
};

use serde::{
    Deserialize,
    de::{self, DeserializeSeed, MapAccess, SeqAccess, Visitor},
};

use crate::{
    Extract, ExtractKind, IngestError, IngestOutput, Labels, Metric, MetricKind, MetricStats,
    Point, Run, RunSource, RunSummary, Series, SourceAdapter, SourceInput,
    source::read_error_detail,
    summary::{SeriesReducer, push_extract, truncate_text},
};

const SECONDS_TO_MILLIS: f64 = 1_000.0;
const MAX_TIMESTAMP_SECONDS: f64 = u64::MAX as f64 / SECONDS_TO_MILLIS;

/// Converts Prometheus snapshots into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct PrometheusAdapter;

impl SourceAdapter for PrometheusAdapter {
    fn source(&self) -> RunSource {
        RunSource::Prometheus
    }

    fn parse(&self, input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        parse_prometheus_streaming(Cursor::new(input.bytes), input.name)
    }
}

/// One matrix series as it streams in: labels plus its raw `[timestamp, "value"]`
/// pairs. The adapter holds one complete Prometheus series at a time before
/// folding it, so memory is bounded by normalized output plus the largest source
/// series.
#[derive(Debug, Deserialize)]
struct PrometheusSeries {
    metric: BTreeMap<String, String>,
    values: Vec<(f64, String)>,
}

/// Folds each streamed series into the growing normalized output. Per-metric
/// stats are scalar, and stored points pass through a fixed-size [`SeriesReducer`].
struct MatrixSink {
    metrics: Vec<Metric>,
    series: Vec<Series>,
    extracts: Vec<Extract>,
    started_at: u64,
    ended_at: u64,
    /// The precise typed error to surface. serde only carries its own error type
    /// through the visitor stack, so a contract violation (bad status/resultType)
    /// or a sample-parse failure records its [`IngestError`] here and returns a
    /// generic serde error to unwind; the caller reports this in preference.
    failure: Option<IngestError>,
}

impl MatrixSink {
    fn new() -> Self {
        Self {
            metrics: Vec::new(),
            series: Vec::new(),
            extracts: Vec::new(),
            started_at: u64::MAX,
            ended_at: 0,
            failure: None,
        }
    }

    fn absorb(&mut self, result: PrometheusSeries) -> Result<(), IngestError> {
        if result.values.is_empty() {
            return Ok(());
        }

        let metric_index = self.metrics.len() as u64;
        let name = result
            .metric
            .get("__name__")
            .cloned()
            .unwrap_or_else(|| "prometheus_metric".to_owned());
        let unit = unit_for_metric(&name);
        let labels = labels_for_metric(&result.metric);
        let extract_index = self.extracts.len() as u64;
        let mut reducer = SeriesReducer::new();
        let mut sum = 0.0;
        let mut max: Option<f64> = None;
        let mut count = 0_u64;

        for (timestamp, value) in &result.values {
            let sample = value
                .parse::<f64>()
                .map_err(|error| IngestError::ParseError {
                    source_kind: RunSource::Prometheus,
                    detail: error.to_string(),
                })?;
            if !sample.is_finite() {
                return Err(IngestError::SchemaError {
                    source_kind: RunSource::Prometheus,
                    detail: "sample value is not finite".to_owned(),
                });
            }
            let point = Point {
                t: parse_timestamp_ms(*timestamp)?,
                v: sample,
            };

            self.started_at = self.started_at.min(point.t);
            self.ended_at = self.ended_at.max(point.t);
            sum += sample;
            max = Some(max.map_or(sample, |peak: f64| peak.max(sample)));
            count += 1;
            reducer.push(point);
        }

        push_extract(
            &mut self.extracts,
            Extract {
                kind: ExtractKind::Json,
                text: truncate_text(&format!(
                    "prometheus metric `{name}` labels {:?} points {count}",
                    result.metric,
                )),
                line_start: None,
                line_end: None,
                path: Some(name.clone()),
                index: extract_index,
            },
        );
        self.metrics.push(Metric {
            name,
            kind: MetricKind::Infra,
            unit,
            labels,
            stats: MetricStats::Infra {
                count,
                mean: if count == 0 { 0.0 } else { sum / count as f64 },
                max,
            },
        });
        self.series.extend(reducer.finish(metric_index));

        Ok(())
    }
}

fn parse_timestamp_ms(timestamp: f64) -> Result<u64, IngestError> {
    if !timestamp.is_finite() || !(0.0..=MAX_TIMESTAMP_SECONDS).contains(&timestamp) {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            detail: "sample timestamp is invalid".to_owned(),
        });
    }

    Ok((timestamp * SECONDS_TO_MILLIS) as u64)
}

/// Parses a recorded Prometheus `query_range` matrix response into normalized
/// ingest output, streaming one series at a time so the whole body is never held.
/// Each individual series' `values` array is still buffered by serde before
/// folding.
///
/// # Errors
///
/// Returns [`IngestError`] when the response is invalid JSON, not a success
/// matrix, has a non-numeric sample, or contains no matrix samples.
pub fn parse_prometheus_streaming(
    reader: impl BufRead,
    name: &str,
) -> Result<IngestOutput, IngestError> {
    let mut sink = MatrixSink::new();
    let mut deserializer = serde_json::Deserializer::from_reader(reader);

    if let Err(error) = (Envelope { sink: &mut sink }).deserialize(&mut deserializer) {
        return Err(sink.failure.unwrap_or_else(|| envelope_error(error)));
    }

    if sink.metrics.is_empty() || sink.started_at == u64::MAX {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            detail: "response has no matrix samples".to_owned(),
        });
    }

    Ok(IngestOutput {
        run: Run {
            source: RunSource::Prometheus,
            name: name.to_owned(),
            started_at: sink.started_at,
            ended_at: sink.ended_at,
            summary: RunSummary {
                duration_ms: sink.ended_at.saturating_sub(sink.started_at),
                request_count: 0,
                error_rate: 0.0,
                p95: None,
            },
        },
        metrics: sink.metrics,
        series: sink.series,
        extracts: sink.extracts,
    })
}

/// Maps a streaming-deserialize failure to an [`IngestError`]. When the cause is
/// an IO error from the reader (notably the worker's decompressed-size guard
/// tripping mid-stream), it surfaces as [`IngestError::InvalidArtifact`] with the
/// reader's detail, matching the k6 path. Otherwise it is malformed JSON.
fn envelope_error(error: serde_json::Error) -> IngestError {
    if error.classify() == serde_json::error::Category::Io {
        let kind = error.io_error_kind().unwrap_or(io::ErrorKind::InvalidData);

        return IngestError::InvalidArtifact(read_error_detail(&io::Error::new(
            kind,
            error.to_string(),
        )));
    }

    IngestError::ParseError {
        source_kind: RunSource::Prometheus,
        detail: error.to_string(),
    }
}

/// Streams the top-level `{ status, data }` object, validating `status` and
/// driving the `data` object without buffering the matrix.
struct Envelope<'a> {
    sink: &'a mut MatrixSink,
}

impl<'de> DeserializeSeed<'de> for Envelope<'_> {
    type Value = ();

    fn deserialize<D>(self, deserializer: D) -> Result<Self::Value, D::Error>
    where
        D: de::Deserializer<'de>,
    {
        deserializer.deserialize_map(self)
    }
}

impl<'de> Visitor<'de> for Envelope<'_> {
    type Value = ();

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("a Prometheus query_range response object")
    }

    fn visit_map<A>(self, mut map: A) -> Result<Self::Value, A::Error>
    where
        A: MapAccess<'de>,
    {
        let mut status_ok = false;
        let mut saw_data = false;

        while let Some(key) = map.next_key::<String>()? {
            match key.as_str() {
                "status" => {
                    status_ok = map.next_value::<String>()? == "success";
                }
                "data" => {
                    map.next_value_seed(DataObject { sink: self.sink })?;
                    saw_data = true;
                }
                _ => {
                    map.next_value::<de::IgnoredAny>()?;
                }
            }
        }

        if !status_ok {
            return Err(schema_failure(self.sink, "response status is not success"));
        }

        if !saw_data {
            return Err(schema_failure(self.sink, "response is missing data"));
        }

        Ok(())
    }
}

/// Streams the `data` object, validating `resultType` and folding `result[]`
/// series into the sink one element at a time.
struct DataObject<'a> {
    sink: &'a mut MatrixSink,
}

impl<'de> DeserializeSeed<'de> for DataObject<'_> {
    type Value = ();

    fn deserialize<D>(self, deserializer: D) -> Result<Self::Value, D::Error>
    where
        D: de::Deserializer<'de>,
    {
        deserializer.deserialize_map(self)
    }
}

impl<'de> Visitor<'de> for DataObject<'_> {
    type Value = ();

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("a Prometheus data object")
    }

    fn visit_map<A>(self, mut map: A) -> Result<Self::Value, A::Error>
    where
        A: MapAccess<'de>,
    {
        let mut result_seen = false;
        let mut result_type: Option<String> = None;

        while let Some(key) = map.next_key::<String>()? {
            match key.as_str() {
                "resultType" => {
                    result_type = Some(map.next_value::<String>()?);
                }
                "result" => {
                    map.next_value_seed(ResultSeq { sink: self.sink })?;
                    result_seen = true;
                }
                _ => {
                    map.next_value::<de::IgnoredAny>()?;
                }
            }
        }

        if result_type.as_deref() != Some("matrix") {
            return Err(schema_failure(
                self.sink,
                "response resultType is not matrix",
            ));
        }

        if !result_seen {
            return Err(schema_failure(self.sink, "response is missing result"));
        }

        Ok(())
    }
}

/// Streams the `result` array, absorbing each series as it deserializes so the
/// array is never collected.
struct ResultSeq<'a> {
    sink: &'a mut MatrixSink,
}

impl<'de> DeserializeSeed<'de> for ResultSeq<'_> {
    type Value = ();

    fn deserialize<D>(self, deserializer: D) -> Result<Self::Value, D::Error>
    where
        D: de::Deserializer<'de>,
    {
        deserializer.deserialize_seq(self)
    }
}

impl<'de> Visitor<'de> for ResultSeq<'_> {
    type Value = ();

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("a Prometheus result array")
    }

    fn visit_seq<A>(self, mut seq: A) -> Result<Self::Value, A::Error>
    where
        A: SeqAccess<'de>,
    {
        while let Some(result) = seq.next_element::<PrometheusSeries>()? {
            if let Err(error) = self.sink.absorb(result) {
                let detail = error.to_string();
                self.sink.failure = Some(error);

                return Err(de::Error::custom(detail));
            }
        }

        Ok(())
    }
}

/// Records a schema-contract violation on the sink and returns a serde error to
/// unwind the streaming parse. The caller surfaces the recorded [`IngestError`].
fn schema_failure<E: de::Error>(sink: &mut MatrixSink, detail: &'static str) -> E {
    sink.failure = Some(IngestError::SchemaError {
        source_kind: RunSource::Prometheus,
        detail: detail.to_owned(),
    });

    E::custom(detail)
}

fn labels_for_metric(metric: &BTreeMap<String, String>) -> Labels {
    let mut extra = metric.clone();
    let service = extra.remove("job");
    let host = extra.remove("instance");
    extra.remove("__name__");

    Labels {
        endpoint: None,
        method: None,
        service,
        host,
        extra: if extra.is_empty() { None } else { Some(extra) },
    }
}

fn unit_for_metric(name: &str) -> String {
    if name.ends_with("_bytes") {
        return "bytes".to_owned();
    }

    if name.contains("cpu") || name.ends_with("_ratio") || name.ends_with("_percent") {
        return "percent".to_owned();
    }

    "count".to_owned()
}
