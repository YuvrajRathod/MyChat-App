#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
mkdir -p .local
typeset -a children
children=()
cleanup() {
  for pid in "${children[@]}"; do kill "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT
if ! curl -fsS --max-time 3 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  if [[ -x .local/ollama/ollama ]]; then
    HOME="$PWD/.local" LLAMA_ARG_DEVICE=none LLAMA_ARG_N_GPU_LAYERS=0 OLLAMA_NO_CLOUD=1 .local/ollama/ollama serve >.local/ollama.log 2>&1 &
  elif command -v ollama >/dev/null; then
    OLLAMA_NO_CLOUD=1 ollama serve >.local/ollama.log 2>&1 &
  else
    echo "Install Ollama first. See README.md."
    exit 1
  fi
  children+=($!)
fi
if [[ -x .local/voice/bin/python && -s .local/speech/model.bin ]] && ! lsof -nP -iTCP:8080 -sTCP:LISTEN >/dev/null; then
  .local/voice/bin/python server/voice.py >.local/voice.log 2>&1 &
  children+=($!)
fi
for i in {1..40}; do
  if curl -fsS --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then break; fi
  sleep 0.5
done
npm run ai:setup
echo "Local models ready. Keep this window open while using AI."
wait
