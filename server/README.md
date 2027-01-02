# Серверный шлюз и портал IntraService Mobile (`2.20.0`, сборка `61`)

Единый серверный стек для **IntraService Mobile** (PWA с Service Worker `intra-pwa-2.20.0`, локальным ядром `pwa/vendor/storm_prism/storm_prism.{css,js}`, корпоративным веб-порталом и шлюзом для Android/iOS):
1. **Обратный HTTPS-прокси (`/intra-api/`)**: принимает соединения от пользователей по современному **TLS 1.3 + HTTP/2** (работает через любой VPN, корпоративные прокси, мобильных операторов, iPhone Safari, Chrome и Android/iOS) и передает их на `intra.lantaservice.com` (IIS 8.5) по строгому **TLS 1.2** с проверкой сертификата (`proxy_ssl_verify on`) и keepalive upstream (`intra_upstream`). Общие правила прокси, статики, CORS и заголовки безопасности (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) вынесены в единый файл `nginx/nginx.common.inc`.
2. **Скрытая таблица логов (`/api/admin/logs` и вкладка «Скрытые логи»)**: прием событий запуска, входа, работы с заявками и сетевых ошибок; фильтр по логину/ФИО/дате/уровню (`Информация` / `Предупреждения` / `Ошибки`) и экспорт в CSV для Excel; доступ строго по роли `admin` (для менеджеров возвращается `HTTP 403`).
3. **История геолокации (`dd.MM.yyyy HH:mm`)**: автоматическая запись координат, точности, адреса и события (`APP_BOOT`, `LOGIN`, `TICKET_SAVE`) с фильтром по логину, ФИО и дате.
4. **Веб-портал отдела менеджера в дизайне STORM PRISM 5.0.0 (`/portal/`)**: вкладки **Карта**, **Статистика**, **Маршруты** и **Журнал** (только `admin`), верхняя сводка KPI (`Всего`, `Онлайн`, `В работе`, `Просрочено`), сворачиваемые блоки «Фильтры» и «Сводка» на вкладке «Статистика» (свёрнуты по умолчанию на мобильных в компактную однострочную полосу с 4 цветными индикаторами без сокращений, оставляя более `61..77%` высоты экрана под список инженеров даже на `320x568`), полноширинный сбалансированный сегментный переключатель области «Мои / Все» внутри блока фильтров, изменяемая по ширине и сворачиваемая боковая панель инженеров, стек истории вкладок по кнопке «Назад» браузера, значки нижней панели входа единой высоты `32 px`, адаптивность под компактные экраны (`320x568`..`360x640`), живые маркеры (Яндекс Карты / OpenStreetMap / CARTO), карточка деталей и заявок, карта маршрутов, тема по умолчанию `STORM MIDNIGHT` (`t03`), 13 тем, 13 акцентов, 5 структур навигации (`s1..s5`), 10 четких комплектов иконок без огранки (`sculpted_toy_hd` по умолчанию, 0 блюра, 0 подложки, перенос полных слов), новая иконка сайта `sculpted_toy_hd` (`1024x1024` + 9-слойный `AppIcon.ico` `16..256 px`), шрифт `Century Gothic`, оптическая сетка точек `22 px`, модальные окна `90% x 90%` с blur, `StormLivePreview`, строгий LIFO `StormModalStack` (`Escape`), двойное сохранение Cookies (`localStorage` + `document.cookie`), SVG-флаги 16 языков и иконки платформ (Law 83), компактный правовой футер `STORM TEAM` с чистым текстовым `©` (`Cookies`/`Конфиденциальность`/`Условия`, Law 84), `StormSiteShield` без блокировки скачивания/ввода/кода, синхронизация `color-scheme`, бейдж `STORM PRISM` строго внутри Настроек и матрица горячих клавиш (Закон 77: `F11` полный экран, стек `Escape`, `F1`/`?` карта клавиш, `Ctrl+1..4`).
5. **Статистика работы за день / период (`GET /api/manager/stats`) и экспорт отчетов (`XLSX`, `PNG`, `HTML`)**: строгая фильтрация статистики, выгрузок и маршрутов по дате регистрации заявки (`created_ms`), агрегация KPI и таблиц по инженерам: в UI доступна симметричная сетка 3x2 из 6 пресетов (`Сегодня`, `Вчера`, `Вчера и Сегодня`, `7 дней`, `30 дней`, `Свой период`), а API принимает параметры пресетов `today`, `yesterday`, `yesterday_today`, `2d`, `7d`, `30d`, `custom` (а также `preset=month`), конкретный день (`day=YYYY-MM-DD`) или диапазон дат (`from` / `to`, до 366 дней), фильтрацию `scope=mine|hidden|all`, детализацию по заявкам (`engineerId`, `includeTickets=1`) и учет `tzOffsetMinutes`. Таблица `engineer_tickets` использует неразрушающий исторический upsert и фоновую архивную синхронизацию с очисткой по `TICKET_RETENTION_DAYS` (по умолчанию `180` дней).
   - `GET /api/manager/export/stats.xlsx` - быстрая выгрузка статистики в нативный `.xlsx` с выбором подрядчиков и инженеров (поиск, кнопки `Все`/`Мои`/`Сбросить`, чекбоксы, счётчик выбранных и явная передача `logins=`, закреплённая шапка, жирные центрированные заголовки, границы всех ячеек таблицы, 0 внешних npm-зависимостей).
   - `GET /api/manager/export/pivot.xlsx` - многопартнерская сводная таблица `.xlsx` с нативными группировками строк Excel (`groupBy=partner|department`, выбор инженеров через `logins` или `scope`) и матрицей по дням, группирующей заявки строго по дате регистрации (`created_ms`).
   - `GET /api/manager/export/routes-data` и `GET /api/manager/export/map-report.html` - данные маршрутов и статистики нескольких инженеров за период (строго по `created_ms`) для экспорта карты в `PNG` и автономный интерактивный `HTML`-отчет с маршрутами и KPI; клиенты поддерживают прямую отправку сформированных файлов в Telegram и MAX (`ru.oneme.app`).
