<?php
declare(strict_types=1);

const UP = '../';
require __DIR__ . '/../inc/bootstrap.php';

$s = settings_all();
$base = app_base();
$color = $s['theme_color'] ?? '#6c5ce7';
$name = ($s['app_name'] ?? '') ?: 'MRKMonitor';
$short = ($s['short_name'] ?? '') ?: 'Monitor';
$icons = [[
    'src' => $base . '/assets/icon.svg',
    'sizes' => 'any',
    'type' => 'image/svg+xml',
    'purpose' => 'any',
]];
if (is_file(ROOT . '/uploads/icon-512.png')) {
    $bust = rawurlencode((string) (($s['icon'] ?? '') !== '' ? $s['icon'] : '1'));
    $icons = [
        ['src' => $base . '/uploads/icon-192.png?v=' . $bust, 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
        ['src' => $base . '/uploads/icon-512.png?v=' . $bust, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
    ];
}

header('Content-Type: application/manifest+json; charset=utf-8');
echo json_encode([
    'id' => $base . '/admin/',
    'name' => $name,
    'short_name' => $short,
    'start_url' => $base . '/admin/',
    'scope' => $base . '/admin/',
    'display' => 'standalone',
    'background_color' => '#f3f0ff',
    'theme_color' => $color,
    'icons' => $icons,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
