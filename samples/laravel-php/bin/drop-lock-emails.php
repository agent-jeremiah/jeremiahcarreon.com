<?php

// Composer copies each package author's email address into composer.lock.
// This repo keeps email addresses out of its files, so this script takes
// them out again. Composer runs it after each update. The lock still pins
// every package, because Composer checks it by the hash of composer.json.

$path = dirname(__DIR__).'/composer.lock';
$lock = json_decode(file_get_contents($path), false, 512, JSON_THROW_ON_ERROR);

foreach (['packages', 'packages-dev'] as $list) {
    foreach ($lock->{$list} ?? [] as $package) {
        foreach ($package->authors ?? [] as $author) {
            unset($author->email);
        }
        if (isset($package->support->email)) {
            unset($package->support->email);
        }
    }
}

$flags = JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR;
file_put_contents($path, json_encode($lock, $flags)."\n");
