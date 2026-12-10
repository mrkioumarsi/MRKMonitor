<?php
declare(strict_types=1);

const UP = '../';
const ADMIN = true;
require __DIR__ . '/../inc/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');

function out(array $d, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    out(['error' => 'Invalid request'], 405);
}
if (!$_POST && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    out(['error' => 'The request is larger than the server allows'], 413);
}
if (!hash_equals((string) ($_SESSION['csrf'] ?? ''), (string) ($_SERVER['HTTP_X_CSRF'] ?? ''))) {
    out(['error' => 'Session expired. Reload the page.'], 403);
}

$db = db();
$a = (string) ($_POST['action'] ?? '');

if ($a === 'login') {
    $wait = lock_wait('login');
    if ($wait > 0) {
        out(['error' => 'Too many attempts', 'wait' => $wait], 429);
    }
    $u = $db->prepare('SELECT id, pass, totp_secret, totp_on FROM admins WHERE username = ?');
    $u->execute([(string) ($_POST['user'] ?? '')]);
    $row = $u->fetch();
    if (!$row || !password_verify((string) ($_POST['pass'] ?? ''), (string) $row['pass'])) {
        $wait = lock_fail('login');
        if ($wait > 0) {
            out(['error' => 'Too many attempts', 'wait' => $wait], 429);
        }
        out(['error' => 'Wrong username or password'], 401);
    }
    if ((int) $row['totp_on'] === 1) {
        $code = (string) ($_POST['code'] ?? '');
        if ($code === '') {
            out(['ok' => 0, 'need_code' => 1]);
        }
        if (!totp_check((string) $row['totp_secret'], $code)) {
            $wait = lock_fail('login');
            if ($wait > 0) {
                out(['error' => 'Too many attempts', 'wait' => $wait], 429);
            }
            out(['error' => 'Authenticator code is wrong', 'need_code' => 1], 401);
        }
    }
    lock_clear('login');
    session_regenerate_id(true);
    $_SESSION['uid'] = (int) $row['id'];
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
    out(['ok' => 1]);
}

if (empty($_SESSION['uid'])) {
    out(['error' => 'Not authorized'], 401);
}

$admin = current_admin();
if (!$admin) {
    out(['error' => 'Not authorized'], 401);
}

if ($a === 'logout') {
    $_SESSION = [];
    $secure = request_is_https();
    expire_cookie(session_name(), '/', $secure);
    expire_cookie(session_name(), '/admin', $secure);
    expire_cookie(session_name(), '/admin/', $secure);
    session_destroy();
    out(['ok' => 1]);
}

if ($a === 'dash') {
    out(server_list(false));
}

if ($a === 'order') {
    ensure_schema();
    $ids = [];
    foreach (explode(',', (string) ($_POST['ids'] ?? '')) as $bit) {
        $id = (int) $bit;
        if ($id > 0 && !in_array($id, $ids, true)) {
            $ids[] = $id;
        }
    }
    if (!$ids) {
        out(['error' => 'Invalid request'], 400);
    }
    $own = array_map('intval', $db->query('SELECT id FROM servers')->fetchAll(PDO::FETCH_COLUMN));
    $st = $db->prepare('UPDATE servers SET sort_order = ? WHERE id = ?');
    $n = 1;
    foreach ($ids as $id) {
        if (!in_array($id, $own, true)) {
            continue;
        }
        $st->execute([$n, $id]);
        $n++;
    }
    out(['ok' => 1]);
}

