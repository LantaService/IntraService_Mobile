import { formatLocalDateTime } from './formatters.js';
import { StorageService } from './storage.js';

const GEOCODER_MIN_INTERVAL_MS = 1100;
let _geocoderQueue = Promise.resolve();
let _lastGeocoderCallMs = 0;

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function enqueueRateLimitedGeocoder(fn) {
  const run = async () => {
    const now = Date.now();
    const waitMs = Math.max(0, GEOCODER_MIN_INTERVAL_MS - (now - _lastGeocoderCallMs));
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    _lastGeocoderCallMs = Date.now();
    return fn();
  };
  const next = _geocoderQueue.then(run, run);
  _geocoderQueue = next.catch(() => {});
  return next;
}

export async function checkLocationPermissionState() {
  if (!('geolocation' in navigator)) {
    return 'unsupported';
  }
  if (navigator.permissions?.query) {
    try {
      const res = await navigator.permissions.query({ name: 'geolocation' });
      return res.state; // 'granted' | 'prompt' | 'denied'
    } catch {
      return 'prompt';
    }
  }
  return 'prompt';
}

export function accuracyQualityLabel(accuracyMeters) {
  if (!accuracyMeters || accuracyMeters <= 0) return 'не указана';
  if (accuracyMeters <= 30) return 'высокая';
  if (accuracyMeters <= 80) return 'средняя';
  return 'приблизительная';
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryNominatim(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&addressdetails=1&accept-language=ru&zoom=18`;
  const data = await enqueueRateLimitedGeocoder(() =>
    fetchJsonWithTimeout(url, { headers: { Accept: 'application/json' } }, 6500)
  );
  if (!data || !data.address) return null;
  const a = data.address;
  const street = a.road || a.pedestrian || a.street || a.footway || '';
  const houseNumber = a.house_number || '';
  const locality = a.city || a.town || a.village || a.hamlet || '';
  const district = a.state_district || a.county || a.city_district || '';
  const suburb = a.suburb || a.neighbourhood || a.quarter || '';
  const region = a.state || a.region || '';
  const postalCode = a.postcode || '';
  const placeName = a.amenity || a.building || a.office || a.shop || data.name || '';
  const parts = [postalCode, region, district, locality, street, houseNumber].filter(Boolean);
  return {
    provider: 'OpenStreetMap Nominatim',
    postalCode,
    region,
    district,
    suburb,
    locality,
    street,
    houseNumber,
    placeName,
    fullAddress: parts.join(', ') || data.display_name || '',
    entrance: ''
  };
}

async function queryPhoton(lat, lon) {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=3`;
  const data = await enqueueRateLimitedGeocoder(() =>
    fetchJsonWithTimeout(url, { headers: { Accept: 'application/json' } }, 5500)
  );
  const feat = data?.features?.[0];
  if (!feat || !feat.properties) return null;
  const p = feat.properties;
  const street = p.street || '';
  const houseNumber = p.housenumber || '';
  const locality = p.city || p.town || p.village || '';
  const district = p.district || p.county || '';
  const region = p.state || '';
  const postalCode = p.postcode || '';
  const placeName = p.name || '';
  const parts = [postalCode, region, district, locality, street, houseNumber].filter(Boolean);
  return {
    provider: 'Komoot Photon',
    postalCode,
    region,
    district,
    suburb: '',
    locality,
    street,
    houseNumber,
    placeName,
    fullAddress: parts.join(', '),
    entrance: ''
  };
}

function streetsMatch(a, b) {
  const norm = (s) => String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\b(?:ул|улица|пр-т|проспект|пер|переулок|ш|шоссе|бул|бульвар|наб|набережная|пл|площадь)\.?\b/g, '')
    .replace(/[^а-яa-z0-9]+/g, ' ')
    .trim();
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

export function selectSafeOverpassAddress(elements, lat, lon, expectedStreet = '') {
  if (!Array.isArray(elements) || elements.length === 0) return null;
  let houseNumber = '';
  let street = '';
  let entrance = '';
  for (const el of elements) {
    const tags = el?.tags || {};
    const elLat = Number(el?.center?.lat ?? el?.lat);
    const elLon = Number(el?.center?.lon ?? el?.lon);
    const hasElCoords = Number.isFinite(elLat) && Number.isFinite(elLon);
    const distM = hasElCoords ? haversineMeters(lat, lon, elLat, elLon) : Infinity;
    const elStreet = String(tags['addr:street'] || '').trim();
    const streetOk = expectedStreet && elStreet && streetsMatch(expectedStreet, elStreet);

    if (!houseNumber && tags['addr:housenumber']) {
      // Only attach houseNumber if street matches OR object is within 25m
      if (streetOk || distM <= 25) {
        houseNumber = String(tags['addr:housenumber']).trim();
        if (!street && elStreet) street = elStreet;
      }
    }
    if (!street && streetOk) {
      street = elStreet;
    }
    if (!entrance && (tags.ref || tags.entrance) && distM <= 35) {
      entrance = String(tags.ref || (tags.entrance !== 'yes' ? tags.entrance : '') || '').trim();
    }
  }
  if (!houseNumber && !entrance && !street) return null;
  return { houseNumber, street, entrance };
}

async function queryOverpassBuildingAndEntrance(lat, lon, expectedStreet = '') {
  const q = `[out:json][timeout:2];(way["addr:housenumber"](around:55,${lat},${lon});node["entrance"](around:35,${lat},${lon});node["addr:housenumber"](around:55,${lat},${lon}););out tags center 6;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];
  for (const endpoint of endpoints) {
    const data = await enqueueRateLimitedGeocoder(() =>
      fetchJsonWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(q)}`
      }, 2500)
    );
    if (!data || !Array.isArray(data.elements)) continue;
    const picked = selectSafeOverpassAddress(data.elements, lat, lon, expectedStreet);
    if (picked) return picked;
  }
  return null;
}

