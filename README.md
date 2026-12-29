# IntraService Mobile (`2.18.0`)

Кроссплатформенная система для выездных сервисных инженеров и руководителей **LantaService**, работающая поверх **IntraService** (`https://intra.lantaservice.com`) и корпоративного шлюза/портала (`https://intraservice-mobile.lantaservice.ru`).

Проект объединяет **4 синхронизированные платформы** в едином монорепозитории:
- **Android (`app/`)** - Kotlin `2.3.21`, Jetpack Compose `1.11.1`, Material 3, CameraX, ML Kit OCR/Barcode, WorkManager, OkHttp/Retrofit, AndroidKeyStore AES-256-GCM.
- **iOS (`ios/`)** - Swift `5.9`, SwiftUI, Apple Vision / VisionKit, CoreLocation, Keychain (`ThisDeviceOnly`), `BGAppRefreshTask`, XcodeGen (`ios/project.yml`), 0 внешних SPM-зависимостей.
- **PWA (`pwa/`)** - Vanilla ES-модули, Service Worker (`intra-pwa-2.18.0`), IndexedDB v3, Leaflet `1.9.4`, локальный Tesseract.js / `@zxing/browser` без внешних CDN, 13 тем, 13 акцентов и 5 наборов из 16 многоцветных векторных иконок `STORM HYPERION 2026 (3.0.0)`.
- **Server + Portal (`server/`)** - Node.js `24` (0 npm-зависимостей, `node:http` + `node:sqlite` WAL, встроенный генератор `.xlsx` и HTML-отчётов), Nginx `1.27` (`nginx.common.inc` с общими правилами и `Content-Security-Policy`), Docker Compose, `deploy.py`, корпоративный веб-портал руководителя (`STORM HYPERION 2026`).

