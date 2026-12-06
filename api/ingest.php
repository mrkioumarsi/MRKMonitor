<?php
declare(strict_types=1);

const UP = '../';
require __DIR__ . '/../inc/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');

function out(array $d, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function agent_bundle_version(): string
{
    static $v = null;
    if ($v !== null) {
        return $v;
    }
    $src = (string) @file_get_contents(__DIR__ . '/../agent/agent.sh');
    if (preg_match('/^AGENT_VER=([0-9]+\.[0-9]+\.[0-9]+)\s*$/m', $src, $m)) {
        $v = $m[1];
        return $v;
    }
    $v = trim((string) @file_get_contents(__DIR__ . '/../VERSION'));
    return $v;
}

function watch_names(array $sv): array
{
    $watchOut = [];
    $rawWatch = $sv['svc_watch'] ?? null;
    if (is_string($rawWatch) && $rawWatch !== '') {
        $decodedWatch = json_decode($rawWatch, true);
        if (is_array($decodedWatch)) {
            foreach ($decodedWatch as $watchName) {
                $watchName = (string) $watchName;
                if (preg_match('/^[A-Za-z0-9_.:@+-]+\.service$/', $watchName)) {
                    $watchOut[] = $watchName;
                }
                if (count($watchOut) >= 40) {
                    break;
                }
            }
        }
    }
    return $watchOut;
}

function agent_reply(array $sv, array $d, int $mon): void
{
    $want = agent_bundle_version();
    $have = (string) ($d['av'] ?? '');
    if (!preg_match('/^[0-9]+\.[0-9]+\.[0-9]+$/', $have)) {
        $have = '0';
    }
    $reply = ['ok' => 1, 'interval' => 2, 'w' => watch_names($sv), 'm' => $mon ? 1 : 0];
    if ($want !== '' && version_compare($have, $want, '<')) {
        $reply['u'] = 1;
    }
    $state = json_decode((string) ($sv['log_state'] ?? ''), true);
    $job = is_array($state) ? ($state['job'] ?? null) : null;
    if (is_array($job) && !empty($job['id']) && (($job['op'] ?? '') === 'list' || ($job['op'] ?? '') === 'tail')) {
        $lg = ['id' => (int) $job['id'], 'op' => (string) $job['op']];
        if ($lg['op'] === 'tail') {
            $lg['p'] = (string) ($job['path'] ?? '');
            $lg['n'] = (int) ($job['n'] ?? 50);
        }
        $reply['lg'] = $lg;
    }
    $termState = json_decode((string) ($sv['term_state'] ?? ''), true);
    $termJob = is_array($termState) ? ($termState['job'] ?? null) : null;
    if (is_array($termJob) && !empty($termJob['id']) && ($termJob['cmd'] ?? '') !== '') {
        $reply['tm'] = ['id' => (int) $termJob['id'], 'b' => base64_encode((string) $termJob['cmd'])];
    }
    out($reply);
}

function accept_log(array $sv, array $d): array
{
    if (!isset($d['log']) || !is_array($d['log'])) {
        return $sv;
    }
    $state = json_decode((string) ($sv['log_state'] ?? ''), true);
    if (!is_array($state)) {
        $state = [];
    }
    $job = $state['job'] ?? null;
    $lid = (int) ($d['log']['id'] ?? 0);
    if (!is_array($job) || $lid < 1 || $lid !== (int) ($job['id'] ?? 0)) {
        return $sv;
    }
    $op = (string) ($job['op'] ?? '');
    $done = ['id' => $lid, 'op' => $op];
    if ($op === 'list') {
        $files = [];
        foreach ((array) ($d['log']['files'] ?? []) as $p) {
            $p = (string) $p;
            if (log_path_ok($p)) {
                $files[] = $p;
            }
            if (count($files) >= 80) {
                break;
            }
        }
        $done['files'] = $files;
    } elseif ($op === 'tail') {
        $n = (int) ($job['n'] ?? 50);
        if ($n < 1) {
            $n = 1;
        }
        if ($n > 500) {
            $n = 500;
        }
        $lines = [];
        foreach ((array) ($d['log']['lines'] ?? []) as $line) {
            $lines[] = substr(str_replace(["\r", "\n"], '', (string) $line), 0, 500);
            if (count($lines) >= $n) {
                break;
            }
        }
        $done['path'] = (string) ($job['path'] ?? '');
        $done['n'] = $n;
        $done['lines'] = $lines;
        $err = substr(trim((string) ($d['log']['err'] ?? '')), 0, 160);
        if ($err !== '') {
            $done['err'] = $err;
        }
    } else {
        return $sv;
    }
    $state['done'] = $done;
    unset($state['job']);
    $json = json_encode($state, JSON_UNESCAPED_UNICODE);
    db()->prepare('UPDATE servers SET log_state = ? WHERE id = ?')->execute([$json, (int) $sv['id']]);
    $sv['log_state'] = $json;
    return $sv;
}

function accept_term(array $sv, array $d): array
{
    if (!isset($d['term']) || !is_array($d['term'])) {
        return $sv;
    }
    $state = json_decode((string) ($sv['term_state'] ?? ''), true);
    if (!is_array($state)) {
        $state = [];
    }
    $job = $state['job'] ?? null;
    $lid = (int) ($d['term']['id'] ?? 0);
    if (!is_array($job) || $lid < 1 || $lid !== (int) ($job['id'] ?? 0)) {
        return $sv;
    }
    $text = base64_decode((string) ($d['term']['b'] ?? ''), true);
    if (!is_string($text)) {
        $text = '';
    }
    $text = str_replace("\0", '', substr($text, 0, 32768));
    $state['done'] = [
        'id' => $lid,
        'cmd' => substr((string) ($job['cmd'] ?? ''), 0, 800),
        'code' => (int) ($d['term']['code'] ?? 0),
        'text' => $text,
    ];
    unset($state['job']);
    $json = json_encode($state, JSON_UNESCAPED_UNICODE);
    db()->prepare('UPDATE servers SET term_state = ? WHERE id = ?')->execute([$json, (int) $sv['id']]);
    $sv['term_state'] = $json;
    return $sv;
}

function save_seen(int $id, array $d, int $now, int $ts, ?string $power): void
{
    $sql = 'UPDATE servers SET last_seen = ?, ingest_ts = ?';
    $args = [$now, $ts];
    if ($power !== null) {
        $sql .= ', power = ?';
        $args[] = $power;
    }
    $av = (string) ($d['av'] ?? '');
    if (preg_match('/^[0-9]+\.[0-9]+\.[0-9]+$/', $av)) {
        $sql .= ', agent_ver = ?';
        $args[] = $av;
    }
    $sql .= ' WHERE id = ?';
    $args[] = $id;
    db()->prepare($sql)->execute($args);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    out(['error' => 'invalid method'], 405);
}

$len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($len > 1048576) {
    out(['error' => 'payload too large'], 413);
}

$raw = file_get_contents('php://input');
$d = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($d)) {
    out(['error' => 'bad json'], 400);
}
$hdr = static function (string $name): string {
    $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    $v = (string) ($_SERVER[$key] ?? $_SERVER['REDIRECT_' . $key] ?? '');
    if ($v === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $val) {
            if (strcasecmp((string) $k, $name) === 0) {
                $v = (string) $val;
                break;
            }
        }
    }
    return trim($v);
};
$key = $hdr('X-API-Key');
if ($key === '') {
    $key = (string) ($d['key'] ?? '');
}
if (!preg_match('/^[a-f0-9]{48}$/', $key)) {
    out(['error' => 'invalid key'], 403);
}

