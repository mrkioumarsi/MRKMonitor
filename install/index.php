<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$cfgFile = $root . '/inc/config.php';
if (is_file($cfgFile)) {
    exit('Already installed. Delete the install folder.');
}

function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}

$err = '';
$done = false;
$old = ['host' => 'localhost', 'name' => '', 'user' => '', 'auser' => 'admin'];
foreach ($old as $key => $value) {
    if (isset($_POST[$key])) {
        $old[$key] = (string) $_POST[$key];
    }
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    try {
        if (PHP_VERSION_ID < 80000 || !extension_loaded('pdo_mysql')) {
            throw new RuntimeException('PHP 8.0 or newer with pdo_mysql is required.');
        }
        $auser = trim((string) ($_POST['auser'] ?? ''));
        $apass = (string) ($_POST['apass'] ?? '');
        if (!preg_match('/^\w{3,30}$/', $auser) || strlen($apass) < 10) {
            throw new RuntimeException('Username: 3-30 letters or digits. Password: at least 10 characters.');
        }
        $db = [
            'host' => trim((string) ($_POST['host'] ?? '')),
            'name' => trim((string) ($_POST['name'] ?? '')),
            'user' => trim((string) ($_POST['user'] ?? '')),
            'pass' => (string) ($_POST['pass'] ?? ''),
        ];
        if ($db['host'] === '' || $db['name'] === '' || $db['user'] === '') {
            throw new RuntimeException('Database host, name, and user are required.');
        }
        $pdo = new PDO(
            'mysql:host=' . $db['host'] . ';dbname=' . $db['name'] . ';charset=utf8mb4',
            $db['user'],
            $db['pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
        );
        $uploads = $root . '/uploads';
        if (!is_dir($uploads) && !mkdir($uploads, 0755, true)) {
            throw new RuntimeException('Could not create the uploads folder. Create it and set permission 755.');
        }
        $pdo->exec('CREATE TABLE IF NOT EXISTS settings (k VARCHAR(40) PRIMARY KEY, v TEXT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        $pdo->exec("CREATE TABLE IF NOT EXISTS admins (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(30) NOT NULL UNIQUE, pass VARCHAR(255) NOT NULL, totp_secret VARCHAR(64) NOT NULL DEFAULT '', totp_on TINYINT(1) NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->exec("CREATE TABLE IF NOT EXISTS locks (
            scope VARCHAR(16) NOT NULL,
            ip VARCHAR(45) NOT NULL,
            strikes INT UNSIGNED NOT NULL DEFAULT 0,
            tries INT UNSIGNED NOT NULL DEFAULT 0,
            seen INT UNSIGNED NOT NULL DEFAULT 0,
            until INT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (scope, ip)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->exec('CREATE TABLE IF NOT EXISTS visits (day DATE NOT NULL PRIMARY KEY, n INT UNSIGNED NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        $pdo->exec("CREATE TABLE IF NOT EXISTS servers (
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
        $pdo->exec("CREATE TABLE IF NOT EXISTS metrics (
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
            KEY server_ts (server_id, ts)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $pdo->prepare('INSERT INTO admins (username, pass) VALUES (?, ?)')->execute([
            $auser,
            password_hash($apass, PASSWORD_DEFAULT),
        ]);
        $settings = $pdo->prepare('INSERT IGNORE INTO settings (k, v) VALUES (?, ?)');
        foreach ([
            'app_name' => 'MRKMonitor',
            'short_name' => 'Monitor',
            'theme_color' => '#6c5ce7',
            'tz' => 'UTC',
        ] as $k => $v) {
            $settings->execute([$k, $v]);
        }
        $export = "<?php\ndeclare(strict_types=1);\n\nreturn " . var_export($db, true) . ";\n";
        if (file_put_contents($cfgFile, $export, LOCK_EX) === false) {
            throw new RuntimeException('Could not write inc/config.php.');
        }
        @chmod($cfgFile, 0640);
        @unlink(__FILE__);
        $done = true;
    } catch (Throwable $e) {
        $err = $e->getMessage();
    }
}
?>
<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="robots" content="noindex, nofollow">
<title>Install</title>
<script src="../assets/js/boot.js"></script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<link rel="stylesheet" href="../assets/css/app.css?v=1">
</head>
<body>
<main class="wrap">
<?php if ($done): ?>
  <div class="glass pad login">
    <img class="logo" src="../assets/icon.svg" alt="">
    <h1>Installed</h1>
    <p class="muted">The panel is ready. Delete the install folder if it is still there.</p>
    <p><a class="btn pri" href="../">Open panel</a></p>
  </div>
<?php else: ?>
  <form method="post" class="glass pad login">
    <img class="logo" src="../assets/icon.svg" alt="">
    <h1>Install</h1>
    <p class="muted">PHP 8, MySQL, and one admin account.</p>
<?php if ($err !== ''): ?>
    <p class="err"><?= h($err) ?></p>
<?php endif ?>
    <label class="f"><span>Database host</span><input name="host" value="<?= h($old['host']) ?>" required></label>
    <label class="f"><span>Database name</span><input name="name" value="<?= h($old['name']) ?>" required></label>
    <label class="f"><span>Database user</span><input name="user" value="<?= h($old['user']) ?>" required></label>
    <label class="f"><span>Database password</span><input name="pass" type="password" autocomplete="off"></label>
    <label class="f"><span>Admin username</span><input name="auser" value="<?= h($old['auser']) ?>" required></label>
    <label class="f"><span>Admin password (10+ characters)</span><input name="apass" type="password" autocomplete="new-password" required></label>
    <button class="btn pri block">Install</button>
  </form>
<?php endif ?>
</main>
</body>
</html>
