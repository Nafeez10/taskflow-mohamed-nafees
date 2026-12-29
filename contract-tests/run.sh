#!/usr/bin/env bash
# Runs the contract suite against a freshly built service and an empty, disposable database.
#   ./run.sh node|java [vitest arguments...]
set -euo pipefail

FLAVOR="${1:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
case "$FLAVOR" in
  node) SERVICE_DIR="$HERE/../backend" ;;
  java) SERVICE_DIR="$HERE/../backend-java" ;;
  *) echo "usage: $0 node|java [vitest arguments...]" >&2; exit 2 ;;
esac
shift
[ -f "$SERVICE_DIR/Dockerfile" ] || { echo "No Dockerfile in $SERVICE_DIR" >&2; exit 2; }

ID="taskflow-contract-$FLAVOR-$$-$(od -An -N4 -tx4 /dev/urandom | tr -d ' ')"
WORK="$(mktemp -d)"
LOG="$WORK/service.log"
LOCK="$HERE/.install.lock"
HOLDS_LOCK=
LOGS_PID=
START_TIMEOUT="${START_TIMEOUT:-180}"

cleanup() {
  status=$?
  trap - EXIT
  trap '' INT TERM HUP
  if [ "$status" -ne 0 ] && [ -s "$LOG" ]; then
    echo "--- last service log lines ---" >&2
    tail -n 30 "$LOG" | cut -c1-600 >&2
  fi
  [ -z "$LOGS_PID" ] || kill "$LOGS_PID" 2>/dev/null || true
  docker rm -fv "$ID-api" "$ID-db" >/dev/null 2>&1 || true
  docker network rm "$ID" >/dev/null 2>&1 || true
  docker image rm "$ID" >/dev/null 2>&1 || true
  [ -z "$HOLDS_LOCK" ] || rmdir "$LOCK" 2>/dev/null || true
  rm -rf "$WORK"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# Two copies may start on a fresh checkout, so only one of them installs.
installed() { [ "$HERE/node_modules/.package-lock.json" -nt "$HERE/package-lock.json" ]; }
if ! installed; then
  for _ in $(seq 120); do
    if mkdir "$LOCK" 2>/dev/null; then HOLDS_LOCK=1; break; fi
    sleep 1
  done
  [ -n "$HOLDS_LOCK" ] || { echo "Timed out waiting for $LOCK; delete it if no other copy is running" >&2; exit 1; }
  if ! installed; then
    (cd "$HERE" && npm ci --no-audit --no-fund)
    touch "$HERE/node_modules/.package-lock.json"
  fi
  rmdir "$LOCK"; HOLDS_LOCK=
fi

echo "Building $FLAVOR image..."
# BuildKit only sends the files the Dockerfile copies, so backend/.env never leaves the disk.
# The tag is this run's own: a shared one would be taken over by another copy, removing the image under us.
DOCKER_BUILDKIT=1 docker build --quiet --tag "$ID" "$SERVICE_DIR" >/dev/null

# The password needs decoding, and "+" must survive it: a form decoder would turn it into a space.
DB_PASSWORD='p+w/x@y%z'
DB_USERINFO='taskflow:p+w%2Fx%40y%25z'
JWT_SECRET='contract-tests-only-secret-0123456789abcdef'
ORIGIN='https://app.taskflow.test'

docker network create "$ID" >/dev/null
docker run -d --name "$ID-db" --network "$ID" -p 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=taskflow -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB=taskflow \
  postgres:17-alpine -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null

# Over TCP: while it initialises, the image runs a temporary server on the Unix socket only.
for _ in $(seq 60); do
  if docker exec "$ID-db" pg_isready -q -h 127.0.0.1 -U taskflow -d taskflow; then break; fi
  sleep 0.5
done

docker run -d --name "$ID-api" --network "$ID" -p 127.0.0.1::4000 \
  -e NODE_ENV=production -e PORT=4000 \
  -e DATABASE_URL="postgresql://$DB_USERINFO@$ID-db:5432/taskflow?schema=public" \
  -e JWT_ACCESS_SECRET="$JWT_SECRET" -e JWT_ACCESS_EXPIRES_IN=15m -e REFRESH_TOKEN_TTL_DAYS=7 \
  -e COOKIE_SECURE=true -e COOKIE_SAME_SITE=none \
  -e CORS_ORIGIN="$ORIGIN" -e FRONTEND_URL="$ORIGIN" -e INVITATION_TTL_DAYS=7 -e LOG_LEVEL=info \
  -e MAILJET_API_KEY= -e MAILJET_SECRET_KEY= -e ALLOW_CONSOLE_EMAIL=true \
  "$ID" >/dev/null
docker logs -f "$ID-api" >"$LOG" 2>&1 &
LOGS_PID=$!

host_port() { docker port "$1" "$2/tcp" | head -n 1 | sed 's/.*://'; }
BASE_URL="http://127.0.0.1:$(host_port "$ID-api" 4000)"
DB_PORT="$(host_port "$ID-db" 5432)"

echo "Waiting for $BASE_URL/health..."
deadline=$((SECONDS + START_TIMEOUT))
until curl -fsS --max-time 3 -o /dev/null "$BASE_URL/health" 2>/dev/null; do
  if [ "$(docker inspect -f '{{.State.Running}}' "$ID-api")" != true ]; then
    echo "The service exited before it became healthy" >&2; exit 1
  fi
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "The service was not healthy after ${START_TIMEOUT}s" >&2; exit 1
  fi
  sleep 0.5
done

cd "$HERE"
BASE_URL="$BASE_URL" \
DATABASE_URL="postgresql://$DB_USERINFO@127.0.0.1:$DB_PORT/taskflow" \
CONTRACT_JWT_SECRET="$JWT_SECRET" CONTRACT_CORS_ORIGIN="$ORIGIN" CONTRACT_SERVICE_LOG="$LOG" \
  node_modules/.bin/vitest run "$@"
