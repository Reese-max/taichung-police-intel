#!/usr/bin/env bash
# Relay host (always on, outside Taiwan): ask the Taiwan host for one capture of
# each relayed source, check it, and publish it to the relay repository's main
# branch. It began with S-001; the name stays because the crontab points at it.
# The SSH key for the Taiwan host only runs capture-s001.ps1 there (forced
# command); the deploy key can write the relay repository and nothing else.
set -euo pipefail
umask 077

HOME_DIR="${GOVINTEL_RELAY_HOME:-$HOME/govintel-relay}"
TAIWAN_HOST="${GOVINTEL_RELAY_TAIWAN_HOST:?set GOVINTEL_RELAY_TAIWAN_HOST to user@address}"
RELAY_REPOSITORY="${GOVINTEL_RELAY_REPOSITORY:-git@github.com:Reese-max/govintel-source-relay.git}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$HOME_DIR/repo"
SSH_COMMON=(-o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$HOME_DIR/known_hosts")

exec 9>"$HOME_DIR/relay.lock"
if ! flock -n 9; then
  echo "RELAY_SKIPPED reason=already_running"
  exit 0
fi

captures="$(mktemp -d)"
trap 'rm -rf "$captures"' EXIT
checked=()
failed=0
for source in S-001 S-028 CTX-POP; do
  # The forced command accepts only these source ids. At most one byte past the
  # checker's limit lands; check_relay.py refuses it.
  if timeout 120s ssh "${SSH_COMMON[@]}" -o ConnectTimeout=20 -i "$HOME_DIR/keys/taiwan_capture" \
      "$TAIWAN_HOST" "$source" < /dev/null | head -c 7100001 > "$captures/$source.json" \
    && python3 "$HERE/check_relay.py" "$source" "$captures/$source.json"; then
    checked+=("$source")
  else
    # One source failing must not hold back the others; the run still ends non-zero.
    echo "RELAY_CAPTURE_FAILED source=$source"
    failed=1
  fi
done
if [[ "${#checked[@]}" -eq 0 ]]; then
  exit 1
fi

export GIT_SSH_COMMAND="ssh ${SSH_COMMON[*]} -i $HOME_DIR/keys/relay_deploy"
if [[ ! -d "$REPO/.git" ]]; then
  git init -q -b main "$REPO"
  git -C "$REPO" remote add origin "$RELAY_REPOSITORY"
fi
if timeout 60s git -C "$REPO" fetch -q --depth=1 origin main 2>/dev/null; then
  git -C "$REPO" checkout -q -B main FETCH_HEAD
fi
mkdir -p "$REPO/relay"
for source in "${checked[@]}"; do
  cp "$captures/$source.json" "$REPO/relay/$source.json"
  git -C "$REPO" add "relay/$source.json"
done
if git -C "$REPO" diff --cached --quiet; then
  echo "RELAY_UNCHANGED sources=${checked[*]}"
  exit "$failed"
fi
git -C "$REPO" -c user.name="govintel-source-relay" -c user.email="relay@users.noreply.github.com" \
  commit -q -m "chore(relay): capture ${checked[*]}"
timeout 60s git -C "$REPO" push -q origin HEAD:refs/heads/main
echo "RELAY_PUBLISHED sources=${checked[*]}"
exit "$failed"