if ($a === 'detail') {
    $st = $db->prepare('SELECT * FROM servers WHERE id = ?');
    $st->execute([(int) ($_POST['id'] ?? 0)]);
    $sv = $st->fetch();
    if (!$sv) {
        out(['error' => 'Not found'], 404);
    }
    $m = latest_metric((int) $sv['id']);
    $row = server_public($sv, $m, true);
    $hist = $db->prepare('SELECT ts, cpu, mem_used, mem_total, load1 FROM metrics WHERE server_id = ? ORDER BY ts DESC LIMIT 120');
    $hist->execute([(int) $sv['id']]);
    $points = [];
    foreach (array_reverse($hist->fetchAll()) as $p) {
        $mem = ((float) $p['mem_total']) > 0 ? round((float) $p['mem_used'] / (float) $p['mem_total'] * 100, 1) : 0;
        $points[] = ['ts' => (int) $p['ts'], 'cpu' => (float) $p['cpu'], 'mem' => $mem, 'load1' => (float) $p['load1']];
    }
    $svcRaw = (string) ($sv['services'] ?? '');
    $failRaw = (string) ($sv['failed'] ?? '');
    $row['services'] = $svcRaw !== '' ? (json_decode($svcRaw, true) ?: []) : ($m ? (json_decode((string) $m['services'], true) ?: []) : []);
    $row['failed'] = $failRaw !== '' ? (json_decode($failRaw, true) ?: []) : ($m ? (json_decode((string) $m['failed'], true) ?: []) : []);
    $watchRaw = $sv['svc_watch'] ?? null;
    if ($watchRaw === null || $watchRaw === '') {
        $row['watch'] = null;
    } else {
        $decodedWatch = json_decode((string) $watchRaw, true);
        $row['watch'] = is_array($decodedWatch) ? array_values($decodedWatch) : null;
    }
    $useRaw = (string) ($sv['svc_use'] ?? '');
    $decodedUse = $useRaw !== '' ? json_decode($useRaw, true) : [];
    $row['svc'] = is_array($decodedUse) ? $decodedUse : [];
    $logState = json_decode((string) ($sv['log_state'] ?? ''), true);
    $row['log'] = is_array($logState) && is_array($logState['done'] ?? null) ? $logState['done'] : null;
    $row['log_wait'] = is_array($logState) && is_array($logState['job'] ?? null) ? (int) $logState['job']['id'] : 0;
    $termState = json_decode((string) ($sv['term_state'] ?? ''), true);
    $row['term'] = is_array($termState) && is_array($termState['done'] ?? null) ? $termState['done'] : null;
    $row['term_wait'] = is_array($termState) && is_array($termState['job'] ?? null) ? (int) $termState['job']['id'] : 0;
    $termLogin = json_decode((string) ($sv['term_login'] ?? ''), true);
    $row['term_login'] = is_array($termLogin) ? $termLogin : null;
    if ($row['status'] === 'off' || $row['status'] === 'stopped') {
        foreach ($points as $i => $p) {
            $points[$i]['cpu'] = 0;
            $points[$i]['mem'] = 0;
            $points[$i]['load1'] = 0;
        }
    }
    $row['history'] = $points;
    out($row);
}

