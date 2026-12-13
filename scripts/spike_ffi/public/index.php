<?php
// Worker-mode script: one long-lived PHP thread serves many requests.
$handler = static function (): void {
    header('Content-Type: text/plain');
    try {
        echo spike_abs(-42) === 42 ? 'ok' : 'wrong';
    } catch (\Throwable $e) {
        echo 'error: '.$e::class.': '.$e->getMessage();
    }
};
while (frankenphp_handle_request($handler)) {
}
