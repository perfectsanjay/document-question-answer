#!/bin/sh
mkdir -p "$DATA_DIR" "$MODEL_CACHE"
(cd server && PORT=4000 npx tsx src/index.ts) &
cd web && exec npx next start -p "${PORT:-3000}"