if ($a === 'history') {
    $id = (int) ($_POST['id'] ?? 0);
    $range = (string) ($_POST['range'] ?? '1d');
    $map = [
        '1h' => [3600, 60],
        '1d' => [86400, 300],
        '1w' => [604800, 1800],
        '1m' => [2592000, 7200],
        '6m' => [15552000, 43200],
    ];
    if ($range !== 'live' && !isset($map[$range])) {
        $range = 'live';
    }
    $span = $range === 'live' ? 600 : $map[$range][0];
    $step = $range === 'live' ? 1 : max(60, (int) $map[$range][1]);
    $st = $db->prepare('SELECT * FROM servers WHERE id = ?');
    $st->execute([$id]);
    $sv = $st->fetch();
    if (!$sv) {
        out(['error' => 'Not found'], 404);
    }
    $pub = server_public($sv, latest_metric($id));
    $from = time() - $span;
    $by = [];
    if ($range === 'live') {
        try {
            $q = $db->prepare('SELECT ts, cpu, mem_used, mem_total, disk_used, disk_total, swap_used, swap_total, load1, cores, net_rx, net_tx, net_mbps, net_name, nics FROM metrics WHERE server_id = ? AND ts >= ? ORDER BY ts ASC LIMIT 400');
            $q->execute([$id, $from]);
            foreach ($q->fetchAll() as $r) {
                $nics = [];
                $decoded = json_decode((string) ($r['nics'] ?? ''), true);
                if (is_array($decoded)) {
                    foreach ($decoded as $nic) {
                        if (!is_array($nic) || empty($nic['name'])) {
                            continue;
                        }
                        $bps = (int) ($nic['rx'] ?? 0) + (int) ($nic['tx'] ?? 0);
                        $mbps = (int) ($nic['mbps'] ?? 0);
                        $u = $mbps > 0 ? min(100, $bps * 8 / ($mbps * 1000000) * 100) : 0;
                        $nics[(string) $nic['name']] = ['u' => round($u, 1), 'b' => $bps];
                    }
                }
                if (!$nics && !empty($r['net_name']) && (string) $r['net_name'] !== 'none') {
                    $bps = (int) $r['net_rx'] + (int) $r['net_tx'];
                    $mbps = (int) $r['net_mbps'];
                    $u = $mbps > 0 ? min(100, $bps * 8 / ($mbps * 1000000) * 100) : 0;
                    $nics[(string) $r['net_name']] = ['u' => round($u, 1), 'b' => $bps];
                }
                $cores = max(1, (int) $r['cores']);
                $by[(int) $r['ts']] = [
                    'cpu' => round((float) $r['cpu'], 1),
                    'mem' => (float) $r['mem_total'] > 0 ? round((float) $r['mem_used'] / (float) $r['mem_total'] * 100, 1) : 0,
                    'disk' => (float) $r['disk_total'] > 0 ? round((float) $r['disk_used'] / (float) $r['disk_total'] * 100, 1) : 0,
                    'swap' => (float) $r['swap_total'] > 0 ? round((float) $r['swap_used'] / (float) $r['swap_total'] * 100, 1) : 0,
                    'load' => round(min(100, (float) $r['load1'] / $cores * 100), 1),
                    'nics' => $nics,
                    't' => (int) $r['ts'],
                ];
            }
        } catch (Throwable $e) {
            $by = [];
        }
    } else {
        $acc = [];
        $blank = static function () use (&$acc): void {
            $acc = [];
        };
        $slot = static function (int $b) use (&$acc): void {
            if (!isset($acc[$b])) {
                $acc[$b] = ['n' => 0, 'cpu' => 0.0, 'mem' => 0.0, 'disk' => 0.0, 'swap' => 0.0, 'load' => 0.0, 'nics' => []];
            }
        };
        $nicAdd = static function (int $b, string $name, float $u, float $bps, int $n) use (&$acc): void {
            if ($name === '' || $name === 'none' || $n < 1 || !isset($acc[$b])) {
                return;
            }
            if (!isset($acc[$b]['nics'][$name])) {
                $acc[$b]['nics'][$name] = ['n' => 0, 'u' => 0.0, 'b' => 0.0];
            }
            $acc[$b]['nics'][$name]['n'] += $n;
            $acc[$b]['nics'][$name]['u'] += $u * $n;
            $acc[$b]['nics'][$name]['b'] += $bps * $n;
        };
        $finish = static function () use (&$acc, &$by, $step): void {
            foreach ($acc as $b => $a) {
                $n = max(1, (int) $a['n']);
                $nics = [];
                foreach ($a['nics'] as $name => $nic) {
                    $nn = max(1, (int) $nic['n']);
                    $nics[$name] = ['u' => round($nic['u'] / $nn, 1), 'b' => round($nic['b'] / $nn, 1)];
                }
                $by[$b] = [
                    'cpu' => round($a['cpu'] / $n, 1),
                    'mem' => round($a['mem'] / $n, 1),
                    'disk' => round($a['disk'] / $n, 1),
                    'swap' => round($a['swap'] / $n, 1),
                    'load' => round($a['load'] / $n, 1),
                    'nics' => $nics,
                    't' => (int) $b * $step,
                ];
            }
        };
        if ($range === '1w' || $range === '1m' || $range === '6m') {
            try {
                $q = $db->prepare('SELECT ts, n, cpu_sum, mem_sum, disk_sum, swap_sum, load_sum FROM metric_roll WHERE server_id = ? AND ts >= ? ORDER BY ts ASC');
                $q->execute([$id, $from]);
                while ($r = $q->fetch()) {
                    $b = intdiv((int) $r['ts'], $step);
                    $slot($b);
                    $n = max(0, (int) $r['n']);
                    $acc[$b]['n'] += $n;
                    $acc[$b]['cpu'] += (float) $r['cpu_sum'];
                    $acc[$b]['mem'] += (float) $r['mem_sum'];
                    $acc[$b]['disk'] += (float) $r['disk_sum'];
                    $acc[$b]['swap'] += (float) $r['swap_sum'];
                    $acc[$b]['load'] += (float) $r['load_sum'];
                }
            } catch (Throwable $e) {
                $blank();
            }
            if ($acc) {
                try {
                    $nq = $db->prepare('SELECT ts, name, n, util_sum, bps_sum FROM metric_nic WHERE server_id = ? AND ts >= ? ORDER BY ts ASC');
                    $nq->execute([$id, $from]);
                    while ($r = $nq->fetch()) {
                        $b = intdiv((int) $r['ts'], $step);
                        $nn = max(1, (int) $r['n']);
                        $nicAdd($b, (string) $r['name'], ((float) $r['util_sum']) / $nn, ((float) $r['bps_sum']) / $nn, $nn);
                    }
                } catch (Throwable $e) {
                }
            }
        }
        if (!$acc) {
            try {
                $q = $db->prepare('SELECT ts, cpu, mem_used, mem_total, disk_used, disk_total, swap_used, swap_total, load1, cores, net_rx, net_tx, net_mbps, net_name, nics FROM metrics WHERE server_id = ? AND ts >= ? ORDER BY ts ASC');
                $q->execute([$id, $from]);
                while ($r = $q->fetch()) {
                    $b = intdiv((int) $r['ts'], $step);
                    $slot($b);
                    $cores = max(1, (int) $r['cores']);
                    $acc[$b]['n']++;
                    $acc[$b]['cpu'] += (float) $r['cpu'];
                    $acc[$b]['mem'] += (float) $r['mem_total'] > 0 ? ((float) $r['mem_used'] / (float) $r['mem_total'] * 100) : 0;
                    $acc[$b]['disk'] += (float) $r['disk_total'] > 0 ? ((float) $r['disk_used'] / (float) $r['disk_total'] * 100) : 0;
                    $acc[$b]['swap'] += (float) $r['swap_total'] > 0 ? ((float) $r['swap_used'] / (float) $r['swap_total'] * 100) : 0;
                    $acc[$b]['load'] += min(100, (float) $r['load1'] / $cores * 100);
                    $parsed = [];
                    $decoded = json_decode((string) ($r['nics'] ?? ''), true);
                    if (is_array($decoded)) {
                        foreach ($decoded as $nic) {
                            if (!is_array($nic) || empty($nic['name'])) {
                                continue;
                            }
                            $bps = (int) ($nic['rx'] ?? 0) + (int) ($nic['tx'] ?? 0);
                            $mbps = (int) ($nic['mbps'] ?? 0);
                            $u = $mbps > 0 ? min(100, $bps * 8 / ($mbps * 1000000) * 100) : 0;
                            $parsed[(string) $nic['name']] = ['u' => $u, 'b' => $bps];
                        }
                    }
                    if (!$parsed && !empty($r['net_name'])) {
                        $bps = (int) $r['net_rx'] + (int) $r['net_tx'];
                        $mbps = (int) $r['net_mbps'];
                        $u = $mbps > 0 ? min(100, $bps * 8 / ($mbps * 1000000) * 100) : 0;
                        $parsed[(string) $r['net_name']] = ['u' => $u, 'b' => $bps];
                    }
                    foreach ($parsed as $name => $row) {
                        $nicAdd($b, (string) $name, (float) $row['u'], (float) $row['b'], 1);
                    }
                }
            } catch (Throwable $e) {
                $blank();
            }
        }
        $finish();
    }
    ksort($by);
    $dead = ($pub['status'] ?? '') === 'off' || ($pub['status'] ?? '') === 'stopped';
    $outp = [];
    foreach ($by as $p) {
        $t = (int) ($p['t'] ?? 0);
        if ($dead) {
            $p = ['cpu' => 0, 'mem' => 0, 'disk' => 0, 'swap' => 0, 'load' => 0, 'nics' => [], 't' => $t];
        } else {
            foreach (['cpu', 'mem', 'disk', 'swap', 'load'] as $k) {
                $p[$k] = round(max(0, min(100, (float) $p[$k])), 1);
            }
            $p['t'] = $t;
        }
        $outp[] = $p;
    }
    out([
        'points' => $outp,
        'from' => $from,
        'to' => time(),
        'gap' => $range === 'live' ? 8 : $step * 2,
    ]);
}

