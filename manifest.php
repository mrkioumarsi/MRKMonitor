<?php
declare(strict_types=1);

define('UP', '');
require __DIR__ . '/inc/bootstrap.php';

$s = settings_all();
$base = app_base();
$color = $s['theme_color'] ?? '#6c5ce7';
$name = ($s['app_name'] ?? '') ?: 'MRKMonitor';
$short = ($s['short_name'] ?? '') ?: 'Monitor';
$bust = '2';
$icons = [
    ['src' => $base . '/assets/icon-192.png?v=' . $bust, 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
    ['src' => $base . '/assets/icon-512.png?v=' . $bust, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
    ['src' => $base . '/assets/icon-512.png?v=' . $bust, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'],
];

header('Content-Type: application/manifest+json; charset=utf-8');
header('X-Robots-Tag: noindex, nofollow, noarchive');
echo json_encode([
    'id' => $base . '/',
    'name' => $name,
    'short_name' => $short,
    'start_url' => $base . '/',
    'scope' => $base . '/',
    'display' => 'standalone',
    'orientation' => 'any',
    'background_color' => '#f3f0ff',
    'theme_color' => $color,
    'icons' => $icons,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