$ts = (int) ($hdr('X-MRK-Ts') ?: ($_GET['ts'] ?? 0));
$sign = strtolower($hdr('X-MRK-Sign') ?: (string) ($_GET['sig'] ?? ''));
$now = time();
if ($ts < 1 || $ts > $now + 86400 || !preg_match('/^[a-f0-9]{64}$/', $sign)) {
    out(['error' => 'bad signature'], 403);
}
if (!hash_equals(hash_hmac('sha256', $ts . '.' . $raw, $key), $sign)) {
    out(['error' => 'bad signature'], 403);
}

$st = db()->prepare('SELECT id, interval_sec, last_seen, ingest_ts, svc_watch, mon, log_state, term_state FROM servers WHERE api_key = ?');
$st->execute([$key]);
$sv = $st->fetch();
if (!$sv) {
    out(['error' => 'invalid key'], 403);
}
$mon = (int) ($sv['mon'] ?? 1) === 0 ? 0 : 1;
try {
    $sv = accept_log($sv, $d);
    $sv = accept_term($sv, $d);
} catch (Throwable $e) {
}
if ($ts <= (int) $sv['ingest_ts']) {
    out(['error' => 'stale report'], 409);
}
$event = (string) ($d['event'] ?? '');
if ($event === 'poweroff' || $event === 'stop') {
    try {
        db()->prepare('UPDATE servers SET power = ?, last_seen = ?, ingest_ts = ? WHERE id = ?')->execute([$event === 'stop' ? 'stop' : 'off', $now, $ts, (int) $sv['id']]);
    } catch (Throwable $e) {
        out(['error' => 'could not store the report'], 500);
    }
    out(['ok' => 1, 'interval' => 2]);
}
if ($event === 'hold') {
    try {
        save_seen((int) $sv['id'], $d, $now, $ts, $mon === 0 ? 'stop' : null);
    } catch (Throwable $e) {
        out(['error' => 'could not store the report'], 500);
    }
    agent_reply($sv, $d, $mon);
}
if ($mon === 0) {
    try {
        save_seen((int) $sv['id'], $d, $now, $ts, 'stop');
    } catch (Throwable $e) {
        out(['error' => 'could not store the report'], 500);
    }
    agent_reply($sv, $d, 0);
}
$gap = 1;
if ((int) $sv['last_seen'] > 0 && ($now - (int) $sv['last_seen']) < $gap) {
    db()->prepare('UPDATE servers SET ingest_ts = ? WHERE id = ?')->execute([$ts, (int) $sv['id']]);
    agent_reply($sv, $d, $mon);
}
$num = static function ($v, float $min, float $max): float {
    if (!is_numeric($v)) {
        return $min;
    }
    $n = (float) $v;
    if (!is_finite($n)) {
        return $min;
    }
    return max($min, min($max, $n));
};
$cpu = $num($d['cpu'] ?? 0, 0, 100);
$load1 = $num($d['load1'] ?? 0, 0, 10000);
$load5 = $num($d['load5'] ?? 0, 0, 10000);
$load15 = $num($d['load15'] ?? 0, 0, 10000);
$cores = (int) $num($d['cores'] ?? 0, 0, 1024);
$memTotal = (int) $num($d['mem_total'] ?? 0, 0, 900000000000);
$memUsed = (int) min($memTotal, $num($d['mem_used'] ?? 0, 0, 900000000000));
$swapTotal = (int) $num($d['swap_total'] ?? 0, 0, 900000000000);
$swapUsed = (int) min($swapTotal, $num($d['swap_used'] ?? 0, 0, 900000000000));
$diskTotal = (int) $num($d['disk_total'] ?? 0, 0, 900000000000000);
$diskUsed = (int) min($diskTotal, $num($d['disk_used'] ?? 0, 0, 900000000000000));
$uptime = (int) $num($d['uptime'] ?? 0, 0, 20 * 365 * 86400);
$netRx = (int) $num($d['net_rx'] ?? 0, 0, 1000000000000);
$netTx = (int) $num($d['net_tx'] ?? 0, 0, 1000000000000);
$netMbps = (int) $num($d['net_mbps'] ?? 0, 0, 1000000);
$netName = substr((string) preg_replace('/[^A-Za-z0-9_.:-]/', '', (string) ($d['net_name'] ?? '')), 0, 40);
$netKind = (string) ($d['net_kind'] ?? '');
if (!in_array($netKind, ['Ethernet', 'Wi-Fi'], true)) {
    $netKind = '';
}
$nics = normalize_nics($d['nics'] ?? []);
if (!$nics && $netName !== '' && $netName !== 'none') {
    $one = [
        'name' => $netName,
        'kind' => $netKind !== '' ? $netKind : 'Ethernet',
        'rx' => $netRx,
        'tx' => $netTx,
        'mbps' => $netMbps,
    ];
    if (array_key_exists('net_up', $d)) {
        $one['up'] = !empty($d['net_up']) ? 1 : 0;
    }
    $nics = normalize_nics([$one]);
}
if ($nics) {
    $netName = $nics[0]['name'];
    $netKind = $nics[0]['kind'];
    $netRx = $nics[0]['rx'];
    $netTx = $nics[0]['tx'];
    $netMbps = $nics[0]['mbps'];
    $netPct = $netMbps > 0 ? min(100, ($netRx + $netTx) * 8 / ($netMbps * 1000000) * 100) : 0;
}
$nicsJson = json_encode($nics, JSON_UNESCAPED_UNICODE);
$memPct = $memTotal > 0 ? ($memUsed / $memTotal * 100) : 0;
$diskPct = $diskTotal > 0 ? ($diskUsed / $diskTotal * 100) : 0;
$swapPct = $swapTotal > 0 ? ($swapUsed / $swapTotal * 100) : 0;
$netPct = $netMbps > 0 ? min(100, ($netRx + $netTx) * 8 / ($netMbps * 1000000) * 100) : 0;
$loadPct = min(100, $load1 / max(1, $cores) * 100);

