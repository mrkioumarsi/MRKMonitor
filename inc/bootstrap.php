<?php
declare(strict_types=1);

define('ROOT', dirname(__DIR__));

if (!is_file(__DIR__ . '/config.php')) {
    $to = (defined('UP') ? UP : '') . 'install/';
    header('Location: ' . $to);
    exit;
}

header('X-Frame-Options: DENY');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Robots-Tag: noindex, nofollow, noarchive');

function request_is_https(): bool
{
    $https = strtolower((string) ($_SERVER['HTTPS'] ?? ''));
    if ($https !== '' && $https !== 'off') {
        return true;
    }
    if (strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') {
        return true;
    }
    if (strtolower((string) ($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https') {
        return true;
    }
    return (int) ($_SERVER['SERVER_PORT'] ?? 0) === 443;
}

function expire_cookie(string $name, string $path, bool $secure): void
{
    setcookie($name, '', [
        'expires' => time() - 42000,
        'path' => $path,
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function session_dir(): string
{
    $candidates = [dirname(ROOT) . '/.mrk-sessions', ROOT . '/.mrk-sessions'];
    $root = realpath(ROOT) ?: ROOT;
    foreach ($candidates as $dir) {
        if (!is_dir($dir)) {
            @mkdir($dir, 0700, true);
        }
        if (!is_dir($dir) || !is_writable($dir)) {
            continue;
        }
        $real = realpath($dir) ?: $dir;
        if (str_starts_with($real, $root)) {
            @file_put_contents($dir . '/.htaccess', "Require all denied\n");
        }
        return $dir;
    }
    return '';
}

function mrk_session(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        $secure = request_is_https();
        $life = 60 * 60 * 24 * 30;
        $save = session_dir();
        if ($save !== '') {
            ini_set('session.save_path', $save);
        }
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        ini_set('session.cookie_httponly', '1');
        ini_set('session.cookie_secure', $secure ? '1' : '0');
        ini_set('session.cookie_samesite', 'Lax');
        ini_set('session.cookie_lifetime', (string) $life);
        ini_set('session.gc_maxlifetime', (string) $life);
        session_name('monsid');
        session_set_cookie_params([
            'lifetime' => $life,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();
        setcookie(session_name(), session_id(), [
            'expires' => time() + $life,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
    $_SESSION['csrf'] ??= bin2hex(random_bytes(16));
}

function e($s): string
{
    return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $c = require __DIR__ . '/config.php';
        $pdo = new PDO(
            'mysql:host=' . $c['host'] . ';dbname=' . $c['name'] . ';charset=utf8mb4',
            $c['user'],
            $c['pass'],
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
    }
    return $pdo;
}

function mrk_tz(): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $tz = 'UTC';
    try {
        $st = db()->prepare('SELECT v FROM settings WHERE k = ?');
        $st->execute(['tz']);
        $got = (string) $st->fetchColumn();
        if ($got !== '' && in_array($got, timezone_identifiers_list(), true)) {
            $tz = $got;
        }
    } catch (Throwable $e) {
    }
    date_default_timezone_set($tz);
}

function ensure_schema(): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $db = db();
    $db->exec('CREATE TABLE IF NOT EXISTS settings (k VARCHAR(40) PRIMARY KEY, v TEXT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    $db->exec('CREATE TABLE IF NOT EXISTS admins (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(30) NOT NULL UNIQUE, pass VARCHAR(255) NOT NULL, totp_secret VARCHAR(64) NOT NULL DEFAULT \'\', totp_on TINYINT(1) NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    $db->exec("CREATE TABLE IF NOT EXISTS locks (
        scope VARCHAR(16) NOT NULL,
        ip VARCHAR(45) NOT NULL,
        strikes INT UNSIGNED NOT NULL DEFAULT 0,
        tries INT UNSIGNED NOT NULL DEFAULT 0,
        seen INT UNSIGNED NOT NULL DEFAULT 0,
        until INT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (scope, ip)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $db->exec('CREATE TABLE IF NOT EXISTS visits (day DATE NOT NULL PRIMARY KEY, n INT UNSIGNED NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    $db->exec("CREATE TABLE IF NOT EXISTS servers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        host VARCHAR(190) NOT NULL DEFAULT '',
        ip VARCHAR(190) NOT NULL DEFAULT '',
        api_key CHAR(48) NOT NULL,
        interval_sec INT NOT NULL DEFAULT 60,
        os VARCHAR(120) NOT NULL DEFAULT '',
        os_family VARCHAR(40) NOT NULL DEFAULT '',
        last_seen INT UNSIGNED NOT NULL DEFAULT 0,
        created_at INT UNSIGNED NOT NULL DEFAULT 0,
        sort_order INT NOT NULL DEFAULT 0,
        UNIQUE KEY api_key (api_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $db->exec("CREATE TABLE IF NOT EXISTS metrics (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        server_id INT NOT NULL,
        ts INT UNSIGNED NOT NULL,
        cpu FLOAT NOT NULL DEFAULT 0,
        load1 FLOAT NOT NULL DEFAULT 0,
        load5 FLOAT NOT NULL DEFAULT 0,
        load15 FLOAT NOT NULL DEFAULT 0,
        cores INT NOT NULL DEFAULT 0,
        mem_total BIGINT NOT NULL DEFAULT 0,
        mem_used BIGINT NOT NULL DEFAULT 0,
        swap_total BIGINT NOT NULL DEFAULT 0,
        swap_used BIGINT NOT NULL DEFAULT 0,
        disk_total BIGINT NOT NULL DEFAULT 0,
        disk_used BIGINT NOT NULL DEFAULT 0,
        uptime BIGINT NOT NULL DEFAULT 0,
        svc_running INT NOT NULL DEFAULT 0,
        svc_failed INT NOT NULL DEFAULT 0,
        services MEDIUMTEXT,
        failed TEXT,
        net_rx BIGINT NOT NULL DEFAULT 0,
        net_tx BIGINT NOT NULL DEFAULT 0,
        net_mbps INT NOT NULL DEFAULT 0,
        net_name VARCHAR(40) NOT NULL DEFAULT '',
        net_kind VARCHAR(16) NOT NULL DEFAULT '',
        nics TEXT NULL,
        KEY server_ts (server_id, ts)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $db->exec("CREATE TABLE IF NOT EXISTS metric_nic (
        server_id INT NOT NULL,
        ts INT UNSIGNED NOT NULL,
        name VARCHAR(40) NOT NULL,
        n INT UNSIGNED NOT NULL DEFAULT 0,
        util_sum DOUBLE NOT NULL DEFAULT 0,
        bps_sum DOUBLE NOT NULL DEFAULT 0,
        PRIMARY KEY (server_id, ts, name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $db->exec("CREATE TABLE IF NOT EXISTS metric_roll (
        server_id INT NOT NULL,
        ts INT UNSIGNED NOT NULL,
        n INT UNSIGNED NOT NULL DEFAULT 0,
        cpu_sum DOUBLE NOT NULL DEFAULT 0,
        mem_sum DOUBLE NOT NULL DEFAULT 0,
        disk_sum DOUBLE NOT NULL DEFAULT 0,
        swap_sum DOUBLE NOT NULL DEFAULT 0,
        net_sum DOUBLE NOT NULL DEFAULT 0,
        load_sum DOUBLE NOT NULL DEFAULT 0,
        PRIMARY KEY (server_id, ts)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    mrk_add_col('admins', 'totp_secret', "ALTER TABLE admins ADD totp_secret VARCHAR(64) NOT NULL DEFAULT ''");
    mrk_add_col('admins', 'totp_on', 'ALTER TABLE admins ADD totp_on TINYINT(1) NOT NULL DEFAULT 0');
    mrk_add_col('servers', 'os_family', "ALTER TABLE servers ADD os_family VARCHAR(40) NOT NULL DEFAULT ''");
    mrk_add_col('servers', 'ingest_ts', 'ALTER TABLE servers ADD ingest_ts INT UNSIGNED NOT NULL DEFAULT 0');
    mrk_add_col('servers', 'power', "ALTER TABLE servers ADD power VARCHAR(8) NOT NULL DEFAULT ''");
    mrk_add_col('servers', 'sort_order', 'ALTER TABLE servers ADD sort_order INT NOT NULL DEFAULT 0');
    mrk_add_col('servers', 'services', 'ALTER TABLE servers ADD services MEDIUMTEXT NULL');
    mrk_add_col('servers', 'svc_watch', 'ALTER TABLE servers ADD svc_watch MEDIUMTEXT NULL');
    mrk_add_col('servers', 'svc_use', 'ALTER TABLE servers ADD svc_use MEDIUMTEXT NULL');
    mrk_add_col('servers', 'mon', 'ALTER TABLE servers ADD mon TINYINT(1) NOT NULL DEFAULT 1');
    mrk_add_col('servers', 'agent_ver', "ALTER TABLE servers ADD agent_ver VARCHAR(16) NOT NULL DEFAULT ''");
    mrk_add_col('servers', 'log_state', 'ALTER TABLE servers ADD log_state MEDIUMTEXT NULL');
    mrk_add_col('servers', 'term_state', 'ALTER TABLE servers ADD term_state MEDIUMTEXT NULL');
    mrk_add_col('servers', 'term_login', 'ALTER TABLE servers ADD term_login TEXT NULL');
    mrk_add_col('servers', 'failed', 'ALTER TABLE servers ADD failed TEXT NULL');
    mrk_add_col('metrics', 'net_rx', 'ALTER TABLE metrics ADD net_rx BIGINT NOT NULL DEFAULT 0');
    mrk_add_col('metrics', 'net_tx', 'ALTER TABLE metrics ADD net_tx BIGINT NOT NULL DEFAULT 0');
    mrk_add_col('metrics', 'net_mbps', 'ALTER TABLE metrics ADD net_mbps INT NOT NULL DEFAULT 0');
    mrk_add_col('metrics', 'net_name', "ALTER TABLE metrics ADD net_name VARCHAR(40) NOT NULL DEFAULT ''");
    mrk_add_col('metrics', 'net_kind', "ALTER TABLE metrics ADD net_kind VARCHAR(16) NOT NULL DEFAULT ''");
    mrk_add_col('metrics', 'nics', 'ALTER TABLE metrics ADD nics TEXT NULL');
    mrk_widen_ip();
}

function mrk_add_col(string $table, string $column, string $sql): void
{
    $safe = str_replace('`', '', $table);
    foreach (db()->query('SHOW COLUMNS FROM `' . $safe . '`') as $col) {
        if ((string) $col['Field'] === $column) {
            return;
        }
    }
    db()->exec($sql);
}

function mrk_widen_ip(): void
{
    foreach (db()->query('SHOW COLUMNS FROM servers') as $col) {
        if ((string) $col['Field'] === 'ip' && stripos((string) $col['Type'], 'varchar(190)') === false) {
            db()->exec("ALTER TABLE servers MODIFY ip VARCHAR(190) NOT NULL DEFAULT ''");
        }
    }
}

function os_families(): array
{
    return [
        'Ubuntu', 'Debian', 'Linux Mint', 'Pop!_OS', 'Raspberry Pi OS',
        'RHEL', 'CentOS', 'Rocky Linux', 'AlmaLinux', 'Fedora', 'Oracle Linux',
        'Amazon Linux', 'openSUSE', 'SLES', 'Alpine', 'Arch Linux', 'Manjaro',
        'Kali Linux', 'Other Linux',
    ];
}

function current_admin(): ?array
{
    if (empty($_SESSION['uid'])) {
        return null;
    }
    $st = db()->prepare('SELECT id, username, pass, totp_secret, totp_on FROM admins WHERE id = ?');
    $st->execute([(int) $_SESSION['uid']]);
    $row = $st->fetch();
    return $row ?: null;
}

function settings_all(): array
{
    ensure_schema();
    return db()->query('SELECT k, v FROM settings')->fetchAll(PDO::FETCH_KEY_PAIR);
}

function app_base(): string
{
    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? ''));
    $dir = rtrim(str_replace('\\', '/', dirname($script)), '/');
    foreach (['/admin', '/api', '/install', '/agent'] as $tail) {
        if (str_ends_with($dir, $tail)) {
            $dir = rtrim(str_replace('\\', '/', dirname($dir)), '/');
            break;
        }
    }
    if ($dir === '/' || $dir === '.' || $dir === '') {
        return '';
    }
    return $dir;
}

function tz_choices(): array
{
    $now = new DateTime('now', new DateTimeZone('UTC'));
    $rows = [];
    foreach (timezone_identifiers_list() as $id) {
        $off = (new DateTimeZone($id))->getOffset($now);
        $sign = $off < 0 ? '-' : '+';
        $abs = abs($off);
        $rows[] = [
            'id' => $id,
            'off' => $off,
            'label' => sprintf('UTC%s%02d:%02d  %s', $sign, intdiv($abs, 3600), intdiv($abs % 3600, 60), str_replace('_', ' ', $id)),
        ];
    }
    usort($rows, static function (array $a, array $b): int {
        return $a['off'] <=> $b['off'] ?: strcmp($a['label'], $b['label']);
    });
    return array_map(static function (array $row): array {
        return ['id' => $row['id'], 'label' => $row['label']];
    }, $rows);
}

function brand_href(string $kind): string
{
    $v = rawurlencode((string) (settings_all()['icon_v'] ?? '1'));
    $pick = [
        'logo' => ['uploads/brand-192.png', 'assets/icon.svg'],
        'favicon' => ['uploads/favicon.png', 'assets/icon.svg'],
        'touch' => ['uploads/brand-180.png', 'assets/icon-180.png'],
        '192' => ['uploads/brand-192.png', 'assets/icon-192.png'],
        '512' => ['uploads/brand-512.png', 'assets/icon-512.png'],
    ];
    foreach ($pick[$kind] ?? $pick['logo'] as $rel) {
        if (is_file(ROOT . '/' . $rel)) {
            return $rel . '?v=' . $v;
        }
    }
    return 'assets/icon.svg?v=' . $v;
}

function mrk_square_png(string $tmp, string $dest, int $size): bool
{
    if (!function_exists('imagecreatetruecolor')) {
        return false;
    }
    $info = @getimagesize($tmp);
    if (!$info) {
        return false;
    }
    $src = match ((int) $info[2]) {
        IMAGETYPE_PNG => @imagecreatefrompng($tmp),
        IMAGETYPE_JPEG => @imagecreatefromjpeg($tmp),
        IMAGETYPE_WEBP => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($tmp) : false,
        IMAGETYPE_GIF => @imagecreatefromgif($tmp),
        default => false,
    };
    if (!$src) {
        return false;
    }
    $w = imagesx($src);
    $h = imagesy($src);
    $side = min($w, $h);
    $out = imagecreatetruecolor($size, $size);
    imagealphablending($out, false);
    imagesavealpha($out, true);
    $clear = imagecolorallocatealpha($out, 0, 0, 0, 127);
    imagefilledrectangle($out, 0, 0, $size, $size, $clear);
    imagecopyresampled($out, $src, 0, 0, (int) (($w - $side) / 2), (int) (($h - $side) / 2), $size, $size, $side, $side);
    $ok = imagepng($out, $dest);
    imagedestroy($src);
    imagedestroy($out);
    return $ok;
}

function site_url(): string
{
    $scheme = request_is_https() ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    return $scheme . '://' . $host . app_base();
}

function lock_span(int $strike): int
{
    if ($strike <= 1) {
        return 3600;
    }
    if ($strike === 2) {
        return 12 * 3600;
    }
    if ($strike === 3) {
        return 24 * 3600;
    }
    $shift = min(2, max(0, $strike - 4));
    return (7 * 86400) << $shift;
}

function client_ip(): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    return strlen($ip) > 45 ? substr($ip, 0, 45) : $ip;
}

function lock_wait(string $scope): int
{
    ensure_schema();
    $st = db()->prepare('SELECT until FROM locks WHERE scope = ? AND ip = ?');
    $st->execute([$scope, client_ip()]);
    $wait = (int) $st->fetchColumn() - time();
    return $wait > 0 ? $wait : 0;
}

function lock_fail(string $scope): int
{
    ensure_schema();
    $ip = client_ip();
    $db = db();
    $db->beginTransaction();
    try {
        $db->prepare('INSERT IGNORE INTO locks (scope, ip, strikes, tries, seen, until) VALUES (?, ?, 0, 0, 0, 0)')->execute([$scope, $ip]);
        $st = $db->prepare('SELECT strikes, tries, seen, until FROM locks WHERE scope = ? AND ip = ? FOR UPDATE');
        $st->execute([$scope, $ip]);
        $row = $st->fetch() ?: ['strikes' => 0, 'tries' => 0, 'seen' => 0, 'until' => 0];
        $now = time();
        $until = (int) $row['until'];
        if ($until > $now) {
            $db->commit();
            return $until - $now;
        }
        $tries = (int) $row['tries'];
        $seen = (int) $row['seen'];
        mrk_tz();
        if ($seen > 0 && date('Y-m-d', $seen) !== date('Y-m-d')) {
            $tries = 0;
        }
        $tries++;
        $strikes = (int) $row['strikes'];
        $wait = 0;
        if ($tries >= 5) {
            $strikes++;
            $tries = 0;
            $wait = lock_span($strikes);
            $until = $now + $wait;
        } else {
            $until = 0;
        }
        $db->prepare('UPDATE locks SET strikes = ?, tries = ?, seen = ?, until = ? WHERE scope = ? AND ip = ?')
            ->execute([$strikes, $tries, $now, $until, $scope, $ip]);
        $db->commit();
        return $wait;
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $e;
    }
}

function lock_clear(string $scope): void
{
    try {
        ensure_schema();
        db()->prepare('DELETE FROM locks WHERE scope = ? AND ip = ?')->execute([$scope, client_ip()]);
    } catch (Throwable $e) {
    }
}

function track_visit(): void
{
    try {
        mrk_tz();
        $day = date('Y-m-d');
        if (($_COOKIE['mv'] ?? '') === $day) {
            return;
        }
        $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
        if ($ua === '' || preg_match('/bot|crawl|spider|slurp|preview|wget|curl/i', $ua)) {
            return;
        }
        ensure_schema();
        db()->prepare('INSERT INTO visits (day, n) VALUES (?, 1) ON DUPLICATE KEY UPDATE n = n + 1')->execute([$day]);
        setcookie('mv', $day, [
            'expires' => strtotime('tomorrow'),
            'path' => '/',
            'secure' => request_is_https(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    } catch (Throwable $e) {
    }
}

function visit_stats(): array
{
    mrk_tz();
    ensure_schema();
    $from = date('Y-m-d', strtotime('-29 days'));
    $st = db()->prepare('SELECT day, n FROM visits WHERE day >= ? ORDER BY day');
    $st->execute([$from]);
    $map = [];
    foreach ($st->fetchAll() as $row) {
        $map[(string) $row['day']] = (int) $row['n'];
    }
    $days = [];
    $today = date('Y-m-d');
    $week = 0;
    $month = 0;
    for ($i = 29; $i >= 0; $i--) {
        $day = date('Y-m-d', strtotime('-' . $i . ' days'));
        $n = $map[$day] ?? 0;
        $days[] = ['day' => $day, 'n' => $n];
        $month += $n;
        if ($i < 7) {
            $week += $n;
        }
    }
    return [
        'today' => $map[$today] ?? 0,
        'week' => $week,
        'month' => $month,
        'days' => $days,
    ];
}

function term_state_mutate(int $id, callable $fn): array
{
    $db = db();
    $db->beginTransaction();
    try {
        $st = $db->prepare('SELECT term_state FROM servers WHERE id = ? FOR UPDATE');
        $st->execute([$id]);
        $sv = $st->fetch();
        if (!$sv) {
            $db->rollBack();
            return ['missing' => 1];
        }
        $state = json_decode((string) ($sv['term_state'] ?? ''), true);
        if (!is_array($state)) {
            $state = [];
        }
        $pack = $fn($state);
        if (!is_array($pack)) {
            $pack = [];
        }
        $next = $pack['state'] ?? $state;
        if (!is_array($next)) {
            $next = [];
        }
        $db->prepare('UPDATE servers SET term_state = ? WHERE id = ?')->execute([
            json_encode($next, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            $id,
        ]);
        $db->commit();
        $extra = $pack['extra'] ?? [];
        return is_array($extra) ? $extra : [];
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $e;
    }
}

function log_path_ok(string $p): bool
{
    return strlen($p) <= 240
        && str_starts_with($p, '/')
        && !str_contains($p, '..')
        && (bool) preg_match('#^/[A-Za-z0-9_./@+-]+$#', $p);
}

function watch_health(array $s): string
{
    $watch = json_decode((string) ($s['svc_watch'] ?? ''), true);
    if (!is_array($watch) || !$watch) {
        return 'good';
    }
    $failed = json_decode((string) ($s['failed'] ?? ''), true);
    $down = [];
    if (is_array($failed)) {
        foreach ($failed as $name) {
            $down[(string) $name] = 1;
        }
    }
    $use = json_decode((string) ($s['svc_use'] ?? ''), true);
    $by = [];
    if (is_array($use)) {
        foreach ($use as $row) {
            if (is_array($row) && isset($row['name'])) {
                $by[(string) $row['name']] = $row;
            }
        }
    }
    $warn = false;
    foreach ($watch as $name) {
        $name = (string) $name;
        if (isset($down[$name])) {
            return 'critical';
        }
        $row = $by[$name] ?? null;
        $cpu = is_array($row) ? (float) ($row['cpu'] ?? -1) : -1;
        $mem = is_array($row) ? (float) ($row['mem'] ?? -1) : -1;
        $peak = max($cpu, $mem);
        if ($peak >= 90) {
            return 'critical';
        }
        if ($peak >= 75) {
            $warn = true;
        }
    }
    return $warn ? 'warning' : 'good';
}

function server_status(array $s): string
{
    if (!(int) $s['last_seen']) {
        return 'pending';
    }
    $power = (string) ($s['power'] ?? '');
    if ($power === 'off') {
        return 'off';
    }
    if ($power === 'stop') {
        return 'stopped';
    }
    $limit = (int) $s['interval_sec'] * 2.5 + 30;
    return (time() - (int) $s['last_seen']) > $limit ? 'down' : 'online';
}

function latest_metric(int $id): ?array
{
    $st = db()->prepare('SELECT * FROM metrics WHERE server_id = ? ORDER BY ts DESC LIMIT 1');
    $st->execute([$id]);
    $row = $st->fetch();
    return $row ?: null;
}

function kb_bytes(int|float|string $kb): int
{
    return (int) round(((float) $kb) * 1024);
}

function normalize_nics(mixed $raw): array
{
    if (!is_array($raw)) {
        return [];
    }
    $out = [];
    $seen = [];
    foreach ($raw as $nic) {
        if (!is_array($nic)) {
            continue;
        }
        $name = substr((string) preg_replace('/[^A-Za-z0-9_.:-]/', '', (string) ($nic['name'] ?? '')), 0, 40);
        if ($name === '' || $name === 'lo' || $name === 'none' || isset($seen[$name])) {
            continue;
        }
        $seen[$name] = 1;
        $kind = (string) ($nic['kind'] ?? '');
        if (!in_array($kind, ['Ethernet', 'Wi-Fi'], true)) {
            $kind = 'Ethernet';
        }
        $out[] = [
            'name' => $name,
            'kind' => $kind,
            'rx' => max(0, min(1000000000000, (int) ($nic['rx'] ?? 0))),
            'tx' => max(0, min(1000000000000, (int) ($nic['tx'] ?? 0))),
            'mbps' => max(0, min(1000000, (int) ($nic['mbps'] ?? 0))),
            'up' => array_key_exists('up', $nic) ? (!empty($nic['up']) ? 1 : 0) : null,
        ];
        if (count($out) >= 8) {
            break;
        }
    }
    return $out;
}

function server_public(array $s, ?array $m, bool $withKey = false): array
{
    $status = server_status($s);
    $health = $status === 'online' ? watch_health($s) : ($status === 'pending' ? 'pending' : 'offline');
    $out = [
        'id' => (int) $s['id'],
        'name' => (string) $s['name'],
        'host' => (string) $s['host'],
        'ip' => (string) $s['ip'],
        'os' => (string) $s['os'],
        'os_family' => (string) ($s['os_family'] ?? ''),
        'interval_sec' => (int) $s['interval_sec'],
        'last_seen' => (int) $s['last_seen'],
        'status' => $status,
        'health' => $health,
        'mon' => (int) ($s['mon'] ?? 1) === 0 ? 0 : 1,
        'agent_ver' => (string) ($s['agent_ver'] ?? ''),
        'm' => null,
    ];
    if ($withKey) {
        $out['key'] = (string) $s['api_key'];
        $out['base'] = site_url();
    }
    if ($m && ($status === 'off' || $status === 'stopped' || $status === 'down')) {
        $m['cpu'] = 0;
        $m['load1'] = 0;
        $m['load5'] = 0;
        $m['load15'] = 0;
        $m['mem_used'] = 0;
        $m['swap_used'] = 0;
        $m['disk_used'] = 0;
        $m['uptime'] = 0;
        $m['net_rx'] = 0;
        $m['net_tx'] = 0;
    }
    $nics = [];
    if ($m) {
        if (!empty($m['nics'])) {
            $decoded = json_decode((string) $m['nics'], true);
            $nics = normalize_nics(is_array($decoded) ? $decoded : []);
        }
        if (!$nics && !empty($m['net_name']) && (string) $m['net_name'] !== 'none') {
            $nics = normalize_nics([[
                'name' => $m['net_name'],
                'kind' => $m['net_kind'] ?? '',
                'rx' => $m['net_rx'] ?? 0,
                'tx' => $m['net_tx'] ?? 0,
                'mbps' => $m['net_mbps'] ?? 0,
            ]]);
        }
        if ($status === 'off' || $status === 'stopped' || $status === 'down') {
            foreach ($nics as $i => $nic) {
                $nics[$i]['rx'] = 0;
                $nics[$i]['tx'] = 0;
                $nics[$i]['up'] = 0;
            }
        }
    }
    if ($m) {
        $out['m'] = [
            'ts' => (int) $m['ts'],
            'cpu' => (float) $m['cpu'],
            'load1' => (float) $m['load1'],
            'load5' => (float) $m['load5'],
            'load15' => (float) $m['load15'],
            'cores' => (int) $m['cores'],
            'mem_total' => kb_bytes($m['mem_total']),
            'mem_used' => kb_bytes($m['mem_used']),
            'swap_total' => kb_bytes($m['swap_total']),
            'swap_used' => kb_bytes($m['swap_used']),
            'disk_total' => (int) $m['disk_total'],
            'disk_used' => (int) $m['disk_used'],
            'uptime' => (int) $m['uptime'],
            'net_rx' => (int) ($m['net_rx'] ?? 0),
            'net_tx' => (int) ($m['net_tx'] ?? 0),
            'net_mbps' => (int) ($m['net_mbps'] ?? 0),
            'net_name' => (string) ($m['net_name'] ?? ''),
            'net_kind' => (string) ($m['net_kind'] ?? ''),
            'nics' => $nics,
            'svc_running' => (int) $m['svc_running'],
            'svc_failed' => (int) $m['svc_failed'],
        ];
    }
    return $out;
}

function server_list(bool $withKey = false): array
{
    ensure_schema();
    $rows = db()->query('SELECT * FROM servers ORDER BY sort_order ASC, id DESC')->fetchAll();
    $out = [];
    $counts = ['all' => 0, 'good' => 0, 'warning' => 0, 'critical' => 0, 'offline' => 0, 'pending' => 0];
    foreach ($rows as $s) {
        $row = server_public($s, latest_metric((int) $s['id']), $withKey);
        $counts['all']++;
        if (isset($counts[$row['health']])) {
            $counts[$row['health']]++;
        }
        $out[] = $row;
    }
    return ['servers' => $out, 'counts' => $counts];
}

if (defined('ADMIN')) {
    mrk_session();
    $dead = gmdate('D, d M Y H:i:s', time() - 42000) . ' GMT';
    $secureFlag = request_is_https() ? '; secure' : '';
    foreach (['/admin', '/admin/'] as $path) {
        header(
            'Set-Cookie: monsid=deleted; expires=' . $dead . '; Max-Age=0; path=' . $path . $secureFlag . '; HttpOnly; SameSite=Lax',
            false
        );
    }
}

require_once __DIR__ . '/totp.php';
mrk_tz();
ensure_schema();
