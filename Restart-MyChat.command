#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/sbin:$PATH"
port=$(node -e "require('./server/node_modules/dotenv').config();console.log(process.env.PORT||3001)")
listener() { lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true; }
pid=$(listener)
if [[ -n "$pid" ]]; then
  if [[ "$pid" != <-> ]] || ! lsof -a -p "$pid" -d cwd -Fn | grep -Fxq "n$PWD" ||
     ! lsof -a -p "$pid" -d txt -Fn | grep -Eq '^n.*/node$' ||
     ! curl -fsS --max-time 3 "http://127.0.0.1:$port/config" | node -e 'const c=JSON.parse(require("fs").readFileSync(0));process.exit(typeof c.client==="string" && Array.isArray(c.ice) ? 0:1)'; then
    echo "Could not verify MyChat on port $port. No process stopped."
    exit 1
  fi
fi
echo "Verified MyChat folder and port $port. Current PID: ${pid:-none}"
[[ "${1:-}" == "--check" ]] && exit 0
npm run build
if [[ -n "$pid" ]]; then
  [[ "$(listener)" == "$pid" ]] || { echo "Listener changed. Restart cancelled."; exit 1; }
  kill -TERM "$pid"
  for i in {1..40}; do
    [[ -z "$(listener)" ]] && break
    sleep 0.25
  done
  [[ -z "$(listener)" ]] || { echo "Port still busy. No forced shutdown attempted."; exit 1; }
fi
export PORT="$port"
exec ./Start-MyChat.command --built
