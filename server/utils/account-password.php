<?php
declare(strict_types=1);

// Hash account passwords with Argon2id when the PHP build supports it; otherwise protect bcrypt from its 72-byte cutoff.
function hashAccountPassword(string $password): string
{
    if (in_array('argon2id', password_algos(), true)) {
        return password_hash($password, PASSWORD_ARGON2ID);
    }

    if (strlen($password) > 72) {
        return 'homecare-sha256:' . password_hash(hash('sha256', $password), PASSWORD_DEFAULT);
    }

    return password_hash($password, PASSWORD_DEFAULT);
}

// Verify both current hashes and legacy hashes; a legacy bcrypt hash cannot safely verify a password beyond byte 72.
function verifyAccountPassword(string $password, string $storedHash): bool
{
    $prehashPrefix = 'homecare-sha256:';
    if (str_starts_with($storedHash, $prehashPrefix)) {
        return password_verify(hash('sha256', $password), substr($storedHash, strlen($prehashPrefix)));
    }

    $algorithm = password_get_info($storedHash)['algoName'] ?? '';
    if (strlen($password) > 72 && $algorithm === 'bcrypt') {
        return false;
    }

    return password_verify($password, $storedHash);
}

// Upgrade legacy/default hashes after a successful login when the current PHP build supports Argon2id.
function accountPasswordNeedsRehash(string $storedHash): bool
{
    $prehashPrefix = 'homecare-sha256:';
    if (str_starts_with($storedHash, $prehashPrefix)) {
        if (in_array('argon2id', password_algos(), true)) return true;
        return password_needs_rehash(substr($storedHash, strlen($prehashPrefix)), PASSWORD_DEFAULT);
    }

    $algorithm = in_array('argon2id', password_algos(), true) ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    return password_needs_rehash($storedHash, $algorithm);
}
