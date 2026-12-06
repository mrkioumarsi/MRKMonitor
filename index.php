<?php
declare(strict_types=1);

define('UP', '');
const ADMIN = true;
require __DIR__ . '/inc/bootstrap.php';

header("Content-Security-Policy: default-src 'self'; script-src 'self' https://code.jquery.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src https://fonts.gstatic.com https://cdnjs.cloudflare.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'");

$sv = settings_all();
$me = !empty($_SESSION['uid']) ? current_admin() : null;
$in = $me !== null;
$pwaName = ($sv['short_name'] ?? '') ?: 'Monitor';
$color = $sv['theme_color'] ?? '#6c5ce7';
$brand = trim((string) ($sv['app_name'] ?? ''));
if ($brand === '') {
    $brand = 'MRKMonitor';
}
$cfg = [
    'csrf' => $_SESSION['csrf'],
    'totp' => $me && (int) $me['totp_on'] === 1,
    'os' => os_families(),
    'page' => 'dash',
];
?>
<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="theme-color" content="<?= e($color) ?>">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="<?= e($pwaName) ?>">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<title><?= e($pwaName) ?></title>
<link rel="manifest" href="manifest.php">
<link rel="icon" href="<?= e(brand_href('favicon')) ?>">
<link rel="apple-touch-icon" href="<?= e(brand_href('touch')) ?>">
<script src="assets/js/boot.js"></script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
<link rel="stylesheet" href="assets/css/app.css?v=48">
<link rel="stylesheet" href="assets/css/admin.css?v=48">
<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
<script src="assets/js/qr.js?v=2" defer></script>
<script src="assets/js/admin.js?v=48" defer></script>
</head>
<body data-cfg="<?= e(json_encode($cfg, JSON_UNESCAPED_UNICODE)) ?>">
<?php if (!$in): ?>
<main class="wrap">
  <form id="login" class="glass pad login">
    <img class="logo" src="<?= e(brand_href('logo')) ?>" alt="">
    <h1>Welcome back</h1>
    <p class="muted">Sign in to watch your servers.</p>
    <p class="err" id="lock" hidden></p>
    <label class="f"><span>Username</span><input name="user" autocomplete="username" required autofocus></label>
    <label class="f"><span>Password</span><input name="pass" type="password" autocomplete="current-password" required></label>
    <label class="f" id="code-row" hidden><span>Authenticator code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*"></label>
    <button class="btn pri block">Sign in</button>
  </form>
</main>
<?php else: ?>
<div class="shell">
  <aside class="side glass" id="menu-panel">
    <div class="brand"><img src="<?= e(brand_href('logo')) ?>" alt=""><b><?= e($brand) ?></b></div>
    <nav id="nav" aria-label="Sections"></nav>
    <div class="foot">
      <button class="btn" id="mode" type="button"><i class="fa-solid fa-circle-half-stroke"></i><span>Light / dark</span></button>
      <button class="btn" id="out" type="button"><i class="fa-solid fa-right-from-bracket"></i><span>Sign out</span></button>
    </div>
  </aside>
  <section class="content">
    <header class="top"><h1 id="title"></h1><div id="actions"></div></header>
    <div id="main"></div>
  </section>
  <button class="menu-fab" id="menu" type="button" aria-controls="menu-panel" aria-expanded="false"><span></span><span></span><span></span></button>
  <button class="add-fab" id="add-fab" type="button" hidden aria-expanded="false"><span class="plus"><span></span><span></span></span></button>
</div>
<?php endif ?>
<div id="toast" role="status" aria-live="polite"></div>
</body>
</html>
