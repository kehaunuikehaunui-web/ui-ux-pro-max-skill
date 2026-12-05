#!/usr/bin/env bash
# Puts the default model (Qwen3.5 0.8B, Q4_0, Apache-2.0) into the "full" APK assets and checks
# its SHA-256. Usage:
#   scripts/fetch-default-model.sh                 # download from huggingface.co
#   scripts/fetch-default-model.sh /path/model.gguf  # copy a file you already have
set -euo pipefail

NAME="Qwen3.5-0.8B-Q4_0.gguf"
URL="https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/resolve/main/${NAME}"
SHA256="57d1997790d1744fba5b40a7317df71ea5e2acee28c47e78f0cce39c0703f8cf"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST_DIR="${ROOT}/app/src/full/assets/models"
DEST="${DEST_DIR}/${NAME}"

mkdir -p "${DEST_DIR}"
if [[ -f "${DEST}" ]] && echo "${SHA256}  ${DEST}" | sha256sum -c --status; then
  echo "Model already present and verified: ${DEST}"
  exit 0
fi

TMP="${DEST}.part"
if [[ $# -ge 1 ]]; then
  cp "$1" "${TMP}"
else
  curl -fL --retry 3 -o "${TMP}" "${URL}"
fi

if ! echo "${SHA256}  ${TMP}" | sha256sum -c --status; then
  rm -f "${TMP}"
  echo "SHA-256 mismatch: the file is not the expected model." >&2
  exit 1
fi
mv "${TMP}" "${DEST}"
echo "OK: ${DEST}"
