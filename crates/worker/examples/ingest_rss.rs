//! Peak-RSS probe for streaming ingest paths.
//!
//! Run under a memory profiler and compare reported RSS with the printed
//! compressed, decompressed, streamed, and retained counts:
//!
//! ```sh
//! cargo build --release --example ingest_rss -p cruize-worker
//! /usr/bin/time -l ./target/release/examples/ingest_rss [points] [k6|prometheus]
//! /usr/bin/time -v ./target/release/examples/ingest_rss [points] [k6|prometheus]
//! ```

use std::{
    error::Error,
    fmt,
    io::{self, BufRead, BufReader, Read, Write},
};

use bytes::Bytes;
use cruize_ingest::{IngestError, RunSource, parse_source_streaming};
use flate2::{Compression, bufread::MultiGzDecoder, write::GzEncoder};

const MAX_DECOMPRESSED_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const DEFAULT_POINTS: usize = 6_000_000;
const USAGE: &str = "usage: ingest_rss [points] [k6|prometheus]";

#[derive(Debug)]
enum ProbeError {
    Usage,
    InvalidPoints,
    CountMismatch { actual: u64, expected: u64 },
    Io(io::Error),
    Ingest(IngestError),
}

impl fmt::Display for ProbeError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Usage => formatter.write_str(USAGE),
            Self::InvalidPoints => formatter.write_str("point count must be greater than zero"),
            Self::CountMismatch { actual, expected } => {
                write!(formatter, "streamed {actual} samples, expected {expected}")
            }
            Self::Io(error) => error.fmt(formatter),
            Self::Ingest(error) => error.fmt(formatter),
        }
    }
}

impl Error for ProbeError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Io(error) => Some(error),
            Self::Ingest(error) => Some(error),
            Self::Usage | Self::InvalidPoints | Self::CountMismatch { .. } => None,
        }
    }
}

impl From<io::Error> for ProbeError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

impl From<IngestError> for ProbeError {
    fn from(error: IngestError) -> Self {
        Self::Ingest(error)
    }
}

struct LimitedReader<R> {
    inner: R,
    read: u64,
    limit: u64,
}

impl<R: Read> LimitedReader<R> {
    const fn new(inner: R, limit: u64) -> Self {
        Self {
            inner,
            read: 0,
            limit,
        }
    }
}

impl<R: Read> Read for LimitedReader<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let count = self.inner.read(buf)?;
        self.read = self.read.saturating_add(count as u64);

        if self.read > self.limit {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "decompressed artifact exceeds maximum allowed size",
            ));
        }

        Ok(count)
    }
}

fn decoded_reader(bytes: Bytes) -> Box<dyn BufRead> {
    let decoder = MultiGzDecoder::new(BufReader::new(io::Cursor::new(bytes)));

    Box::new(BufReader::new(LimitedReader::new(
        decoder,
        MAX_DECOMPRESSED_BYTES,
    )))
}

#[derive(Clone, Copy)]
struct Config {
    points: usize,
    source: RunSource,
}

impl Config {
    fn parse(mut args: impl Iterator<Item = String>) -> Result<Self, ProbeError> {
        let _bin = args.next();
        let points = match args.next() {
            Some(arg) => arg.parse::<usize>().map_err(|_| ProbeError::Usage)?,
            None => DEFAULT_POINTS,
        };
        let source = match args.next().as_deref() {
            Some("k6") | None => RunSource::K6,
            Some("prometheus") => RunSource::Prometheus,
            Some(_) => return Err(ProbeError::Usage),
        };

        if args.next().is_some() {
            return Err(ProbeError::Usage);
        }

        if points == 0 {
            return Err(ProbeError::InvalidPoints);
        }

        Ok(Self { points, source })
    }
}