if ($a === 'add') {
    $host = substr(trim((string) ($_POST['host'] ?? '')), 0, 190);
    $addr = substr(trim((string) ($_POST['ip'] ?? '')), 0, 190);
    if ($host === '' || $addr === '') {
        out(['error' => 'Hostname and address are required'], 400);
    }
    $key = bin2hex(random_bytes(24));
    ensure_schema();
    $min = (int) $db->query('SELECT COALESCE(MIN(sort_order), 1) FROM servers')->fetchColumn();
    $db->prepare('INSERT INTO servers (name, host, ip, os_family, api_key, interval_sec, created_at, sort_order) VALUES (?,?,?,?,?,?,?,?)')->execute([
        $host,
        $host,
        $addr,
        '',
        $key,
        2,
        time(),
        $min - 1,
    ]);
    out(['ok' => 1, 'id' => (int) $db->lastInsertId(), 'key' => $key, 'base' => site_url(), 'interval' => 2]);
}

if ($a === 'interval') {
    $db->prepare('UPDATE servers SET interval_sec = 2 WHERE id = ?')->execute([(int) ($_POST['id'] ?? 0)]);
    out(['ok' => 1]);
}

if ($a === 'monitor') {
    $id = (int) ($_POST['id'] ?? 0);
    $on = (string) ($_POST['on'] ?? '') === '1' ? 1 : 0;
    $st = $db->prepare('SELECT id FROM servers WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) {
        out(['error' => 'Not found'], 404);
    }
    if ($on === 1) {
        $db->prepare('UPDATE servers SET mon = 1 WHERE id = ?')->execute([$id]);
    } else {
        $db->prepare('UPDATE servers SET mon = 0, power = ? WHERE id = ?')->execute(['stop', $id]);
    }
    out(['ok' => 1, 'mon' => $on]);
}

