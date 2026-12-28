// Pure ES-module port of Android AvrCounterRecognizer & EquipmentScanner parsers.
// Zero DOM dependencies so node --test can validate directly.

export function normalizePrinterSerial(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase()
    .replace(/[OО]/g, '0');
}

export function toHomoglyphSkeleton(raw) {
  const map = {
    a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р',
    t: 'т', x: 'х', y: 'у', n: 'п', r: 'г', u: 'и', w: 'ш', l: 'л', d: 'д',
    '0': 'о', '1': 'и', '3': 'з', '4': 'ч', '6': 'б'
  };
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/й/g, 'и')
    .split('')
    .map((ch) => map[ch] || ch)
    .join('');
}

export function toCyrillicLookalike(raw) {
  const map = {
    a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р',
    t: 'т', x: 'х', y: 'у', n: 'п', r: 'г', u: 'и', l: 'л', '0': 'о'
  };
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split('')
    .map((ch) => map[ch] || ch)
    .join('');
}

const PRIORITY_TOTAL_KEYWORD_REGEXES = [
  /всего\s+напечатано\s+страниц/,
  /всего\s+отпечатано/,
  /(?:всего|итого|обще[ем]?)\s+(?:количеств[оа]|числ[оа])?\s*(?:страниц|стр\.?|копий|отпечатков)/,
  /общ(?:ий|ее)\s+(?:счетчик|пробег)/,
  /счетчик\s+(?:всего|итого|общ)/,
  /total\s+pages\s+printed/,
  /total\s+impressions/,
  /total\s+billing\s+impressions/,
  /total\s+(?:prints|printed|pages|copies|count|usage)/,
  /life\s+count/,
  /engine\s+page\s+count/,
  /page\s+count(?:er)?/,
  /billing\s+meter/,
  /meter\s*1\b/,
  /total\s*1\b/
];

const STRICT_COUNTER_KEYWORD_REGEXES = [
  /счетчик/,
  /пробег/,
  /количество\s+копий/,
  /показани[яе]\s+счетчика/,
  /отпечатков/,
  /напечатано\s+страниц/,
  /meter\s+reading/,
  /print\s+count/,
  /copy\s+count/,
  /\bcounter\b/
];

const EXCLUDED_LINE_MARKERS = [
  'отсканир', 'сканер', 'апд', 'факс', 'замяти', 'ошибок', 'ошибка', 'duplex', 'двусторон',
  'dpi', 'мбайт', 'гбайт', 'кбайт', 'mb', 'gb', 'kb', 'версия', 'микропрог', 'тайм-аут',
  'резкость', 'контраст', 'лоток', 'формат бумаги', 'сеть', 'usb', 'ip', 'mac', 'инн', 'огрн',
  'бик', 'кпп', 'телефон', 'тел.', 'дата', 'договор', 'артикул', 'инв.', 'инвентар'
];

const SUBCOUNTER_EXCLUDE_MARKERS = [
  'сканер', 'отсканир', 'апд', 'факс', 'замяти', 'ошибок', 'дуплекс', 'duplex', 'scan', 'fax', 'adf', 'jam'
];

