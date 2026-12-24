#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo 'Install Node.js 22+ before starting MyChat.'
  exit 1
fi
port=$(node -e "require('./server/node_modules/dotenv').config();console.log(process.env.PORT||3001)")
if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
  if curl -fsS --max-time 2 "http://localhost:$port/config" | node -e 'const config=JSON.parse(require("fs").readFileSync(0));process.exit(typeof config.client==="string" && Array.isArray(config.ice) ? 0:1)' 2>/dev/null; then
    open "http://localhost:$port"
    exit 0
  fi
  echo "Port $port is busy. Check your running instance."
  exit 1
fi
if [[ "${1:-}" != "--built" ]]; then npm run build; fi
node server/index.js &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for i in {1..35}; do
  kill -0 "$server_pid" 2>/dev/null || exit 1
  if curl -fsS --max-time 1 "http://localhost:$port/config" >/dev/null 2>&1; then
    open "http://localhost:$port"
    break
  fi
  sleep 0.25
done
wait "$server_pid"
