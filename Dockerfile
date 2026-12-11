FROM node:22-bookworm-slim
# build tools only as a fallback if a native module has no prebuilt binary
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build -w web
ENV NODE_ENV=production \
    DATA_DIR=/data \
    MODEL_CACHE=/data/models \
    TRUST_PROXY=2
EXPOSE 3000
CMD ["sh", "start.sh"]