# Production image: one image for app, worker, outbox and carriers, like the dev one,
# but with the code baked in, no dev dependencies, no pcov, no FFI, no Composer,
# and FrankenPHP running as an unprivileged user.
#
# The frontend (including the WASM kernel) is built on the host first: `make wasm`,
# then `pnpm build` in frontend/ (`make prod-build` does both).

FROM dunglas/frankenphp:1.14.1-php8.5.13-trixie AS base
RUN install-php-extensions pdo_pgsql intl opcache redis
COPY infra/docker/php.ini /usr/local/etc/php/conf.d/zz-tarifkern.ini
COPY infra/docker/php.prod.ini /usr/local/etc/php/conf.d/zz-tarifkern-prod.ini
WORKDIR /app

FROM base AS vendor
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY backend/composer.json backend/composer.lock backend/symfony.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist --no-progress
# The authoritative classmap needs the application's own classes, so it is written after src/ is in.
COPY backend/src ./src
RUN composer dump-autoload --no-dev --classmap-authoritative --no-interaction

FROM base AS runtime
ENV APP_ENV=prod \
    APP_DEBUG=0 \
    APP_RUNTIME_MODE=web
COPY --from=vendor /app/vendor ./vendor
COPY backend/bin ./bin
COPY backend/config ./config
COPY backend/public ./public
COPY backend/src ./src
COPY backend/composer.json ./
# An empty .env: every setting must come from the environment, so a missing secret stops
# the container instead of falling back to the dev placeholders in backend/.env.
RUN touch .env
COPY frontend/dist /srv/frontend
# The dev Caddyfiles restart workers when source changes; production code does not change.
COPY infra/caddy/Caddyfile infra/caddy/Caddyfile.carriers /tmp/caddy/
RUN mkdir -p /etc/tarifkern \
 && sed '/^\s*watch /d' /tmp/caddy/Caddyfile > /etc/tarifkern/Caddyfile \
 && sed '/^\s*watch /d' /tmp/caddy/Caddyfile.carriers > /etc/tarifkern/Caddyfile.carriers \
 && rm -r /tmp/caddy \
 && ! grep -q watch /etc/tarifkern/Caddyfile /etc/tarifkern/Caddyfile.carriers
# The container is compiled at build time; secrets are read from the environment at run time.
RUN APP_SECRET=build-only DATABASE_DSN=pgsql:host=none DATABASE_USER=none DATABASE_PASSWORD=none \
    VALKEY_HOST=none MESSENGER_TRANSPORT_DSN=redis://none:6379/none MERCURE_URL=http://none \
    MERCURE_PUBLIC_URL=http://none MERCURE_PUBLIC_PATH=/none MERCURE_JWT_SECRET=build-only MERCURE_COOKIE_NAME=build-only \
    CARRIERS_URL=http://none APP_CHAOS=0 QUOTE_TOKEN_KEYS=k:build-only RISK_LOCATION_SALT=build-only \
    VALKEY_PASSWORD= TRUSTED_PROXIES= RATE_LIMIT_EXEMPT= \
    php bin/console cache:warmup --no-interaction \
 && test -n "$(ls var/cache/prod/*.preload.php)"
RUN useradd --system --uid 10001 --no-create-home app \
 && setcap CAP_NET_BIND_SERVICE=+eip /usr/local/bin/frankenphp \
 && mkdir -p /data/caddy /config/caddy \
 && chown -R app:app /data/caddy /config/caddy /app/var \
 && ! php -m | grep -qiE '^(pcov|xdebug|FFI)$'
USER app
CMD ["frankenphp", "run", "--config", "/etc/tarifkern/Caddyfile"]
