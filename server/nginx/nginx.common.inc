server_tokens off;

gzip on;
gzip_vary on;
gzip_min_length 512;
gzip_types text/plain text/css application/json application/javascript image/svg+xml;

add_header Strict-Transport-Security $hsts_header always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;

# 1. Шлюз к IntraService: стабильный TLS 1.2 до IIS 8.5
location /intra-api/ {
    client_max_body_size 32m;

    if ($request_method = OPTIONS) {
        add_header Access-Control-Allow-Origin $cors_allow_origin always;
        add_header Access-Control-Allow-Methods "GET, POST, PUT, DELETE, OPTIONS" always;
        add_header Access-Control-Allow-Headers "Authorization, Accept, Content-Type" always;
        add_header Access-Control-Max-Age 86400 always;
        add_header Vary Origin always;
        add_header Strict-Transport-Security $hsts_header always;
        add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header X-Frame-Options "SAMEORIGIN" always;
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;
        return 204;
    }

    proxy_pass https://intra_upstream/;
    proxy_ssl_protocols TLSv1.2;
    proxy_ssl_ciphers HIGH:!aNULL:!MD5;
    proxy_ssl_server_name on;
    proxy_ssl_name intra.lantaservice.com;
    proxy_ssl_verify on;
    proxy_ssl_verify_depth 3;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
    proxy_http_version 1.1;

    proxy_set_header Host intra.lantaservice.com;
    proxy_set_header Connection "";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

    proxy_connect_timeout 15s;
    proxy_read_timeout 60s;
    proxy_send_timeout 60s;

    proxy_hide_header WWW-Authenticate;
    proxy_hide_header Set-Cookie;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Methods;
    proxy_hide_header Access-Control-Allow-Headers;

    add_header Access-Control-Allow-Origin $cors_allow_origin always;
    add_header Access-Control-Allow-Methods "GET, POST, PUT, DELETE, OPTIONS" always;
    add_header Access-Control-Allow-Headers "Authorization, Accept, Content-Type" always;
    add_header Vary Origin always;
    add_header Cache-Control "no-store" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

# 2. Внутренний API телеметрии, GPS-истории, скрытых логов и Отдела менеджера
location /api/ {
    client_max_body_size 256k;

    if ($request_method = OPTIONS) {
        add_header Access-Control-Allow-Origin $cors_allow_origin always;
        add_header Access-Control-Allow-Methods "GET, POST, DELETE, OPTIONS" always;
        add_header Access-Control-Allow-Headers "Content-Type, Authorization, X-Telemetry-Key" always;
        add_header Access-Control-Max-Age 86400 always;
        add_header Vary Origin always;
        add_header Strict-Transport-Security $hsts_header always;
        add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header X-Frame-Options "SAMEORIGIN" always;
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;
        return 204;
    }

    proxy_pass http://intraservice_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $forwarded_proto;
    proxy_set_header X-Forwarded-By nginx;

    add_header Access-Control-Allow-Origin $cors_allow_origin always;
    add_header Access-Control-Allow-Methods "GET, POST, DELETE, OPTIONS" always;
    add_header Access-Control-Allow-Headers "Content-Type, Authorization, X-Telemetry-Key" always;
    add_header Vary Origin always;
    add_header Cache-Control "no-store" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

# 3. Веб-портал менеджеров и скрытая панель логов администратора
location = /portal/index.html {
    root $portal_root;
    rewrite ^ /index.html break;
    add_header Cache-Control "no-cache, must-revalidate" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

location ~ ^/portal/(.+\.(?:js|css))$ {
    root $portal_root;
    rewrite ^/portal/(.+)$ /$1 break;
    add_header Cache-Control "no-cache, must-revalidate" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

location /portal/ {
    root $portal_root;
    rewrite ^/portal/?$ /index.html break;
    rewrite ^/portal/(.+)$ /$1 break;
    try_files $uri @portal_spa;
}

location @portal_spa {
    root $portal_root;
    rewrite ^ /index.html break;
}

location = /portal {
    return 301 /portal/;
}

# 4. Сервис-воркер и входные точки PWA без агрессивного HTTP-кэширования
location = /sw.js {
    root $pwa_root;
    add_header Cache-Control "no-cache, must-revalidate" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

location = /index.html {
    root $pwa_root;
    add_header Cache-Control "no-cache, must-revalidate" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

location ~ ^/js/.+\.js$ {
    root $pwa_root;
    add_header Cache-Control "no-cache, must-revalidate" always;
    add_header Strict-Transport-Security $hsts_header always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://*.openstreetmap.org https://*.maps.yandex.net https://*.basemaps.cartocdn.com https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru; connect-src 'self' blob: data: https://intra.lantaservice.com https://intraservice-mobile.lantaservice.ru https://*.lantaservice.ru https://*.lantaservice.com https://nominatim.openstreetmap.org https://photon.komoot.io https://overpass-api.de https://maps.mail.ru; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self';" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}

# 5. Основное PWA-приложение (инженеры + встроенный Отдел менеджера + локальный Leaflet)
location / {
    root $pwa_root;
    index index.html;
    try_files $uri $uri/ /index.html;
}
