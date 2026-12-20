#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

grep -q '[^[:space:]]' AGENTS.md
printf '@AGENTS.md\n' | cmp - CLAUDE.md
git check-ignore -q .envrc
git check-ignore -q .env.local

# Run the binder in a disposable project without a server or direnv permissions.
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir "$root/scripts"
cp scripts/new-project.sh "$root/scripts/"
cd "$root"
ln -s /usr/bin/true bp
ln -s /usr/bin/true direnv
PATH="$root:$PATH" BARKPARK_API_URL=https://example.invalid BP_ADMIN_TOKEN=fixture \
  BARKPARK_WORKSPACE=team BARKPARK_DATASET=staging bash scripts/new-project.sh demo >/dev/null

unset BARKPARK_WORKSPACE BARKPARK_PROJECT BARKPARK_DATASET
# shellcheck source=/dev/null
source ./.envrc
bash -eu -c 'test "$BARKPARK_WORKSPACE/$BARKPARK_PROJECT/$BARKPARK_DATASET" = team/demo/staging'
grep -Fxq 'BARKPARK_WORKSPACE=team' .env.local
grep -Fxq 'BARKPARK_PROJECT=demo' .env.local
grep -Fxq 'BARKPARK_DATASET=staging' .env.local
if grep -q '^NEXT_PUBLIC_.*=fixture$' .env.local; then
  echo "The binder exposed a token to the browser" >&2
  exit 1
fi
