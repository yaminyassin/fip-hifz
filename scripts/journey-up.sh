#!/usr/bin/env bash
#
# Starts the Firebase emulators and a dev server for trying out the app by hand,
# and keeps them running until Ctrl-C.
#
#   8082  Firestore emulator (8080 is the browser tests', 8085 the rules tests')
#   9098  Auth emulator (9099 is the browser tests')
#   4002  Emulator UI
#   5273  Vite dev server
#
# The data is kept in .emulator-data/chrome. Delete that folder to start clean.

set -euo pipefail

FIRESTORE_PORT=8082
AUTH_PORT=9098
VITE_PORT=5273
DATA_DIR=".emulator-data/chrome"

cd "$(dirname "$0")/.."

java_major() {
  "$1" -version 2>&1 | head -1 | sed -E 's/.*version "([0-9]+).*/\1/'
}

java_ok=false
if command -v java >/dev/null 2>&1 && [ "$(java_major java)" -ge 25 ] 2>/dev/null; then
  java_ok=true
else
  for candidate in /opt/homebrew/opt/openjdk /opt/homebrew/opt/openjdk@25; do
    if [ -x "$candidate/bin/java" ] && [ "$(java_major "$candidate/bin/java")" -ge 25 ] 2>/dev/null; then
      export JAVA_HOME="$candidate"
      export PATH="$JAVA_HOME/bin:$PATH"
      java_ok=true
      echo "Using JDK at $JAVA_HOME (java $(java_major java))"
      break
    fi
  done
fi

if [ "$java_ok" != true ]; then
  echo "ERROR: firebase-tools needs a JDK 25+ and none was found." >&2
  echo "       Install one (mise install, or brew install openjdk) or set JAVA_HOME to a 25+ JDK." >&2
  exit 1
fi

for port in "$FIRESTORE_PORT" "$AUTH_PORT" "$VITE_PORT"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "ERROR: port $port is already in use. Stop the other process first:" >&2
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >&2
    exit 1
  fi
done

mkdir -p "$DATA_DIR"

cleanup() {
  # npm passes Ctrl-C on as well, so it arrives twice.
  trap '' INT TERM HUP
  echo ""
  echo "Shutting down…"
  [ -n "${VITE_PID:-}" ] && kill "$VITE_PID" 2>/dev/null || true
  [ -n "${EMULATOR_PID:-}" ] && kill -INT "$EMULATOR_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

# A second signal makes the emulator stop without saving its data. With job
# control Ctrl-C only reaches this script, which then sends exactly one.
set -m

echo "Starting the emulators, Firestore on $FIRESTORE_PORT (rules: firestore.rules)…"
node_modules/.bin/firebase emulators:start \
  --only firestore,auth \
  --project demo-fip-hifz \
  --config firebase.chrome.json \
  --import "$DATA_DIR" \
  --export-on-exit "$DATA_DIR" \
  </dev/null >journey-emulator.log 2>&1 &
EMULATOR_PID=$!

printf "Waiting for the emulator"
for _ in $(seq 1 90); do
  if curl -s "http://127.0.0.1:$FIRESTORE_PORT/" >/dev/null 2>&1; then
    echo " ready."
    break
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    echo ""
    echo "ERROR: the emulator exited. Last lines of journey-emulator.log:" >&2
    tail -20 journey-emulator.log >&2
    exit 1
  fi
  printf "."
  sleep 1
done

echo "Starting Vite on $VITE_PORT (pointed at the emulator)…"
VITE_USE_FIRESTORE_EMULATOR=true \
VITE_FIRESTORE_EMULATOR_PORT="$FIRESTORE_PORT" \
VITE_AUTH_EMULATOR_PORT="$AUTH_PORT" \
VITE_FIREBASE_API_KEY=demo-api-key \
VITE_FIREBASE_PROJECT_ID=demo-fip-hifz \
  node_modules/.bin/vp dev --host 127.0.0.1 --port "$VITE_PORT" --strictPort </dev/null >journey-vite.log 2>&1 &
# --host is needed: by default Vite only listens on IPv6 localhost, and
# http://127.0.0.1 is refused.
VITE_PID=$!

printf "Waiting for Vite"
for _ in $(seq 1 60); do
  if curl -s "http://127.0.0.1:$VITE_PORT/" >/dev/null 2>&1; then
    echo " ready."
    break
  fi
  if ! kill -0 "$VITE_PID" 2>/dev/null; then
    echo ""
    echo "ERROR: Vite exited. Last lines of journey-vite.log:" >&2
    tail -20 journey-vite.log >&2
    exit 1
  fi
  printf "."
  sleep 1
done

cat <<EOF

  App           http://127.0.0.1:$VITE_PORT
  Emulator UI   http://127.0.0.1:4002
  Firestore     127.0.0.1:$FIRESTORE_PORT   (production ruleset)
  Data          $DATA_DIR  (persisted on exit)

  Load the sample event (demo-2026, organiser code "demo-organiser", juror code "demo-juror-code"):
    FIRESTORE_EMULATOR_HOST=127.0.0.1:$FIRESTORE_PORT npm run seed:emulator

  Verify an event:
    FIRESTORE_EMULATOR_HOST=127.0.0.1:$FIRESTORE_PORT \\
      npx vpx scripts/verify-emulator-event.mts --event <eventId>

  Ctrl-C to stop.

EOF

wait
