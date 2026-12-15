# Серверный шлюз и портал IntraService Mobile

Единый серверный стек для **IntraService Mobile**:
1. **Обратный HTTPS-прокси (`/intra-api/`)**: принимает соединения от пользователей по современному **TLS 1.3 + HTTP/2** (работает через любой VPN, корпоративные прокси, мобильных операторов, iPhone Safari, Chrome и Android/iOS) и передаёт их на `intra.lantaservice.com` (IIS 8.5) по стабильному **TLS 1.2** без лишних CORS-префлайтов.
2. **Скрытая таблица логов (`/api/admin/logs` и вкладка «Скрытые логи (Админ)»)**: приём событий запуска, входа, работы с заявками и сетевых ошибок; фильтр по логину/ФИО/дате/уровню и экспорт в CSV для Excel; доступ строго по роли `admin` (для менеджеров возвращается `HTTP 403`).
3. **История геолокации (`dd.MM.yyyy HH:mm`)**: автоматическая запись координат, точности, адреса и события (`APP_BOOT`, `LOGIN`, `TICKET_SAVE`) с фильтром по логину, ФИО и дате.
4. **Портал менеджеров с картой в стиле Яндекс Go (`/portal/`)**: живые маркеры инженеров (онлайн/офлайн, ФИО, адрес, активные и просроченные заявки) + карта маршрутов перемещения за выбранное время.

---

## Требования к серверу

- **ОС**: Ubuntu 22.04 / 24.04 LTS или Debian 12 (российский VPS или внутренний сервер с белым IP).
- **Ресурсы**: от `1 vCPU`, `1 GB RAM`, `10 GB SSD`.
- **Порты**: порт `80/tcp` за корпоративным обратным HTTPS-прокси (`nginx/nginx.port80.conf`) либо `80/tcp` + `443/tcp` с собственным TLS (`nginx/nginx.conf`).
- **DNS**: A-запись домена (`intraservice-mobile.lantaservice.ru`) направлена на корпоративный прокси или IP этого сервера.

---

## Пошаговый запуск на сервере

```bash
git clone https://github.com/LantaService/IntraService_Mobile.git
cd IntraService_Mobile/server

cp .env.example .env
nano .env
```

В файле `.env` обязательно замените:
- `DOMAIN` - ваш домен (например, `intraservice-mobile.lantaservice.ru`);
- `CERTBOT_EMAIL` - ваша почта для уведомлений Let's Encrypt;
- `SESSION_SECRET` - длинная случайная строка (`openssl rand -hex 32`);
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` - логин и пароль только для вас (суперадмин);
- `MANAGERS_JSON` - учётные записи менеджеров (видят карту, заявки и историю GPS, но не видят логи).

Выпустите TLS-сертификат и запустите контейнеры (`Nginx` + `Node 24 API + SQLite`):

```bash
chmod +x nginx/init-ssl.sh
./nginx/init-ssl.sh
```

После запуска:
- PWA для инженеров и встроенный Отдел менеджера откроются по адресу `https://intraservice-mobile.lantaservice.ru/` (однодоменный режим включается автоматически).
- Веб-портал менеджеров и админ-логи откроются по адресу `https://intraservice-mobile.lantaservice.ru/portal/`.
- При развёртывании за корпоративным HTTPS-прокси используйте `nginx/nginx.port80.conf` (порт 80) и сервис `systemd` (`node src/server.js` на `127.0.0.1:8080`).
- Все секреты и пароли хранятся строго во внешнем файле `.env` вне Git (`chmod 640`).