6. **Self-service Privacy API, строгая валидация дат и защита от перебора**: аутентифицированные эндпоинты `GET /api/privacy/export` и `DELETE /api/privacy/data` с отдельным rate-лимитом (`20 req / 15 min`), rate-лимит на `/api/auth/me`, корректный возврат `HTTP 502` при недоступности IntraService в `/api/auth/login` и строгая валидация параметров `date` / `day` / `from` / `to` / `scope` / `logins` / `groupBy` / `tzOffsetMinutes` с возвратом `HTTP 400` в `/api/manager/stats`, `/api/manager/export/*`, `/api/manager/geo-history` и `/api/admin/logs`.

---

## Требования к серверу

- **ОС**: Ubuntu 22.04 / 24.04 LTS или Debian 12 (российский VPS или внутренний сервер с белым IP).
- **Node.js**: версия `>= 22.5` (используется встроенный `node:sqlite`).
- **Ресурсы**: от `1 vCPU`, `1 GB RAM`, `10 GB SSD`.
- **Порты**: порт `80/tcp` за корпоративным обратным HTTPS-прокси (`nginx/nginx.port80.conf`) либо `80/tcp` + `443/tcp` с собственным TLS (`nginx/nginx.conf`).
- **DNS**: A-запись домена (`intraservice-mobile.lantaservice.ru`) направлена на корпоративный прокси или IP этого сервера.

---

## Вариант 1: Деплой на VPS через `deploy.py` (рекомендуемый production-режим)

