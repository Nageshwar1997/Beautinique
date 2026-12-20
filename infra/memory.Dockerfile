# The gateway of the 512 MB measure (docs/OPERATIONS.md §10, D-525): Render's own build of bq-live
# (scripts/render/build.sh) on the laptop's Node 24, and Render's start (infra/memory.compose.yaml).
# Only the measure builds it, on the laptop's Docker; it is never pushed anywhere. What goes in is
# memory.Dockerfile.dockerignore's short list: no env file, live env folder, backup or git.
ARG NODE_VERSION
FROM node:${NODE_VERSION}-bookworm-slim
WORKDIR /app
COPY . .
RUN sh scripts/render/build.sh
CMD ["sh", "scripts/render/start.sh"]
