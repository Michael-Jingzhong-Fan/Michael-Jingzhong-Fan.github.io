FROM node:24-bookworm-slim
WORKDIR /app
COPY gateway/*.mjs ./
RUN groupadd --gid 10002 gateway && useradd --uid 10002 --gid 10002 --no-create-home gateway
USER 10002:10002
ENV NODE_ENV=production PORT=3000 RELEASE_STATE_DIR=/releases
EXPOSE 3000
CMD ["node","server.mjs"]
