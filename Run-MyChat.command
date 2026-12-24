#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
project="$HOME/This Mac/PROJECT/MyChat_App"
if [[ -f "${0:A:h}/server/index.js" && -x "${0:A:h}/Start-AI.command" ]]; then
  project="${0:A:h}"
fi
die() { print -u2 -- "MyChat: $1"; exit 1; }
cd "$project" || die "Cannot open $project"
command -v node >/dev/null || die "Install Node.js 22 or newer."
[[ -d server/node_modules && -d socket/node_modules && -d client/node_modules ]] || die "Run npm run setup in $project first."
typeset -a children
children=()
cleanup() {
  local child
  for child in "${children[@]}"; do
    kill -TERM "$child" 2>/dev/null || true
  done
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP
busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
database() {
  node -e '
    require("./server/node_modules/dotenv").config();
    const {MongoClient}=require("./server/node_modules/mongodb");
    const client=new MongoClient(process.env.MONGO_URL || "mongodb://127.0.0.1:27017/mychat_v2",{serverSelectionTimeoutMS:1300});
    client.db().command({ping:1}).catch(()=>process.exitCode=1).finally(()=>client.close());
  ' 2>/dev/null
}
app_ready() {
  curl -fsS --max-time 2 http://127.0.0.1:3001/config 2>/dev/null |
    node -e 'const c=JSON.parse(require("fs").readFileSync(0));process.exit(typeof c.client==="string" && Array.isArray(c.ice)?0:1)' 2>/dev/null
}
ai_ready() {
  curl -fsS --max-time 2 http://127.0.0.1:11434/api/tags 2>/dev/null |
    node -e 'require("./server/node_modules/dotenv").config();const models=JSON.parse(require("fs").readFileSync(0)).models;process.exit([process.env.CHAT_MODEL||"llama3.2",process.env.EMBED_MODEL||"nomic-embed-text"].every(name=>models.some(m=>m.name===name||m.name===name+":latest"))?0:1)' 2>/dev/null
}
voice_ready() {
  [[ "$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/inference)" == 405 ]]
}
echo "Starting MyChat from $project"
if busy 3001; then
  app_ready || die "Port 3001 is occupied by another app."
  pid=$(lsof -nP -tiTCP:3001 -sTCP:LISTEN)
  lsof -a -p "$pid" -d cwd -Fn | grep -Fxq "n$project" || die "Port 3001 is running a different project."
fi
if ! database; then
  busy 27017 && die "MongoDB did not respond. Check your database configuration."
  if [[ -f /opt/homebrew/etc/mongod.conf ]]; then
    conf=/opt/homebrew/etc/mongod.conf
  else
    conf=/usr/local/etc/mongod.conf
  fi
  [[ -f "$conf" ]] && command -v mongod >/dev/null || die "MongoDB or its Homebrew configuration is missing."
  echo "Starting local MongoDB…"
  mongod --config "$conf" &
  children+=($!)
  for i in {1..10}; do database && break; sleep 0.4; done
  database || die "MongoDB could not start."
fi
echo "MongoDB ready"
if ! ai_ready || ! voice_ready; then
  echo "Starting AI and voice services…"
  ./Start-AI.command &
  children+=($!)
fi
if ! busy 3001; then
  rebuild=no
  for source in client/build.cjs client/src/**/*(.) public/theme.css public/logo.png; do
    if [[ ! -s public/app.js || ! -s public/index.html || "$source" -nt public/app.js ]]; then
      rebuild=yes
      break
    fi
  done
  if [[ "$rebuild" == yes ]]; then npm run build; fi
  node server/index.js &
  server_pid=$!
  children+=("$server_pid")
  for i in {1..60}; do
    kill -0 "$server_pid" 2>/dev/null || die "The chat server could not start."
    app_ready && break
    sleep 0.25
  done
else
  node server/cleanup.js
fi
app_ready || die "MyChat did not respond on port 3001."
echo "MyChat ready at http://localhost:3001"
if [[ "${1:-}" != --no-open ]]; then open "http://localhost:3001"; fi
for i in {1..15}; do
  if ai_ready && voice_ready; then break; fi
  sleep 0.5
done
ai_ready && echo "AI models ready" || echo "AI still loading or unavailable. Check .local/ollama.log"
voice_ready && echo "Voice service ready" || echo "Voice service unavailable. Check .local/voice.log"
if (( ${#children[@]} )); then
  echo "Keep this Terminal open. Press Control+C to stop services started here."
  wait
else
  echo "All services were already running."
fi