$unit = static function (string $name): bool {
    return (bool) preg_match('/^[A-Za-z0-9_.:@+-]+\.service$/', $name);
};
$hasSvc = array_key_exists('services', $d) || array_key_exists('failed', $d);
$services = $hasSvc ? array_values(array_filter(array_map('strval', is_array($d['services'] ?? null) ? $d['services'] : []), $unit)) : [];
$failed = $hasSvc ? array_values(array_filter(array_map('strval', is_array($d['failed'] ?? null) ? $d['failed'] : []), $unit)) : [];
$services = array_slice($services, 0, 400);
$failed = array_slice($failed, 0, 100);
$hasUse = array_key_exists('svc', $d);
$use = [];
if ($hasUse && is_array($d['svc'])) {
    foreach ($d['svc'] as $row) {
        if (!is_array($row)) {
            continue;
        }
        $n = (string) ($row['name'] ?? $row['n'] ?? '');
        if (!$unit($n)) {
            continue;
        }
        $cpuV = isset($row['cpu']) ? (float) $row['cpu'] : (isset($row['c']) ? (float) $row['c'] : -1);
        $memV = isset($row['mem']) ? (float) $row['mem'] : (isset($row['m']) ? (float) $row['m'] : -1);
        $use[] = [
            'name' => $n,
            'cpu' => $cpuV < 0 ? -1 : round(max(0, min(100, $cpuV)), 1),
            'mem' => $memV < 0 ? -1 : round(max(0, min(100, $memV)), 1),
        ];
        if (count($use) >= 80) {
            break;
        }
    }
}
$svcN = $hasSvc ? count($services) : (int) $num($d['svc_running'] ?? 0, 0, 400);
$failN = $hasSvc ? count($failed) : (int) $num($d['svc_failed'] ?? 0, 0, 100);
try {
$sid = (int) $sv['id'];
db()->prepare('INSERT INTO metrics (server_id, ts, cpu, load1, load5, load15, cores, mem_total, mem_used, swap_total, swap_used, disk_total, disk_used, uptime, svc_running, svc_failed, services, failed, net_rx, net_tx, net_mbps, net_name, net_kind, nics) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    ->execute([
        $sid, $now, $cpu, $load1, $load5, $load15, $cores,
        $memTotal, $memUsed, $swapTotal, $swapUsed, $diskTotal, $diskUsed,
        $uptime, $svcN, $failN, '[]', '[]',
        $netRx, $netTx, $netMbps, $netName, $netKind, $nicsJson,
    ]);
