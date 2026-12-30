#!/usr/bin/env bash
# Issue #30 executable gate: every suite under tests/ (any depth) must
# be invoked by a real run line in guards.yml. A mention inside a
# comment does not count as wired in.
set -u
workflow=.github/workflows/guards.yml
wired=$(grep -vE '^[[:space:]]*#' "$workflow")
missing=0
while IFS= read -r f; do
  [ -n "$f" ] || continue
  if ! printf '%s\n' "$wired" | grep -Fq "node $f" \
     && ! printf '%s\n' "$wired" | grep -Fq "python3 $f"; then
    echo "suite not wired into CI: $f"
    missing=1
  fi
done <<EOF
$(find tests -type f \( -name '*.mjs' -o -name '*.py' \) | sort)
EOF
[ "$missing" -eq 0 ] || { echo "wire every tests/ suite into guards.yml (#30)"; exit 1; }
echo "all tests/ suites are wired into CI"
