<?php
declare(strict_types=1);

function totp_secret(): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bytes = random_bytes(10);
    $bits = '';
    $len = strlen($bytes);
    for ($i = 0; $i < $len; $i++) {
        $bits .= str_pad(decbin(ord($bytes[$i])), 8, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 5) as $chunk) {
        if (strlen($chunk) < 5) {
            $chunk = str_pad($chunk, 5, '0', STR_PAD_RIGHT);
        }
        $out .= $alphabet[bindec($chunk)];
    }
    return $out;
}

function totp_decode(string $secret): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $secret = strtoupper((string) preg_replace('/[^A-Za-z2-7]/', '', $secret));
    $bits = '';
    $len = strlen($secret);
    for ($i = 0; $i < $len; $i++) {
        $pos = strpos($alphabet, $secret[$i]);
        if ($pos === false) {
            continue;
        }
        $bits .= str_pad(decbin($pos), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 8) as $chunk) {
        if (strlen($chunk) === 8) {
            $out .= chr(bindec($chunk));
        }
    }
    return $out;
}

function totp_code(string $secret, int $counter): string
{
    $key = totp_decode($secret);
    $bin = pack('N', 0) . pack('N', $counter);
    $hash = hash_hmac('sha1', $bin, $key, true);
    $offset = ord($hash[19]) & 0x0f;
    $value = (
        ((ord($hash[$offset]) & 0x7f) << 24)
        | ((ord($hash[$offset + 1]) & 0xff) << 16)
        | ((ord($hash[$offset + 2]) & 0xff) << 8)
        | (ord($hash[$offset + 3]) & 0xff)
    ) % 1000000;
    return str_pad((string) $value, 6, '0', STR_PAD_LEFT);
}

function totp_check(string $secret, string $code): bool
{
    $code = (string) preg_replace('/\D/', '', $code);
    if ($secret === '' || strlen($code) !== 6) {
        return false;
    }
    $now = (int) floor(time() / 30);
    for ($drift = -1; $drift <= 1; $drift++) {
        if (hash_equals(totp_code($secret, $now + $drift), $code)) {
            return true;
        }
    }
    return false;
}

function totp_uri(string $secret, string $account): string
{
    $label = rawurlencode('MRKMonitor:' . $account);
    return 'otpauth://totp/' . $label . '?secret=' . rawurlencode($secret) . '&issuer=' . rawurlencode('MRKMonitor') . '&algorithm=SHA1&digits=6&period=30';
}
