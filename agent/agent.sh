#!/usr/bin/env bash
# MRKMONITOR_AGENT
set -u
. /etc/mrkmonitor.conf
BASE="${BASE%/}"
URL="$BASE/api/ingest.php"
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
