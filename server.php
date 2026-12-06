<?php
declare(strict_types=1);

define('UP', '');
const ADMIN = true;
require __DIR__ . '/inc/bootstrap.php';

header("Content-Security-Policy: default-src 'self'; script-src 'self' https://code.jquery.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src https://fonts.gstatic.com https://cdnjs.cloudflare.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'");

if (empty($_SESSION['uid'])) {
    header('Location: ./');
    exit;
}

$id = (int) ($_GET['id'] ?? 0);
$sv = settings_all();
$me = current_admin();
$pwaName = ($sv['short_name'] ?? '') ?: 'Monitor';
$color = $sv['theme_color'] ?? '#6c5ce7';
$brand = trim((string) ($sv['app_name'] ?? ''));
if ($brand === '') {
    $brand = 'MRKMonitor';
}
$cfg = [
    'csrf' => $_SESSION['csrf'],
    'totp' => $me && (int) $me['totp_on'] === 1,
    'page' => 'server',
    'id' => $id,
    'tz' => (string) ($sv['tz'] ?? 'UTC'),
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
<script src="assets/js/admin.js?v=48" defer></script>
</head>
<body data-cfg="<?= e(json_encode($cfg, JSON_UNESCAPED_UNICODE)) ?>">
<div class="shell">
  <aside class="side glass" id="menu-panel">
    <div class="brand"><img src="<?= e(brand_href('logo')) ?>" alt=""><b><?= e($brand) ?></b></div>
    <nav id="nav" aria-label="Sections">
      <a class="btn" href="./"><i class="fa-solid fa-gauge-high"></i><span>Dashboard</span></a>
      <a class="btn" href="./?open=settings"><i class="fa-solid fa-gear"></i><span>Settings</span></a>
    </nav>
    <div class="foot">
      <button class="btn" id="mode" type="button"><i class="fa-solid fa-circle-half-stroke"></i><span>Light / dark</span></button>
      <button class="btn" id="out" type="button"><i class="fa-solid fa-right-from-bracket"></i><span>Sign out</span></button>
    </div>
  </aside>
  <section class="content">
    <header class="top"><div class="titles"><h1 id="title">Server</h1><p class="osline" id="sos"></p></div><div id="actions"><a class="btn back-desk" href="./"><i class="fa-solid fa-arrow-left"></i> Back</a></div></header>
    <div id="main"></div>
  </section>
  <button class="menu-fab" id="menu" type="button" aria-controls="menu-panel" aria-expanded="false"><span></span><span></span><span></span></button>
  <a class="back-fab" href="./" aria-label="Back"><i class="fa-solid fa-arrow-left"></i></a>
</div>
<div id="toast" role="status" aria-live="polite"></div>
</body>
</html>
