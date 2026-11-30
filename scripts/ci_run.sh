#!/usr/bin/env bash
# CI helper: run a browser test, and turn failures into GitHub annotations.
set -u
out=$(mktemp)
timeout 900 python3 "$1" "$CHROME" 2>&1 | tee "$out"
status=${PIPESTATUS[0]}
if [ "$status" -ne 0 ]; then
  grep -E "^FAIL|Error|Traceback|Timeout|FAILS [1-9]|WEB FAIL" "$out" | head -15 | while IFS= read -r line; do echo "::error title=$(basename "$1")::${line:0:300}"; done
  tail -5 "$out" | while IFS= read -r line; do echo "::error title=$(basename "$1") (tail)::${line:0:300}"; done
fi
exit "$status"
