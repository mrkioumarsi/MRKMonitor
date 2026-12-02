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
$key = (string) ($_SERVER['HTTP_X_API_KEY'] ?? $_SERVER['REDIRECT_HTTP_X_API_KEY'] ?? '');
if ($key === '') {
    $key = (string) ($d['key'] ?? '');
}
if (!preg_match('/^[a-f0-9]{48}$/', $key)) {
    out(['error' => 'invalid key'], 403);
}

$st = db()->prepare('SELECT id, interval_sec FROM servers WHERE api_key = ?');
$st->execute([$key]);
$sv = $st->fetch();
if (!$sv) {
    out(['error' => 'invalid key'], 403);
}

$unit = static function (string $name): bool {
    return (bool) preg_match('/^[A-Za-z0-9_.:@+-]+\.service$/', $name);
};
$services = array_values(array_filter(array_map('strval', is_array($d['services'] ?? null) ? $d['services'] : []), $unit));
$failed = array_values(array_filter(array_map('strval', is_array($d['failed'] ?? null) ? $d['failed'] : []), $unit));
$services = array_slice($services, 0, 400);
$failed = array_slice($failed, 0, 100);
$now = time();

try {
db()->prepare('INSERT INTO metrics (server_id, ts, cpu, load1, load5, load15, cores, mem_total, mem_used, swap_total, swap_used, disk_total, disk_used, uptime, svc_running, svc_failed, services, failed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    ->execute([
        (int) $sv['id'],
        $now,
        (float) ($d['cpu'] ?? 0),
        (float) ($d['load1'] ?? 0),
        (float) ($d['load5'] ?? 0),
        (float) ($d['load15'] ?? 0),
        (int) ($d['cores'] ?? 0),
        (int) ($d['mem_total'] ?? 0),
        (int) ($d['mem_used'] ?? 0),
        (int) ($d['swap_total'] ?? 0),
        (int) ($d['swap_used'] ?? 0),
        (int) ($d['disk_total'] ?? 0),
        (int) ($d['disk_used'] ?? 0),
        (int) ($d['uptime'] ?? 0),
        count($services),
        count($failed),
        json_encode($services, JSON_UNESCAPED_UNICODE),
        json_encode($failed, JSON_UNESCAPED_UNICODE),
    ]);
db()->prepare('UPDATE servers SET last_seen = ?, os = ? WHERE id = ?')->execute([
    $now,
    substr((string) ($d['os'] ?? ''), 0, 120),
    (int) $sv['id'],
]);
if (random_int(1, 50) === 1) {
    db()->prepare('DELETE FROM metrics WHERE ts < ?')->execute([$now - 7 * 86400]);
}
} catch (Throwable $e) {
    out(['error' => 'could not store the report'], 500);
}

out(['ok' => 1, 'interval' => (int) $sv['interval_sec']]);
