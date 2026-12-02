<?php
declare(strict_types=1);

const UP = '../';
require __DIR__ . '/../inc/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');

function out(array $d, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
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

$st = db()->prepare('SELECT id, interval_sec, last_seen, ingest_ts FROM servers WHERE api_key = ?');
$st->execute([$key]);
$sv = $st->fetch();
if (!$sv) {
    out(['error' => 'invalid key'], 403);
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
$gap = 1;
if ((int) $sv['last_seen'] > 0 && ($now - (int) $sv['last_seen']) < $gap) {
    db()->prepare('UPDATE servers SET ingest_ts = ? WHERE id = ?')->execute([$ts, (int) $sv['id']]);
    out(['ok' => 1, 'interval' => 2]);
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

$unit = static function (string $name): bool {
    return (bool) preg_match('/^[A-Za-z0-9_.:@+-]+\.service$/', $name);
};
$hasSvc = array_key_exists('services', $d) || array_key_exists('failed', $d);
$services = $hasSvc ? array_values(array_filter(array_map('strval', is_array($d['services'] ?? null) ? $d['services'] : []), $unit)) : [];
$failed = $hasSvc ? array_values(array_filter(array_map('strval', is_array($d['failed'] ?? null) ? $d['failed'] : []), $unit)) : [];
$services = array_slice($services, 0, 400);
$failed = array_slice($failed, 0, 100);
$svcN = $hasSvc ? count($services) : (int) $num($d['svc_running'] ?? 0, 0, 400);
$failN = $hasSvc ? count($failed) : (int) $num($d['svc_failed'] ?? 0, 0, 100);
try {
$sid = (int) $sv['id'];
db()->prepare('INSERT INTO metrics (server_id, ts, cpu, load1, load5, load15, cores, mem_total, mem_used, swap_total, swap_used, disk_total, disk_used, uptime, svc_running, svc_failed, services, failed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    ->execute([
        $sid, $now, $cpu, $load1, $load5, $load15, $cores,
        $memTotal, $memUsed, $swapTotal, $swapUsed, $diskTotal, $diskUsed,
        $uptime, $svcN, $failN, '[]', '[]',
    ]);
$live = !empty($d['live']) ? ', interval_sec = 2' : '';
$sql = 'UPDATE servers SET last_seen = ?, ingest_ts = ?, os = ?, power = ?' . $live;
$args = [$now, $ts, substr((string) ($d['os'] ?? ''), 0, 120), 'on'];
$family = substr(trim((string) ($d['family'] ?? '')), 0, 40);
if ($family !== '' && in_array($family, os_families(), true)) {
    $sql .= ', os_family = ?';
    $args[] = $family;
}
if ($hasSvc) {
    $sql .= ', services = ?, failed = ?';
    $args[] = json_encode($services, JSON_UNESCAPED_UNICODE);
    $args[] = json_encode($failed, JSON_UNESCAPED_UNICODE);
}
$sql .= ' WHERE id = ?';
$args[] = $sid;
db()->prepare($sql)->execute($args);
if (random_int(1, 50) === 1) {
    db()->prepare('DELETE FROM metrics WHERE ts < ?')->execute([$now - 7 * 86400]);
}
} catch (Throwable $e) {
    out(['error' => 'could not store the report'], 500);
}

out(['ok' => 1, 'interval' => 2]);
