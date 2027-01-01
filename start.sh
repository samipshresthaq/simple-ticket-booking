#!/bin/bash
set -e

# Forward SIGTERM/SIGINT from Docker to child processes
trap 'kill $(jobs -p) 2>/dev/null' EXIT SIGTERM SIGINT

bun run start:server &
bun run start:client &

# Wait for whichever process exits first, then exit with its status
wait -n
exit $?