- **Релизы (Android APK и iOS IPA)**: [Releases (`IntraService Mobile 2.18.0`)](https://github.com/LantaService/IntraService_Mobile/releases/latest)
- **Основной корпоративный сайт (PWA + шлюз `/intra-api/`)**: [https://intraservice-mobile.lantaservice.ru/](https://intraservice-mobile.lantaservice.ru/)
- **Зеркало PWA на GitHub Pages**: [Открыть PWA на LantaService GitHub Pages](https://lantaservice.github.io/IntraService_Mobile/)
- **Правовые и лицензионные документы**: [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [PRIVACY_POLICY.md](PRIVACY_POLICY.md)
- **Инструкции пользователей (`2.18.0`)**: [Android PDF](docs/IntraService_Mobile_2.18.0_Android_Инструкция.pdf), [iOS IPA PDF](docs/IntraService_Mobile_2.18.0_iOS_IPA_Инструкция.pdf), [PWA PDF](docs/IntraService_Mobile_2.18.0_PWA_Инструкция.pdf)

---

## Быстрая установка

### Android (APK)
1. Скачайте `IntraService-Mobile-2.18.0.apk` из [Releases](https://github.com/LantaService/IntraService_Mobile/releases/latest).
2. Приложение поддерживает автообновление из GitHub Releases с обязательной проверкой подписи сертификата, SHA-256 дайджеста APK и русскоязычным отображением списка изменений.

### iOS (`.ipa` через SideStore / AltStore / Ad Hoc / TestFlight)
1. Бесплатная установка без Mac: добавьте источник SideStore `https://lantaservice.github.io/IntraService_Mobile/sidestore-source.json` или скачайте `IntraService-Mobile-iOS-2.18.0.ipa` из [Releases](https://github.com/LantaService/IntraService_Mobile/releases/latest).
2. Облачная сборка выполняется через [`.github/workflows/build-ios.yml`](.github/workflows/build-ios.yml) (`signing_mode = unsigned / adhoc / appstore` при настроенных секретах `APPLE_P12_BASE64`, `APPLE_P12_PASSWORD`, `APPLE_PROVISIONING_PROFILE_BASE64`, `APPLE_TEAM_ID`).

### PWA (iPhone / Android / Desktop)
1. Откройте `https://intraservice-mobile.lantaservice.ru/` (или зеркало `https://lantaservice.github.io/IntraService_Mobile/`) в Safari / Chrome / Edge.
2. Добавьте на экран «Домой» (в Safari: «Поделиться» -> «На экран "Домой"»).

---

## Основные возможности (`2.18.0`)

### 1. Авторизация, безопасность и приватность (152-ФЗ)
- Вход по логину или корпоративному e-mail с поддержкой переключения ролей **Инженер / Руководитель**.
- Защита учётных данных: на Android `AndroidKeyStore AES-256-GCM` (включая шифрование локальных кэшей заявок и координат), на iOS `Keychain ThisDeviceOnly` + `FileProtection` + исключение из резервных копий iCloud, в PWA пароль не сохраняется в `localStorage` (только эфемерная память текущей вкладки).
- Встроенное согласие на обработку ПДн, модальное окно «Политика ПДн и лицензии OSS» на всех клиентах и серверные эндпоинты самообслуживания `GET /api/privacy/export` и `DELETE /api/privacy/data`.
- Прозрачный статус геолокации в карточке заявки (`Геопозиция активна` + точность и ручное обновление) и неразрушающее восстановление GPS при потере сигнала без сброса активного черновика и фото. У пользователей с ролью руководителя/администратора GPS-плашка в шапке скрыта, а ФИО и роль отображаются полностью в две строки без обрезки.

### 2. Заявки, 6 вкладок, «Починил» и «Перенос срока» (СПВ)
- **Инженеры** видят 3 целевые вкладки («В работе», «Выполнено», «Требуется документ»), а **Руководители** в режиме инженера - все 6 вкладок (плюс «В наблюдателях», «Закрытые», «Отклонена»). Глобальный поиск инженера строго ограничен его доступными вкладками.
- Карточка заявки открывается за `0 мс` из локального кэша и включает 8 ключевых полей («Клиент», «Срок», «Адрес» с переходом на карту, «Модель аппарата», «Серийный номер», «Что сделать», «Контактное лицо», «Телефон»), блок **«Перенос срока» (СПВ)**, блок **«Документы и фотоотчёт»** (**Тест-лист -> Лист конфигурации -> АВР**), **Товары заявки** (`Парт-номер`, `УТ`, `Количество`), **Склад (Инженер ОТС)** и **Комментарий**.
- Нижняя панель отображает индикаторы готовности (**АВР**, **Тест-лист**, **Счётчик**, условные **Товары**) и главную кнопку **«Починил»** (или перевод в **СПВ** при включённом переносе срока). При флаге **«Нет доступа»** тест-лист и счётчик становятся необязательными.
- Безопасные промежуточные переходы статусов (`В работе`, `Направлен СИ`, `Доведена до СП`) поддерживаются как для «Починил», так и для **СПВ**.

### 3. Умная камера A4, приоритетный OCR и база обучения шаблонов
- Приоритетная цепочка автозаполнения ЧБ/цветного счётчика и серийного номера: **Тест-лист -> Лист конфигурации -> АВР -> ручной ввод**.
- Двойной счётчик (ЧБ + опциональный цветной счётчик), сканер штрихкодов и S/N с нормализацией `O -> 0` и сверкой с карточкой заявки, интерактивное выделение области счётчика с обучением серверной базы `/api/ocr/learn` на всех 3 клиентах.
- Справочник и нормализация моделей принтеров (`printer_models_catalog.json` на Android, `PrinterModelCatalog` на iOS и `printerCatalog.js` в PWA).
- На Android - калиброванный видоискатель A4 (`FIT_CENTER`), ч/б скан-режим `DOCUMENT_SCAN_BW`, контроль освещённости, чёткости и стабильности.

### 4. Надёжная офлайн-очередь (`PendingOutbox`) и сеть
- Атомарное хранение отложенных заявок и фото с изоляцией по `userId`, защитой от дублирования вложений при частичном сохранении (`attachedFilesSaved` / `PartialAttachmentSaveException`), ограничением авто-ретраев на 4xx и экспоненциальным backoff (`20 с .. 5 мин`).
- Фоновые уведомления о новых заявках и дедлайнах (`< 1 ч`) + фоновая досылка Outbox (`WorkManager` на Android, `BGAppRefreshTask` на iOS).
- Отказоустойчивая работа через VPN/IIS 8.5: компактный профиль `TLS 1.2` с приоритетом AEAD PFS GCM-шифров, многоступенчатый DNS (`System -> UDP:53 -> DoH -> резервный кэш`), встроенные корневые сертификаты `GlobalSign Root R46 / E46`, проверка TLS апстрима (`proxy_ssl_verify on`) в Nginx.

### 5. Отдел менеджера, статистика работы и единый дизайн STORM HYPERION 2026 (`3.0.0`)
- На всех 4 платформах внедрен компактный стандарт **STORM HYPERION 2026 (`3.0.0`)**: 13 тем (`STORM DAY` .. `STORM CITY`), 13 цветовых акцентов, 5 наборов из 16 многоцветных векторных иконок (`--ico-*`), чистый контраст `#000000` / `#ffffff`, синхронизация `color-scheme`, шрифт `Century Gothic`, скругления `<= 6 px` для контролов и `<= 8 px` для панелей, мягкое полупрозрачное активное выделение `12%` с обводкой `1.5 px` и единое окно настроек.
- На мобильных экранах (`390x844` / `430x932`) и компактных смартфонах (`320x568`..`360x640`) компактные шапки, сворачиваемые фильтры, значки нижней панели входа единой высоты `32 px/dp` и адаптивная верстка гарантируют `> 55%` высоты экрана под вертикальный список заявок (`DEF-017`) без горизонтальной прокрутки в нижней панели и без обрезки подписей.
- Поддерживается стек истории вкладок для системной кнопки/жеста «Назад» (Android) и кнопки «Назад» браузера (PWA и веб-портал), возвращающий пользователя к предыдущей активной вкладке или экрану.
- Фиксированная 4-вкладочная навигация Отдела менеджера на мобильных клиентах (**Инженеры**, **Карта**, **Статистика**, **Маршруты**), а в веб-портале (`/portal/`) - вкладки **Карта**, **Статистика**, **Маршруты**, **Журнал** (для администратора).
- **Статистика работы за день / период (`GET /api/manager/stats`) и экспорт отчетов**: агрегирование созданных, выполненных, закрытых, отклонённых, в работе и просроченных заявок за пресеты (`Сегодня`, `Вчера`, `7 дней`, `30 дней`, `Месяц`), конкретный день или произвольный период с детализацией по заявкам и историческим хранением в таблице `engineer_tickets` (`TICKET_RETENTION_DAYS`). Доступны быстрая выгрузка таблицы статистики в `.xlsx` (`GET /api/manager/export/stats.xlsx` с закреплённой шапкой, жирными центрированными заголовками и границами всех ячеек), сводная выгрузка `.xlsx` по партнёрам и подразделениям с раскрываемыми группировками строк Excel (`GET /api/manager/export/pivot.xlsx`) и экспорт карты маршрутов нескольких инженеров за период в `PNG` и `HTML` с маршрутами и статистикой (`GET /api/manager/export/routes-data` и `GET /api/manager/export/map-report.html`).
- **Прямая отправка отчётов в мессенджеры**: готовые файлы `.xlsx`, `.png` и `.html` можно сразу отправить в **Telegram** или **MAX** (`ru.oneme.app`) либо через системное меню «Поделиться».
- Живая карта инженеров и история маршрутов (Яндекс Карты в корректной проекции `EPSG:3395`, OpenStreetMap `EPSG:3857`, автофолбэк на CARTO Voyager) с обязательной атрибуцией карт, фильтром команды (`Мои / Скрытые / Все`), серверным поиском по истории GPS (`?search=`) и вкладкой диагностических логов с фильтром по дате.
- В веб-портале руководителя и PWA реализована полная матрица горячих клавиш по Закону 77 (`F11` полноэкранный режим с точным возвратом, стек `Escape`, `F1`/`?` карта клавиш, `Ctrl+K`/`Ctrl+F`, `Ctrl+,`, `Ctrl+B`, `Ctrl+1..4` с RU+EN паритетом через `e.code`), верхняя сводка KPI (`Всего`, `Онлайн`, `В работе`, `Просрочено`), изменяемая по ширине и сворачиваемая в режим «Только иконки» боковая панель (`.sidebar-resizer`, `224..420 px`) и карточный режим таблиц на мобильных экранах `390x844`.

---

## История изменений (`2.18.0`)

- **Выгрузка отчётов `.xlsx`, сводные таблицы по партнёрам, карта маршрутов и навигация (`2.18.0`)**:
  - **Быстрый экспорт статистики `.xlsx` (`GET /api/manager/export/stats.xlsx`)**: генерация нативных книг Excel без внешних npm-зависимостей с закреплённой строкой заголовков, жирными центрированными шапками и полной сеткой границ таблицы.
  - **Сводный `.xlsx` по партнёрам и подразделениям (`GET /api/manager/export/pivot.xlsx`)**: многопартнёрская сводная таблица с нативными группировками строк Excel (сворачивание/разворачивание по партнёру или подразделению) и выбором произвольного набора инженеров и периода.
  - **Экспорт карты маршрутов за период (`GET /api/manager/export/routes-data` и `GET /api/manager/export/map-report.html`)**: выгрузка маршрутов сразу по нескольким инженерам в форматы `PNG` и `HTML` с путями перемещений, маркерами и сводной статистикой.
  - **Прямая отправка в Telegram и MAX (`ru.oneme.app`)**: быстрая передача сформированных отчётов `.xlsx`, `.png` и `.html` в Telegram, MAX и системный шаринг на Android, iOS, PWA и веб-портале.
  - **Стек истории вкладок для кнопки «Назад»**: системная кнопка/жест «Назад» (Android) и кнопка «Назад» браузера (PWA / портал) последовательно возвращают пользователя к предыдущим вкладкам и экранам.
  - **Единая высота значков и адаптивность малых экранов (`320x568`..`360x640`)**: значки нижней панели экрана входа выровнены по единой высоте `32 px/dp`, а вёрстка всех экранов оптимизирована под узкие дисплеи без обрезки контролов и текста.

### Предыдущий релиз (`2.17.0`)

- **Отдел менеджера, Статистика и компактный STORM HYPERION 2026 (`2.17.0`)**:
  - **Статистика работы за день и период (`GET /api/manager/stats`)**: серверный расчёт KPI и отчётов по инженерам за день, пресет или диапазон дат с детализацией заявок (`includeTickets=1`), фильтрацией команды (`mine` / `hidden` / `all`), историческим хранением `engineer_tickets` (`TICKET_RETENTION_DAYS`, по умолчанию `180` дней) и строгой валидацией дат и параметров (`HTTP 400`).
  - **Единая 4-вкладочная навигация и мобильный UI (`DEF-017`)**: вкладки `Инженеры`, `Карта`, `Статистика`, `Маршруты` на Android/iOS/PWA без горизонтального скролла в нижней панели; компактная шапка без усечения ФИО и без GPS-плашки у руководителей; более `55%` высоты экрана под скролл-список заявок.
  - **16 единых многоцветных иконок в 5 наборах**: унификация всех `--ico-*` иконок и 5 стилевых пакетов на Android, iOS, PWA и веб-портале с высококонтрастными WCAG AA кнопками и точными скруглениями `<= 6 px`.
  - **Горячие клавиши и полноэкранный режим (Закон 77)**: поддержка `F11` (вход/возврат), `Esc` (LIFO-стек), `F1`/`?` (модальное окно подсказок) и полной матрицы сочетаний клавиш с RU+EN паритетом в PWA и веб-портале.

### Предыдущий релиз (`2.16.0`)

- **STORM HYPERION 2026 (`3.0.0`) и дедупликация интерфейса**:
  - **Веб-портал (`server/public/`)**: 13 тем, 13 акцентов, 5 наборов `--ico-*` SVG-иконок, верхняя панель KPI, ресайз и сворачивание сайдбара, единое модальное окно «Настройки» со стеком `Escape` и правильными `z-index` поверх Leaflet, стековые мобильные таблицы, локализация уровней логов и ошибок на русский язык.
  - **Сервер, БД, RBAC и Nginx (`server/`)**: единый `server/nginx/nginx.common.inc` с общими правилами прокси и `Content-Security-Policy` для обоих конфигов Nginx (с деплоем и откатом через `deploy.py`), rate-лимиты для `/api/auth/me` и `/api/privacy/*`, корректная передача `502` при недоступности IntraService в `/api/auth/login`, очистка устаревших заявок при `tickets: []` в `upsertDirectoryEngineers` и миграция `engineer_tickets` при дедупликации логинов в `_deduplicateEngineerLogins`.
  - **CI/CD, паритет и документация**: переход `build-ios.yml` на `macos-15` с русскоязычными примечаниями к релизу, расширение `scripts/check_version_sync.py` (проверка `server/public/index.html`, паритет каталогов принтеров iOS/PWA и DLP-гигиена PDF), обновленные инструкции пользователей `2.16.0` без утечек локальных путей.

### Предыдущий релиз (`2.15.0`)

- **Безопасность и DLP (`2.15.0`)**:
  - Из публичного репозитория и тестов удалены реальные учётные данные сотрудников, внутренние LAN-адреса и прямой IPv4-адрес сервера (перенесён в опциональный `BuildConfig.INTRA_FALLBACK_IPV4`).
  - **Server**: fail-closed авторизация телеметрии/OCR (`TELEMETRY_KEY` или Bearer/Cookie-сессия), изоляция `intraSessionCreds` без межпользовательского заимствования, отзыв токенов при logout, асинхронный `scrypt`, строгий allowlist CORS, `proxy_ssl_verify on` и `upstream keepalive` в Nginx, защита от удаления инженеров при частичном сбое пагинации, автоматический rollback и ежедневный systemd-бэкап SQLite в `deploy.py`, эндпоинты `GET /api/privacy/export` и `DELETE /api/privacy/data`.
  - **Android**: запрещён fallback release-подписи на debug-ключ, проверка signing-сертификата и SHA-256 при самообновлении APK, убраны `<certificates src="user" />` из release `network_security_config.xml`, добавлены `dataExtractionRules`/`backup_rules`, AES-GCM шифрование локальных кэшей, hardening `WebView`, исправлена гонка `queue.json`, `callTimeout` на загрузках фото и дубли при `PartialAttachmentSaveException`.
  - **iOS**: `Keychain ThisDeviceOnly` (без сохранения пароля при `rememberMe == false`), `completeFileProtectionUntilFirstUserAuthentication` и исключение кэшей из iCloud, RFC 3986 `formUrlEncode`, отсев невалидных координат `horizontalAccuracy < 0` и симуляции GPS, изоляция папок Outbox по `userId`, исправление СПВ в Outbox, адаптивный Dark Mode, Dynamic Type, VoiceOver, iPad/landscape и `BGTaskScheduler` в `UIApplicationDelegate`.
  - **PWA**: строгий allowlist для `?vps=`, удаление пароля из `localStorage`, CSP и пиннинг версий Tesseract/ZXing, исправление SW 502/503 fallback и `staleWhileRevalidate`, исправление утечки ZXing/Blob/AudioContext, сохранение СПВ/товаров/склада в Outbox и защита от дублей фото, исправление дат Safari, доступность (WCAG AA/ARIA) и 13 тем `STORM HYPER VELVET / HYPERION`.
  - **Кроссплатформенный паритет и CI/CD**: исправлена логика СПВ в `verifyAndEnsureTargetStatus` на всех 3 клиентах, проекция Яндекс Карт `EPSG:3395` в `server/public/portal.js`, индексация пинов `pt.idx` в `map.html`, добавлен workflow `.github/workflows/ci-server-and-android.yml` и скрипт проверки синхронности версий `scripts/check_version_sync.py`.

---

## Сборка и запуск тестов

### Конфигурация Android (`local.properties`, не отслеживается Git)
```properties
sdk.dir=C\:\\Users\\<USER>\\AppData\\Local\\Android\\Sdk
intra.store.password=<STORE_PASSWORD>
intra.key.alias=<KEY_ALIAS>
intra.key.password=<KEY_PASSWORD>
# Опционально: резервный IPv4 для прямого fallback при отказе DNS
# intra.fallback.ipv4=<IPV4>
```

### Команды проверки и сборки
```bash
# 1. Проверка синхронности версий всех 4 платформ, паритета map.html и отсутствия запрещённых тире
python3 scripts/check_version_sync.py

# 2. Android (unit-тесты и release APK)
./gradlew testDebugUnitTest --max-workers=2 --no-daemon
./gradlew assembleRelease --max-workers=2 --no-daemon

# 3. PWA (unit-тесты и синтаксическая проверка ES-модулей)
node --test pwa/tests/pwa-logic.test.mjs

# 4. Server (unit/интеграционные тесты и проверка deploy.py)
node --test server/tests/server.test.mjs
python3 -m py_compile server/deploy.py

# 5. iOS (на macOS с XcodeGen и Xcode 16+)
cd ios && xcodegen generate
xcodebuild test -project IntraServiceMobile.xcodeproj -scheme IntraServiceMobile -destination 'platform=iOS Simulator,name=iPhone 16'
```

Подробная инструкция по развёртыванию серверного портала приведена в [`server/README.md`](server/README.md).
