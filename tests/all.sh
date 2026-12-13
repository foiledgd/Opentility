#!/bin/bash
# Run locally from any working directory. The desktop and bus tests share a port.
set -uo pipefail
study=$(mktemp -d) || exit 1
cd "$(dirname -- "$0")/.." || exit 1
echo "Logs in $study/results60"
export PYTHONDONTWRITEBYTECODE=1
report="$study/results60"
mkdir -p "$report" || exit 1
run_check() {
  local name="$1"
  shift
  if "$@" >"$report/$name" 2>&1; then
    echo PASS "$name"
  else
    echo FAIL "$name"
    tail -n 18 "$report/$name"
    return 1
  fi
}
native_check() {
  local src="$1"
  cc -std=c11 -O2 -Wall -Wextra -Werror "tests/test-$src.c" -lm -o "$report/$src.bin" && "$report/$src.bin" dist/Opentility.exe
}
group() {
  local status=0 test
  for test in "$@"; do
    run_check "$test" python3 -u "tests/test-$test.py" || status=1
  done
  return "$status"
}
status=0
if (($#)); then
  group "$@"
  exit $?
fi
run_check node node --test tests/test-*.cjs || status=1
tail -n 9 "$report/node"
run_check installer python3 tests/test-installer.py || status=1
for src in gamepad pad-owner driver native-update workspace; do
  run_check "$src" native_check "$src" || status=1
done
if [[ -f tests/test-hostactions.c ]]; then
  run_check hostactions native_check hostactions || status=1
fi
group community codes ui presets & p1=$!
group desktop bus picker remap brands via-editor hardware & p2=$!
group effects lighting gradient models lab flames & p3=$!
group gear gear-live transfer motion updates x68-connect & p4=$!
for pid in "$p1" "$p2" "$p3" "$p4"; do wait "$pid" || status=1; done
exit "$status"
