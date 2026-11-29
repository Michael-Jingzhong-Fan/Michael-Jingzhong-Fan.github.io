FROM rust:1.100-bookworm AS build
WORKDIR /app/backend
COPY backend/Cargo.toml backend/Cargo.lock ./
RUN --mount=type=secret,id=build_ca if [ -f /run/secrets/build_ca ]; then export CARGO_HTTP_CAINFO=/run/secrets/build_ca; fi; mkdir src && printf 'fn main() {}\n' > src/main.rs && cargo build --locked --release --jobs 2
COPY backend/src ./src
COPY backend/migrations ./migrations
COPY backend/seed.json ./seed.json
COPY backend/default-site.json ./default-site.json
RUN touch src/lib.rs src/main.rs && cargo build --locked --release --jobs 2
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* && useradd --uid 10001 --create-home app && mkdir -p /data/uploads && chown -R app:app /data
COPY --from=build /app/backend/target/release/in-between-api /usr/local/bin/in-between-api
ARG RELEASE_SHA=unknown
LABEL org.opencontainers.image.revision=$RELEASE_SHA

USER app
ENV BIND_ADDRESS=0.0.0.0:8080 UPLOAD_DIR=/data/uploads
EXPOSE 8080
CMD ["in-between-api"]
