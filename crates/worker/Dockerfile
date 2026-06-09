# Rust worker (maple-worker). Multi-stage with cargo-chef so dependency
# compilation is cached across source changes.
#
# Build context is the repo root (see docker-compose.dev.yml); we copy the
# crates/ workspace and build inside it, because the worker depends on the
# sibling analysis/ and ingest/ crates.

FROM rust:1.90-slim-bookworm AS chef
WORKDIR /workspace
RUN cargo install cargo-chef --locked

FROM chef AS planner
COPY crates/ .
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS builder
COPY --from=planner /workspace/recipe.json recipe.json
# Compile dependencies only — this layer is cached unless recipe.json changes.
RUN cargo chef cook --release --recipe-path recipe.json
COPY crates/ .
RUN cargo build --release --locked -p maple-worker

FROM debian:bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /workspace/target/release/maple-worker /usr/local/bin/maple-worker
# Bind on all interfaces so other compose services can reach it.
ENV MAPLE_WORKER_ADDR=0.0.0.0:4001
EXPOSE 4001
HEALTHCHECK --interval=5s --timeout=3s --start-period=5s --retries=10 \
    CMD curl -fsS http://localhost:4001/health || exit 1
CMD ["maple-worker"]
