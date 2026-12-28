FROM dunglas/frankenphp:1-php8.6-alpine

RUN install-php-extensions pdo_pgsql curl redis sockets \
    && { \
        echo 'memory_limit=32M'; \
        echo 'opcache.enable=1'; \
        echo 'opcache.enable_cli=1'; \
        echo 'opcache.memory_consumption=32'; \
        echo 'opcache.validate_timestamps=0'; \
        echo 'opcache.jit=1255'; \
        echo 'opcache.jit_buffer_size=16M'; \
    } > /usr/local/etc/php/conf.d/opcache.ini

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --no-scripts
COPY Caddyfile index.php http.php auth.php qr.php db.php cache.php media.php compute.php kdf.php ws.php sse.php graphql.php ./
RUN mkdir -p /tmp/upload && chmod 777 /tmp/upload
EXPOSE 8000 8001 8002
# Respawning supervisor for the WS side process on :8001 (see ws.php);
# FrankenPHP stays the main process on :8000.
CMD ["sh", "-c", "for i in 1 2 3 4 5 6 7 8; do (while true; do php /app/sse.php; sleep 1; done) & done; for i in 1 2 3 4 5 6 7 8; do (while true; do php /app/ws.php; sleep 1; done) & done; exec frankenphp run --config /app/Caddyfile"]
