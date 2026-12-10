# Shared wardrobe data lives outside avenlab-server; build from repository root.
FROM rust:1-bookworm AS builder
WORKDIR /build/avenlab-server
# Keep locked dependencies in an ordinary Docker layer across source and
# wardrobe edits. Remove the temporary crate and its Cargo fingerprints so
# even an older git archive must compile the real server in the next layer.
COPY avenlab-server/Cargo.toml avenlab-server/Cargo.lock ./
RUN mkdir src && printf 'fn main() {}\n' > src/main.rs \
    && cargo build --release --locked --jobs 1 \
    && cargo clean --release --package avenlab-server \
    && rm src/main.rs
COPY avenlab-server/ ./
COPY packages/wardrobe-catalog/ /build/packages/wardrobe-catalog/
RUN cargo build --release --locked --jobs 1

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /data \
    && chown 10001:10001 /data
COPY --from=builder /build/avenlab-server/target/release/avenlab-server /usr/local/bin/avenlab-server
COPY --from=builder /build/avenlab-server/src/assets /build/avenlab-server/src/assets
WORKDIR /build/avenlab-server
USER 10001:10001
EXPOSE 9001
ENTRYPOINT ["/usr/local/bin/avenlab-server"]
