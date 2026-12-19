#!/bin/sh
set -eu

project_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$project_root"

if ! command -v cargo >/dev/null 2>&1 && [ -f "$HOME/.cargo/env" ]; then
  . "$HOME/.cargo/env"
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "Cargo was not found. Install Rust with rustup, then retry." >&2
  exit 1
fi

npm run dev -- --host 127.0.0.1 &
vite_pid=$!

cleanup() {
  kill "$vite_pid" 2>/dev/null || true
  wait "$vite_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

attempt=0
until curl --fail --silent http://127.0.0.1:1420/ >/dev/null; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 30 ]; then
    echo "Vite did not become ready at http://127.0.0.1:1420/" >&2
    exit 1
  fi
  sleep 1
done

cd "$project_root/src-tauri"
cargo run
