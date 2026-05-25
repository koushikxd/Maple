//! Binary entry point for the Rust worker.

use std::env;

use tokio::net::TcpListener;

const DEFAULT_ADDR: &str = "127.0.0.1:4001";

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let addr = env::var("CRUIZE_WORKER_ADDR").unwrap_or_else(|_| DEFAULT_ADDR.to_owned());
    let listener = TcpListener::bind(&addr).await?;

    axum::serve(listener, cruize_worker::app()).await
}
