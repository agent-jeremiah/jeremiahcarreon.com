# The sample runs in Docker only. The image is pinned by tag and digest.
# A tag can be moved. A digest can't. The slim image has the C compiler
# that the SQLite and TLS crates need.
FROM rust:1.99.1-slim-trixie@sha256:f6c4a35d21dbb3c89d7a8d056c193e94fc09037f2b58dd858b09c39a47dd02d7
WORKDIR /src

# Fetch and build the crates Cargo.lock pins, in a layer of their own, so a
# change to the sample's code doesn't build them again.
COPY Cargo.toml Cargo.lock build.rs ./
RUN mkdir -p src database/migrations \
    && echo 'fn main() {}' > src/main.rs \
    && touch src/lib.rs \
    && cargo build --locked \
    && cargo test --locked --no-run \
    && rm -rf src database

# Build the program, and build the tests once without running them, so
# "cargo test --offline" starts fast with no network.
COPY . .
RUN touch src/lib.rs src/main.rs \
    && cargo build --locked --offline \
    && cargo test --locked --offline --no-run \
    && cp target/debug/prior-authorization-sample app
