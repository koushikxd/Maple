//! HTTP worker boundary for Rust-backed ingest and analysis calls.

use axum::Router;

mod error;
mod route;
mod schema;

#[cfg(test)]
mod tests;

pub use schema::{IngestPayload, IngestRequest};

/// Builds the worker router.
pub fn app() -> Router {
    route::router()
}
