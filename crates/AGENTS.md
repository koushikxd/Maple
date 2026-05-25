# Rust Crate Instructions

These rules apply under `crates/`.

## Scope

- Keep Rust responsible for deterministic parsing, statistics, change detection, and correlation.
- Do not put Convex, Better Auth, UI, HTTP client orchestration, or LLM behavior in `analysis` or `ingest`.
- `worker` is only the HTTP boundary around the Rust crates.

## Code Quality

- Keep scaffolded work explicit with typed errors. Do not use `todo!`, `unimplemented!`, `panic!`, `unwrap()`, or `expect()` outside tests.
- Prefer borrowed inputs: `&str`, `&[T]`, and `&T` unless the callee must own the value.
- Use `thiserror` for library errors. Do not use `anyhow` in library crates.
- Public Rust APIs need terse, contract-focused rustdoc. Do not add examples or module prose unless
  the name/signature leaves real ambiguity. Use docs to clarify units, invariants, ownership,
  failure modes, or scaffold status.
- Public functions returning `Result` must describe `# Errors`.
- Derive `Copy` only for small plain data types. Avoid clones in hot parser and statistics paths.
- Keep adapters narrow. Parse and validate source data, return normalized contracts, and let Convex persist it elsewhere.

## Verification

Run these before handing off Rust changes:

```sh
cargo fmt --all --check
cargo clippy --manifest-path crates/Cargo.toml --all-targets --all-features --locked -- -D warnings
cargo check --manifest-path crates/Cargo.toml
cargo test --manifest-path crates/Cargo.toml
```