if ($a === 'log') {
    $id = (int) ($_POST['id'] ?? 0);
    $st = $db->prepare('SELECT id, log_state FROM servers WHERE id = ?');
    $st->execute([$id]);
    $sv = $st->fetch();
    if (!$sv) {
        out(['error' => 'Not found'], 404);
    }
    $op = (string) ($_POST['op'] ?? '');
    if ($op !== 'list' && $op !== 'tail') {
        out(['error' => 'Invalid request'], 400);
    }
    $n = (int) ($_POST['n'] ?? 50);
    if ($n < 1) {
        $n = 1;
    }
    if ($n > 500) {
        $n = 500;
    }
    $path = (string) ($_POST['path'] ?? '');
    if ($op === 'tail' && !log_path_ok($path)) {
        out(['error' => 'Enter a log file path'], 400);
    }
    $state = json_decode((string) ($sv['log_state'] ?? ''), true);
    if (!is_array($state)) {
        $state = [];
    }
    $jobId = random_int(1, 2147483646);
    $state['job'] = $op === 'list'
        ? ['id' => $jobId, 'op' => 'list']
        : ['id' => $jobId, 'op' => 'tail', 'path' => $path, 'n' => $n];
    $db->prepare('UPDATE servers SET log_state = ? WHERE id = ?')->execute([
        json_encode($state, JSON_UNESCAPED_UNICODE),
        $id,
    ]);
    out(['ok' => 1, 'id' => $jobId]);
}

