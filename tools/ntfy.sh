#!/usr/bin/env bash
# Phone alert to the owner's ntfy topic. Usage: tools/ntfy.sh <curl args: -H headers, --data-binary @file or -T file>
#
# Why a token: without one, ntfy.sh counts each alert against the GitHub runner's IP address, which many other people's
# jobs share. When their traffic trips ntfy.sh's push limit, ntfy stops pushing from that IP for 10 minutes. The alert is
# still stored (it shows in the app and on the topic's web page) but never reaches the phone. On Dec 9 2026, the 12:12 and
# 1:12 PM CBB alerts were lost this way, while the 10:01 and 10:42 ones arrived.
# With the NTFY_TOKEN secret set (the owner's free ntfy.sh account), the alert counts against that account only.
# A refused token falls back to an anonymous send, so a bad or expired token never loses an alert outright.
set -uo pipefail
url="https://ntfy.sh/${NTFY_TOPIC:?NTFY_TOPIC is not set}"
if [ -n "${NTFY_TOKEN:-}" ]; then
  if curl -fsS "$@" -H "Authorization: Bearer $NTFY_TOKEN" "$url" > /dev/null; then
    echo "ntfy: sent with the account token"
    exit 0
  fi
  echo "::warning title=ntfy::the NTFY_TOKEN secret was refused (or the send failed); sending without it"
fi
curl -fsS "$@" "$url" > /dev/null && echo "ntfy: sent anonymously (no account token)"
