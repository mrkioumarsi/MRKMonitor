#!/usr/bin/env bash
# MRKMONITOR_AGENT
export LC_ALL=C
. /etc/mrkmonitor.conf
BASE="${BASE%/}"
URL="$BASE/api/ingest.php"
INTERVAL=2
AGENT_VER=1.1.62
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
  dest=${3:-$URL}
  ts=$(date +%s)
  sig=$(sign "${ts}.$1")
  code=$(curl -sS -m 4 --connect-timeout 2 -L "${CURL_EXTRA[@]}" -o "$out" -w '%{http_code}' -X POST \
    -H "X-API-Key: $KEY" -H "X-MRK-Ts: $ts" -H "X-MRK-Sign: $sig" -H "Content-Type: application/json" \
    -d "$1" "${dest}?ts=${ts}&sig=${sig}" 2>"$out.err") || code=000
  if [ "$code" = "200" ]; then
    note "ok $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    return 0
  fi
  note "fail http ${code}"
  return 1
}
self_update() {
  local stamp=/var/lib/mrkmonitor/updating now age
  now=$(date +%s)
  if [ -f "$stamp" ]; then
    age=$(stat -c %Y "$stamp" 2>/dev/null || echo 0)
    [ $((now - age)) -lt 600 ] && return 0
  fi
  printf '%s\n' "$now" > "$stamp"
  systemctl reset-failed mrkmonitor-selfupdate >/dev/null 2>&1 || true
  systemd-run --unit=mrkmonitor-selfupdate --description="MRKMonitor update" /usr/local/bin/mrkmonitor --update >/var/lib/mrkmonitor/update.log 2>&1 || return 0
  exit 0
}
LOG_BODY=""
LOG_DONE=0
TERM_PID=""
TERM_N=0
TERM_IID=0
TERM_LOOP=""
start_term() {
  if [ -n "$TERM_LOOP" ] && kill -0 "$TERM_LOOP" 2>/dev/null; then
    return 0
  fi
  term_live &
  TERM_LOOP=$!
}
json_esc() {
  local s=$1
  s=${s//\\/\\\\}
  s=${s//\"/\\\"}
  s=${s//$'\t'/\\t}
  s=${s//$'\r'/}
  printf '%s' "$s"
}
take_log() {
  local raw chunk id op p n f line esc sep count
  [ -f /var/lib/mrkmonitor/body.out ] || return 0
  IFS= read -r -d '' raw < /var/lib/mrkmonitor/body.out || true
  case "$raw" in
    *'"lg":'*) ;;
    *) return 0 ;;
  esac
  chunk=${raw#*\"lg\":}
  id=${chunk#*\"id\":}
  id=${id%%[^0-9]*}
  [ -n "$id" ] || return 0
  [ "$id" = "$LOG_DONE" ] && return 0
  op=${chunk#*\"op\":\"}
  op=${op%%\"*}
  case "$op" in
    list|tail) ;;
    *) return 0 ;;
  esac
  LOG_DONE=$id
  if [ "$op" = "list" ]; then
    sep=""
    count=0
    LOG_BODY="{\"id\":$id,\"op\":\"list\",\"files\":["
    while IFS= read -r f; do
      [ -n "$f" ] || continue
      case "$f" in
        *\"*|*'..'*) continue ;;
      esac
      count=$((count + 1))
      [ "$count" -gt 80 ] && break
      esc=$(json_esc "$f")
      LOG_BODY="$LOG_BODY$sep\"$esc\""
      sep=','
    done < <(find /var/log -maxdepth 2 -type f \( -name '*.log' -o -name 'syslog' -o -name 'messages' -o -name 'secure' \) 2>/dev/null | sort)
    LOG_BODY="$LOG_BODY]}"
    return 0
  fi
  p=${chunk#*\"p\":\"}
  p=${p%%\"*}
  n=${chunk#*\"n\":}
  n=${n%%[^0-9]*}
  case "$n" in
    ''|*[!0-9]*) n=50 ;;
  esac
  [ "$n" -lt 1 ] && n=1
  [ "$n" -gt 500 ] && n=500
  case "$p" in
    /*) ;;
    *) LOG_BODY="{\"id\":$id,\"op\":\"tail\",\"err\":\"Bad path\",\"lines\":[]}"; return 0 ;;
  esac
  case "$p" in
    *..*) LOG_BODY="{\"id\":$id,\"op\":\"tail\",\"err\":\"Bad path\",\"lines\":[]}"; return 0 ;;
  esac
  if [ ! -f "$p" ] || [ ! -r "$p" ]; then
    LOG_BODY="{\"id\":$id,\"op\":\"tail\",\"err\":\"File not found\",\"lines\":[]}"
    return 0
  fi
  sep=""
  LOG_BODY="{\"id\":$id,\"op\":\"tail\",\"lines\":["
  while IFS= read -r line; do
    line=$(printf '%s' "$line" | tr -d '\000-\010\013-\037')
    esc=$(json_esc "$line")
    LOG_BODY="$LOG_BODY$sep\"$esc\""
    sep=','
  done < <(tail -n "$n" -- "$p" 2>/dev/null || true)
  LOG_BODY="$LOG_BODY]}"
}
term_nonce() {
  local n
  n=$(date +%s%N 2>/dev/null || date +%s)
  case "$n" in
    *[!0-9]*) n=$(date +%s)000000000 ;;
  esac
  if [ "$n" -le "$TERM_N" ]; then n=$((TERM_N + 1)); fi
  TERM_N=$n
}
term_stop() {
  if [ -n "$TERM_PID" ]; then
    printf 'Q\n' >&7 2>/dev/null || true
    kill "$TERM_PID" 2>/dev/null || true
    sleep 0.1
    kill -9 "$TERM_PID" 2>/dev/null || true
    wait "$TERM_PID" 2>/dev/null || true
  fi
  TERM_PID=""
  exec 7>&- 2>/dev/null || true
  rm -f /var/lib/mrkmonitor/term.ctrl /var/lib/mrkmonitor/term.out
}
term_start() {
  local py=/var/lib/mrkmonitor/mrkterm.py ctrl=/var/lib/mrkmonitor/term.ctrl out=/var/lib/mrkmonitor/term.out
  if [ -n "$TERM_PID" ] && kill -0 "$TERM_PID" 2>/dev/null; then
    return 0
  fi
  command -v python3 >/dev/null 2>&1 || command -v python >/dev/null 2>&1 || return 1
  term_stop
  cat > "$py" <<'PY'
import sys
sys.path[:] = [p for p in sys.path if p not in ("", "/var/lib/mrkmonitor")]
import os, pty, select, struct, fcntl, termios, signal, base64
ctrl_path, out_path = sys.argv[1], sys.argv[2]
auth_path = "/var/lib/mrkmonitor/term.auth"
lines = open(auth_path, "r").read().split("\n")
os.unlink(auth_path)
pid, fd = pty.fork()
if pid == 0:
    os.environ["TERM"] = "xterm-256color"
    try:
        user = lines[0].strip()
        host = lines[2].strip() if len(lines) > 2 else ""
        port = lines[3].strip() if len(lines) > 3 else "22"
        ssh = "/usr/bin/ssh" if os.path.exists("/usr/bin/ssh") else "/bin/ssh"
        pw = ""
        if len(lines) > 1 and lines[1].strip():
            pw = base64.b64decode(lines[1].strip()).decode("utf-8", "replace")
        key_path = "/var/lib/mrkmonitor/sshkey"
        has_key = False
        if len(lines) > 4 and lines[4].strip():
            raw = base64.b64decode(lines[4].strip())
            raw = raw.replace(b"\r\n", b"\n")
            if not raw.endswith(b"\n"):
                raw += b"\n"
            with open(key_path, "wb") as fh:
                fh.write(raw)
            os.chmod(key_path, 0o600)
            has_key = True
        os.environ["TERM"] = "xterm-256color"
        cmd = [
            ssh, "-tt",
            "-o", "StrictHostKeyChecking=accept-new",
            "-o", "UserKnownHostsFile=/var/lib/mrkmonitor/known_hosts",
            "-o", "IdentitiesOnly=yes",
            "-o", "NumberOfPasswordPrompts=1",
            "-o", "ConnectTimeout=12",
            "-p", port,
        ]
        if has_key:
            cmd += ["-o", "IdentityFile=" + key_path, "-o", "PubkeyAuthentication=yes"]
        else:
            cmd += ["-o", "PubkeyAuthentication=no", "-o", "IdentityFile=/dev/null"]
        if pw:
            ask = "/var/lib/mrkmonitor/sshask.sh"
            with open(ask, "w") as fh:
                fh.write("#!/bin/sh\nprintf '%s\\n' \"$MRK_SSH_PW\"\n")
            os.chmod(ask, 0o700)
            os.environ["MRK_SSH_PW"] = pw
            os.environ["SSH_ASKPASS"] = ask
            os.environ["SSH_ASKPASS_REQUIRE"] = "force"
            os.environ["DISPLAY"] = "mrk:0"
            cmd += ["-o", "PreferredAuthentications=" + ("publickey,password,keyboard-interactive" if has_key else "password,keyboard-interactive")]
        else:
            cmd += ["-o", "PreferredAuthentications=publickey"]
        cmd.append(user + "@" + host)
        os.execv(ssh, cmd)
    except SystemExit:
        raise
    except Exception as exc:
        os.write(1, ("Login failed: %s\r\n" % exc).encode())
        os._exit(1)
out = open(out_path, "ab", buffering=0)
ctrl = open(ctrl_path, "r", buffering=1)
password = b""
try:
    password = base64.b64decode(lines[1].strip()) + b"\n"
except Exception:
    password = b""
sent_pw = False
def resize(cols, rows):
    cols = max(2, min(300, int(cols)))
    rows = max(2, min(80, int(rows)))
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    try:
        os.kill(pid, signal.SIGWINCH)
    except OSError:
        pass
while True:
    ready, _, _ = select.select([fd, ctrl], [], [], 0.2)
    if fd in ready:
        try:
            data = os.read(fd, 8192)
        except OSError:
            break
        if not data:
            break
        out.write(data)
        if (not sent_pw) and (b"continue connecting" in data.lower() or b"yes/no" in data.lower()):
            os.write(fd, b"yes\n")
    if ctrl in ready:
        line = ctrl.readline()
        if line == "":
            continue
        line = line.rstrip("\n")
        if line == "Q":
            break
        if line.startswith("R "):
            parts = line.split()
            try:
                resize(parts[1], parts[2])
            except Exception:
                pass
        elif line.startswith("I "):
            try:
                os.write(fd, base64.b64decode(line[2:].strip()))
            except Exception:
                pass
try:
    os.kill(pid, signal.SIGHUP)
except OSError:
    pass
PY
  rm -f "$ctrl" "$out" /var/lib/mrkmonitor/pty.py
  mkfifo "$ctrl"
  : > "$out"
  exec 7<>"$ctrl"
  local pybin=python3
  command -v python3 >/dev/null 2>&1 || pybin=python
  "$pybin" -u "$py" "$ctrl" "$out" >/var/lib/mrkmonitor/term.err 2>&1 &
  TERM_PID=$!
  sleep 0.3
  if ! kill -0 "$TERM_PID" 2>/dev/null; then
    cat /var/lib/mrkmonitor/term.err >> "$out" 2>/dev/null || true
    TERM_PID=""
    return 1
  fi
  TERM_MODE=py
  return 0
}
term_start_script() {
  local ctrl=/var/lib/mrkmonitor/term.ctrl out=/var/lib/mrkmonitor/term.out
  command -v script >/dev/null 2>&1 || return 1
  rm -f "$ctrl" "$out"
  mkfifo "$ctrl"
  : > "$out"
  exec 7<>"$ctrl"
  script -q -f -c "exec bash --noprofile --norc -i" "$out" < "$ctrl" >/dev/null 2>/var/lib/mrkmonitor/term.err &
  TERM_PID=$!
  sleep 0.3
  if ! kill -0 "$TERM_PID" 2>/dev/null; then
    cat /var/lib/mrkmonitor/term.err >> "$out" 2>/dev/null || true
    TERM_PID=""
    return 1
  fi
  TERM_MODE=script
  return 0
}
term_live() {
  local raw tout sz off=0 cols=0 rows=0 inb iid body n user pw pwplain
  local url="$BASE/api/term.php"
  while true; do
    term_nonce
    post "{\"event\":\"term\",\"n\":$TERM_N}" /var/lib/mrkmonitor/term.body "$url" || { sleep 0.2; continue; }
    raw=$(tr -d '\n\r ' < /var/lib/mrkmonitor/term.body)
    case "$raw" in
      *'"on":1'*) ;;
      *) return 0 ;;
    esac
    user=${raw#*\"user\":\"}
    pw=${raw#*\"pw\":\"}
    if [ "$user" != "$raw" ] && [ "$pw" != "$raw" ]; then
      user=${user%%\"*}
      pw=${pw%%\"*}
      host=${raw#*\"host\":\"}
      host=${host%%\"*}
      port=${raw#*\"port\":}
      port=${port%%[^0-9]*}
      key=${raw#*\"key\":\"}
      if [ "$key" != "$raw" ]; then key=${key%%\"*}; else key=""; fi
      if [ -n "$user" ] && [ -n "$host" ] && [ -n "$port" ] && { [ -n "$pw" ] || [ -n "$key" ]; }; then
        umask 077
        printf '%s\n' "$user" > /var/lib/mrkmonitor/term.auth
        printf '%s\n' "$pw" >> /var/lib/mrkmonitor/term.auth
        printf '%s\n' "$host" >> /var/lib/mrkmonitor/term.auth
        printf '%s\n' "$port" >> /var/lib/mrkmonitor/term.auth
        printf '%s\n' "$key" >> /var/lib/mrkmonitor/term.auth
        chmod 600 /var/lib/mrkmonitor/term.auth
        unset pw key
        break
      fi
    fi
    sleep 0.1
  done
  if ! term_start; then
    tout=$(base64 /var/lib/mrkmonitor/term.out 2>/dev/null | tr -d '\n')
    term_nonce
    body="{\"event\":\"term\",\"n\":$TERM_N,\"dead\":1"
    if [ -n "$tout" ]; then body="$body,\"tout\":\"$tout\""; fi
    body="$body}"
    post "$body" /var/lib/mrkmonitor/term.body "$url" || true
    return 0
  fi
  while true; do
    if ! kill -0 "$TERM_PID" 2>/dev/null; then
      tout=""
      sz=$(stat -c %s /var/lib/mrkmonitor/term.out 2>/dev/null || echo 0)
      if [ "$sz" -gt "$off" ]; then
        tout=$(tail -c $((sz - off)) /var/lib/mrkmonitor/term.out | base64 | tr -d '\n')
      fi
      term_nonce
      body="{\"event\":\"term\",\"n\":$TERM_N,\"dead\":1"
      if [ -n "$tout" ]; then body="$body,\"tout\":\"$tout\""; fi
      body="$body}"
      post "$body" /var/lib/mrkmonitor/term.body "$url" || true
      term_stop
      return 0
    fi
    tout=""
    sz=$(stat -c %s /var/lib/mrkmonitor/term.out 2>/dev/null || echo 0)
    if [ "$sz" -gt "$off" ]; then
      tout=$(tail -c $((sz - off)) /var/lib/mrkmonitor/term.out | base64 | tr -d '\n')
    fi
    term_nonce
    body="{\"event\":\"term\",\"n\":$TERM_N"
    if [ -n "$tout" ]; then body="$body,\"tout\":\"$tout\""; fi
    if [ "$TERM_IID" -gt 0 ]; then body="$body,\"tack\":$TERM_IID"; fi
    body="$body,\"got\":1}"
    if post "$body" /var/lib/mrkmonitor/term.body "$url"; then
      off=$sz
      raw=$(tr -d '\n\r ' < /var/lib/mrkmonitor/term.body)
      case "$raw" in
        *'"on":1'*) ;;
        *) term_stop; return 0 ;;
      esac
      inb=${raw#*\"in\":\"}
      if [ "$inb" != "$raw" ]; then
        inb=${inb%%\"*}
        if [ -n "$inb" ]; then
          if [ "$TERM_MODE" = "script" ]; then
            printf '%s' "$inb" | base64 -d >&7 2>/dev/null || true
          else
            printf 'I %s\n' "$inb" >&7
          fi
        fi
      fi
      iid=${raw#*\"iid\":}
      iid=${iid%%[^0-9]*}
      case "$iid" in
        ''|*[!0-9]*) ;;
        *) [ "$iid" -gt "$TERM_IID" ] && TERM_IID=$iid ;;
      esac
      n=${raw#*\"cols\":}
      n=${n%%[^0-9]*}
      inb=${raw#*\"rows\":}
      inb=${inb%%[^0-9]*}
      if [ "$TERM_MODE" != "script" ] && [ -n "$n" ] && [ -n "$inb" ] && { [ "$n" != "$cols" ] || [ "$inb" != "$rows" ]; }; then
        cols=$n
        rows=$inb
        printf 'R %s %s\n' "$cols" "$rows" >&7
      fi
    fi
    sleep 0.05
  done
}
apply_reply() {
  local raw
  [ -f /var/lib/mrkmonitor/body.out ] || return 0
  raw=$(tr -d '\n\r ' < /var/lib/mrkmonitor/body.out)
  case "$raw" in
    *'"u":1'*) self_update ;;
  esac
  take_log
  case "$raw" in
    *'"tm":{"on":1'*) start_term ;;
  esac
  case "$raw" in
    *'"m":0'*) quiet_loop ;;
  esac
}
quiet_loop() {
  local raw body
  while true; do
    sleep "$INTERVAL"
    body="{\"event\":\"hold\",\"av\":\"$AGENT_VER\""
    if [ -n "$LOG_BODY" ]; then
      body="$body,\"log\":$LOG_BODY"
    fi
    body="$body}"
    post "$body" >/dev/null || continue
    LOG_BODY=""
    raw=$(tr -d '\n\r ' < /var/lib/mrkmonitor/body.out)
    case "$raw" in
      *'"u":1'*) self_update ;;
    esac
    take_log
    case "$raw" in
      *'"tm":{"on":1'*) start_term; return 0 ;;
    esac
    case "$raw" in
      *'"m":0'*) ;;
      *) return 0 ;;
    esac
  done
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
SVC_NAMES=''
SVC_USE='[]'
svc_at=-999
declare -A SVC_PREV
refresh_svc_meta() {
  SVC_NAMES=$(systemctl --no-pager list-units --type=service --state=running --no-legend --plain 2>/dev/null | names || true)
  SVC=$(printf '%s\n' "$SVC_NAMES" | arr)
  [ -n "$SVC" ] || SVC='[]'
  FAIL=$(systemctl --no-pager list-units --type=service --state=failed --no-legend --plain 2>/dev/null | names | enabled_failed | arr || true)
  [ -n "$FAIL" ] || FAIL='[]'
  SVC_N=$(printf '%s' "$SVC" | awk -F'"' '{print (NF>1)?(NF-1)/2:0}')
  FAIL_N=$(printf '%s' "$FAIL" | awk -F'"' '{print (NF>1)?(NF-1)/2:0}')
}
load_watch() {
  local raw bit
  WATCH_NAMES=""
  [ -f /var/lib/mrkmonitor/body.out ] || return 0
  IFS= read -r -d '' raw < /var/lib/mrkmonitor/body.out || true
  raw=${raw//[$' \t\r\n']/}
  case "$raw" in
    *'"w":['*) ;;
    *) return 0 ;;
  esac
  raw=${raw#*\"w\":[}
  raw=${raw%%]*}
  raw=${raw//\"/}
  IFS=','
  for bit in $raw; do
    case "$bit" in
      *.service) WATCH_NAMES="$WATCH_NAMES$bit"$'\n' ;;
    esac
  done
  unset IFS
}
declare -A SVC_CG
SVC_CG_AT=-999
SVC_CG_KEY=""
refresh_cg() {
  local name args=() n=0 line id="" cg=""
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    n=$((n + 1))
    [ "$n" -gt 40 ] && break
    args+=("$name")
  done <<EOF
$WATCH_NAMES
EOF
  [ ${#args[@]} -gt 0 ] || return 0
  id=""
  cg=""
  flush_cg() {
    [ -n "$id" ] || return 0
    case "$cg" in
      ""|/) SVC_CG[$id]="" ;;
      *) SVC_CG[$id]=$cg ;;
    esac
    id=""
    cg=""
  }
  while IFS= read -r line; do
    case "$line" in
      "") flush_cg ;;
      Id=*.service)
        if [ -n "$id" ] && [ "$id" != "${line#Id=}" ]; then
          flush_cg
        fi
        id=${line#Id=}
        ;;
      ControlGroup=/*) cg=${line#ControlGroup=} ;;
      ControlGroup=*)
        cg=${line#ControlGroup=}
        case "$cg" in
          ""|/) cg="" ;;
          /*) ;;
          *) cg="/$cg" ;;
        esac
        ;;
    esac
  done < <(systemctl show "${args[@]}" -p Id -p ControlGroup --no-pager 2>/dev/null || true)
  flush_cg
}
sample_watch() {
  local name key n=0 cg="" line cpu_ns="" mem_b=""
  local cpu mem prev den p10 cores sep
  SVC_USE='['
  sep=''
  load_watch
  [ -n "$WATCH_NAMES" ] || { SVC_USE='[]'; return; }
  key=${WATCH_NAMES//$'\n'/}
  if [ "$key" != "$SVC_CG_KEY" ] || [ $((SECONDS - SVC_CG_AT)) -ge 30 ]; then
    refresh_cg
    SVC_CG_KEY=$key
    SVC_CG_AT=$SECONDS
  fi
  cores=$CORES
  [ "$cores" -ge 1 ] 2>/dev/null || cores=1
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    n=$((n + 1))
    [ "$n" -gt 40 ] && break
    cpu=-1
    mem=-1
    cpu_ns=""
    mem_b=""
    cg=${SVC_CG[$name]:-}
    if [ -n "$cg" ] && [ -r "/sys/fs/cgroup$cg/cpu.stat" ]; then
      while IFS= read -r line; do
        case "$line" in
          usage_usec\ *) cpu_ns=${line#usage_usec }; break ;;
        esac
      done < "/sys/fs/cgroup$cg/cpu.stat"
      case "$cpu_ns" in ''|*[!0-9]*) cpu_ns="" ;; *) cpu_ns=$((cpu_ns * 1000)) ;; esac
    fi
    if [ -n "$cg" ] && [ -r "/sys/fs/cgroup$cg/memory.current" ]; then
      IFS= read -r mem_b < "/sys/fs/cgroup$cg/memory.current" || mem_b=""
    fi
    case "$cpu_ns" in
      ''|*[!0-9]*) ;;
      *)
        prev=${SVC_PREV[$name]:-0}
        if [ "$prev" -gt 0 ] && [ "$cpu_ns" -ge "$prev" ]; then
          den=$((1000000 * INTERVAL * cores))
          [ "$den" -ge 1 ] || den=1
          p10=$(((cpu_ns - prev) / den))
          [ "$p10" -gt 1000 ] && p10=1000
          [ "$p10" -lt 0 ] && p10=0
          cpu="$((p10 / 10)).$((p10 % 10))"
        fi
        SVC_PREV[$name]=$cpu_ns
        ;;
    esac
    case "$mem_b" in
      ''|*[!0-9]*) ;;
      *)
        if [ "${MT:-0}" -gt 0 ]; then
          den=$((MT * 1024))
          [ "$den" -ge 1 ] || den=1
          p10=$((mem_b * 1000 / den))
          [ "$p10" -gt 1000 ] && p10=1000
          [ "$p10" -lt 0 ] && p10=0
          mem="$((p10 / 10)).$((p10 % 10))"
        fi
        ;;
    esac
    SVC_USE="$SVC_USE$sep{\"n\":\"$name\",\"c\":$cpu,\"m\":$mem}"
    sep=','
  done <<EOF
$WATCH_NAMES
EOF
  SVC_USE="$SVC_USE]"
}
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
declare -A PREV_RX PREV_TX NIC_MBPS NIC_KIND NIC_UP
NIC_IDS=()
NIC_SCAN=-999
scan_nics() {
  local def b d seen speed oper car up kind
  NIC_IDS=()
  def=$(ip -o route show default 2>/dev/null | awk 'NR==1 { for (i = 1; i <= NF; i++) if ($i == "dev") { print $(i + 1); exit } }' || true)
  def=$(printf '%s' "$def" | tr -cd 'A-Za-z0-9_.:-' | cut -c1-40)
  seen=' '
  if [ -n "$def" ] && [ "$def" != "lo" ] && [ -d "/sys/class/net/$def" ]; then
    NIC_IDS+=("$def")
    seen=" $def "
  fi
  for d in /sys/class/net/*; do
    [ -e "$d" ] || continue
    b=${d##*/}
    [ "$b" = "lo" ] && continue
    case "$b" in veth*) continue ;; esac
    case "$seen" in *" $b "*) continue ;; esac
    NIC_IDS+=("$b")
    seen="$seen$b "
    [ ${#NIC_IDS[@]} -ge 8 ] && break
  done
  for b in "${NIC_IDS[@]}"; do
    IFS= read -r speed < "/sys/class/net/$b/speed" || speed=0
    case "$speed" in ''|*[!0-9-]*) speed=0 ;; esac
    if ! [ "$speed" -ge 1 ] 2>/dev/null; then speed=0; fi
    IFS= read -r oper < "/sys/class/net/$b/operstate" || oper=down
    IFS= read -r car < "/sys/class/net/$b/carrier" || car=0
    up=0
    [ "$oper" = "up" ] || [ "$car" = "1" ] && up=1
    kind=Ethernet
    if [ -d "/sys/class/net/$b/wireless" ] || [ -e "/sys/class/net/$b/phy80211" ]; then
      kind=Wi-Fi
    fi
    NIC_MBPS[$b]=$speed
    NIC_KIND[$b]=$kind
    NIC_UP[$b]=$up
  done
  NIC_SCAN=$SECONDS
}
read -r _ T1 I1 _ < <(sample 0 0)
while true; do
  sleep "$INTERVAL"
  read -r CPU T1 I1 L1 L5 L15 MT MU ST SU UP < <(sample "$T1" "$I1")
  CPU=$(num "$CPU"); L1=$(num "$L1"); L5=$(num "$L5"); L15=$(num "$L15")
  MT=$(num "$MT"); MU=$(num "$MU"); ST=$(num "$ST"); SU=$(num "$SU"); UP=$(num "$UP")
  if [ "$DISK_N" -le 0 ]; then
    read -r DT DU < <(df -P -B1 / 2>/dev/null | awk 'NR==2{print $2,$3}')
    DT=$(num "${DT:-0}"); DU=$(num "${DU:-0}")
    DISK_N=15
  else
    DISK_N=$((DISK_N - 1))
  fi
  NICS_JSON='['
  NSEP=''
  NCOUNT=0
  NET_RX=0
  NET_TX=0
  NET_MBPS=0
  NET_NAME=none
  NET_KIND=Ethernet
  NET_UP=0
  if [ $((SECONDS - NIC_SCAN)) -ge 30 ]; then
    scan_nics
  fi
  for nic in "${NIC_IDS[@]}"; do
    [ -n "$nic" ] || continue
    NCOUNT=$((NCOUNT + 1))
    [ "$NCOUNT" -gt 8 ] && break
    IFS= read -r NRX < "/sys/class/net/$nic/statistics/rx_bytes" || NRX=0
    IFS= read -r NTX < "/sys/class/net/$nic/statistics/tx_bytes" || NTX=0
    NRX=$(num "$NRX"); NTX=$(num "$NTX")
    NET_MBPS_ONE=${NIC_MBPS[$nic]:-0}
    NET_KIND_ONE=${NIC_KIND[$nic]:-Ethernet}
    NET_UP_ONE=${NIC_UP[$nic]:-0}
    case "$NET_KIND_ONE" in Ethernet|Wi-Fi) ;; *) NET_KIND_ONE=Ethernet ;; esac
    [ "$NET_UP_ONE" = "1" ] || NET_UP_ONE=0
    if [ -z "${PREV_RX[$nic]+x}" ]; then
      PREV_RX[$nic]=$NRX
      PREV_TX[$nic]=$NTX
      dr=0
      dx=0
    else
      PRX=${PREV_RX[$nic]}
      PTX=${PREV_TX[$nic]}
      dr=$((NRX - PRX)); dx=$((NTX - PTX))
      [ "$dr" -lt 0 ] && dr=0
      [ "$dx" -lt 0 ] && dx=0
      PREV_RX[$nic]=$NRX
      PREV_TX[$nic]=$NTX
    fi
    RR=$((dr / INTERVAL))
    TT=$((dx / INTERVAL))
    if [ "$NCOUNT" -eq 1 ]; then
      NET_RX=$RR
      NET_TX=$TT
      NET_MBPS=$NET_MBPS_ONE
      NET_NAME=$nic
      NET_KIND=$NET_KIND_ONE
      NET_UP=$NET_UP_ONE
    fi
    NICS_JSON="$NICS_JSON$NSEP{\"name\":\"$nic\",\"kind\":\"$NET_KIND_ONE\",\"rx\":$RR,\"tx\":$TT,\"mbps\":$NET_MBPS_ONE,\"up\":$NET_UP_ONE}"
    NSEP=','
  done
  NICS_JSON="$NICS_JSON]"
  send_svc=0
  if [ $((SECONDS - svc_at)) -ge 60 ]; then
    refresh_svc_meta
    svc_at=$SECONDS
    send_svc=1
    read -r _ T1 I1 _ < <(sample 0 0)
  fi
  sample_watch
  JSON="{\"live\":1,\"av\":\"$AGENT_VER\",\"cpu\":$CPU,\"load1\":$L1,\"load5\":$L5,\"load15\":$L15,\"cores\":$CORES,\"mem_total\":$MT,\"mem_used\":$MU,\"swap_total\":$ST,\"swap_used\":$SU,\"disk_total\":$DT,\"disk_used\":$DU,\"uptime\":$UP,\"svc_running\":$SVC_N,\"svc_failed\":$FAIL_N,\"net_rx\":$NET_RX,\"net_tx\":$NET_TX,\"net_mbps\":$NET_MBPS,\"net_name\":\"$NET_NAME\",\"net_kind\":\"$NET_KIND\",\"net_up\":$NET_UP,\"nics\":$NICS_JSON,\"svc\":$SVC_USE"
  if [ "$send_svc" -eq 1 ]; then
    JSON="$JSON,\"os\":\"$OS\",\"family\":\"$OS_FAMILY\",\"services\":$SVC,\"failed\":$FAIL"
  fi
  if [ -n "$LOG_BODY" ]; then
    JSON="$JSON,\"log\":$LOG_BODY"
  fi
  JSON="$JSON}"
  if post "$JSON" >/dev/null; then
    LOG_BODY=""
    apply_reply
  fi
done