fn main() -> Result<(), ProbeError> {
    let cfg = Config::parse(std::env::args())?;

    let (compressed, decompressed_len) = match cfg.source {
        RunSource::Prometheus => build_gzipped_prometheus(cfg.points)?,
        _ => build_gzipped_k6(cfg.points)?,
    };

    let decompressed_mib = decompressed_len as f64 / (1024.0 * 1024.0);
    let compressed_mib = compressed.len() as f64 / (1024.0 * 1024.0);

    println!(
        "source={:?} points={} decompressed={decompressed_mib:.1} MiB compressed={compressed_mib:.1} MiB",
        cfg.source, cfg.points
    );

    let reader = decoded_reader(Bytes::from(compressed));
    let output = parse_source_streaming(cfg.source, reader, "rss-probe")?;

    let streamed = match cfg.source {
        RunSource::Prometheus => metric_count(&output),
        _ => output.run.summary.request_count,
    };
    let retained = output
        .series
        .iter()
        .map(|series| series.points.len())
        .sum::<usize>();
    println!("streamedSamples={streamed} retainedPoints={retained}");

    if streamed != cfg.points as u64 {
        return Err(ProbeError::CountMismatch {
            actual: streamed,
            expected: cfg.points as u64,
        });
    }

    Ok(())
}

fn metric_count(output: &cruize_ingest::IngestOutput) -> u64 {
    output
        .metrics
        .iter()
        .map(|metric| match metric.stats {
            cruize_ingest::MetricStats::Latency { count, .. }
            | cruize_ingest::MetricStats::Throughput { count, .. }
            | cruize_ingest::MetricStats::ErrorRate { count, .. }
            | cruize_ingest::MetricStats::Infra { count, .. } => count,
        })
        .sum()
}

fn build_gzipped_k6(points: usize) -> Result<(Vec<u8>, u64), io::Error> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    let mut decompressed_len = 0_u64;

    for index in 0..points {
        let second_of_day = index % 86_400;
        let hour = second_of_day / 3_600;
        let minute = (second_of_day % 3_600) / 60;
        let second = second_of_day % 60;
        let line = format!(
            "{{\"type\":\"Point\",\"metric\":\"http_req_duration\",\"data\":{{\"time\":\"2026-05-27T{hour:02}:{minute:02}:{second:02}Z\",\"value\":{}}}}}\n",
            100 + index % 50
        );
        decompressed_len += line.len() as u64;
        encoder.write_all(line.as_bytes())?;
    }

    Ok((encoder.finish()?, decompressed_len))
}

const PROM_SAMPLES_PER_SERIES: usize = 4_096;

fn build_gzipped_prometheus(points: usize) -> Result<(Vec<u8>, u64), io::Error> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    let mut decompressed_len = 0_u64;

    let mut write = |chunk: &str, len: &mut u64| -> io::Result<()> {
        *len += chunk.len() as u64;
        encoder.write_all(chunk.as_bytes())
    };

    write(
        "{\"status\":\"success\",\"data\":{\"resultType\":\"matrix\",\"result\":[",
        &mut decompressed_len,
    )?;

    let mut remaining = points;
    let mut series_index = 0_usize;

    while remaining > 0 {
        let series_samples = remaining.min(PROM_SAMPLES_PER_SERIES);

        if series_index > 0 {
            write(",", &mut decompressed_len)?;
        }

        write(
            &format!(
                "{{\"metric\":{{\"__name__\":\"node_cpu_seconds_total\",\"instance\":\"host-{series_index}\"}},\"values\":["
            ),
            &mut decompressed_len,
        )?;

        for sample in 0..series_samples {
            if sample > 0 {
                write(",", &mut decompressed_len)?;
            }

            // Distinct timestamps per series keep the matrix well-formed; the
            // value is a small varying number so gzip cannot collapse it to nothing.
            let timestamp = 1_700_000_000 + (series_index * PROM_SAMPLES_PER_SERIES + sample);
            write(
                &format!("[{timestamp},\"{}\"]", 1 + sample % 97),
                &mut decompressed_len,
            )?;
        }

        write("]}", &mut decompressed_len)?;

        remaining -= series_samples;
        series_index += 1;
    }

    write("]}}", &mut decompressed_len)?;

    Ok((encoder.finish()?, decompressed_len))
}
