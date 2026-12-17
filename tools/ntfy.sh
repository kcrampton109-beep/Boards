#!/usr/bin/env bash
# Phone alert to the owner's ntfy topic. Usage: tools/ntfy.sh <curl args: -H headers, --data-binary @file or -T file>
#
# Why a token: without one, ntfy.sh counts each alert against the GitHub runner's IP address, which many other people's
# jobs share. When their traffic trips ntfy.sh's push limit, ntfy stops pushing from that IP for 10 minutes. The alert is
# still stored (it shows in the app and on the topic's web page) but never reaches the phone. On Dec 9 2026, the 12:12 and
# 1:12 PM CBB alerts were lost this way, while the 10:01 and 10:42 ones arrived.
# With the NTFY_TOKEN secret set (the owner's free ntfy.sh account), the alert counts against that account only.
# A refused token falls back to an anonymous send, so a bad or expired token never loses an alert outright.
# Every send is retried for about 2 minutes (Dec 13 2026, 2:42 PM: a CBB alert was lost to one HTTP error). Board alerts go
# through tools/alert.py, which keeps one that still fails and sends it with the board's next notification.
set -uo pipefail
url="https://ntfy.sh/${NTFY_TOPIC:?NTFY_TOPIC is not set}"
send() {   # send <tries> <curl args>: wait 10, 20, 30, 40 s between tries
  local tries=$1 i; shift
  for i in $(seq 1 "$tries"); do
    curl -fsS --max-time 30 "$@" "$url" > /dev/null && return 0
    [ "$i" -lt "$tries" ] && sleep $((i * ${NTFY_WAIT:-10}))
  done
  return 1
}
if [ -n "${NTFY_TOKEN:-}" ]; then
  if send 2 "$@" -H "Authorization: Bearer $NTFY_TOKEN"; then
    echo "ntfy: sent with the account token"
    exit 0
  fi
  echo "::warning title=ntfy::the NTFY_TOKEN secret was refused (or the send failed); sending without it"
fi
if send 5 "$@"; then
  echo "ntfy: sent anonymously (no account token)"
else
  echo "::error title=ntfy::the phone alert could not be sent after 5 tries"
  exit 1
fi
