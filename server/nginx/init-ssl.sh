#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Создайте файл .env на основе .env.example и задайте DOMAIN и CERTBOT_EMAIL"
  exit 1
fi

set -a
. ./.env
set +a

DOMAIN="${DOMAIN:-intraservice-mobile.lantaservice.ru}"
EMAIL="${CERTBOT_EMAIL:-admin@lantaservice.com}"

echo "1. Подготовка директорий для Certbot..."
sudo mkdir -p /var/www/certbot /etc/letsencrypt

echo "2. Генерация конфигурации Nginx и временный HTTP-конфиг для Let's Encrypt (${DOMAIN})..."
RENDERED_NGINX="./nginx/nginx.rendered.conf"
sed \
  -e "s|/etc/letsencrypt/live/[^/]*/|/etc/letsencrypt/live/${DOMAIN}/|g" \
  -e "s|server_name intraservice-mobile\\.lantaservice\\.ru;|server_name ${DOMAIN};|g" \
  nginx/nginx.conf > "${RENDERED_NGINX}"

cp nginx/nginx.http-only.conf /tmp/intra-http-only.conf

docker run --rm -d --name intra-certbot-nginx \
  -p 80:80 \
  -v /var/www/certbot:/var/www/certbot:ro \
  -v /tmp/intra-http-only.conf:/etc/nginx/conf.d/default.conf:ro \
  nginx:1.27-alpine

trap 'docker rm -f intra-certbot-nginx >/dev/null 2>&1 || true; rm -f /tmp/intra-http-only.conf' EXIT

docker run --rm \
  -v /etc/letsencrypt:/etc/letsencrypt \
  -v /var/www/certbot:/var/www/certbot \
  certbot/certbot certonly \
  --webroot -w /var/www/certbot \
  -d "${DOMAIN}" \
  --email "${EMAIL}" \
  --agree-tos \
  --no-eff-email \
  --non-interactive

docker rm -f intra-certbot-nginx >/dev/null 2>&1 || true

echo "3. Запуск основного стека (Nginx TLS 1.3 + API + SQLite + Certbot renew)..."
NGINX_CONF_PATH="${RENDERED_NGINX}" docker compose --profile ssl-renew up -d --build
echo "Готово: https://${DOMAIN}/ (PWA) и https://${DOMAIN}/portal/ (Карта и логи)"