function stripNonCounterTokens(raw) {
  return String(raw || '')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/\b\d+\.\d+\b/g, ' ')
    .replace(/(?:№|#)\s*\d+/g, ' ')
    .replace(/\b[A-ZА-Я]{2,}[A-ZА-Я0-9-]*\d+[A-ZА-Я0-9-]*\b/gi, ' ');
}

function isValueOnlyLine(raw) {
  const s = String(raw || '').trim();
  if (!s) return false;
  const digits = (s.match(/\d/g) || []).length;
  const letters = (s.match(/[a-zа-яё]/gi) || []).length;
  return digits >= 1 && letters <= 3;
}

function extractTailIntegerAfterKeyword(line, keywordEndIdx) {
  const tail = stripNonCounterTokens(line.slice(Math.max(0, keywordEndIdx)));
  const matches = [...tail.matchAll(/(?:^|[^\d])(\d{1,3}(?:[\s.'\u00A0]\d{3})+|\d{1,8})(?!\d)/g)];
  for (const m of matches) {
    const clean = m[1].replace(/\D+/g, '');
    if (clean.length >= 1 && clean.length <= 8) return clean;
  }
  return null;
}

function matchRegexList(text, regexes) {
  for (const rx of regexes) {
    const m = rx.exec(text);
    if (m) return m;
  }
  return null;
}

function isTotalOrPrintedLine(text) {
  const skel = toHomoglyphSkeleton(text);
  return (
    skel.includes('всего') ||
    skel.includes('итого') ||
    skel.includes('напечатан') ||
    skel.includes('total') ||
    skel.includes('printed')
  );
}

function clusterSingleGroupRows(items) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    const cyA = (a.top + a.bottom) / 2;
    const cyB = (b.top + b.bottom) / 2;
    return cyA - cyB || a.left - b.left;
  });

  const rows = [];
  for (const item of sorted) {
    const itemCy = (item.top + item.bottom) / 2;
    const itemH = Math.max(8, item.bottom - item.top);
    let placed = false;
    for (const row of rows) {
      const refH = Math.max(8, row.avgH);
      if (Math.abs(itemCy - row.centerY) <= Math.max(4, refH * 0.42)) {
        row.items.push(item);
        row.centerY = row.items.reduce((s, it) => s + (it.top + it.bottom) / 2, 0) / row.items.length;
        row.avgH = row.items.reduce((s, it) => s + Math.max(8, it.bottom - it.top), 0) / row.items.length;
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push({
        items: [item],
        centerY: itemCy,
        avgH: itemH
      });
    }
  }

  return rows
    .map((row) => {
      row.items.sort((a, b) => a.left - b.left);
      const top = Math.min(...row.items.map((it) => it.top));
      const bottom = Math.max(...row.items.map((it) => it.bottom));
      return {
        text: row.items.map((it) => it.text.trim()).join(' ').replace(/\s+/g, ' ').trim(),
        top,
        bottom
      };
    })
    .filter((r) => r.text.length > 0);
}

const PURE_TABULAR_VALUE_REGEX = /^=?\s*(?:\d{1,3}(?:[\s.,']\d{3})+|\d{1,8})\s*$/;

function alignTabularColumnRows(colItems) {
  const baseRows = clusterSingleGroupRows(colItems).map((r) => r.text);
  if (!Array.isArray(colItems) || colItems.length < 6) return baseRows;

  const colMinX = Math.min(...colItems.map((b) => b.left));
  const colMaxX = Math.max(...colItems.map((b) => b.right));
  const colW = Math.max(1, colMaxX - colMinX);
  if (colW < 80) return baseRows;

  const splitX = colMinX + colW * 0.52;
  const valueBoxes = colItems
    .filter((b) => b.left >= splitX && PURE_TABULAR_VALUE_REGEX.test(String(b.text || '').trim()))
    .sort((a, b) => ((a.top + a.bottom) - (b.top + b.bottom)));
  if (valueBoxes.length < 3) return baseRows;

  const valueSet = new Set(valueBoxes);
  const labelItems = colItems.filter((b) => !valueSet.has(b));
  const labelRows = clusterSingleGroupRows(labelItems).filter(
    (r) => !PURE_TABULAR_VALUE_REGEX.test(r.text.trim())
  );
  if (labelRows.length < 3) return baseRows;

  const ys = valueBoxes.map((b) => (b.top + b.bottom) / 2);
  const diffs = [];
  for (let i = 1; i < ys.length; i += 1) {
    const dy = ys[i] - ys[i - 1];
    if (dy >= 6 && dy <= 60) diffs.push(dy);
  }
  diffs.sort((a, b) => a - b);
  const pitchY = diffs.length > 0 ? diffs[Math.floor(diffs.length / 2)] : 22;

  const buildPairs = (shiftY) => {
    const pairs = [];
    let vStart = 0;
    let score = 0;
    const maxDist = pitchY * 0.45;

    for (const lRow of labelRows) {
      const lCy = (lRow.top + lRow.bottom) / 2;
      let bestJ = -1;
      let bestErr = Infinity;
      for (let j = vStart; j < valueBoxes.length; j += 1) {
        const vCy = (valueBoxes[j].top + valueBoxes[j].bottom) / 2 + shiftY;
        const err = Math.abs(lCy - vCy);
        if (err <= maxDist && err < bestErr) {
          bestErr = err;
          bestJ = j;
        } else if (vCy > lCy + maxDist) {
          break;
        }
      }
      if (bestJ >= 0) {
        pairs.push([lRow, valueBoxes[bestJ]]);
        score += 10 - (bestErr / Math.max(1, pitchY)) * 4;
        vStart = bestJ + 1;
      }
    }

    if (pairs.length >= 3) {
      const firstIdx = labelRows.indexOf(pairs[0][0]);
      const lastIdx = labelRows.indexOf(pairs[pairs.length - 1][0]);
      const expected = Math.max(1, lastIdx - firstIdx + 1);
      score -= (expected - pairs.length) * 5;
      score -= Math.max(0, valueBoxes.length - pairs.length) * 6;
      const syntheticLines = pairs.map(([l, v]) => `${l.text} ${v.text.trim()}`);
      const res = extractCounterFromLines(syntheticLines);
      if (res && res.confidence === 'HIGH') {
        score += 6;
      } else if (pairs.some(([l]) => isTotalOrPrintedLine(l.text))) {
        score -= 25;
      }
    }
    return { score, pairs };
  };

  const maxShift = Math.min(24, pitchY * 0.9);
  let bestScore = -Infinity;
  let bestPairs = [];
  let bestShift = 0;
  for (let s = -maxShift; s <= maxShift + 0.1; s += 2) {
    const { score, pairs } = buildPairs(s);
    if (score > bestScore) {
      bestScore = score;
      bestPairs = pairs;
      bestShift = s;
    }
  }

  const zero = buildPairs(0);
  if (Math.abs(bestShift) < 2 && zero.pairs.length >= bestPairs.length) return baseRows;
  if (bestPairs.length < 3 || bestScore <= zero.score + 1.5) return baseRows;

  const pairedMap = new Map(bestPairs.map(([l, v]) => [l, v]));
  return labelRows.map((lRow) => {
    const vBox = pairedMap.get(lRow);
    return vBox ? `${lRow.text} ${vBox.text.trim()}` : lRow.text;
  });
}

export function clusterBoxesIntoRows(boxes) {
  if (!Array.isArray(boxes) || boxes.length === 0) return [];
  const valid = boxes.filter((b) => b && String(b.text || '').trim().length > 0);
  if (valid.length === 0) return [];

  const minX = Math.min(...valid.map((b) => b.left));
  const maxX = Math.max(...valid.map((b) => b.right));
  const spanW = maxX - minX;
  const avgW = valid.reduce((acc, b) => acc + Math.max(1, b.right - b.left), 0) / valid.length;

  let columnLines = [];
  if (spanW >= 180 && avgW <= spanW * 0.54) {
    const gutterStart = minX + spanW * 0.34;
    const gutterEnd = minX + spanW * 0.66;
    let bestSplit = null;
    let bestScore = -1;
    for (let x = gutterStart; x <= gutterEnd; x += 4) {
      const crossing = valid.filter((b) => b.left < x && b.right > x).length;
      if (crossing === 0) {
        const leftItems = valid.filter((b) => b.right <= x);
        const rightItems = valid.filter((b) => b.left >= x);
        // Only treat as 2-column report if BOTH sides contain multi-word text labels (not just '= N' values)
        const leftHasText = leftItems.some((b) => /[a-zа-яё]{3,}/i.test(b.text));
        const rightHasText = rightItems.some((b) => /[a-zа-яё]{3,}/i.test(b.text));
        if (leftHasText && rightHasText) {
          const score = Math.min(leftItems.length, rightItems.length);
          if (score > bestScore) {
            bestScore = score;
            bestSplit = x;
          }
        }
      }
    }
    if (bestSplit != null && bestScore >= 2) {
      columnLines = [
        ...alignTabularColumnRows(valid.filter((b) => b.right <= bestSplit)),
        ...alignTabularColumnRows(valid.filter((b) => b.left >= bestSplit))
      ];
    }
  }

  const alignedFull = alignTabularColumnRows(valid);
  if (columnLines.length > 0) {
    const colCounter = extractCounterFromLines(columnLines);
    if (colCounter && colCounter.confidence === 'HIGH') {
      return columnLines;
    }
  }
  return alignedFull;
}

function findAdjacentPrintedSubCounterMax(lines, targetIndex) {
  let maxSub = 0;
  const from = Math.max(0, targetIndex - 3);
  const to = Math.min(lines.length - 1, targetIndex + 3);
  for (let i = from; i <= to; i += 1) {
    if (i === targetIndex) continue;
    const line = lines[i];
    const skel = toHomoglyphSkeleton(line);
    if (SUBCOUNTER_EXCLUDE_MARKERS.some((mk) => skel.includes(mk))) continue;
    if (
      skel.includes('отпечатано') ||
      skel.includes('напечатано') ||
      skel.includes('с копии') ||
      skel.includes('printed') ||
      skel.includes('copy print') ||
      skel.includes('print count')
    ) {
      const m = line.match(/(\d{1,3}(?:[\s.'\u00A0]\d{3})+|\d{1,8})\s*$/);
      if (m) {
        const n = Number(m[1].replace(/\D+/g, ''));
        if (Number.isFinite(n) && n > maxSub) maxSub = n;
      }
    }
  }
  return maxSub;
}

export function extractCounterFromLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return null;

  const evaluatePass = (regexes, checkExcluded) => {
    for (let i = 0; i < lines.length; i += 1) {
      const line = String(lines[i] || '').trim();
      if (!line) continue;
      const skel = toHomoglyphSkeleton(line);
      if (checkExcluded && EXCLUDED_LINE_MARKERS.some((m) => skel.includes(m))) continue;

      const match = matchRegexList(skel, regexes);
      if (!match) continue;

      let candidate = extractTailIntegerAfterKeyword(line, match.index + match[0].length);
      if (!candidate && i + 1 < lines.length && isValueOnlyLine(lines[i + 1])) {
        candidate = extractTailIntegerAfterKeyword(lines[i + 1], 0);
      }
      if (!candidate) continue;

      if (isTotalOrPrintedLine(line)) {
        const maxSub = findAdjacentPrintedSubCounterMax(lines, i);
        if (maxSub > 0 && Number(candidate) < maxSub) {
          continue;
        }
      }
      return {
        value: candidate,
        matchedLine: line,
        confidence: checkExcluded ? 'MEDIUM' : 'HIGH'
      };
    }
    return null;
  };

  return (
    evaluatePass(PRIORITY_TOTAL_KEYWORD_REGEXES, false) ||
    evaluatePass(STRICT_COUNTER_KEYWORD_REGEXES, true)
  );
}

// ---------- Equipment / Serial Number Parser ----------

const SERIAL_LABEL_REGEX = /(?:serial\s*(?:no\.?|number|#)?|engine\s*serial|machine\s*serial|device\s*serial|printer\s*serial|product\s*serial|ser\.?\s*no\.?|\bs\/n\b|\bsn\b|серийн[а-яa-z]*\s*номер(?:\s*(?:продукта|изделия|аппарата|принтера|устройства|мфу|машины))?|сер\.?\s*№|заводск[а-яa-z]*\s*номер|зав\.?\s*№|номер\s*(?:аппарата|устройства))\s*[:=#-]?\s*([A-Z0-9-]{5,24})/i;
const CYR_SERIAL_LABEL_REGEX = /се[рг][а-яa-z0-9]{2,9}\s*н[а-яa-z]{2,5}(?:\s+[а-яa-z]{4,10})?\s*[:=#-]?\s*([a-z0-9-]{5,24})/i;
const KNOWN_PRINTER_SERIAL_REGEX = /^(?:CN|JP|VN|PH|MX|BR|US|SG|TH|MY|CZ|HU|TW|VR|L5|Q7|Z9|E7)[A-Z0-9]{8,13}$/;
const STANDALONE_SERIAL_REGEX = /^(?:(?=.*[A-Z])(?=.*\d)[A-Z0-9-]{8,24}|\d{10,18})$/;

export function isNonSerialLabelCode(rawToken, fullLine = '', hasExplicitSerialLabel = false) {
  const token = normalizePrinterSerial(rawToken);
  const lineLower = String(fullLine || '').toLowerCase();
  if (!token || token.length < 5) return true;
  if (/^https?:|^www\.|\.com$|\.ru$/i.test(token)) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(rawToken.trim())) return true;
  if (/^[0-9A-F]{2}(?::[0-9A-F]{2}){5}$/i.test(rawToken.trim())) return true;
  if (/^\d{2}[A-Z]\d{4}-\d{3}$/.test(token)) return true; // OEM revision code e.g. 36S2890-004
  if (/^[A-Z0-9]+-0\d{2}$/.test(token)) return true;
  if (/^(?:DA|BOISB|RMN|REV|FRU|PN|P\/N)\d*/i.test(token) && token.length <= 12) return true;
  if (/^\d{3}-\d{3}V$/i.test(token) || (!hasExplicitSerialLabel && /\b(?:220-240V|100-127V|50\/60HZ)\b/i.test(fullLine))) return true;
  if (!hasExplicitSerialLabel && /(?:\bp\/n\b|\bfru\b|\brev\b|\brmn\b|imda|regulatory|voltage|rating|артикул|версия|микропрог)/i.test(lineLower)) {
    return true;
  }
  return false;
}

export function extractSerialFromLines(lines, barcodes = []) {
  const isReasonableSerial = (s) => {
    if (!s || s.length < 6 || s.length > 24) return false;
    if (/^\d{8}$/.test(s) && Number(s) >= 19900101 && Number(s) <= 20991231) return false; // YYYYMMDD
    return (/[A-Z]/.test(s) && /\d/.test(s)) || /^\d{10,18}$/.test(s);
  };

  // 1. Explicit labeled serial in single line or 2-line pair
  for (let i = 0; i < lines.length; i += 1) {
    const line = String(lines[i] || '').trim();
    if (!line) continue;
    let m = SERIAL_LABEL_REGEX.exec(line);
    if (!m) {
      const cyr = toCyrillicLookalike(line);
      m = CYR_SERIAL_LABEL_REGEX.exec(cyr);
    }
    if (m && m[1]) {
      const normalized = normalizePrinterSerial(m[1]);
      if (isReasonableSerial(normalized) && !isNonSerialLabelCode(normalized, line, true)) {
        return { serialNumber: normalized, source: 'OCR_LABELED', matchedLine: line };
      }
    }
    if (/(?:s\/n|\bsn\b|серийн[а-яa-z]*\s*номер(?:\s*(?:продукта|изделия|аппарата|принтера|устройства|мфу|машины))?|сер\.?\s*№|заводск[а-яa-z]*\s*номер|зав\.?\s*№|serial\s*(?:no\.?|number|#)?)\s*[:=#-]?\s*$/i.test(line) && i + 1 < lines.length) {
      const nextToken = normalizePrinterSerial(lines[i + 1]);
      if (isReasonableSerial(nextToken) && !isNonSerialLabelCode(nextToken, lines[i + 1], true)) {
        return { serialNumber: nextToken, source: 'OCR_NEXT_LINE', matchedLine: `${line} ${lines[i + 1]}` };
      }
    }
  }

  // 2. Barcode candidates
  for (const bc of barcodes) {
    const norm = normalizePrinterSerial(bc);
    if (STANDALONE_SERIAL_REGEX.test(norm) && !isNonSerialLabelCode(norm, String(bc))) {
      return { serialNumber: norm, source: 'BARCODE', matchedLine: String(bc) };
    }
  }

  // 3. Config-sheet fallback: known vendor S/N prefix (e.g., CNG9D4V0G3)
  const isConfigDoc = lines.some((l) => /конфигурац|самопроверк|configuration|status\s+page|серийный\s+номер/i.test(String(l)));
  if (isConfigDoc) {
    for (const line of lines) {
      if (/(?:форматер|formatter|версия|firmware|дата|date|ip|mac)/i.test(line)) continue;
      const tokens = String(line).split(/[\s,;=()]+/);
      for (const t of tokens) {
        const norm = normalizePrinterSerial(t);
        const letters = (norm.match(/[A-Z]/g) || []).length;
        const digits = (norm.match(/\d/g) || []).length;
        if (KNOWN_PRINTER_SERIAL_REGEX.test(norm) && letters >= 3 && digits >= 3) {
          return { serialNumber: norm, source: 'CONFIG_PREFIX', matchedLine: line };
        }
      }
    }
  }

  return null;
}

export const OCR_DOC_PRIORITY = ['TEST_LIST', 'CONFIG_LIST', 'AVR'];

const COLOR_COUNTER_REGEXES = [
  /(?:total\s+color|color\s+total|full\s*colou?r|colou?r\s+impressions?|colou?r\s+pages?|colou?r\s+prints?|colou?r\s+cop(?:y|ies)|colou?r\s+count(?:er)?)/i,
  /(?:цветн(?:ая|ые|ой|ых)\s*(?:печать|страниц|сч[её]тчик|копи|отпечат)|всего\s*цвет|полн\.?\s*цвет|полноцвет|цв\.?\s*(?:печать|копи|отпечат|сч[её]тчик|стр))/i
];

const STACKED_BW_HEADER_RE = /^(?:total|total\s+impressions?|total\s+pages?|total\s+count(?:er)?|total\s+prints?|page\s+count|engine\s+cycles?|impressions?|black\s*&?\s*white|mono(?:chrome)?|b\s*\/\s*w|итого|всего|всего\s+страниц|общий\s+сч[её]тчик|сч[её]тчик|ч\s*\/\s*б|монохром)[:.\s]*$/i;
const STACKED_COLOR_HEADER_RE = /^(?:colou?r|full\s*colou?r|total\s+colou?r|colou?r\s+pages?|colou?r\s+impressions?|цвет|цветная|цветной|полн\.?\s*цвет|цв\.?|цветн\.?)[:.\s]*$/i;
const STACKED_SERIAL_HEADER_RE = /^(?:serial\s*(?:number|no\.?|num\.?|#)?|machine\s+serial(?:\s*(?:number|no\.?|num\.?|#))?|device\s+serial(?:\s*(?:number|no\.?))?|product\s+serial(?:\s*(?:number|no\.?))?|s\s*\/\s*n|серийный\s+номер|сер\.?\s*номер|заводской\s+номер|номер\s+изделия|номер\s+устройства)[:.\s]*$/i;
const EXCLUDED_COLOR_MARKERS = [
  'toner', 'тонер', 'cyan', 'magenta', 'yellow', 'black', 'картридж', 'cartridge',
  'drum', 'барабан', 'fuser', 'печк', '%', 'dpi', 'ip ', 'ipv4', 'mac ', 'port'
];

function docPriorityOf(docType) {
  const idx = OCR_DOC_PRIORITY.indexOf(String(docType || '').toUpperCase());
  return idx >= 0 ? idx : OCR_DOC_PRIORITY.length;
}

function cleanAnchorLabel(raw) {
  return String(raw || '')
    .replace(/[:=\-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

function isUsableLabelText(text) {
  const clean = cleanAnchorLabel(text);
  return clean.length >= 2 && clean.length <= 90 && /[A-Za-zА-Яа-яЁё]/.test(clean);
}

function stripDatesAndIps(raw) {
  return String(raw || '')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, ' ')
    .replace(/%/g, ' ');
}

function extractAllCounterNums(raw) {
  const cleaned = stripDatesAndIps(raw);
  const matches = [...cleaned.matchAll(/\d(?:[\s.,]?\d){0,8}/g)];
  const out = [];
  for (const m of matches) {
    const digits = m[0].replace(/\D+/g, '');
    if (digits.length >= 1 && digits.length <= 9) out.push(digits);
  }
  return out;
}

function extractCounterCand(raw) {
  return extractAllCounterNums(raw)[0] || null;
}

function extractSerialCand(raw, hasExplicitLabel = false) {
  const up = String(raw || '').trim().toUpperCase().replace(/О/g, '0');
  if (up.length < 6) return null;
  const matches = [...up.matchAll(/\b[A-Z0-9][A-Z0-9-]{5,19}\b/g)];
  for (const m of matches) {
    const sn = normalizePrinterSerial(m[0]);
    const isAlnum = sn.length >= 6 && sn.length <= 20 && /[A-Z]/.test(sn) && /\d/.test(sn);
    const isNumeric10to18 = /^\d{10,18}$/.test(sn);
    if ((isAlnum || isNumeric10to18) && !isNonSerialLabelCode(sn, raw, hasExplicitLabel)) {
      return sn;
    }
  }
  return null;
}

function boxToRect(b) {
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

export function normalizeOcrBoxes(items, imageWidth, imageHeight) {
  if (!Array.isArray(items) || items.length === 0 || !imageWidth || !imageHeight) return [];
  const out = [];
  for (const b of items) {
    const text = String(b?.text || '').trim();
    if (!text) continue;
    const x = Math.max(0, Math.min(1, Number(b.left || 0) / imageWidth));
    const y = Math.max(0, Math.min(1, Number(b.top || 0) / imageHeight));
    const r = Math.max(x, Math.min(1, Number(b.right || 0) / imageWidth));
    const bt = Math.max(y, Math.min(1, Number(b.bottom || 0) / imageHeight));
    const w = Math.max(0.002, r - x);
    const h = Math.max(0.002, bt - y);
    out.push({ text, x, y, w, h, right: Math.min(1, x + w), bottom: Math.min(1, y + h), centerX: x + w * 0.5, centerY: y + h * 0.5 });
    if (out.length >= 1200) break;
  }
  return out;
}

function normalizeBoxItem(b) {
  const x = Math.max(0, Math.min(1, Number(b.x || 0)));
  const y = Math.max(0, Math.min(1, Number(b.y || 0)));
  const w = Math.max(0.002, Math.min(1 - x, Number(b.w || 0)));
  const h = Math.max(0.002, Math.min(1 - y, Number(b.h || 0)));
  return {
    text: String(b.text || '').trim(),
    x, y, w, h,
    right: Math.min(1, x + w),
    bottom: Math.min(1, y + h),
    centerX: x + w * 0.5,
    centerY: y + h * 0.5
  };
}

export function extractColorCounterFromLines(lines, bwTotalHint = null) {
  for (let i = 0; i < (lines || []).length; i += 1) {
    const line = String(lines[i] || '').trim();
    if (!line) continue;
    const low = line.toLowerCase();
    if (EXCLUDED_COLOR_MARKERS.some((m) => low.includes(m))) continue;
    let m = null;
    for (const rx of COLOR_COUNTER_REGEXES) {
      m = rx.exec(line);
      if (m) break;
    }
    if (!m) continue;
    const tail = line.slice(m.index + m[0].length);
    const fromTail = extractCounterCand(tail);
    const nextLine = String(lines[i + 1] || '').trim();
    const fromNext = !fromTail && /^\d{1,3}(?:[\s.,]\d{3})*$|^\d{1,9}$/.test(nextLine) ? extractCounterCand(nextLine) : null;
    const val = fromTail || fromNext;
    if (!val) continue;
    const num = Number(val);
    if (bwTotalHint != null && bwTotalHint > 0 && num > bwTotalHint) continue;
    return {
      value: val,
      anchorLabel: cleanAnchorLabel(m[0]),
      labelRel: fromTail ? 'INLINE' : 'ABOVE',
      bbox: null,
      source: 'auto'
    };
  }
  return null;
}

function findRightNeighborValue(boxes, anchor, isSerial) {
  const cands = boxes
    .filter((b) => b !== anchor)
    .filter((b) => {
      const sameBand = Math.abs(b.centerY - anchor.centerY) <= Math.max(anchor.h, b.h) * 0.9;
      const isRight = b.x >= anchor.right - 0.02 && (b.x - anchor.right) <= 0.45;
      return sameBand && isRight;
    })
    .sort((a, b) => (a.x - anchor.right) - (b.x - anchor.right));
  for (const b of cands) {
    const v = isSerial ? extractSerialCand(b.text) : extractCounterCand(b.text);
    if (v) return { value: v, box: b };
  }
  return null;
}

function findBelowNeighborValue(boxes, anchor, isSerial) {
  const cands = boxes
    .filter((b) => b !== anchor)
    .filter((b) => {
      const gapY = b.y - anchor.bottom;
      const isBelow = gapY >= -0.01 && gapY <= 0.085;
      const alignedX = Math.abs(b.centerX - anchor.centerX) <= Math.max(Math.max(anchor.w, b.w), 0.14);
      return isBelow && alignedX;
    })
    .sort((a, b) => (
      (Math.abs(a.y - anchor.bottom) + Math.abs(a.centerX - anchor.centerX) * 0.6) -
      (Math.abs(b.y - anchor.bottom) + Math.abs(b.centerX - anchor.centerX) * 0.6)
    ));
  for (const b of cands) {
    const v = isSerial ? extractSerialCand(b.text) : extractCounterCand(b.text);
    if (v) return { value: v, box: b };
  }
  return null;
}

function matchByTemplates(boxes, templates, isSerial) {
  if (!boxes.length || !templates.length) return null;
  for (const tpl of templates) {
    const anchor = String(tpl.anchorLabel || '').trim().toLowerCase();
    if (anchor.length < 2) continue;
    const anchorBox = boxes.find((b) => b.text.toLowerCase().includes(anchor));
    if (!anchorBox) continue;

    const idx = anchorBox.text.toLowerCase().indexOf(anchor);
    const tail = anchorBox.text.slice(idx + anchor.length);
    const inlineVal = isSerial ? extractSerialCand(tail) : extractCounterCand(tail);
    if (inlineVal) {
      return { value: inlineVal, anchorLabel: tpl.anchorLabel, labelRel: 'INLINE', bbox: boxToRect(anchorBox), source: 'template_anchor' };
    }
    const rightCand = findRightNeighborValue(boxes, anchorBox, isSerial);
    if (rightCand && tpl.labelRel !== 'ABOVE') {
      return { value: rightCand.value, anchorLabel: tpl.anchorLabel, labelRel: 'LEFT', bbox: boxToRect(rightCand.box), source: 'template_anchor' };
    }
    const belowCand = findBelowNeighborValue(boxes, anchorBox, isSerial);
    if (belowCand) {
      return { value: belowCand.value, anchorLabel: tpl.anchorLabel, labelRel: 'ABOVE', bbox: boxToRect(belowCand.box), source: 'template_anchor' };
    }
    if (rightCand) {
      return { value: rightCand.value, anchorLabel: tpl.anchorLabel, labelRel: 'LEFT', bbox: boxToRect(rightCand.box), source: 'template_anchor' };
    }
  }

  for (const tpl of templates) {
    const box = tpl.bbox || {};
    if (!((box.w || 0) > 0.004 && (box.h || 0) > 0.004)) continue;
    if (tpl.matchKind !== 'exact_model' && tpl.matchKind !== 'similar_model') continue;
    const x1 = Math.max(0, box.x - 0.09);
    const y1 = Math.max(0, box.y - 0.06);
    const x2 = Math.min(1, box.x + box.w + 0.09);
    const y2 = Math.min(1, box.y + box.h + 0.06);
    const cx = box.x + box.w * 0.5;
    const cy = box.y + box.h * 0.5;
    const zone = boxes
      .filter((b) => b.centerX >= x1 && b.centerX <= x2 && b.centerY >= y1 && b.centerY <= y2)
      .sort((a, b) => (Math.abs(a.centerX - cx) + Math.abs(a.centerY - cy)) - (Math.abs(b.centerX - cx) + Math.abs(b.centerY - cy)));
    for (const zb of zone) {
      const cand = isSerial ? extractSerialCand(zb.text) : extractCounterCand(zb.text);
      if (cand) {
        return { value: cand, anchorLabel: tpl.anchorLabel || '', labelRel: tpl.labelRel || 'ZONE_ONLY', bbox: boxToRect(zb), source: 'template_zone' };
      }
    }
  }
  return null;
}

export function locateOcrValueInBoxes(rawBoxes, targetValue, isSerial = false, fallbackAnchor = '') {
  const boxes = (rawBoxes || []).map(normalizeBoxItem).filter((b) => b.text);
  if (boxes.length === 0) return null;
  const cleanTarget = isSerial
    ? normalizePrinterSerial(targetValue)
    : String(targetValue || '').replace(/\D+/g, '');
  if (!cleanTarget) return null;

  const normSn = (s) => String(s || '').toUpperCase().replace(/[ОO]/g, '0').replace(/[^A-Z0-9]/g, '');
  const matched = boxes.find((box) => {
    if (isSerial) {
      const nt = normSn(cleanTarget);
      return nt.length >= 6 && normSn(box.text).includes(nt);
    }
    return extractAllCounterNums(box.text).includes(cleanTarget);
  });
  if (!matched) return null;

  const nt = isSerial ? matched.text.toUpperCase().replace(/[ОO]/g, '0') : matched.text;
  const tg = isSerial ? cleanTarget.toUpperCase().replace(/[ОO]/g, '0') : cleanTarget;
  const inlineIdx = nt.indexOf(tg);
  if (inlineIdx > 1) {
    const pref = cleanAnchorLabel(matched.text.slice(0, inlineIdx));
    if (pref.length >= 2) {
      return { value: cleanTarget, anchorLabel: pref, labelRel: 'INLINE', bbox: boxToRect(matched), source: 'auto' };
    }
  }

  const leftNeighbor = boxes
    .filter((b) => b !== matched && isUsableLabelText(b.text))
    .filter((b) => {
      const sameBand = Math.abs(b.centerY - matched.centerY) <= Math.max(matched.h, b.h) * 0.9;
      const isLeft = b.right <= matched.x + 0.03 && (matched.x - b.right) <= 0.42;
      return sameBand && isLeft;
    })
    .sort((a, b) => (matched.x - a.right) - (matched.x - b.right))[0];
  if (leftNeighbor) {
    return { value: cleanTarget, anchorLabel: cleanAnchorLabel(leftNeighbor.text), labelRel: 'LEFT', bbox: boxToRect(matched), source: 'auto' };
  }

  const aboveNeighbor = boxes
    .filter((b) => b !== matched && isUsableLabelText(b.text))
    .filter((b) => {
      const gapY = matched.y - b.bottom;
      const isAbove = gapY >= -0.01 && gapY <= 0.085;
      const alignedX = Math.abs(b.centerX - matched.centerX) <= Math.max(Math.max(b.w, matched.w), 0.14);
      return isAbove && alignedX;
    })
    .sort((a, b) => (
      (Math.abs(matched.y - a.bottom) + Math.abs(matched.centerX - a.centerX) * 0.5) -
      (Math.abs(matched.y - b.bottom) + Math.abs(matched.centerX - b.centerX) * 0.5)
    ))[0];
  if (aboveNeighbor) {
    return { value: cleanTarget, anchorLabel: cleanAnchorLabel(aboveNeighbor.text), labelRel: 'ABOVE', bbox: boxToRect(matched), source: 'auto' };
  }

  const fb = cleanAnchorLabel(fallbackAnchor);
  return { value: cleanTarget, anchorLabel: fb, labelRel: fb ? 'INLINE' : 'ZONE_ONLY', bbox: boxToRect(matched), source: 'auto' };
}

export function extractEnhancedOcrFields({
  key = '',
  normalizedBoxes = [],
  clusteredLines = [],
  baseCounter = null,
  baseCounterBox = null,
  baseSerial = null,
  docType = 'AVR',
  templates = []
} = {}) {
  const boxes = (normalizedBoxes || []).map(normalizeBoxItem).filter((b) => b.text);
  const cleanDoc = String(docType || 'AVR').toUpperCase();
  const docTemplates = (templates || []).filter((t) => String(t.docType || '').toUpperCase() === cleanDoc);

  // 1. B/W Counter
  const tplBw = matchByTemplates(boxes, docTemplates.filter((t) => t.fieldType === 'COUNTER_BW'), false);
  const baseBwDigits = baseCounter?.value ? String(baseCounter.value).replace(/\D+/g, '') : '';
  const baseBwMatch = (baseBwDigits.length >= 1 && baseBwDigits.length <= 9)
    ? (locateOcrValueInBoxes(boxes, baseBwDigits, false, cleanAnchorLabel(baseCounter?.matchedLine || '')) || {
        value: baseBwDigits,
        anchorLabel: cleanAnchorLabel(baseCounter?.matchedLine || ''),
        labelRel: 'INLINE',
        bbox: baseCounterBox || null,
        source: 'auto'
      })
    : null;
  let stackedBw = null;
  if (!tplBw && !baseBwMatch) {
    for (const hdr of boxes) {
      if (!STACKED_BW_HEADER_RE.test(hdr.text)) continue;
      const below = findBelowNeighborValue(boxes, hdr, false);
      if (below) {
        stackedBw = { value: below.value, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: 'ABOVE', bbox: boxToRect(below.box), source: 'auto' };
        break;
      }
    }
  }
  const bwCounter = (baseCounter?.confidence === 'HIGH' && baseBwMatch)
    ? baseBwMatch
    : (tplBw || baseBwMatch || stackedBw);

  // 2. Color Counter
  const bwTotalNum = bwCounter ? Number(bwCounter.value) : null;
  let tplColor = matchByTemplates(boxes, docTemplates.filter((t) => t.fieldType === 'COUNTER_COLOR'), false);
  if (tplColor && bwTotalNum != null && Number(tplColor.value) > bwTotalNum) tplColor = null;
  const rawLineColor = extractColorCounterFromLines(clusteredLines, bwTotalNum);
  const lineColor = rawLineColor
    ? (locateOcrValueInBoxes(boxes, rawLineColor.value, false, rawLineColor.anchorLabel) || rawLineColor)
    : null;
  let stackedColor = null;
  if (!tplColor && !lineColor) {
    for (const hdr of boxes) {
      if (!STACKED_COLOR_HEADER_RE.test(hdr.text)) continue;
      const below = findBelowNeighborValue(boxes, hdr, false);
      if (below && (bwTotalNum == null || Number(below.value) <= bwTotalNum)) {
        stackedColor = { value: below.value, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: 'ABOVE', bbox: boxToRect(below.box), source: 'auto' };
        break;
      }
    }
  }
  const colorCounter = tplColor || lineColor || stackedColor;

  // 3. Serial Number
  const tplSerial = matchByTemplates(boxes, docTemplates.filter((t) => t.fieldType === 'SERIAL_NUMBER'), true);
  const rawSn = typeof baseSerial === 'string' ? baseSerial : (baseSerial?.serialNumber || '');
  const baseSnClean = rawSn.trim() ? normalizePrinterSerial(rawSn) : '';
  const baseSnMatch = baseSnClean
    ? (locateOcrValueInBoxes(boxes, baseSnClean, true) || { value: baseSnClean, anchorLabel: '', labelRel: 'INLINE', bbox: null, source: 'auto' })
    : null;
  let stackedSerial = null;
  if (!tplSerial && !baseSnMatch) {
    for (const hdr of boxes) {
      if (!STACKED_SERIAL_HEADER_RE.test(hdr.text)) continue;
      const right = findRightNeighborValue(boxes, hdr, true);
      if (right) {
        stackedSerial = { value: right.value, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: 'LEFT', bbox: boxToRect(right.box), source: 'auto' };
        break;
      }
      const below = findBelowNeighborValue(boxes, hdr, true);
      if (below) {
        stackedSerial = { value: below.value, anchorLabel: cleanAnchorLabel(hdr.text), labelRel: 'ABOVE', bbox: boxToRect(below.box), source: 'auto' };
        break;
      }
    }
  }
  const serialNumber = tplSerial || baseSnMatch || stackedSerial;

  return {
    key,
    docType: cleanDoc,
    bwCounter,
    colorCounter,
    serialNumber,
    normalizedBoxes: boxes
  };
}

export function resolvePriorityOcrFields(snapshots) {
  const ordered = [...(snapshots || [])].sort((a, b) => docPriorityOf(a.docType) - docPriorityOf(b.docType));
  let bwCounter = null;
  let colorCounter = null;
  let serialNumber = null;
  for (const s of ordered) {
    if (!bwCounter && s?.bwCounter?.value) {
      bwCounter = { docType: s.docType, match: s.bwCounter };
    }
    if (!colorCounter && s?.colorCounter?.value) {
      colorCounter = { docType: s.docType, match: s.colorCounter };
    }
    if (!serialNumber && s?.serialNumber?.value) {
      serialNumber = { docType: s.docType, match: s.serialNumber };
    }
  }
  return { bwCounter, colorCounter, serialNumber };
}

export function buildOcrLearningItemsOnSave({
  snapshots = [],
  finalBwCounter = '',
  finalColorCounter = '',
  finalSerial = '',
  manualCropRect = null,
  manualCropDocType = null
} = {}) {
  const ordered = [...(snapshots || [])].sort((a, b) => docPriorityOf(a.docType) - docPriorityOf(b.docType));
  const items = [];

  const processField = (fieldType, rawVal, isSerial) => {
    const clean = isSerial
      ? (String(rawVal || '').trim().length >= 6 ? normalizePrinterSerial(rawVal) : '')
      : String(rawVal || '').replace(/\D+/g, '');
    if (!clean || (!isSerial && (clean.length < 1 || clean.length > 9))) return;

    for (const snap of ordered) {
      const existing = fieldType === 'COUNTER_BW'
        ? snap.bwCounter
        : (fieldType === 'COUNTER_COLOR' ? snap.colorCounter : snap.serialNumber);
      const matchesExisting = existing?.value && (
        isSerial
          ? normalizePrinterSerial(existing.value).toLowerCase() === clean.toLowerCase()
          : String(existing.value).replace(/\D+/g, '') === clean
      );
      if (matchesExisting) {
        items.push({
          docType: snap.docType,
          fieldType,
          value: clean,
          source: 'auto',
          anchorLabel: existing.anchorLabel || '',
          labelRel: existing.labelRel || 'INLINE',
          bbox: existing.bbox || null
        });
        return;
      }
      const located = locateOcrValueInBoxes(snap.normalizedBoxes || [], clean, isSerial);
      if (located) {
        items.push({
          docType: snap.docType,
          fieldType,
          value: clean,
          source: 'manual_matched',
          anchorLabel: located.anchorLabel || '',
          labelRel: located.labelRel || 'INLINE',
          bbox: located.bbox || null
        });
        return;
      }
    }

    if (fieldType === 'COUNTER_BW' && manualCropRect && manualCropDocType) {
      items.push({
        docType: String(manualCropDocType).toUpperCase(),
        fieldType: 'COUNTER_BW',
        value: clean,
        source: 'crop',
        anchorLabel: '',
        labelRel: 'ZONE_ONLY',
        bbox: manualCropRect
      });
    }
  };

  processField('COUNTER_BW', finalBwCounter, false);
  processField('COUNTER_COLOR', finalColorCounter, false);
  processField('SERIAL_NUMBER', finalSerial, true);
  return items;
}
