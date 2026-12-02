<?php
declare(strict_types=1);

const UP = '../';
require __DIR__ . '/../inc/bootstrap.php';

header('Content-Type: text/plain; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$key = strtolower((string) ($_GET['key'] ?? ''));
$every = (int) ($_GET['every'] ?? 0);
if (!preg_match('/^[a-f0-9]{48}$/', $key) || !in_array($every, [60, 300, 900, 1800, 3600], true)) {
    http_response_code(400);
    echo "Bad install link.\n";
    exit;
}

$st = db()->prepare('SELECT id FROM servers WHERE api_key = ?');
$st->execute([$key]);
$id = (int) $st->fetchColumn();
if ($id < 1) {
    http_response_code(404);
    echo "Unknown server.\n";
    exit;
}
db()->prepare('UPDATE servers SET interval_sec = ? WHERE id = ?')->execute([$every, $id]);

$base = str_replace("'", "'\\''", site_url());
$keyQ = str_replace("'", "'\\''", $key);
echo "#!/usr/bin/env bash\n# MRKMONITOR_BOOT\nset -euo pipefail\n"
    . "[ \"\$(id -u)\" -eq 0 ] || { echo \"Run as root (sudo).\"; exit 1; }\n"
    . "command -v curl >/dev/null || { echo \"curl is required.\"; exit 1; }\n"
    . "BASE='" . $base . "'\nKEY='" . $keyQ . "'\nEVERY=" . $every . "\n"
    . "umask 077\nprintf 'BASE=%q\\nKEY=%q\\nEVERY=%q\\n' \"\$BASE\" \"\$KEY\" \"\$EVERY\" > /etc/mrkmonitor.conf\n"
    . "chmod 600 /etc/mrkmonitor.conf\numask 022\n"
    . "tmp=\$(mktemp)\ncurl -fsSL --max-time 60 \"\$BASE/agent/mrkmonitor\" -o \"\$tmp\"\n"
    . "tr -d '\\r' < \"\$tmp\" > \"\$tmp.lf\"\nmv \"\$tmp.lf\" \"\$tmp\"\n"
    . "grep -q MRKMONITOR_CLI \"\$tmp\" || { echo \"The host did not return the MRKMonitor script.\"; rm -f \"\$tmp\"; exit 1; }\n"
    . "install -m 755 \"\$tmp\" /usr/local/bin/mrkmonitor\nrm -f \"\$tmp\"\n"
    . "exec /usr/local/bin/mrkmonitor --reinstall\n";
