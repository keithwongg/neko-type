FROM rust:1-bookworm AS builder
WORKDIR /build

COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY data/words.txt ./data/words.txt
RUN cargo build --release

FROM debian:bookworm-slim
WORKDIR /app

COPY --from=builder /build/target/release/neko-type /app/neko-type
COPY static /app/static
RUN mkdir -p /data

ENV HOST=0.0.0.0 \
    PORT=8080 \
    NEKO_DB_PATH=/data/neko.db

EXPOSE 8080
CMD ["/app/neko-type"]
