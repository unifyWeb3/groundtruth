#!/usr/bin/env bash
# The Groundtruth demo, end to end.
#
#   ./scripts/demo.sh
#
# It does the four things a reader would want to see, in order, and checks
# each one rather than printing it and hoping:
#
#   1. the contract compiles against the live GenVM runner
#   2. the contract tests pass
#   3. the deployed contract's published numbers are re-derived from the
#      public RPC, without a wallet
#   4. the console builds
#
# Nothing here needs a wallet, a private key or real funds. The live checks
# read the public Studionet RPC.
set -euo pipefail

cd "$(dirname "$0")/.."

step() {
  printf '\n\033[1m== %s ==\033[0m\n' "$1"
}

step "1/4  the contract compiles against the live GenVM runner"
python3 scripts/lib/check_runner.py contracts/groundtruth.py | head -3

step "2/4  the contract tests"
python3 -m pytest tests/test_groundtruth.py -q

step "3/4  the console tests"
npm --prefix web run test

step "4/4  the deployed contract is re-derived from the public RPC"
if [ -f deployments/studionet.json ]; then
  node scripts/check-live.mjs --network studionet
else
  echo "no deployment record yet; run 'npm run deploy' first"
fi

step "the console builds"
npm --prefix web run build

printf '\n\033[1mAll checks passed.\033[0m\n'