export async function reverseGeocodeSnapshot(snapshot) {
  if (
    !snapshot ||
    snapshot.coordinatesWithheld ||
    snapshot.latitude == null ||
    snapshot.longitude == null ||
    !Number.isFinite(Number(snapshot.latitude)) ||
    !Number.isFinite(Number(snapshot.longitude))
  ) {
    return snapshot;
  }
  const start = Date.now();
  const key = `${Number(snapshot.latitude).toFixed(4)}_${Number(snapshot.longitude).toFixed(4)}`;
  const cache = StorageService.loadGeoCache();
  if (cache[key] && cache[key].fullAddress) {
    return {
      ...snapshot,
      ...cache[key],
      addressResolved: true,
      resolveDurationMs: Date.now() - start
    };
  }

  let primary = await queryNominatim(snapshot.latitude, snapshot.longitude);
  let photon = null;
  if (!primary || !primary.street || !primary.houseNumber) {
    photon = await queryPhoton(snapshot.latitude, snapshot.longitude);
  }
  if (!primary?.fullAddress && photon?.fullAddress) {
    primary = photon;
  }

  const resolvedStreet = primary?.street || photon?.street || '';
  const overpass = primary?.houseNumber
    ? null
    : await queryOverpassBuildingAndEntrance(snapshot.latitude, snapshot.longitude, resolvedStreet);

  if (!primary && !overpass) {
    return { ...snapshot, addressResolved: false, resolveDurationMs: Date.now() - start };
  }

  const street = resolvedStreet || overpass?.street || '';
  const houseNumber = primary?.houseNumber || overpass?.houseNumber || '';
  const entrance = overpass?.entrance || primary?.entrance || '';
  const locality = primary?.locality || photon?.locality || '';
  const district = primary?.district || photon?.district || '';
  const suburb = primary?.suburb || '';
  const region = primary?.region || photon?.region || '';
  const postalCode = primary?.postalCode || photon?.postalCode || '';
  const placeName = primary?.placeName || photon?.placeName || '';

  const addressParts = [postalCode, region, district, locality, street, houseNumber].filter(Boolean);
  const fullAddress = addressParts.join(', ') || primary?.fullAddress || '';

  const enriched = {
    postalCode,
    region,
    district,
    suburb,
    locality,
    street,
    houseNumber,
    placeName,
    entrance,
    fullAddress,
    geocoderProvider: primary ? `${primary.provider}${overpass ? ' + Overpass' : ''}` : 'Overpass OSM'
  };

  if (fullAddress) {
    StorageService.putGeoCache(key, enriched);
  }

  return {
    ...snapshot,
    ...enriched,
    addressResolved: Boolean(fullAddress),
    resolveDurationMs: Date.now() - start
  };
}

export function detectGeoTeleportation(prev, lat, lon, nowMs) {
  if (
    !prev ||
    prev.coordinatesWithheld ||
    prev.latitude == null ||
    prev.longitude == null ||
    !prev.capturedAtEpochMs ||
    nowMs <= prev.capturedAtEpochMs
  ) {
    return false;
  }
  const dtHours = (nowMs - prev.capturedAtEpochMs) / 3600000;
  const distMeters = haversineMeters(Number(prev.latitude), Number(prev.longitude), lat, lon);
  const distKm = distMeters / 1000;
  // Flag teleportation >= 2000m at > 300 km/h regardless of reported accuracy
  return distMeters >= 2000 && dtHours > 0.0005 && dtHours < 0.25 && (distKm / dtHours) > 300;
}

