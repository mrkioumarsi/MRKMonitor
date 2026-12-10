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

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    out(['error' => 'invalid method'], 405);
}
$len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($len > 1048576) {
    out(['error' => 'payload too large'], 413);
}
$raw = file_get_contents('php://input');
$d = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($d) || ($d['event'] ?? '') !== 'term') {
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
$st = db()->prepare('SELECT id FROM servers WHERE api_key = ?');
$st->execute([$key]);
$sv = $st->fetch();
if (!$sv) {
    out(['error' => 'invalid key'], 403);
}
$id = (int) $sv['id'];
$nonce = (int) ($d['n'] ?? 0);
$pack = term_state_mutate($id, function (array $state) use ($d, $nonce, $now): array {
    if ($nonce < 1 || $nonce <= (int) ($state['seq'] ?? 0)) {
        return ['state' => $state, 'extra' => ['stale' => 1]];
    }
    $state['seq'] = $nonce;
    $state['beat'] = $now;
    if (!empty($d['got'])) {
        $state['pw'] = '';
        $state['key'] = '';
    }
    if (!empty($d['dead'])) {
        $state['on'] = 0;
        $state['dead'] = 1;
        $state['pw'] = '';
        $state['key'] = '';
    }
    $tack = (int) ($d['tack'] ?? 0);
    $inq = is_array($state['inq'] ?? null) ? $state['inq'] : [];
    if ($tack > 0) {
        $inq = array_values(array_filter($inq, static function ($item) use ($tack): bool {
            return is_array($item) && (int) ($item['id'] ?? 0) > $tack;
        }));
    }
    $rawIn = '';
    $iid = 0;
    foreach ($inq as $item) {
        if (!is_array($item)) {
            continue;
        }
        $piece = base64_decode((string) ($item['b'] ?? ''), true);
        if (is_string($piece)) {
            $rawIn .= $piece;
        }
        $iid = (int) ($item['id'] ?? $iid);
    }
    $state['inq'] = $inq;
    $chunk = base64_decode((string) ($d['tout'] ?? ''), true);
    if (is_string($chunk) && $chunk !== '') {
        $cur = base64_decode((string) ($state['out'] ?? ''), true);
        if (!is_string($cur)) {
            $cur = '';
        }
        $cur .= $chunk;
        if (strlen($cur) > 200000) {
            $cur = substr($cur, -200000);
        }
        $state['out'] = base64_encode($cur);
    }
    return ['state' => $state, 'extra' => [
        'on' => !empty($state['on']) ? 1 : 0,
        'cols' => (int) ($state['cols'] ?? 80),
        'rows' => (int) ($state['rows'] ?? 24),
        'in' => $rawIn === '' ? '' : base64_encode($rawIn),
        'iid' => $iid,
        'user' => (string) ($state['user'] ?? ''),
        'pw' => (string) ($state['pw'] ?? ''),
        'key' => (string) ($state['key'] ?? ''),
        'host' => (string) ($state['host'] ?? ''),
        'port' => (int) ($state['port'] ?? 22),
    ]];
});
if (!empty($pack['missing'])) {
    out(['error' => 'invalid key'], 403);
}
if (!empty($pack['stale'])) {
    out(['error' => 'stale'], 409);
}
db()->prepare('UPDATE servers SET last_seen = ? WHERE id = ?')->execute([$now, $id]);
$reply = [
    'ok' => 1,
    'on' => (int) ($pack['on'] ?? 0),
    'cols' => (int) ($pack['cols'] ?? 80),
    'rows' => (int) ($pack['rows'] ?? 24),
    'iid' => (int) ($pack['iid'] ?? 0),
];
if (($pack['in'] ?? '') !== '') {
    $reply['in'] = $pack['in'];
}
if (($pack['user'] ?? '') !== '' && ($pack['host'] ?? '') !== '' && (($pack['pw'] ?? '') !== '' || ($pack['key'] ?? '') !== '')) {
    $reply['user'] = $pack['user'];
    $reply['pw'] = (string) ($pack['pw'] ?? '');
    $reply['key'] = (string) ($pack['key'] ?? '');
    $reply['host'] = $pack['host'];
    $reply['port'] = (int) ($pack['port'] ?? 22);
}
out($reply);
