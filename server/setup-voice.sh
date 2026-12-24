#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .local/speech
uv venv --allow-existing --python 3.12 .local/voice
uv pip install --python .local/voice/bin/python -r server/voice-requirements.txt
cd .local/speech
base=https://huggingface.co/Systran/faster-whisper-tiny/resolve/d90ca5fe260221311c53c58e660288d3deb8d356
for file in config.json tokenizer.json vocabulary.txt model.bin; do
  if [ ! -s "$file" ]; then
    curl -fSL --retry 3 -C - "$base/$file" -o "$file.part"
    mv "$file.part" "$file"
  fi
done
echo 'dcb76c6586fc06cbdac6dd21f14cfd129cc4cdd9dce19bf4ffa62e59cbe6e6d1  model.bin' | shasum -a 256 -c -
