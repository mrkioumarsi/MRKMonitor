#!/usr/bin/env bash
# MRKMonitor agent
# Usage: sudo bash install.sh install <BASE_URL> <API_KEY>
#        sudo bash install.sh {enable|disable|restart|status|logs|uninstall}
set -e
BIN=/usr/local/bin/monitor-agent
CONF=/etc/monitor-agent.conf
UNIT=/etc/systemd/system/monitor-agent.service
[ "$(id -u)" -eq 0 ] || { echo "Run as root (sudo)."; exit 1; }
command -v systemctl >/dev/null || { echo "systemd is required."; exit 1; }
command -v curl >/dev/null || { echo "curl is required."; exit 1; }

install_agent() {
  BASE="${1%/}"
  KEY="$2"
  [ -n "$BASE" ] && [ -n "$KEY" ] || { echo "Usage: $0 install <BASE_URL> <API_KEY>"; exit 1; }
  umask 077
  printf 'URL="%s/api/ingest.php"\nKEY="%s"\n' "$BASE" "$KEY" > "$CONF"
  umask 022
  cat > "$BIN" << 'AGENT'
#!/usr/bin/env bash
. /etc/monitor-agent.conf
INTERVAL=60
arr() { awk 'BEGIN{printf "["}{gsub(/"/,"");printf "%s\"%s\"",(NR>1?",":""),$1}END{printf "]"}'; }
while true; do
  read -r _ a b c d e f g h _ < /proc/stat
  t1=$((a+b+c+d+e+f+g+h)); i1=$((d+e))
  sleep 1
  read -r _ a b c d e f g h _ < /proc/stat
  t2=$((a+b+c+d+e+f+g+h)); i2=$((d+e))
  CPU=$(awk -v t=$((t2-t1)) -v i=$((i2-i1)) 'BEGIN{printf "%.1f",t>0?100*(t-i)/t:0}')
  read -r L1 L5 L15 _ < /proc/loadavg
  read -r MT MU ST SU <<< "$(awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}/MemFree/{mf=$2}/SwapTotal/{st=$2}/SwapFree/{sf=$2}END{if(a==0)a=mf;print t,t-a,st,st-sf}' /proc/meminfo)"
  read -r DT DU <<< "$(df -P -B1 / | awk 'NR==2{print $2,$3}')"
  UP=$(cut -d. -f1 /proc/uptime)
  CORES=$(nproc)
  OS=$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-$(uname -s)}" | tr -d '"\\')
  SVC=$(systemctl list-units --type=service --state=running --no-legend --plain 2>/dev/null | awk '{print $1}' | arr)
  FAIL=$(systemctl list-units --type=service --state=failed --no-legend --plain 2>/dev/null | awk '{print $1}' | arr)
  JSON="{\"cpu\":$CPU,\"load1\":$L1,\"load5\":$L5,\"load15\":$L15,\"cores\":$CORES,\"mem_total\":$MT,\"mem_used\":$MU,\"swap_total\":$ST,\"swap_used\":$SU,\"disk_total\":$DT,\"disk_used\":$DU,\"uptime\":$UP,\"os\":\"$OS\",\"services\":$SVC,\"failed\":$FAIL}"
  RESP=$(curl -fsS -m 20 -X POST -H "X-API-Key: $KEY" -H "Content-Type: application/json" -d "$JSON" "$URL" 2>&1) || echo "send failed: $RESP"
  N=$(echo "$RESP" | sed -n 's/.*"interval":\([0-9]*\).*/\1/p')
  [ -n "$N" ] && INTERVAL=$N
  sleep "$INTERVAL"
done
AGENT
  chmod 755 "$BIN"
  cat > "$UNIT" << 'U'
[Unit]
Description=MRKMonitor Agent
After=network-online.target
Wants=network-online.target
[Service]
ExecStart=/usr/local/bin/monitor-agent
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
U
  systemctl daemon-reload
  systemctl enable --now monitor-agent
  echo "Installed, enabled on boot, and started."
}

case "$1" in
  install) install_agent "$2" "$3" ;;
  enable) systemctl enable --now monitor-agent && echo "enabled" ;;
  disable) systemctl disable --now monitor-agent && echo "disabled" ;;
  restart) systemctl restart monitor-agent ;;
  status) systemctl status monitor-agent --no-pager ;;
  logs) journalctl -u monitor-agent -n 50 --no-pager ;;
  uninstall) systemctl disable --now monitor-agent 2>/dev/null || true; rm -f "$UNIT" "$BIN" "$CONF"; systemctl daemon-reload; echo "Uninstalled" ;;
  *) echo "Usage: $0 {install <URL> <KEY>|enable|disable|restart|status|logs|uninstall}"; exit 1 ;;
esac