export async function captureFreshGeoSnapshot(opts = {}) {
  const { fastForLogin = false, maxWaitMs = 4000, onAddressResolved = null } = opts || {};
  if (!('geolocation' in navigator)) {
    throw new Error('Браузер не поддерживает геолокацию');
  }

  const getPos = (highAccuracy, timeoutMs) =>
    new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        { enableHighAccuracy: highAccuracy, timeout: timeoutMs, maximumAge: 15000 }
      );
    });

  let pos = null;
  let jammerSuspected = false;
  let warningNote = null;

  const startedAt = Date.now();
  const highTimeout = fastForLogin ? Math.max(800, Math.min(3000, maxWaitMs)) : 9000;
  try {
    pos = await getPos(true, highTimeout);
  } catch (errHigh) {
    if (errHigh && errHigh.code === 1) {
      throw new Error('Доступ к геолокации запрещён. Разрешите геолокацию в настройках Safari / iPhone.');
    }
    const elapsed = Date.now() - startedAt;
    const lowTimeout = fastForLogin ? Math.max(600, maxWaitMs - elapsed) : 7000;
    try {
      pos = await getPos(false, lowTimeout);
    } catch (errLow) {
      const cached = StorageService.loadLastGoodGeo();
      if (cached && !cached.coordinatesWithheld) {
        return {
          ...cached,
          sourceLabel: 'Последняя точка до входа на объект',
          jammerSuspected: true,
          warningNote: 'Свежий сигнал GPS/Wi-Fi недоступен - использована сохранённая точка',
          capturedAtText: cached.capturedAtText || formatLocalDateTime()
        };
      }
      throw new Error(errLow?.message || 'Не удалось определить координаты объекта');
    }
  }

  const coords = pos.coords;
  const nowMs = Date.now();
  const prev = StorageService.loadLastGoodGeo();

  if (detectGeoTeleportation(prev, coords.latitude, coords.longitude, nowMs)) {
    jammerSuspected = true;
    warningNote = 'Зафиксирован резкий скачок координат (возможны помехи GPS)';
    if (prev && !prev.jammerSuspected && !prev.coordinatesWithheld && prev.latitude != null && prev.longitude != null) {
      return {
        ...prev,
        sourceLabel: 'Последняя достоверная точка (защита от подмены GPS)',
        jammerSuspected: true,
        warningNote: 'Обнаружен скачок GPS (>300 км/ч) - использована последняя достоверная точка'
      };
    }
    return {
      latitude: null,
      longitude: null,
      accuracyMeters: Number(coords.accuracy || 0),
      altitudeMeters: null,
      capturedAtEpochMs: nowMs,
      capturedAtText: formatLocalDateTime(new Date(nowMs)),
      sourceLabel: 'Координаты скрыты (подозрение на подмену/помехи GPS)',
      providerCount: 0,
      jammerSuspected: true,
      coordinatesWithheld: true,
      warningNote,
      postalCode: '',
      region: '',
      district: '',
      suburb: '',
      locality: '',
      street: '',
      houseNumber: '',
      placeName: '',
      entrance: '',
      fullAddress: '',
      addressResolved: false,
      geocoderProvider: ''
    };
  }

  const baseSnapshot = {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracyMeters: Number(coords.accuracy || 0),
    altitudeMeters: Number.isFinite(coords.altitude) ? coords.altitude : null,
    capturedAtEpochMs: nowMs,
    capturedAtText: formatLocalDateTime(new Date(nowMs)),
    sourceLabel: coords.accuracy <= 35 ? 'GPS / Комплексная геолокация' : 'Wi-Fi / сотовая триангуляция',
    providerCount: coords.accuracy <= 35 ? 2 : 1,
    jammerSuspected: false,
    coordinatesWithheld: false,
    warningNote: null,
    postalCode: '',
    region: '',
    district: '',
    suburb: '',
    locality: '',
    street: '',
    houseNumber: '',
    placeName: '',
    entrance: '',
    fullAddress: '',
    addressResolved: false,
    geocoderProvider: ''
  };

  StorageService.saveLastGoodGeo(baseSnapshot);
  if (fastForLogin) {
    reverseGeocodeSnapshot(baseSnapshot)
      .then((enriched) => {
        if (enriched && !enriched.jammerSuspected && !enriched.coordinatesWithheld) {
          StorageService.saveLastGoodGeo(enriched);
        }
        if (typeof onAddressResolved === 'function' && enriched) {
          onAddressResolved(enriched);
        }
      })
      .catch(() => {});
    return baseSnapshot;
  }
  const enriched = await reverseGeocodeSnapshot(baseSnapshot);
  if (enriched && !enriched.jammerSuspected && !enriched.coordinatesWithheld) {
    StorageService.saveLastGoodGeo(enriched);
  }
  return enriched;
}