$bucket = $now - ($now % 300);
$nicSt = db()->prepare('INSERT INTO metric_nic (server_id, ts, name, n, util_sum, bps_sum) VALUES (?,?,?,1,?,?) ON DUPLICATE KEY UPDATE n = n + 1, util_sum = util_sum + VALUES(util_sum), bps_sum = bps_sum + VALUES(bps_sum)');
foreach ($nics as $nic) {
    $bps = $nic['rx'] + $nic['tx'];
    $util = $nic['mbps'] > 0 ? min(100, $bps * 8 / ($nic['mbps'] * 1000000) * 100) : 0;
    $nicSt->execute([$sid, $bucket, $nic['name'], $util, $bps]);
}
db()->prepare('INSERT INTO metric_roll (server_id, ts, n, cpu_sum, mem_sum, disk_sum, swap_sum, net_sum, load_sum) VALUES (?,?,1,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE n = n + 1, cpu_sum = cpu_sum + VALUES(cpu_sum), mem_sum = mem_sum + VALUES(mem_sum), disk_sum = disk_sum + VALUES(disk_sum), swap_sum = swap_sum + VALUES(swap_sum), net_sum = net_sum + VALUES(net_sum), load_sum = load_sum + VALUES(load_sum)')
    ->execute([$sid, $bucket, $cpu, $memPct, $diskPct, $swapPct, $netPct, $loadPct]);
