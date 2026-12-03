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
sign() {
  local raw="$1" sig
  sig=$(printf '%s' "$raw" | openssl dgst -sha256 -hmac "$KEY" -r 2>/dev/null || true)
  sig=${sig%% *}
  sig=$(printf '%s' "$sig" | tr -d '[:space:]' | tr 'A-F' 'a-f' | tr -cd '0-9a-f')
  if [ "${#sig}" -ne 64 ]; then
    sig=$(printf '%s' "$raw" | openssl dgst -sha256 -mac HMAC -macopt "key:${KEY}" 2>/dev/null || true)
    sig=${sig##* }
    sig=$(printf '%s' "$sig" | tr -d '[:space:]' | tr 'A-F' 'a-f' | tr -cd '0-9a-f')
  fi
  printf '%s' "$sig"
}
post() {
  local out code ts sig
  out=${2:-/var/lib/mrkmonitor/body.out}
  ts=$(date +%s)
  sig=$(sign "${ts}.$1")
  code=$(curl -sS -m 4 --connect-timeout 2 -L "${CURL_EXTRA[@]}" -o "$out" -w '%{http_code}' -X POST \
    -H "X-API-Key: $KEY" -H "X-MRK-Ts: $ts" -H "X-MRK-Sign: $sig" -H "Content-Type: application/json" \
    -d "$1" "${URL}?ts=${ts}&sig=${sig}" 2>"$out.err") || code=000
  if [ "$code" = "200" ]; then
    note "ok $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    return 0
  fi
  note "fail http ${code}"
  return 1
}

sample() {
  awk -v t1="$1" -v i1="$2" '
    /^cpu / && tot == "" { tot = $2+$3+$4+$5+$6+$7+$8+$9; idle = $5 }
    /^MemTotal:/ { mt = $2 }
    /^MemAvailable:/ { ma = $2 }
    /^MemFree:/ { mf = $2 }
    /^SwapTotal:/ { st = $2 }
    /^SwapFree:/ { sf = $2 }
    FILENAME ~ /loadavg$/ { l1 = $1; l5 = $2; l15 = $3 }
    FILENAME ~ /uptime$/ { split($1, u, "."); up = u[1] }
    END {
      if (tot == "") tot = 0
      if (ma + 0 == 0) ma = mf + 0
      mu = mt - ma; if (mu < 0) mu = 0
      su = st - sf; if (su < 0) su = 0
      dt = tot - t1; di = idle - i1
      cpu = (dt > 0) ? 100 * (dt - di) / dt : 0
      if (cpu < 0) cpu = 0
      if (cpu > 100) cpu = 100
      printf "%.1f %.0f %.0f %.2f %.2f %.2f %.0f %.0f %.0f %.0f %.0f\n", cpu, tot, idle, l1+0, l5+0, l15+0, mt+0, mu+0, st+0, su+0, up+0
    }
  ' /proc/stat /proc/meminfo /proc/loadavg /proc/uptime
}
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
if [ "${1:-}" = "--poweroff" ] || [ "${1:-}" = "--stop" ]; then
  CURL_EXTRA=()
  if [ "${1:-}" = "--stop" ]; then
    post '{"event":"stop"}' /var/lib/mrkmonitor/stop.out || true
  else
    post '{"event":"poweroff"}' /var/lib/mrkmonitor/off.out || true
  fi
  exit 0
fi
CURL_EXTRA=()
curl --help all 2>/dev/null | grep -q -- '--post301' && CURL_EXTRA=(--post301 --post302 --post303)
SVC_N=0
FAIL_N=0
SVC='[]'
FAIL='[]'
svc_at=-999
DISK_N=0
DT=0
DU=0
CORES=$(num "$(nproc 2>/dev/null || echo 1)")
OS=$(. /etc/os-release 2>/dev/null; printf '%s' "${PRETTY_NAME:-$(uname -s)}" | tr -cd 'A-Za-z0-9 ._()/-' | cut -c1-120)
OS_FAMILY=$(
  . /etc/os-release 2>/dev/null || true
  name=$(printf '%s' "${NAME:-} ${PRETTY_NAME:-}" | tr 'A-Z' 'a-z')
  id=$(printf '%s' "${ID:-}" | tr 'A-Z' 'a-z')
  case "$name" in
    *raspberry*) printf '%s' 'Raspberry Pi OS'; exit 0 ;;
  esac
  case "$id" in
    ubuntu) printf '%s' Ubuntu ;;
    debian) printf '%s' Debian ;;
    linuxmint) printf '%s' 'Linux Mint' ;;
    pop) printf '%s' 'Pop!_OS' ;;
    raspbian) printf '%s' 'Raspberry Pi OS' ;;
    rhel) printf '%s' RHEL ;;
    centos) printf '%s' CentOS ;;
    rocky) printf '%s' 'Rocky Linux' ;;
    almalinux) printf '%s' AlmaLinux ;;
    fedora) printf '%s' Fedora ;;
    ol) printf '%s' 'Oracle Linux' ;;
    amzn) printf '%s' 'Amazon Linux' ;;
    opensuse|opensuse-leap|opensuse-tumbleweed) printf '%s' openSUSE ;;
    sles) printf '%s' SLES ;;
    alpine) printf '%s' Alpine ;;
    arch) printf '%s' 'Arch Linux' ;;
    manjaro) printf '%s' Manjaro ;;
    kali) printf '%s' 'Kali Linux' ;;
    *)
      like=$(printf '%s' "${ID_LIKE:-}" | tr 'A-Z' 'a-z')
      case "$like" in
        *ubuntu*) printf '%s' Ubuntu ;;
        *debian*) printf '%s' Debian ;;
        *rhel*|*fedora*) printf '%s' RHEL ;;
        *suse*) printf '%s' openSUSE ;;
        *arch*) printf '%s' 'Arch Linux' ;;
        *) printf '%s' 'Other Linux' ;;
      esac
      ;;
  esac
)
net_now() {
  local iface rx tx speed kind b d
  iface=$(ip -o route show default 2>/dev/null | awk 'NR==1 { for (i = 1; i <= NF; i++) if ($i == "dev") { print $(i + 1); exit } }' || true)
  iface=$(printf '%s' "$iface" | tr -cd 'A-Za-z0-9_.:-')
  if [ -z "$iface" ] || [ ! -d "/sys/class/net/$iface" ]; then
    iface=
    for d in /sys/class/net/*; do
      [ -e "$d" ] || continue
      b=${d##*/}
      [ "$b" = "lo" ] && continue
      iface=$b
      break
    done
  fi
  iface=$(printf '%s' "$iface" | tr -cd 'A-Za-z0-9_.:-' | cut -c1-40)
  if [ -z "$iface" ]; then
    printf '0 0 0 none Ethernet\n'
    return
  fi
  rx=$(cat "/sys/class/net/$iface/statistics/rx_bytes" 2>/dev/null || printf '0')
  tx=$(cat "/sys/class/net/$iface/statistics/tx_bytes" 2>/dev/null || printf '0')
  speed=$(cat "/sys/class/net/$iface/speed" 2>/dev/null || printf '0')
  case "$speed" in
    ''|*[!0-9]*) speed=0 ;;
  esac
  kind=Ethernet
  if [ -d "/sys/class/net/$iface/wireless" ] || [ -e "/sys/class/net/$iface/phy80211" ]; then
    kind=Wi-Fi
  fi
  printf '%s %s %s %s %s\n' "$rx" "$tx" "$speed" "$iface" "$kind"
}
read -r _ T1 I1 _ < <(sample 0 0)
read -r PREV_RX PREV_TX _ _ _ < <(net_now)
PREV_RX=$(num "$PREV_RX")
PREV_TX=$(num "$PREV_TX")
while true; do
  sleep "$INTERVAL"
  read -r CPU T1 I1 L1 L5 L15 MT MU ST SU UP < <(sample "$T1" "$I1")
  CPU=$(num "$CPU"); L1=$(num "$L1"); L5=$(num "$L5"); L15=$(num "$L15")
  MT=$(num "$MT"); MU=$(num "$MU"); ST=$(num "$ST"); SU=$(num "$SU"); UP=$(num "$UP")
  if [ "$DISK_N" -le 0 ]; then
    read -r DT DU < <(df -P -B1 / 2>/dev/null | awk 'NR==2{print $2,$3}')
    DT=$(num "${DT:-0}"); DU=$(num "${DU:-0}")
    DISK_N=3
  else
    DISK_N=$((DISK_N - 1))
  fi
  read -r NRX NTX NET_MBPS NET_NAME NET_KIND < <(net_now)
  NRX=$(num "$NRX"); NTX=$(num "$NTX"); NET_MBPS=$(num "$NET_MBPS")
  NET_MBPS=${NET_MBPS%.*}
  case "$NET_MBPS" in ''|*[!0-9]*) NET_MBPS=0 ;; esac
  dr=$((NRX - PREV_RX)); dx=$((NTX - PREV_TX))
  [ "$dr" -lt 0 ] && dr=0
  [ "$dx" -lt 0 ] && dx=0
  NET_RX=$((dr / INTERVAL))
  NET_TX=$((dx / INTERVAL))
  PREV_RX=$NRX
  PREV_TX=$NTX
  NET_NAME=$(printf '%s' "$NET_NAME" | tr -cd 'A-Za-z0-9_.:-' | cut -c1-40)
  [ -n "$NET_NAME" ] || NET_NAME=none
  case "$NET_KIND" in
    Ethernet|Wi-Fi) ;;
    *) NET_KIND=Ethernet ;;
  esac
  JSON="{\"live\":1,\"cpu\":$CPU,\"load1\":$L1,\"load5\":$L5,\"load15\":$L15,\"cores\":$CORES,\"mem_total\":$MT,\"mem_used\":$MU,\"swap_total\":$ST,\"swap_used\":$SU,\"disk_total\":$DT,\"disk_used\":$DU,\"uptime\":$UP,\"os\":\"$OS\",\"family\":\"$OS_FAMILY\",\"svc_running\":$SVC_N,\"svc_failed\":$FAIL_N,\"net_rx\":$NET_RX,\"net_tx\":$NET_TX,\"net_mbps\":$NET_MBPS,\"net_name\":\"$NET_NAME\",\"net_kind\":\"$NET_KIND\""
  if [ "$svc_at" -ge 0 ] && [ $((SECONDS - svc_at)) -ge 60 ]; then
    JSON="$JSON,\"services\":$SVC,\"failed\":$FAIL"
  fi
  JSON="$JSON}"
  post "$JSON" >/dev/null || true
  if [ $((SECONDS - svc_at)) -ge 60 ]; then
    SVC=$(systemctl --no-pager list-units --type=service --state=running --no-legend --plain 2>/dev/null | names | arr)
    FAIL=$(systemctl --no-pager list-units --type=service --state=failed --no-legend --plain 2>/dev/null | names | enabled_failed | arr)
    [ -n "$SVC" ] || SVC='[]'
    [ -n "$FAIL" ] || FAIL='[]'
    SVC_N=$(printf '%s' "$SVC" | awk -F'"' '{print (NF>1)?(NF-1)/2:0}')
    FAIL_N=$(printf '%s' "$FAIL" | awk -F'"' '{print (NF>1)?(NF-1)/2:0}')
    svc_at=$SECONDS
    read -r _ T1 I1 _ < <(sample 0 0)
  fi
done
