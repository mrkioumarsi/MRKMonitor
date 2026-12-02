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
    $u = $db->prepare('SELECT id, pass FROM admins WHERE username = ?');
    $u->execute([(string) ($_POST['user'] ?? '')]);
    $row = $u->fetch();
    if (!$row || !password_verify((string) ($_POST['pass'] ?? ''), (string) $row['pass'])) {
        $wait = lock_fail('login');
        if ($wait > 0) {
            out(['error' => 'Too many attempts', 'wait' => $wait], 429);
        }
        out(['error' => 'Wrong username or password'], 401);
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
    $list = server_list(false);
    out($list + ['visits' => visit_stats()]);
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
    $row['services'] = $m ? (json_decode((string) $m['services'], true) ?: []) : [];
    $row['failed'] = $m ? (json_decode((string) $m['failed'], true) ?: []) : [];
    $row['history'] = $points;
    out($row);
}

if ($a === 'add') {
    $name = trim((string) ($_POST['name'] ?? ''));
    if ($name === '' || strlen($name) > 100) {
        out(['error' => 'Server name is required'], 400);
    }
    $key = bin2hex(random_bytes(24));
    $db->prepare('INSERT INTO servers (name, host, ip, api_key, created_at) VALUES (?,?,?,?,?)')->execute([
        $name,
        substr(trim((string) ($_POST['host'] ?? '')), 0, 190),
        substr(trim((string) ($_POST['ip'] ?? '')), 0, 64),
        $key,
        time(),
    ]);
    out(['ok' => 1, 'id' => (int) $db->lastInsertId(), 'key' => $key, 'base' => site_url()]);
}

if ($a === 'interval') {
    $iv = (int) ($_POST['interval'] ?? 0);
    if (!in_array($iv, [60, 300, 900, 1800, 3600], true)) {
        out(['error' => 'Bad interval'], 400);
    }
    $db->prepare('UPDATE servers SET interval_sec = ? WHERE id = ?')->execute([$iv, (int) ($_POST['id'] ?? 0)]);
    out(['ok' => 1]);
}

if ($a === 'delete') {
    $id = (int) ($_POST['id'] ?? 0);
    $db->prepare('DELETE FROM metrics WHERE server_id = ?')->execute([$id]);
    $db->prepare('DELETE FROM servers WHERE id = ?')->execute([$id]);
    out(['ok' => 1]);
}

if ($a === 'settings') {
    out(['ok' => 1, 'row' => settings_all()]);
}

if ($a === 'save') {
    $part = (string) ($_POST['part'] ?? '');
    $row = settings_all();
    $sets = [];
    if ($part === 'intro') {
        foreach (['name_fa', 'name_en', 'bio_fa', 'bio_en'] as $k) {
            $sets[$k] = substr(trim((string) ($_POST[$k] ?? '')), 0, 500);
        }
    } elseif ($part === 'lang') {
        $showFa = (($_POST['show_fa'] ?? '') === '1') ? '1' : '0';
        $showEn = (($_POST['show_en'] ?? '') === '1') ? '1' : '0';
        if ($showFa === '0' && $showEn === '0') {
            out(['error' => 'Keep at least one language on'], 400);
        }
        $lang = (($_POST['default_lang'] ?? '') === 'en') ? 'en' : 'fa';
        if (($lang === 'fa' && $showFa === '0') || ($lang === 'en' && $showEn === '0')) {
            $lang = $showFa === '1' ? 'fa' : 'en';
        }
        $sets = ['show_fa' => $showFa, 'show_en' => $showEn, 'default_lang' => $lang];
    } elseif ($part === 'pwa') {
        $color = strtolower(trim((string) ($_POST['theme_color'] ?? '')));
        if (!preg_match('/^#[0-9a-f]{6}$/', $color)) {
            $color = '#6c5ce7';
        }
        $sets = [
            'app_name' => substr(trim((string) ($_POST['app_name'] ?? '')), 0, 80),
            'short_name' => substr(trim((string) ($_POST['short_name'] ?? '')), 0, 20),
            'theme_color' => $color,
        ];
    } elseif ($part === 'general') {
        $tz = (string) ($_POST['tz'] ?? '');
        if (!in_array($tz, timezone_identifiers_list(), true)) {
            $tz = 'Asia/Tehran';
        }
        $sets = [
            'tz' => $tz,
            'show_help' => (($_POST['show_help'] ?? '') === '1') ? '1' : '0',
        ];
    } else {
        out(['error' => 'Unknown part'], 400);
    }
    $up = $db->prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)');
    foreach ($sets as $k => $v) {
        $up->execute([$k, $v]);
    }
    $reload = $part === 'lang' && ($sets['default_lang'] ?? '') !== ($row['default_lang'] ?? 'fa');
    out(['ok' => 1, 'reload' => $reload]);
}

if ($a === 'password') {
    $st = $db->prepare('SELECT id, pass FROM admins WHERE id = ?');
    $st->execute([(int) $_SESSION['uid']]);
    $row = $st->fetch();
    if (!$row || !password_verify((string) ($_POST['cur'] ?? ''), (string) $row['pass'])) {
        out(['error' => 'Current password is wrong'], 400);
    }
    $new = (string) ($_POST['new'] ?? '');
    if (strlen($new) < 10) {
        out(['error' => 'New password needs at least 10 characters'], 400);
    }
    $db->prepare('UPDATE admins SET pass = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), (int) $row['id']]);
    out(['ok' => 1]);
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
