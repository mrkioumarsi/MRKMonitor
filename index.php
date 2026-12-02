<?php
declare(strict_types=1);

$installed = is_file(__DIR__ . '/inc/config.php');
if (!$installed) {
    function e($s): string
    {
        return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
    }
}
if ($installed) {
    define('UP', '');
    require __DIR__ . '/inc/bootstrap.php';
    track_visit();
    $sv = settings_all();
} else {
    $sv = [
        'name_fa' => 'مانیتور سرور',
        'name_en' => 'MRKMonitor',
        'bio_fa' => 'وضعیت سرورهای لینوکس، از یک پنل.',
        'bio_en' => 'Linux server status, in one panel.',
        'show_fa' => '1',
        'show_en' => '1',
        'show_help' => '1',
        'theme_color' => '#6c5ce7',
    ];
}

$showFa = ($sv['show_fa'] ?? '1') !== '0';
$showEn = ($sv['show_en'] ?? '1') !== '0';
if (!$showFa && !$showEn) {
    $showFa = true;
}
$langs = [];
if ($showFa) {
    $langs[] = 'fa';
}
if ($showEn) {
    $langs[] = 'en';
}
$ui = (($sv['default_lang'] ?? 'fa') === 'en') ? 'en' : 'fa';
if (!in_array($ui, $langs, true)) {
    $ui = $langs[0];
}
$fa = $ui === 'fa';
$name = trim((string) ($sv[$fa ? 'name_fa' : 'name_en'] ?? ''));
if ($name === '') {
    $name = trim((string) ($sv[$fa ? 'name_en' : 'name_fa'] ?? ''));
}
$bio = trim((string) ($sv[$fa ? 'bio_fa' : 'bio_en'] ?? ''));
$color = $sv['theme_color'] ?? '#6c5ce7';
$helpOn = ($sv['show_help'] ?? '1') !== '0';
?>
<!doctype html>
<html lang="<?= e($ui) ?>" dir="<?= $fa ? 'rtl' : 'ltr' ?>" data-langs="<?= e(implode(',', $langs)) ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="<?= e($color) ?>">
<title><?= e($name !== '' ? $name : 'MRKMonitor') ?></title>
<link rel="icon" href="assets/icon.svg">
<script src="assets/js/boot.js"></script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Vazirmatn:wght@400;600;800&display=swap">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
<link rel="stylesheet" href="assets/css/app.css?v=1">
<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
<script src="assets/js/app.js?v=1" defer></script>
</head>
<body>
<main class="wrap">
  <section class="glass pad hero">
    <img class="logo" src="assets/icon.svg" alt="">
    <h1 data-l="fa"><?= e((string) ($sv['name_fa'] ?? '')) ?></h1>
    <h1 data-l="en"><?= e((string) ($sv['name_en'] ?? '')) ?></h1>
    <p class="muted" data-l="fa"><?= e((string) ($sv['bio_fa'] ?? '')) ?></p>
    <p class="muted" data-l="en"><?= e((string) ($sv['bio_en'] ?? '')) ?></p>
    <p class="cta">
<?php if ($installed): ?>
      <a class="btn pri" href="admin/"><i class="fa-solid fa-gauge-high"></i> <span data-l="fa">ورود به پنل</span><span data-l="en">Open panel</span></a>
<?php else: ?>
      <a class="btn pri" href="install/"><i class="fa-solid fa-wrench"></i> <span data-l="fa">نصب</span><span data-l="en">Install</span></a>
<?php endif ?>
    </p>
  </section>
</main>
<nav class="bar glass" aria-label="tools">
  <button class="btn" id="theme" type="button" data-fa="حالت شب و روز" data-en="Light and dark"><i class="fa-solid fa-circle-half-stroke"></i></button>
<?php if (count($langs) > 1): ?>
  <button class="btn" id="lang" type="button">EN</button>
<?php endif ?>
<?php if ($helpOn): ?>
  <button class="btn" id="help" type="button" data-fa="راهنما" data-en="Help"><i class="fa-solid fa-circle-question"></i></button>
<?php endif ?>
</nav>
<div class="modal" id="help-box" hidden>
  <div class="glass pad help">
    <h2 data-l="fa">راهنما</h2>
    <h2 data-l="en">Help</h2>
    <p class="muted" data-l="fa">از پنل یک سرور بسازید، دستور نصب ایجنت را روی لینوکس اجرا کنید، و وضعیت CPU، حافظه، دیسک و سرویس‌ها را ببینید. بروزرسانی از تنظیمات و گیت‌هاب انجام می‌شود.</p>
    <p class="muted" data-l="en">Add a server in the panel, run the agent command on Linux, then watch CPU, memory, disk, and services. Updates come from GitHub in Settings.</p>
    <p><a href="https://github.com/mrkioumarsi/MRKMonitor" target="_blank" rel="noopener">github.com/mrkioumarsi/MRKMonitor</a></p>
    <button class="btn pri" id="help-close" type="button"><span data-l="fa">بستن</span><span data-l="en">Close</span></button>
  </div>
</div>
</body>
</html>
