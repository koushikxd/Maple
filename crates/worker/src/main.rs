//! Binary entry point for the Rust worker scaffold.

use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let listener = TcpListener::bind("127.0.0.1:4001").await?;

    axum::serve(listener, cruize_worker::app()).await
}
