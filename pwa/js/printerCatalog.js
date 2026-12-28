// Lightweight printer brand & model normalization catalog (P1-064)
// Improves OCR template matching and layout learning across major printer families.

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
  { brand: 'OKI', rx: /\b(?:oki|оки)\b/i }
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

export function getSupportedPrinterBrands() {
  return BRAND_RULES.map((b) => b.brand);
}

export function detectPrinterBrand(rawModel) {
  const s = String(rawModel || '').trim();
  if (!s) return '';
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
  const brand = detectPrinterBrand(normalized || rawModel);
  return {
    raw: String(rawModel || '').trim(),
    normalized,
    brand,
    cacheKey: (normalized || '_generic_').toLowerCase()
  };
}
