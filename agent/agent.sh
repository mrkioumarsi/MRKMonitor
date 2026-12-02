#!/usr/bin/env bash
# MRKMONITOR_AGENT
export LC_ALL=C
. /etc/mrkmonitor.conf
BASE="${BASE%/}"
URL="$BASE/api/ingest.php"
INTERVAL=2
STATE=/var/lib/mrkmonitor/state
mkdir -p /var/lib/mrkmonitor 2>/dev/null || true

note() { printf '%s\n' "$*" > "$STATE" 2>/dev/null || true; }
num() {
  case "$1" in
    ''|*[!0-9.]*) printf '0' ;;
    *) printf '%s' "$1" ;;
  esac
}
arr() { awk 'BEGIN{printf "["} $1 ~ /^[A-Za-z0-9_.:@+-]+$/ {printf "%s\"%s\"",(n++?",":""),$1} END{printf "]"}'; }
post() {
  local tmp code body ts sig
  tmp=$(mktemp)
  ts=$(date +%s)
  sig=$(printf '%s' "${ts}.$1" | openssl dgst -sha256 -hmac "$KEY" 2>/dev/null | awk 'NF{line=$NF} END{print line}')
  sig=$(printf '%s' "$sig" | tr -d '[:space:]' | tr 'A-F' 'a-f')
  case "$sig" in
    *=*) sig=${sig##*=} ;;
  esac
  sig=$(printf '%s' "$sig" | tr -cd '0-9a-f')
  if [ "${#sig}" -ne 64 ]; then
    sig=$(printf '%s' "${ts}.$1" | openssl dgst -sha256 -mac HMAC -macopt "key:${KEY}" 2>/dev/null | awk 'NF{line=$NF} END{print line}')
    sig=$(printf '%s' "$sig" | tr -d '[:space:]' | tr 'A-F' 'a-f' | tr -cd '0-9a-f')
  fi
  code=$(curl -sS -m 8 -L "${CURL_EXTRA[@]}" -o "$tmp" -w '%{http_code}' -X POST \
    -H "X-API-Key: $KEY" -H "X-MRK-Ts: $ts" -H "X-MRK-Sign: $sig" -H "Content-Type: application/json" \
    -d "$1" "${URL}?ts=${ts}&sig=${sig}" 2>"$tmp.err") || code=000
  body=$(head -c 180 "$tmp" 2>/dev/null | tr '\n' ' ')
  rm -f "$tmp" "$tmp.err"
  if [ "$code" = "200" ]; then
    note "ok $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    printf '%s' "$body"
    return 0
  fi
  note "fail http ${code} ${body}"
  echo "send failed: http ${code} ${body}"
  return 1
}

cpu_pair() { awk 'NR==1{printf "%.0f %.0f\n",$2+$3+$4+$5+$6+$7+$8+$9,$5; exit}' /proc/stat; }
names() { awk '$1 ~ /^[A-Za-z0-9_.:@+-]+\.service$/ {print $1}'; }
enabled_failed() {
  while read -r u; do
    [ -n "$u" ] || continue
    st=$(systemctl is-enabled "$u" 2>/dev/null || true)
    case "$st" in
      disabled|masked|masked-runtime) ;;
      *) printf '%s\n' "$u" ;;
    esac
  done
}
CURL_EXTRA=()
curl --help all 2>/dev/null | grep -q -- '--post301' && CURL_EXTRA=(--post301 --post302 --post303)
SVC='[]'
FAIL='[]'
svc_at=0
read -r t1 i1 < <(cpu_pair)
while true; do
  sleep "$INTERVAL"
  read -r L1 L5 L15 _ < /proc/loadavg || true
  L1=$(num "${L1:-0}"); L5=$(num "${L5:-0}"); L15=$(num "${L15:-0}")
  read -r MT MU ST SU <<< "$(awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}/MemFree/{mf=$2}/SwapTotal/{st=$2}/SwapFree/{sf=$2}END{if(a==0)a=mf;print t+0,t-a+0,st+0,st-sf+0}' /proc/meminfo 2>/dev/null)"
  MT=$(num "${MT:-0}"); MU=$(num "${MU:-0}"); ST=$(num "${ST:-0}"); SU=$(num "${SU:-0}")
  read -r DT DU <<< "$(df -P -B1 / 2>/dev/null | awk 'NR==2{print $2,$3}')"
  DT=$(num "${DT:-0}"); DU=$(num "${DU:-0}")
  UP=$(num "$(cut -d. -f1 /proc/uptime 2>/dev/null)")
  CORES=$(num "$(nproc 2>/dev/null || echo 1)")
  read -r t2 i2 < <(cpu_pair)
  CPU=$(num "$(awk -v t1="$t1" -v i1="$i1" -v t2="$t2" -v i2="$i2" 'BEGIN{dt=t2-t1; di=i2-i1; printf "%.1f",(dt>0)?100*(dt-di)/dt:0}')")
  t1=$t2
  i1=$i2
  OS=$(. /etc/os-release 2>/dev/null; printf '%s' "${PRETTY_NAME:-$(uname -s)}" | tr -cd 'A-Za-z0-9 ._()/-' | cut -c1-120)
  JSON="{\"live\":1,\"cpu\":$CPU,\"load1\":$L1,\"load5\":$L5,\"load15\":$L15,\"cores\":$CORES,\"mem_total\":$MT,\"mem_used\":$MU,\"swap_total\":$ST,\"swap_used\":$SU,\"disk_total\":$DT,\"disk_used\":$DU,\"uptime\":$UP,\"os\":\"$OS\",\"services\":$SVC,\"failed\":$FAIL}"
  post "$JSON" >/dev/null || true
  now=$(date +%s)
  if [ $((now - svc_at)) -ge 30 ]; then
    SVC=$(systemctl --no-pager list-units --type=service --state=running --no-legend --plain 2>/dev/null | names | arr)
    FAIL=$(systemctl --no-pager list-units --type=service --state=failed --no-legend --plain 2>/dev/null | names | enabled_failed | arr)
    [ -n "$SVC" ] || SVC='[]'
    [ -n "$FAIL" ] || FAIL='[]'
    svc_at=$now
    read -r t1 i1 < <(cpu_pair)
  fi
done
