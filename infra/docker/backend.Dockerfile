# Pinned: FrankenPHP 1.14.1 (security release, bundles Mercure 1.1.7) on PHP 8.5.13.
FROM dunglas/frankenphp:1.14.1-php8.5.13-trixie

RUN install-php-extensions pdo_pgsql intl opcache zip redis pcov ffi \
 && apt-get update && apt-get install -y --no-install-recommends git unzip \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Fail the build if the base image ever drops below the patched releases.
RUN php -r 'exit(version_compare(PHP_VERSION, "8.5.13", ">=") ? 0 : 1);' \
 && frankenphp version | grep -Eq 'v?1\.(1[4-9]|[2-9][0-9])\.' \
 && php -m | grep -qi '^FFI$'

COPY infra/docker/php.ini /usr/local/etc/php/conf.d/zz-tarifkern.ini
WORKDIR /app
ENV APP_RUNTIME_MODE=web \
    COMPOSER_ALLOW_SUPERUSER=1
CMD ["frankenphp", "run", "--config", "/etc/tarifkern/Caddyfile"]
