#!/usr/bin/env bash
# Fetches the pinned llama.cpp release used by KHN AI OFFLINE into third_party/llama.cpp.
# The directory is git-ignored: the exact version is pinned here (tag + commit hash) and verified.
set -euo pipefail

LLAMA_TAG="b13019"
LLAMA_COMMIT="7f6ead10de4fdc3ddd5028db4de6d1dd3d8694b2"
LLAMA_URL="https://github.com/ggml-org/llama.cpp"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/third_party/llama.cpp"

if [ -d "$DEST/.git" ]; then
  current="$(git -C "$DEST" rev-parse HEAD)"
  if [ "$current" = "$LLAMA_COMMIT" ]; then
    echo "llama.cpp $LLAMA_TAG already present ($current)"
    exit 0
  fi
  echo "llama.cpp present but at $current, expected $LLAMA_COMMIT: fetching $LLAMA_TAG"
  git -C "$DEST" fetch --depth 1 origin tag "$LLAMA_TAG"
  git -C "$DEST" checkout -q "$LLAMA_TAG"
else
  rm -rf "$DEST"
  git clone --depth 1 --branch "$LLAMA_TAG" "$LLAMA_URL" "$DEST"
fi

actual="$(git -C "$DEST" rev-parse HEAD)"
if [ "$actual" != "$LLAMA_COMMIT" ]; then
  echo "ERROR: llama.cpp commit mismatch: got $actual, expected $LLAMA_COMMIT" >&2
  exit 1
fi
echo "llama.cpp $LLAMA_TAG ready at $DEST ($actual)"
