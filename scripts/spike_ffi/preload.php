<?php
// In web SAPIs, ffi.enable=preload only lets *preloaded* PHP code call FFI.
// So the binding must live in a file loaded through opcache.preload.
function spike_abs(int $value): int
{
    return \FFI::scope('spike')->abs($value);
}
