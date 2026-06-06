//! Peak-RSS probe for the streaming k6 ingest path (plan Q5).
//!
//! The streaming change claims that the *decompressed* artifact text is never
//! fully resident: only the compressed blob (<= the transfer cap), the reused
//! per-line buffer, and the O(N) point vecs ever live in memory at once. This
//! cannot be asserted from `requestCount` alone — it needs an out-of-band peak
//! RSS measurement. Run it under a memory profiler:
//!
//! ```sh
//! cargo build --release --example ingest_rss -p cruize-worker
//! /usr/bin/time -l ./target/release/examples/ingest_rss   # macOS
//! /usr/bin/time -v ./target/release/examples/ingest_rss   # Linux
//! ```
//!
//! Read "maximum resident set size" against the printed decompressed size. The
//! whole point: peak RSS should track the compressed blob + point vecs, NOT the
//! multi-GB decompressed text. This mirrors the worker's real decode chain in
//! `route::decoded_reader` (MultiGzDecoder over the compressed Bytes, wrapped in
//! a LimitedReader) so the measured profile matches production.

use std::io::{self, BufRead, BufReader, Read, Write};

use bytes::Bytes;
use cruize_ingest::{RunSource, parse_source_streaming};
use flate2::{Compression, bufread::MultiGzDecoder, write::GzEncoder};

// Mirrors `route::MAX_DECOMPRESSED_BYTES` — the guard the probe runs under.
const MAX_DECOMPRESSED_BYTES: u64 = 2 * 1024 * 1024 * 1024;
// Tune via the first CLI arg; defaults to ~6M points (well past the 2M target).
const DEFAULT_POINTS: usize = 6_000_000;

// Copy of `route::LimitedReader` — examples cannot reach the worker's private
// module, so the chain is reproduced verbatim to keep the measured path honest.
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

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let points = std::env::args()
        .nth(1)
        .and_then(|arg| arg.parse().ok())
        .unwrap_or(DEFAULT_POINTS);

    // Build and gzip the artifact, then drop the plaintext so only the
    // compressed blob survives into the measured ingest below.
    let (compressed, decompressed_len) = build_gzipped_k6(points)?;
    let decompressed_mib = decompressed_len as f64 / (1024.0 * 1024.0);
    let compressed_mib = compressed.len() as f64 / (1024.0 * 1024.0);

    println!(
        "points={points} decompressed={decompressed_mib:.1} MiB compressed={compressed_mib:.1} MiB"
    );

    let reader = decoded_reader(Bytes::from(compressed));
    let output = parse_source_streaming(RunSource::K6, reader, "rss-probe.jsonl")?;

    // Touch the result so the optimizer cannot elide the parse.
    println!("requestCount={}", output.run.summary.request_count);
    assert_eq!(output.run.summary.request_count, points as u64);

    println!(
        "peak RSS (read from the profiler) should track compressed + point vecs, \
         not the {decompressed_mib:.1} MiB decompressed text"
    );

    Ok(())
}

// Generates `points` k6 Point records as gzipped bytes, returning the
// compressed buffer and the decompressed byte length. The plaintext is streamed
// into the encoder a line at a time so the full text is never held resident even
// during fixture construction.
fn build_gzipped_k6(points: usize) -> Result<(Vec<u8>, u64), Box<dyn std::error::Error>> {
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
