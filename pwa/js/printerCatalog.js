// Full 1,340-model printer brand & model normalization catalog (P2-108 / P1-064)
// Loads pwa/data/printer_models_catalog.json asynchronously with synchronous built-in fallback.

const BRAND_RULES = [
  { brand: 'Kyocera', rx: /\b(?:kyocera|ecosys|taskalfa|киосера|fs-\d+|km-\d+)\b/i },
  { brand: 'HP', rx: /\b(?:hewlett[\s-]*packard|hp\b|laserjet|color\s+laserjet|deskjet|officejet|pagewide|neverstop|хп\b)\b/i },
  { brand: 'Canon', rx: /\b(?:canon|i-sensys|isensys|imagerunner|pixma|maxify|кэнон|lbp-?\d+)\b/i },
  { brand: 'Xerox', rx: /\b(?:xerox|workcentre|versalink|altalink|phaser|ксерокс)\b/i },
  { brand: 'Ricoh', rx: /\b(?:ricoh|aficio|рико|im\s*c?\d+|mp\s*c?\d+|sp\s*\d+)\b/i },
  { brand: 'Brother', rx: /\b(?:brother|бразер|dcp-[a-z]?\d+|mfc-[a-z]?\d+|hl-[a-z]?\d+)\b/i },
  { brand: 'Epson', rx: /\b(?:epson|ecotank|workforce|эпсон|wf-\d+|l\d{4})\b/i },
  { brand: 'Pantum', rx: /\b(?:pantum|пантум|bm\d+|bp\d+|m6\d{3}|m7\d{3}|p2\d{3}|p3\d{3})\b/i },
  { brand: 'Konica Minolta', rx: /\b(?:konica\s*minolta|konica|minolta|bizhub|коника)\b/i },
  { brand: 'Samsung', rx: /\b(?:samsung|proxpress|xpress|самсунг|scx-\d+|ml-\d+|sl-[mc]\d+)\b/i },
  { brand: 'Lexmark', rx: /\b(?:lexmark|лексмарк)\b/i },
  { brand: 'Sharp', rx: /\b(?:sharp|шарп)\b/i },
  { brand: 'OKI', rx: /\b(?:oki|оки)\b/i },
  { brand: 'Avision', rx: /\b(?:avision)\b/i },
  { brand: 'Develop', rx: /\b(?:develop|ineo)\b/i },
  { brand: 'Katun', rx: /\b(?:katun|arivia)\b/i },
  { brand: 'Sindoh', rx: /\b(?:sindoh)\b/i },
  { brand: 'Toshiba', rx: /\b(?:toshiba|e-studio)\b/i },
  { brand: 'Katusha', rx: /\b(?:katusha|катюша)\b/i }
];

const SERIES_NORMALIZERS = [
  [/\bhewlett[\s-]*packard\b/gi, 'HP'],
  [/\bkonica[\s-]*minolta\b/gi, 'Konica Minolta'],
  [/\bi[\s-]*sensys\b/gi, 'i-SENSYS'],
  [/\bimage\s*runner\b/gi, 'imageRUNNER'],
  [/\bwork\s*centre\b/gi, 'WorkCentre'],
  [/\bversa\s*link\b/gi, 'VersaLink'],
  [/\balta\s*link\b/gi, 'AltaLink'],
  [/\blaser\s*jet\b/gi, 'LaserJet'],
  [/\bdesk\s*jet\b/gi, 'DeskJet'],
  [/\boffice\s*jet\b/gi, 'OfficeJet'],
  [/\beco\s*sys\b/gi, 'ECOSYS'],
  [/\btask\s*alfa\b/gi, 'TASKalfa'],
  [/\bbiz\s*hub\b/gi, 'bizhub'],
  [/\bмфу\b/gi, ''],
  [/\bпринтер\b/gi, '']
];

let _catalogEntries = [];
let _catalogBrands = [];
let _catalogModelLookup = new Map();
let _catalogLoadPromise = null;

function compactModelKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\u2012-\u2015]/g, '-')
    .replace(/[^a-zа-я0-9]+/gi, '');
}

