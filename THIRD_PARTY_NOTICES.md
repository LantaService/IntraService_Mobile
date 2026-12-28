# Third-Party Open-Source Software Notices (NOTICE)

IntraService Mobile (`Android`, `iOS`, `PWA`, `Server`) bundles or integrates
the following third-party components and map data providers. All copyrights and
licenses belong to their respective owners.

## 1. Vendored and Web Libraries

### Leaflet 1.9.4
- License: BSD 2-Clause License
- Copyright: (c) 2010-2023 Volodymyr Agafonkin, (c) 2010-2011 CloudMade
- Locations: `pwa/vendor/leaflet/`, `app/src/main/assets/manager_map/`, `ios/IntraServiceMobile/Resources/manager_map/`
- Redistribution and use in source and binary forms, with or without
  modification, are permitted provided that the above copyright notice, this
  list of conditions, and the disclaimer are retained.

### Tesseract.js 5.x (PWA OCR)
- License: Apache License 2.0
- Copyright: Tesseract.js contributors and Tesseract OCR authors
- URL: https://github.com/naptha/tesseract.js

### @zxing/browser 0.1.5 (PWA Barcode Scanner)
- License: MIT License
- Copyright: ZXing TypeScript / ZXing authors
- URL: https://github.com/zxing-js/browser

## 2. Android Dependencies

- **Jetpack Compose, Material 3, AndroidX Core/Lifecycle/Navigation/WorkManager/CameraX**: Apache License 2.0 (The Android Open Source Project).
- **Kotlin Standard Library, Kotlinx Coroutines, Kotlinx Serialization**: Apache License 2.0 (JetBrains s.r.o.).
- **OkHttp 4.12.0 & Retrofit 3.0.0**: Apache License 2.0 (Square, Inc.).
- **Coil 2.7.0**: Apache License 2.0 (Coil Contributors).
- **Google ML Kit Text Recognition & Barcode Scanning**: Google APIs Terms of Service / Android Software Development Kit License.
- **GlobalSign Root R46 / E46 Root Certificates**: Public trust anchor certificates (`app/src/main/res/raw/globalsign_root_r46.pem`, `globalsign_root_e46.pem`), GlobalSign NV-SA.

## 3. iOS Frameworks

- Apple first-party system frameworks (`SwiftUI`, `UIKit`, `Vision`, `VisionKit`, `CoreLocation`, `AVFoundation`, `Security`, `WebKit`, `BackgroundTasks`, `UserNotifications`, `Network`) are governed by the Apple SDK License Agreement. Zero third-party Swift packages are linked.

## 4. Server Runtime

- **Node.js 24** (`node:http`, `node:sqlite`): MIT License (OpenJS Foundation and Node.js contributors). Zero third-party npm packages are installed.
- **Nginx 1.27**: 2-clause BSD-like license (Nginx, Inc. / F5).

## 5. Map Tiles & Geocoding Data Attribution

- **OpenStreetMap / Nominatim / Overpass**: Data (c) OpenStreetMap contributors, available under ODbL (https://www.openstreetmap.org/copyright).
- **Photon**: Geocoding API powered by Komoot / OpenStreetMap data.
- **CARTO Voyager**: Map tiles (c) CARTO, data (c) OpenStreetMap contributors.
- **Yandex Maps**: Map tiles (c) Yandex; attribution is displayed directly on map views.
