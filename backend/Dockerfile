FROM rust:1.100-bookworm AS build
WORKDIR /app
ARG TARGETARCH
# Keep compiler artifacts outside image layers, including on hosts using Docker's
# vfs driver. Bind mounts still participate in the build cache key.
RUN --mount=type=bind,source=backend,target=/source/backend,readonly \
    --mount=type=bind,source=lib/studio-kernel.json,target=/source/lib/studio-kernel.json,readonly \
    --mount=type=bind,source=lib/studio-interface.json,target=/source/lib/studio-interface.json,readonly \
    --mount=type=bind,source=lib/capabilities.json,target=/source/lib/capabilities.json,readonly \
    --mount=type=bind,source=lib/telemetry-defaults.json,target=/source/lib/telemetry-defaults.json,readonly \
    --mount=type=bind,source=lib/builder-limits.json,target=/source/lib/builder-limits.json,readonly \
    --mount=type=cache,id=in-between-cargo-registry,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=in-between-cargo-git,target=/usr/local/cargo/git,sharing=locked \
    --mount=type=cache,id=in-between-rust-target-${TARGETARCH},target=/app/target,sharing=locked \
    --mount=type=secret,id=build_ca \
    if [ -f /run/secrets/build_ca ]; then export CARGO_HTTP_CAINFO=/run/secrets/build_ca; fi; \
    CARGO_TARGET_DIR=/app/target cargo build --locked --release --jobs 2 --manifest-path /source/backend/Cargo.toml \
    && cp /app/target/release/in-between-api /app/in-between-api
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* && useradd --uid 10001 --create-home app && mkdir -p /data/uploads && chown -R app:app /data
COPY --from=build /app/in-between-api /usr/local/bin/in-between-api
ARG RELEASE_SHA=unknown
LABEL org.opencontainers.image.revision=$RELEASE_SHA

USER app
ENV BIND_ADDRESS=0.0.0.0:8080 UPLOAD_DIR=/data/uploads
EXPOSE 8080
CMD ["in-between-api"]
