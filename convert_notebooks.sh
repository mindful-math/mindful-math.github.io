#!/usr/bin/env bash
# Compatible entry point: convert and index notebooks without manual copying.
# Usage: ./convert_notebooks.sh [file.ipynb ...] [--site /path/to/site] [--dry-run]
# Requirements: Python 3.10+, nbconvert (python3 -m pip install nbconvert)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_ROOT="${SITE_ROOT:-$SCRIPT_DIR}"
TARGETS=()
OPTIONS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --site)
      [[ $# -ge 2 ]] || { echo "--site requires a path" >&2; exit 1; }
      SITE_ROOT="$2"; shift 2 ;;
    --dry-run) OPTIONS+=(--dry-run); shift ;;
    --help|-h)
      echo "Usage: $0 [file.ipynb ...] [--site /path/to/site] [--dry-run]"
      exit 0 ;;
    *.ipynb) TARGETS+=("$1"); shift ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

# A glob works on macOS's Bash 3 as well as newer Bash versions.
if [[ ${#TARGETS[@]} -eq 0 ]]; then
  shopt -s nullglob
  TARGETS=(*.ipynb)
fi
if [[ ${#TARGETS[@]} -eq 0 ]]; then
  echo "No .ipynb files found."
  exit 0
fi
for notebook in "${TARGETS[@]}"; do
  python3 "$SCRIPT_DIR/write.py" add notebook "$notebook" --site "$SITE_ROOT" --force "${OPTIONS[@]+"${OPTIONS[@]}"}"
done