if ($a === 'term_save') {
    $id = (int) ($_POST['id'] ?? 0);
    $st = $db->prepare('SELECT id FROM servers WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) {
        out(['error' => 'Not found'], 404);
    }
    $user = (string) ($_POST['user'] ?? '');
    $host = (string) ($_POST['host'] ?? '');
    $port = (int) ($_POST['port'] ?? 22);
    $pwRaw = (string) ($_POST['pw'] ?? '');
    $pw = $pwRaw === '' ? '' : base64_decode($pwRaw, true);
    $keyRaw = (string) ($_POST['key'] ?? '');
    $key = $keyRaw === '' ? '' : base64_decode($keyRaw, true);
    if (!is_string($pw)) {
        $pw = '';
    }
    if (!is_string($key)) {
        $key = '';
    }
    $key = trim(str_replace("\r\n", "\n", $key));
    if (!preg_match('/^[a-z_][a-z0-9_-]{0,31}$/', $user) || !preg_match('/^[A-Za-z0-9._:-]{1,190}$/', $host) || $port < 1 || $port > 65535 || ($pw === '' && $key === '') || strlen($pw) > 200 || strlen($key) > 20000 || ($key !== '' && !preg_match('/BEGIN [A-Z0-9 ]*PRIVATE KEY/', $key))) {
        out(['error' => 'Enter the user, a password or SSH key, the IP, and the port'], 400);
    }
    $saved = json_encode([
        'user' => $user,
        'host' => $host,
        'port' => $port,
        'pw' => $pw === '' ? '' : base64_encode($pw),
        'key' => $key === '' ? '' : base64_encode($key),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $db->prepare('UPDATE servers SET term_login = ? WHERE id = ?')->execute([$saved, $id]);
    out(['ok' => 1]);
}

if ($a === 'term_open' || $a === 'term_close' || $a === 'term_in' || $a === 'term_size' || $a === 'term_poll') {
    $id = (int) ($_POST['id'] ?? 0);
    $st = $db->prepare('SELECT id FROM servers WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) {
        out(['error' => 'Not found'], 404);
    }
    if ($a === 'term_open') {
        $cols = (int) ($_POST['cols'] ?? 80);
        $rows = (int) ($_POST['rows'] ?? 24);
        if ($cols < 2) $cols = 80;
        if ($cols > 300) $cols = 300;
        if ($rows < 2) $rows = 24;
        if ($rows > 80) $rows = 80;
        $user = (string) ($_POST['user'] ?? '');
        $host = (string) ($_POST['host'] ?? '');
        $port = (int) ($_POST['port'] ?? 22);
        $pwRaw = (string) ($_POST['pw'] ?? '');
        $pw = $pwRaw === '' ? '' : base64_decode($pwRaw, true);
        $keyRaw = (string) ($_POST['key'] ?? '');
        $key = $keyRaw === '' ? '' : base64_decode($keyRaw, true);
        if (!is_string($pw)) {
            $pw = '';
        }
        if (!is_string($key)) {
            $key = '';
        }
        $key = trim(str_replace("\r\n", "\n", $key));
        if (!preg_match('/^[a-z_][a-z0-9_-]{0,31}$/', $user) || !preg_match('/^[A-Za-z0-9._:-]{1,190}$/', $host) || $port < 1 || $port > 65535 || ($pw === '' && $key === '') || strlen($pw) > 200 || strlen($key) > 20000 || ($key !== '' && !preg_match('/BEGIN [A-Z0-9 ]*PRIVATE KEY/', $key))) {
            out(['error' => 'Enter the user, a password or SSH key, the IP, and the port'], 400);
        }
        $saved = json_encode([
            'user' => $user,
            'host' => $host,
            'port' => $port,
            'pw' => $pw === '' ? '' : base64_encode($pw),
            'key' => $key === '' ? '' : base64_encode($key),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $db->prepare('UPDATE servers SET term_login = ? WHERE id = ?')->execute([$saved, $id]);
        term_state_mutate($id, function (array $state) use ($cols, $rows, $user, $pw, $key, $host, $port): array {
            $state['on'] = 1;
            $state['dead'] = 0;
            $state['beat'] = 0;
            $state['cols'] = $cols;
            $state['rows'] = $rows;
            $state['out'] = '';
            $state['inq'] = [];
            $state['user'] = $user;
            $state['host'] = $host;
            $state['port'] = $port;
            $state['pw'] = $pw === '' ? '' : base64_encode($pw);
            $state['key'] = $key === '' ? '' : base64_encode($key);
            return ['state' => $state, 'extra' => []];
        });
        out(['ok' => 1]);
    }
    if ($a === 'term_close') {
        term_state_mutate($id, function (array $state): array {
            $state['on'] = 0;
            $state['inq'] = [];
            $state['pw'] = '';
            $state['key'] = '';
            return ['state' => $state, 'extra' => []];
        });
        out(['ok' => 1]);
    }
    if ($a === 'term_size') {
        $cols = (int) ($_POST['cols'] ?? 80);
        $rows = (int) ($_POST['rows'] ?? 24);
        if ($cols < 2) $cols = 2;
        if ($cols > 300) $cols = 300;
        if ($rows < 2) $rows = 2;
        if ($rows > 80) $rows = 80;
        term_state_mutate($id, function (array $state) use ($cols, $rows): array {
            $state['cols'] = $cols;
            $state['rows'] = $rows;
            return ['state' => $state, 'extra' => []];
        });
        out(['ok' => 1]);
    }
    if ($a === 'term_in') {
        $b = (string) ($_POST['b'] ?? '');
        if ($b === '' || strlen($b) > 20000 || !preg_match('#^[A-Za-z0-9+/=]+$#', $b)) {
            out(['ok' => 1]);
        }
        term_state_mutate($id, function (array $state) use ($b): array {
            if (empty($state['on'])) {
                return ['state' => $state, 'extra' => []];
            }
            $inq = is_array($state['inq'] ?? null) ? $state['inq'] : [];
            $iid = (int) ($state['iid'] ?? 0) + 1;
            $state['iid'] = $iid;
            $inq[] = ['id' => $iid, 'b' => $b];
            if (count($inq) > 40) {
                $inq = array_slice($inq, -40);
            }
            $state['inq'] = $inq;
            return ['state' => $state, 'extra' => []];
        });
        out(['ok' => 1]);
    }
    $pack = term_state_mutate($id, function (array $state): array {
        $b = (string) ($state['out'] ?? '');
        $state['out'] = '';
        $dead = !empty($state['dead']) ? 1 : 0;
        $state['dead'] = 0;
        return ['state' => $state, 'extra' => [
            'on' => !empty($state['on']) ? 1 : 0,
            'b' => $b,
            'dead' => $dead,
            'beat' => (int) ($state['beat'] ?? 0),
        ]];
    });
    out([
        'ok' => 1,
        'on' => (int) ($pack['on'] ?? 0),
        'b' => (string) ($pack['b'] ?? ''),
        'dead' => (int) ($pack['dead'] ?? 0),
        'beat' => (int) ($pack['beat'] ?? 0),
    ]);
}

if ($a === 'watch') {
    $id = (int) ($_POST['id'] ?? 0);
    $st = $db->prepare('SELECT id FROM servers WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetch()) {
        out(['error' => 'Not found'], 404);
    }
    $names = [];
    foreach (explode(',', (string) ($_POST['names'] ?? '')) as $bit) {
        $n = trim($bit);
        if ($n !== '' && preg_match('/^[A-Za-z0-9_.:@+-]+$/', $n) && !in_array($n, $names, true)) {
            $names[] = $n;
        }
    }
    if (count($names) > 400) {
        $names = array_slice($names, 0, 400);
    }
    $db->prepare('UPDATE servers SET svc_watch = ? WHERE id = ?')->execute([
        json_encode($names, JSON_UNESCAPED_UNICODE),
        $id,
    ]);
    out(['ok' => 1]);
}

if ($a === 'rekey') {
    if ((int) $admin['totp_on'] === 1 && !totp_check((string) $admin['totp_secret'], (string) ($_POST['code'] ?? ''))) {
        $wait = lock_fail('login');
        if ($wait > 0) {
            out(['error' => 'Too many attempts', 'wait' => $wait], 429);
        }
        out(['error' => 'Authenticator code is wrong'], 401);
    }
    $id = (int) ($_POST['id'] ?? 0);
    $st = $db->prepare('SELECT id, interval_sec FROM servers WHERE id = ?');
    $st->execute([$id]);
    $sv = $st->fetch();
    if (!$sv) {
        out(['error' => 'Not found'], 404);
    }
    $key = bin2hex(random_bytes(24));
    $db->prepare('UPDATE servers SET api_key = ?, ingest_ts = 0 WHERE id = ?')->execute([$key, $id]);
    out(['ok' => 1, 'key' => $key, 'base' => site_url(), 'interval' => (int) $sv['interval_sec']]);
}

if ($a === 'delete') {
    if ((int) $admin['totp_on'] === 1 && !totp_check((string) $admin['totp_secret'], (string) ($_POST['code'] ?? ''))) {
        $wait = lock_fail('login');
        if ($wait > 0) {
            out(['error' => 'Too many attempts', 'wait' => $wait], 429);
        }
        out(['error' => 'Authenticator code is wrong'], 401);
    }
    $id = (int) ($_POST['id'] ?? 0);
    $db->prepare('DELETE FROM metrics WHERE server_id = ?')->execute([$id]);
    $db->prepare('DELETE FROM metric_roll WHERE server_id = ?')->execute([$id]);
    $db->prepare('DELETE FROM metric_nic WHERE server_id = ?')->execute([$id]);
    $db->prepare('DELETE FROM servers WHERE id = ?')->execute([$id]);
    out(['ok' => 1]);
}

if ($a === 'settings') {
    out([
        'ok' => 1,
        'row' => settings_all(),
        'totp' => (int) $admin['totp_on'] === 1,
        'user' => (string) $admin['username'],
        'zones' => tz_choices(),
        'logo' => brand_href('logo'),
        'favicon' => brand_href('favicon'),
    ]);
}

if ($a === 'save') {
    $part = (string) ($_POST['part'] ?? '');
    if ($part === 'pwa') {
        $color = strtolower(trim((string) ($_POST['theme_color'] ?? '')));
        if (!preg_match('/^#[0-9a-f]{6}$/', $color)) {
            $color = '#6c5ce7';
        }
        $sets = [
            'app_name' => substr(trim((string) ($_POST['app_name'] ?? '')), 0, 80) ?: 'MRKMonitor',
            'short_name' => substr(trim((string) ($_POST['short_name'] ?? '')), 0, 20) ?: 'Monitor',
            'theme_color' => $color,
        ];
        $changed = false;
        foreach (['app_icon' => 'brand', 'favicon' => 'favicon'] as $field => $base) {
            if (empty($_FILES[$field]) || (int) ($_FILES[$field]['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
                continue;
            }
            if ((int) $_FILES[$field]['error'] !== UPLOAD_ERR_OK || (int) $_FILES[$field]['size'] > 2 * 1024 * 1024) {
                out(['error' => 'Use a PNG, JPG, or WebP image under 2 MB'], 400);
            }
            $tmp = (string) $_FILES[$field]['tmp_name'];
            $dir = ROOT . '/uploads';
            if (!is_dir($dir)) {
                mkdir($dir, 0755, true);
            }
            if ($base === 'favicon') {
                $ok = mrk_square_png($tmp, $dir . '/favicon.png', 64);
            } else {
                $ok = mrk_square_png($tmp, $dir . '/brand-180.png', 180)
                    && mrk_square_png($tmp, $dir . '/brand-192.png', 192)
                    && mrk_square_png($tmp, $dir . '/brand-512.png', 512);
            }
            if (!$ok) {
                out(['error' => 'Use a PNG, JPG, or WebP image under 2 MB'], 400);
            }
            $changed = true;
        }
        if ($changed) {
            $sets['icon_v'] = (string) time();
        }
    } elseif ($part === 'general') {
        $tz = (string) ($_POST['tz'] ?? '');
        if (!in_array($tz, timezone_identifiers_list(), true)) {
            $tz = 'UTC';
        }
        $sets = ['tz' => $tz];
    } else {
        out(['error' => 'Unknown part'], 400);
    }
    $up = $db->prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)');
    foreach ($sets as $k => $v) {
        $up->execute([$k, $v]);
    }
    out(['ok' => 1, 'reload' => $part === 'pwa']);
}

if ($a === 'password') {
    if (!password_verify((string) ($_POST['cur'] ?? ''), (string) $admin['pass'])) {
        out(['error' => 'Current password is wrong'], 400);
    }
    $new = (string) ($_POST['new'] ?? '');
    if (strlen($new) < 10) {
        out(['error' => 'New password needs at least 10 characters'], 400);
    }
    $db->prepare('UPDATE admins SET pass = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), (int) $admin['id']]);
    out(['ok' => 1]);
}

if ($a === 'totp_begin') {
    $secret = totp_secret();
    $_SESSION['totp_pending'] = $secret;
    out([
        'ok' => 1,
        'secret' => $secret,
        'uri' => totp_uri($secret, (string) $admin['username']),
    ]);
}

if ($a === 'totp_confirm') {
    $secret = (string) ($_SESSION['totp_pending'] ?? '');
    if ($secret === '' || !totp_check($secret, (string) ($_POST['code'] ?? ''))) {
        out(['error' => 'Authenticator code is wrong'], 400);
    }
    $db->prepare('UPDATE admins SET totp_secret = ?, totp_on = 1 WHERE id = ?')->execute([$secret, (int) $admin['id']]);
    unset($_SESSION['totp_pending']);
    out(['ok' => 1, 'totp' => 1]);
}

if ($a === 'totp_disable') {
    if ((int) $admin['totp_on'] !== 1 || !totp_check((string) $admin['totp_secret'], (string) ($_POST['code'] ?? ''))) {
        out(['error' => 'Authenticator code is wrong'], 400);
    }
    $db->prepare("UPDATE admins SET totp_secret = '', totp_on = 0 WHERE id = ?")->execute([(int) $admin['id']]);
    out(['ok' => 1, 'totp' => 0]);
}

if ($a === 'update') {
    require ROOT . '/inc/update.php';
    $op = (string) ($_POST['op'] ?? '');
    if (!in_array($op, ['check', 'apply', 'reinstall'], true)) {
        out(['error' => 'Unknown update'], 400);
    }
    try {
        if ($op === 'check') {
            out(check_update());
        }
        out(apply_update($op === 'reinstall'));
    } catch (Throwable $e) {
        out(['error' => $e->getMessage()], 500);
    }
}

out(['error' => 'Unknown action'], 400);