Скрипт `server/deploy.py` разворачивает релиз на Ubuntu/Debian через `systemd` + `Nginx` (`nginx/nginx.port80.conf`):
- Читает внешние секреты и SSH-параметры строго из `~/.intraservice-mobile/server.env` (или пути из `INTRASERVICE_SERVER_ENV`) вне Git; на сервере файл окружения сохраняется в `/etc/intraservice-mobile/server.env` с правами `640` (`root:intraservice`).
- База SQLite хранится в `/var/lib/intraservice-mobile/intraservice-portal.db` (WAL-режим).
- Перед переключением релиза выполняет горячий бэкап SQLite через `VACUUM INTO` (`PRAGMA busy_timeout=5000`) и прерывает деплой при ошибке бэкапа (если не передан флаг `--skip-backup`).
- Устанавливает ежедневный таймер `systemd` (`intraservice-db-backup.service` + `intraservice-db-backup.timer`) с хранением 14 последних бэкапов в `/var/backups/intraservice-mobile/`.
- Настраивает лимит логов `journald` (`/etc/systemd/journald.conf.d/intraservice-mobile.conf`).
- Скрипт `deploy.py` копирует `nginx/nginx.common.inc` в `/etc/nginx/nginx.common.inc` и `nginx/nginx.port80.conf` в `/etc/nginx/sites-available/intraservice-mobile` с автоматическим резервным копированием и откатом обеих конфигураций при ошибке.
- При ошибке рестарта или провале `curl -f http://127.0.0.1/api/health` автоматически откатывает симлинки релиза (`/opt/intraservice-mobile/{app,server,pwa}`) и конфигурацию Nginx (`nginx.common.inc` + `sites-available/intraservice-mobile`).

```bash
python server/deploy.py
# Для принудительного обновления /etc/intraservice-mobile/server.env:
python server/deploy.py --sync-env
```

Опциональный параметр `SERVER_LAN_HOST` в `~/.intraservice-mobile/server.env` добавляет внутренний LAN-хост в `server_name` на целевом сервере без хранения внутренних IP в репозитории.

---

## Вариант 2: Запуск в Docker Compose (TLS 1.3 + Certbot)

```bash
git clone https://github.com/LantaService/IntraService_Mobile.git
cd IntraService_Mobile/server

cp .env.example .env
nano .env
```

Основные переменные окружения в `.env` / `/etc/intraservice-mobile/server.env`:
- `DOMAIN` - публичный домен (например, `intraservice-mobile.lantaservice.ru`);
- `CERTBOT_EMAIL` - почта для уведомлений Let's Encrypt;
- `SESSION_SECRET` - длинная случайная строка (`openssl rand -hex 32`);
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `ADMIN_INTRA_LOGINS` - суперадмин и список логинов IntraService с правами администратора;
- `MANAGERS_JSON` - учетные записи менеджеров;
- `INTRA_SYNC_USERNAME` / `INTRA_SYNC_PASSWORD` - опциональная сервисная учетка для синхронизации справочника Подрядчиков и СЦ;
- `TELEMETRY_KEY` - ключ заголовка `X-Telemetry-Key` (при пустом ключе неавторизованная телеметрия отклоняется с `401`, если не задано `ALLOW_ANONYMOUS_TELEMETRY=true`);
- `EXTRA_SYSTEM_LOGINS` - дополнительные служебные/тестовые логины для исключения из каталога инженеров;
- `GEO_RETENTION_DAYS` (по умолчанию `180`), `TICKET_RETENTION_DAYS` (по умолчанию `180`), `LOG_RETENTION_DAYS` (по умолчанию `90`), `OCR_RETENTION_DAYS` (по умолчанию `90`).

Выпустите TLS-сертификат и запустите контейнеры (`Nginx` + `Node 24 API` под non-root `USER node` + `Certbot` автообновление):

```bash
chmod +x nginx/init-ssl.sh
./nginx/init-ssl.sh
```

Скрипт `nginx/init-ssl.sh` генерирует `nginx/nginx.rendered.conf` без изменения отслеживаемого `nginx/nginx.conf`.

После запуска:
- PWA для инженеров и встроенный Отдел менеджера откроются по адресу `https://intraservice-mobile.lantaservice.ru/`.
- Веб-портал менеджеров и админ-логи откроются по адресу `https://intraservice-mobile.lantaservice.ru/portal/`.
- Инструкции пользователей (`2.20.0`): [Android PDF](../docs/IntraService_Mobile_2.20.0_Android_Инструкция.pdf), [iOS IPA PDF](../docs/IntraService_Mobile_2.20.0_iOS_IPA_Инструкция.pdf), [PWA PDF](../docs/IntraService_Mobile_2.20.0_PWA_Инструкция.pdf).

