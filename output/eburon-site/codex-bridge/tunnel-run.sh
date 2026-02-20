#!/bin/zsh
set -euo pipefail

export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

exec /usr/local/bin/npx --yes localtunnel --port 3307 --subdomain tender-readers-work --print-requests
