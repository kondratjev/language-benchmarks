FROM rust:1.100-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends protobuf-compiler && rm -rf /var/lib/apt/lists/*
ENV RUSTFLAGS="-C target-cpu=native"
WORKDIR /src
COPY Cargo.toml Cargo.lock build.rs events.proto ./
RUN mkdir src && echo 'fn main(){}' > src/main.rs && cargo build --release --quiet
COPY src ./src
RUN touch src/main.rs && cargo build --release --quiet

FROM debian:bookworm-slim
COPY --from=build /src/target/release/rw_rust /server
CMD ["/server"]