---

## История изменений (`2.20.0`, сборка `61`)

- **Полный перевод всех 4 платформ на STORM PRISM 5.0.0**: тема по умолчанию `STORM MIDNIGHT` (`t03`), 13 тем, 13 акцентов, 5 структур навигации (`s1..s5`), шрифт `Century Gothic`, оптическая сетка точек `22 px`, контраст `#ffffff` / `#000000`, скругления `<= 6 px` (контролы) / `<= 8 px` (панели), модалки `90% x 90%` с blur.
- **10 четких комплектов иконок без огранки (`sculpted_toy_hd` по умолчанию)** внутри интерфейса (0 блюра, 0 подложки, перенос полных слов) + новая внешняя иконка приложения и сайта **`sculpted_toy_hd`** (`1024x1024` + 9-слойный `AppIcon.ico` `16..256 px`, прошла приёмку `16/16`).
- **Бренд, живой предпросмотр, Cookies, LIFO Escape, иконки платформ/флагов и правовой футер**: чистая версия `2.20.0` сразу справа от названия; бейдж `STORM PRISM` строго внутри Настроек; `StormLivePreview` и строгий LIFO `StormModalStack` (`Escape`); двойное сохранение Cookies (`localStorage` + `document.cookie`); SVG-флаги 16 языков и иконки платформ (Law 83); компактный футер `STORM TEAM` с чистым текстовым `©` (`Cookies`/`Конфиденциальность`/`Условия`, Law 84) и защита `StormSiteShield` без блокировки скачивания/ввода/кода.
- **Ресурсы и Service Worker**: Service Worker обновлён до `intra-pwa-2.20.0`, подключено локальное ядро `pwa/vendor/storm_prism/storm_prism.{css,js}` (0 внешних CDN).

### Предыдущий релиз (`2.19.0`)

- **Выбор подрядчиков и инженеров в `Отчёт XLSX` (`GET /api/manager/export/stats.xlsx`)**: на Android, iOS, PWA и веб-портале реализован выбор исполнителей (поиск, кнопки `Все`/`Мои`/`Сбросить`, чекбоксы, счётчик выбранных и явная передача `logins=`).
- **Строгая фильтрация статистики, выгрузок и маршрутов по дате регистрации заявки (`created_ms`)**: `Сегодня` показывает только заявки, зарегистрированные сегодня; `Вчера` - только вчера; добавлен пресет **`Вчера и Сегодня`** (`yesterday_today` / `2d`) в симметричной сетке 3x2 из 6 пресетов; сводная матрица по дням группирует заявки строго по дате регистрации.
- **Сворачиваемые блоки «Фильтры» и «Сводка» на вкладке «Статистика»**: на мобильных устройствах оба блока свёрнуты по умолчанию в компактную однострочную полосу (сводка 4 цветными индикаторами без сокращений, более `61..77%` высоты экрана под список инженеров даже на `320x568`).
- **Обновлённый переключатель области «Мои / Все»**: полноширинный сбалансированный сегментный переключатель в стандарте `STORM HYPERION 2026 (3.0.0)` внутри блока фильтров.

### Предыдущий релиз (`2.18.0`)

- Быстрый экспорт статистики `GET /api/manager/export/stats.xlsx` без внешних npm-зависимостей, многопартнёрская сводная таблица `GET /api/manager/export/pivot.xlsx` с группировками строк Excel, экспорт карты маршрутов нескольких инженеров (`routes-data` и `map-report.html` в `PNG` и `HTML`), прямая отправка отчётов в Telegram и MAX (`ru.oneme.app`), стек истории вкладок для кнопки «Назад», выровненные значки входа `32 px` и адаптация под `320x568`..`360x640`.