$live = !empty($d['live']) ? ', interval_sec = 2' : '';
$sql = 'UPDATE servers SET last_seen = ?, ingest_ts = ?, power = ?' . $live;
$args = [$now, $ts, 'on'];
$os = substr((string) ($d['os'] ?? ''), 0, 120);
if ($os !== '') {
    $sql .= ', os = ?';
    $args[] = $os;
}
$family = substr(trim((string) ($d['family'] ?? '')), 0, 40);
if ($family !== '' && in_array($family, os_families(), true)) {
    $sql .= ', os_family = ?';
    $args[] = $family;
}
$av = (string) ($d['av'] ?? '');
if (preg_match('/^[0-9]+\.[0-9]+\.[0-9]+$/', $av)) {
    $sql .= ', agent_ver = ?';
    $args[] = $av;
}
if ($hasSvc) {
    $sql .= ', services = ?, failed = ?';
    $args[] = json_encode($services, JSON_UNESCAPED_UNICODE);
    $args[] = json_encode($failed, JSON_UNESCAPED_UNICODE);
}
if ($hasUse) {
    $sql .= ', svc_use = ?';
    $args[] = json_encode($use, JSON_UNESCAPED_UNICODE);
}
$sql .= ' WHERE id = ?';
$args[] = $sid;
db()->prepare($sql)->execute($args);
if (random_int(1, 50) === 1) {
    db()->prepare('DELETE FROM metrics WHERE ts < ?')->execute([$now - 7 * 86400]);
    db()->prepare('DELETE FROM metric_roll WHERE ts < ?')->execute([$now - 186 * 86400]);
    db()->prepare('DELETE FROM metric_nic WHERE ts < ?')->execute([$now - 186 * 86400]);
}
} catch (Throwable $e) {
    out(['error' => 'could not store the report'], 500);
}

agent_reply($sv, $d, $mon);