function indexCatalogEntries(entries) {
  if (!Array.isArray(entries)) return;
  const brandSet = new Set(BRAND_RULES.map((b) => b.brand));
  const lookup = new Map();
  const cleanEntries = [];
  for (const item of entries) {
    if (!item || !item.brand || !item.model) continue;
    const brand = String(item.brand).trim();
    const model = String(item.model).trim();
    const category = String(item.category || '').trim();
    if (!brand || !model) continue;
    const rec = { brand, model, category, fullName: `${brand} ${model}` };
    cleanEntries.push(rec);
    brandSet.add(brand);

    const fullKey = compactModelKey(`${brand} ${model}`);
    if (fullKey && !lookup.has(fullKey)) lookup.set(fullKey, rec);

    const modelKey = compactModelKey(model);
    if (modelKey && modelKey.length >= 4 && !lookup.has(modelKey)) {
      lookup.set(modelKey, rec);
    }
  }
  _catalogEntries = cleanEntries;
  _catalogBrands = [...brandSet];
  _catalogModelLookup = lookup;
}

export async function loadPrinterCatalog() {
  if (_catalogEntries.length > 0) return _catalogEntries;
  if (_catalogLoadPromise) return _catalogLoadPromise;

  _catalogLoadPromise = (async () => {
    try {
      const dataUrl = new URL('../data/printer_models_catalog.json', import.meta.url);
      if (dataUrl.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
        const fsMod = await import('node:fs/promises');
        const raw = await fsMod.readFile(dataUrl, 'utf8');
        indexCatalogEntries(JSON.parse(raw));
        return _catalogEntries;
      }
      if (typeof fetch === 'function') {
        const resp = await fetch(dataUrl.href, { cache: 'default' });
        if (resp && resp.ok) {
          const parsed = await resp.json();
          indexCatalogEntries(parsed);
          return _catalogEntries;
        }
      }
    } catch {
      // Fallback to built-in rules when catalog JSON is unavailable
    }
    return _catalogEntries;
  })();

  return _catalogLoadPromise;
}

export function getPrinterCatalogCount() {
  return _catalogEntries.length;
}

export function getSupportedPrinterBrands() {
  return _catalogBrands.length > 0 ? [..._catalogBrands] : BRAND_RULES.map((b) => b.brand);
}

export function findCatalogPrinterModel(rawModel) {
  if (_catalogModelLookup.size === 0) return null;
  const key = compactModelKey(rawModel);
  if (!key) return null;
  return _catalogModelLookup.get(key) || null;
}

export function detectPrinterBrand(rawModel) {
  const s = String(rawModel || '').trim();
  if (!s) return '';
  const hit = findCatalogPrinterModel(s);
  if (hit) return hit.brand;
  for (const rule of BRAND_RULES) {
    if (rule.rx.test(s)) return rule.brand;
  }
  return '';
}

export function normalizePrinterModel(rawModel) {
  let clean = String(rawModel || '')
    .replace(/[\u2012-\u2015]/g, '-')
    .replace(/[()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  for (const [rx, rep] of SERIES_NORMALIZERS) {
    clean = clean.replace(rx, rep);
  }
  clean = clean.replace(/\s+/g, ' ').trim();

  const catalogHit = findCatalogPrinterModel(clean);
  if (catalogHit) {
    return catalogHit.fullName.slice(0, 140);
  }

  const brand = detectPrinterBrand(clean);
  if (brand && !clean.toLowerCase().startsWith(brand.toLowerCase())) {
    const hasBrandWord = new RegExp(`\\b${brand.replace(/\s+/g, '\\s+')}\\b`, 'i').test(clean);
    if (!hasBrandWord) {
      clean = `${brand} ${clean}`;
    }
  }
  return clean.slice(0, 140);
}

export function resolvePrinterModelMeta(rawModel) {
  const normalized = normalizePrinterModel(rawModel);
  const catalogHit = findCatalogPrinterModel(normalized || rawModel);
  const brand = catalogHit?.brand || detectPrinterBrand(normalized || rawModel);
  return {
    raw: String(rawModel || '').trim(),
    normalized,
    brand,
    category: catalogHit?.category || '',
    cacheKey: (normalized || '_generic_').toLowerCase()
  };
}
