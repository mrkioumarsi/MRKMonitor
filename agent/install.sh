#!/usr/bin/env bash
# MRKMONITOR_BOOT
# curl -fsSL <PANEL>/agent/install.sh | sudo bash -s -- install <PANEL> <API_KEY>
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Run as root (sudo)."; exit 1; }
command -v curl >/dev/null || { echo "curl is required."; exit 1; }

if [ "${1:-}" != "install" ] || [ -z "${2:-}" ] || [ -z "${3:-}" ]; then
  echo "Usage: curl -fsSL <PANEL>/agent/install.sh | sudo bash -s -- install <PANEL> <API_KEY>"
  exit 1
fi

BASE="${2%/}"
KEY="$3"
umask 077
printf 'BASE=%q\nKEY=%q\n' "$BASE" "$KEY" > /etc/mrkmonitor.conf
chmod 600 /etc/mrkmonitor.conf
umask 022

tmp=$(mktemp)
curl -fsSL --max-time 60 "$BASE/agent/mrkmonitor" -o "$tmp"
tr -d '\r' < "$tmp" > "$tmp.lf"
mv "$tmp.lf" "$tmp"
grep -q "MRKMONITOR_CLI" "$tmp" || { echo "The host did not return the MRKMonitor script."; rm -f "$tmp"; exit 1; }
install -m 755 "$tmp" /usr/local/bin/mrkmonitor
rm -f "$tmp"
exec /usr/local/bin/mrkmonitor --reinstall
