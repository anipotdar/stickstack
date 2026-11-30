#!/usr/bin/env bash
# CI helper: run a browser test (one retry, since shared CI machines occasionally stall a browser)
# and turn failures into GitHub annotations that are readable without opening the log.
set -u
name=$(basename "$1")
for attempt in 1 2; do
  out=$(mktemp)
  timeout 900 python3 "$1" "$CHROME" 2>&1 | tee "$out"
  status=${PIPESTATUS[0]}
  [ "$status" -eq 0 ] && { [ "$attempt" -gt 1 ] && echo "::warning title=$name::passed on retry (first attempt failed: $(grep -m1 -E '^FAIL|Error' "$prev" | cut -c1-200))"; exit 0; }
  prev=$out
  echo "::warning title=$name::attempt $attempt failed with exit code $status"
done
grep -E "^FAIL|Error|Traceback|Timeout|FAILS [1-9]|WEB FAIL" "$out" | head -15 | while IFS= read -r line; do echo "::error title=$name::${line:0:300}"; done
tail -5 "$out" | while IFS= read -r line; do echo "::error title=$name (tail)::${line:0:300}"; done
exit "$status"
