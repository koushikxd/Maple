//! Exports fixture-backed ingest output for TypeScript contract tests.

use std::{env, fs, process::ExitCode};

use cruize_ingest::{K6Adapter, PrometheusAdapter, SourceAdapter, SourceInput};

fn main() -> ExitCode {
    match run() {
        Ok(json) => {
            println!("{json}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<String, String> {
    let args = env::args().collect::<Vec<_>>();

    if args.len() != 4 {
        return Err("usage: cruize-ingest-export <k6|prometheus> <path> <name>".to_owned());
    }

    let source = args[1].as_str();
    let bytes = fs::read(&args[2]).map_err(|error| error.to_string())?;
    let input = SourceInput {
        bytes: &bytes,
        name: &args[3],
    };
    let output = match source {
        "k6" => K6Adapter.parse(input),
        "prometheus" => PrometheusAdapter.parse(input),
        _ => return Err(format!("unsupported source `{source}`")),
    }
    .map_err(|error| error.to_string())?;

    serde_json::to_string_pretty(&output).map_err(|error| error.to_string())
}
