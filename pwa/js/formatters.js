import {
  ALLOWED_LIST_STATUS_NAMES,
  DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES,
  FIXED_BASE_URL,
  LOCK_DURATION_MS,
  PHOTO_DOC_TYPES,
  REPAIRED_STATUS_KEYWORD,
  REPAIRED_STATUS_NAME,
  SPV_STATUS_NAME
} from './constants.js';

export function encodeBasicAuth(login, password) {
  const raw = `${login}:${password}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
  return `Basic ${base64}`;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatLocalDateTime(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function parseApiDate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim();
  if (!clean) return null;
  const aspMatch = clean.match(/^\/Date\((-?\d+)([+-]\d{4})?\)\/$/);
  if (aspMatch) {
    const ms = Number(aspMatch[1]);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }
  const isoLocalMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoLocalMatch) {
    const [, y, mo, da, hh, mm, ss] = isoLocalMatch;
    if (hh !== undefined && mm !== undefined) {
      return new Date(Number(y), Number(mo) - 1, Number(da), Number(hh), Number(mm), Number(ss || 0), 0);
    }
    return new Date(Number(y), Number(mo) - 1, Number(da), 0, 0, 0, 0);
  }
  const d = new Date(clean);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatApiDateTime(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (!clean) return '';
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const [, y, mo, da, hh, mm] = m;
    if (hh !== undefined && mm !== undefined) {
      return `${da}.${mo}.${y} ${hh}:${mm}`;
    }
    return `${da}.${mo}.${y}`;
  }
  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    return formatLocalDateTime(parsed);
  }
  return clean;
}

export function formatCompactStampFromEpoch(epochMs = Date.now()) {
  const d = new Date(epochMs);
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

export function compactTextFromDisplayDate(displayText) {
  return String(displayText || '')
    .trim()
    .replace(/\./g, '')
    .replace(/:/g, '')
    .replace(/\s+/g, '_');
}

export function isOverdueDate(deadlineRaw, now = new Date()) {
  if (!deadlineRaw || typeof deadlineRaw !== 'string') return false;
  const clean = deadlineRaw.trim();
  if (!clean) return false;
  const parsed = parseApiDate(clean);
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    parsed.setHours(23, 59, 59, 999);
  }
  return parsed.getTime() < now.getTime();
}

export function groupThousands(digits) {
  const clean = String(digits || '').replace(/\D+/g, '');
  if (!clean) return '';
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function stripHtmlToText(html) {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeStatusName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isAllowedListStatusName(name) {
  return ALLOWED_LIST_STATUS_NAMES.includes(normalizeStatusName(name));
}

export const SAFE_INTERMEDIATE_HOP_STATUS_NAMES = Object.freeze([
  'в работе',
  'направлен си',
  'доведена до сп'
]);

const FORBIDDEN_HOP_STATUS_SUBSTRINGS = Object.freeze([
  'отклонен',
  'закрыт',
  'ожидан',
  'подмен',
  'эскал',
  'отмен',
  'доработк',
  'сервис печати',
  'спв'
]);

export function isDirectRepairedEligibleStatus(name) {
  return DIRECT_REPAIRED_ELIGIBLE_STATUS_NAMES.includes(normalizeStatusName(name));
}

export function isSafeIntermediateHopStatus(name) {
  const key = normalizeStatusName(name);
  if (!key) return false;
  if (FORBIDDEN_HOP_STATUS_SUBSTRINGS.some((sub) => key.includes(sub))) return false;
  return SAFE_INTERMEDIATE_HOP_STATUS_NAMES.includes(key);
}

export function prioritizeStatusTransitions(transitions) {
  if (!Array.isArray(transitions)) return [];
  const weight = (name) => {
    const k = normalizeStatusName(name);
    if (k === 'в работе') return 0;
    if (k === 'направлен си') return 1;
    return 2;
  };
  return [...transitions].sort((a, b) => weight(a?.Name ?? a?.name) - weight(b?.Name ?? b?.name));
}

export function statusPillVariant(statusName, isOverdue = false) {
  const low = normalizeStatusName(statusName);
  if (low.includes(REPAIRED_STATUS_KEYWORD)) return 'emerald';
  if (isOverdue) return 'red';
  if (low.includes('ожид') || low.includes('пауз') || low.includes('соглас')) return 'amber';
  return 'sky';
}

export function priorityDotClass(priorityName) {
  const low = String(priorityName || '').toLowerCase();
  if (low.includes('высок') || low.includes('крит') || low.includes('сроч')) return 'high';
  if (low.includes('сред') || low.includes('норм')) return 'mid';
  return '';
}

export function extractExpectedSerialFromTicket(title = '', description = '') {
  const combined = `${title || ''}\n${description || ''}`;
  const m = combined.match(/(?:s\s*\/\s*n|sn|серийный\s*(?:номер|№)?|сер\.\s*№?)\s*[:#=-]?\s*([A-Za-z0-9][A-Za-z0-9-]{5,23})/i);
  if (!m) return '';
  return String(m[1]).trim().toUpperCase().replace(/[OО]/g, '0');
}

export function compareSerialWithTicket(serialNumber, title = '', description = '') {
  const cleanSerial = String(serialNumber || '').trim().toUpperCase().replace(/[OО]/g, '0');
  if (!cleanSerial) return { matchesTicket: null, expectedSerial: '', matchNote: '' };
  const normalizedTicket = `${title || ''}\n${description || ''}`.toUpperCase().replace(/[OО]/g, '0');
  if (normalizedTicket.includes(cleanSerial)) {
    return {
      matchesTicket: true,
      expectedSerial: cleanSerial,
      matchNote: 'Серийный номер совпадает с заявкой'
    };
  }
  const expected = extractExpectedSerialFromTicket(title, description);
  if (expected && expected !== cleanSerial) {
    return {
      matchesTicket: false,
      expectedSerial: expected,
      matchNote: `Внимание: в заявке указан другой S/N (${expected})`
    };
  }
  return {
    matchesTicket: null,
    expectedSerial: expected,
    matchNote: ''
  };
}

export function findBestRepairedTarget(statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) return null;
  const exact = statuses.find(
    (s) => String(s?.Name ?? s?.name ?? '').trim().toLowerCase() === REPAIRED_STATUS_NAME.toLowerCase()
  );
  if (exact) return exact;
  return statuses.find(
    (s) => String(s?.Name ?? s?.name ?? '').toLowerCase().includes(REPAIRED_STATUS_KEYWORD)
  ) || null;
}

export function isSpvStatusName(name) {
  const norm = String(name || '').trim().toLowerCase();
  if (!norm) return false;
  if (norm === SPV_STATUS_NAME.toLowerCase()) return true;
  if (norm.includes('сервис печати восстановлен')) return true;
  if (norm.includes('сервис печати') && norm.includes('восстанов')) return true;
  return norm === 'спв';
}

export function findBestSpvTarget(statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) return null;
  const exact = statuses.find(
    (s) => String(s?.Name ?? s?.name ?? '').trim().toLowerCase() === SPV_STATUS_NAME.toLowerCase()
  );
  if (exact) return exact;
  return statuses.find((s) => isSpvStatusName(s?.Name ?? s?.name)) || null;
}

export function enrichToStatuses(toStatuses, statusById) {
  if (!Array.isArray(toStatuses)) return [];
  return toStatuses.map((s) => {
    const existingName = String(s?.Name ?? s?.name ?? '').trim();
    if (existingName) return { ...s, Name: existingName };
    const cat = statusById?.get ? statusById.get(s?.Id) : null;
    const catName = String(cat?.Name ?? cat?.name ?? '').trim();
    return { ...s, Name: catName };
  });
}

export function parseTaskStatusesFlexible(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];
  for (const key of ['TaskStatuses', 'Statuses', 'Items', 'Data']) {
    const found = Object.entries(raw).find(([k, v]) => k.toLowerCase() === key.toLowerCase() && Array.isArray(v));
    if (found) return found[1];
  }
  return [];
}

export function mergeStatusMaps(existingMap, incomingList) {
  const nextMap = new Map(existingMap instanceof Map ? existingMap : []);
  if (!Array.isArray(incomingList)) return nextMap;
  for (const item of incomingList) {
    if (!item || item.Id == null) continue;
    const id = Number(item.Id);
    if (!Number.isFinite(id)) continue;
    const prev = nextMap.get(id);
    const incomingName = String(item.Name ?? item.name ?? '').trim();
    if (!prev) {
      nextMap.set(id, { ...item, Id: id, Name: incomingName });
    } else {
      nextMap.set(id, {
        ...prev,
        ...item,
        Id: id,
        Name: incomingName || prev.Name || '',
        IsCommentRequired: Boolean(prev.IsCommentRequired || item.IsCommentRequired),
        IsFinal: Boolean(prev.IsFinal || item.IsFinal),
        IsFixed: Boolean(prev.IsFixed || item.IsFixed)
      });
    }
  }
  return nextMap;
}

export function isVpnBlockedHttpStatus(status, contentType = '') {
  if (status === 451 || status === 502 || status === 503 || status === 504) return true;
  if (status >= 520 && status <= 526) return true;
  if (status === 403 && String(contentType || '').toLowerCase().includes('text/html')) return true;
  return false;
}

export const PhotoDocumentTypeLock = {
  LOCK_DURATION_MS,
  canChangeType(createdAtEpochMs, nowEpochMs = Date.now()) {
    if (!createdAtEpochMs || createdAtEpochMs <= 0) return true;
    return Math.max(0, nowEpochMs - createdAtEpochMs) < LOCK_DURATION_MS;
  },
  remainingSeconds(createdAtEpochMs, nowEpochMs = Date.now()) {
    if (!createdAtEpochMs || createdAtEpochMs <= 0) return Math.floor(LOCK_DURATION_MS / 1000);
    const remainingMs = Math.max(0, LOCK_DURATION_MS - (nowEpochMs - createdAtEpochMs));
    return Math.floor((remainingMs + 999) / 1000);
  },
  formatRemainingMmSs(createdAtEpochMs, nowEpochMs = Date.now()) {
    const totalSec = this.remainingSeconds(createdAtEpochMs, nowEpochMs);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${pad2(sec)}`;
  },
  detectTypeFromFileName(fileName) {
    const lower = String(fileName || '').toLowerCase();
    if (lower.startsWith('avr_') || lower.includes('_avr_') || lower.includes('авр') || lower.includes('акт')) {
      return 'AVR';
    }
    if (lower.startsWith('testlist_') || lower.startsWith('test_list_') || lower.includes('testlist') || lower.includes('тест')) {
      return 'TEST_LIST';
    }
    if (lower.startsWith('configlist_') || lower.startsWith('config_list_') || lower.includes('configlist') || lower.includes('конфиг')) {
      return 'CONFIG_LIST';
    }
    return null;
  },
  renamePrefix(nameWithoutExt, newTypeKey) {
    const meta = PHOTO_DOC_TYPES[newTypeKey] || PHOTO_DOC_TYPES.AVR;
    let stripped = String(nameWithoutExt || '')
      .replace(/^(AVR_|TestList_|ConfigList_|photo_)/, '')
      .trim();
    if (!stripped) stripped = 'doc';
    return `${meta.filePrefix}_${stripped}`;
  }
};

export function isPartRowBlank(row) {
  return !String(row?.partNumber || '').trim() &&
    !String(row?.ut || '').trim() &&
    !String(row?.quantity || '').trim();
}

export function isPartRowQuantityPositive(row) {
  const q = Number.parseInt(String(row?.quantity || '').trim(), 10);
  return Number.isFinite(q) && q > 0;
}

export function isPartRowComplete(row) {
  return Boolean(
    String(row?.partNumber || '').trim() &&
    String(row?.ut || '').trim() &&
    isPartRowQuantityPositive(row)
  );
}

export function isPartRowIncomplete(row) {
  return !isPartRowBlank(row) && !isPartRowComplete(row);
}

export function hasIncompletePartRows(rows) {
  return Array.isArray(rows) && rows.some((r) => isPartRowIncomplete(r));
}

export const TaskSaveValidator = {
  isCartridgeCategory(categories = '', serviceName = '', typeName = '') {
    const combined = `${categories || ''} ${serviceName || ''} ${typeName || ''}`.toLowerCase();
    return combined.includes('картридж');
  },
  normalizeCounterDigits(raw) {
    return String(raw || '').replace(/\D+/g, '').slice(0, 9);
  },
  isValidCounter(raw) {
    const clean = String(raw || '').trim();
    return clean.length >= 1 && clean.length <= 9 && /^\d+$/.test(clean);
  },
  evaluate({
    pendingPhotos = [],
    existingAttachments = [],
    counterValue = '',
    hasChanges = false,
    skipTestListAndCounter = false,
    requireRepaired = false,
    isRepairedSelected = false,
    hasIncompletePartRows = false
  }) {
    const hasPendingAvr = pendingPhotos.some((p) => p.documentType === 'AVR');
    const hasServerAvr = existingAttachments.some((a) => PhotoDocumentTypeLock.detectTypeFromFileName(a.name) === 'AVR');
    const hasPendingTest = pendingPhotos.some((p) => p.documentType === 'TEST_LIST');
    const hasServerTest = existingAttachments.some((a) => PhotoDocumentTypeLock.detectTypeFromFileName(a.name) === 'TEST_LIST');
    const hasAvr = hasPendingAvr || hasServerAvr;
    const hasTestList = hasPendingTest || hasServerTest;
    const hasValidCounter = this.isValidCounter(counterValue);
    const skip = Boolean(skipTestListAndCounter);
    const reqRep = Boolean(requireRepaired);
    const repSel = Boolean(isRepairedSelected);
    const incompParts = Boolean(hasIncompletePartRows);
    return {
      hasAvr,
      hasTestList,
      hasValidCounter,
      hasChanges,
      skipTestListAndCounter: skip,
      requireRepaired: reqRep,
      isRepairedSelected: repSel,
      hasIncompletePartRows: incompParts,
      isReadyToSave: Boolean(
        hasChanges &&
        hasAvr &&
        (skip || (hasTestList && hasValidCounter)) &&
        (!reqRep || repSel) &&
        !incompParts
      ),
      missingItems() {
        const miss = [];
        if (reqRep && !repSel) miss.push('Починил');
        if (!hasAvr) miss.push('АВР');
        if (!skip) {
          if (!hasTestList) miss.push('Тест-лист');
          if (!hasValidCounter) miss.push('Счётчик копий');
        }
        if (incompParts) miss.push('Товары (Парт-номер, УТ, Количество)');
        return miss;
      }
    };
  }
};

export function parsePaginator(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw[0] || null;
  if (typeof raw === 'object') return raw;
  return null;
}

export function extractFileTokensFromRaw(rawBody) {
  const trimmed = String(rawBody || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = JSON.parse(trimmed);
    const extractElement = (el) => {
      if (el == null) return '';
      if (typeof el === 'string' || typeof el === 'number') return String(el).trim();
      if (Array.isArray(el)) {
        return el.map((x) => (x == null ? '' : String(x).trim())).filter(Boolean).join(',');
      }
      if (typeof el === 'object') {
        const entry = el.FileTokens ?? el.fileTokens ?? Object.entries(el).find(([k]) => k.toLowerCase() === 'filetokens')?.[1];
        if (entry != null) return extractElement(entry);
      }
      return '';
    };
    const fromJson = extractElement(parsed);
    if (fromJson) return fromJson;
  } catch {
    // Fallback to XML
  }
  const xmlMatch = trimmed.match(/<FileTokens>([\s\S]*?)<\/FileTokens>/i);
  if (xmlMatch) return xmlMatch[1].trim();
  return '';
}

function isValidTicketAddressCandidate(raw) {
  const s = String(raw || '').trim();
  if (s.length < 6) return false;
  const lower = s.toLowerCase();
  if (lower === 'null' || lower === 'none' || lower === 'не указан' || lower === '-') return false;
  if (/^https?:\/\//i.test(lower)) return false;
  return /[a-zа-яё]/i.test(s);
}

export function extractRawTaskAddress(taskObj) {
  if (!taskObj || typeof taskObj !== 'object') return '';
  const directKeys = ['address', 'objectaddress', 'clientaddress', 'siteaddress', 'workplaceaddress', 'deliveryaddress', 'location', 'адрес'];
  for (const [k, v] of Object.entries(taskObj)) {
    if (directKeys.includes(k.toLowerCase()) && (typeof v === 'string' || typeof v === 'number')) {
      const s = String(v).trim();
      if (isValidTicketAddressCandidate(s)) return s;
    }
  }
  const arrayKeys = ['fieldvalues', 'customfields', 'attributes', 'fields'];
  for (const [k, arr] of Object.entries(taskObj)) {
    if (arrayKeys.includes(k.toLowerCase()) && Array.isArray(arr)) {
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const nameVal = String(item.Name ?? item.name ?? item.Title ?? item.title ?? item.FieldName ?? '').toLowerCase();
        if (nameVal.includes('адрес') || nameVal.includes('address')) {
          const val = String(item.Value ?? item.value ?? item.DisplayValue ?? item.Text ?? '').trim();
          if (isValidTicketAddressCandidate(val)) return val;
        }
      }
    }
  }
  return '';
}

export function extractTicketAddress(rawTaskAddress, description, title) {
  if (isValidTicketAddressCandidate(rawTaskAddress)) {
    return String(rawTaskAddress).trim();
  }
  const desc = String(description || '');
  const lines = desc.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const labelMatch = line.match(/^(?:адрес(?:\s+объекта|\s+доставки|\s+точки)?|местоположение|объект)\s*[:\-]\s*(.+)$/i);
    if (labelMatch && isValidTicketAddressCandidate(labelMatch[1])) {
      return labelMatch[1].trim();
    }
  }
  for (const line of lines) {
    if (/(?:г\.|город|ул\.|улица|пр-т|проспект|пер\.|переулок|ш\.|шоссе|д\.|дом|корп\.|стр\.)/i.test(line) && isValidTicketAddressCandidate(line)) {
      return line;
    }
  }
  if (isValidTicketAddressCandidate(title)) {
    const m = String(title).match(/(?:адрес\s*[:\-]\s*)?((?:г\.|ул\.|пр-т|пер\.|ш\.)[^,;]+)/i);
    if (m && isValidTicketAddressCandidate(m[1])) return m[1].trim();
  }
  return '';
}

export function parseAttachments(task, baseUrl = FIXED_BASE_URL) {
  if (!task || typeof task !== 'object') return [];
  const fileIdsRaw = String(task.FileIds || '').trim();
  if (!fileIdsRaw) return [];
  const ids = (fileIdsRaw.includes('||') ? fileIdsRaw.split('||') : fileIdsRaw.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  const rawNames = String(task.FileNames || task.Files || '').trim();
  const names = rawNames
    ? (rawNames.includes('||') ? rawNames.split('||') : rawNames.split(',')).map((s) => s.trim())
    : [];
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return ids.map((id, idx) => {
    const name = names[idx] || `Файл #${id}`;
    const isImage = /\.(jpe?g|png|webp|gif|bmp)$/i.test(name);
    return {
      id,
      name,
      isImage,
      url: `${cleanBase}/api/taskfile/${encodeURIComponent(id)}`
    };
  });
}

function parseLifetimeFileNames(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(/\|\||,|;/)
    .map((s) => s.trim().replace(/^\d+\|/, '').trim())
    .filter(Boolean);
}

export function parseLifetimeEvent(obj, statusesById = new Map()) {
  if (!obj || typeof obj !== 'object') return null;
  const lookup = (names) => {
    for (const target of names) {
      for (const [k, v] of Object.entries(obj)) {
        if (k.toLowerCase() === target.toLowerCase() && v != null && v !== '') {
          return v;
        }
      }
    }
    return null;
  };
  const dateRaw = lookup(['Date', 'Changed', 'Created']);
  const editorName = String(lookup(['Editor', 'EditorName', 'UserName']) || 'Система');
  const statusIdRaw = lookup(['StatusId']);
  const statusId = statusIdRaw != null ? Number(statusIdRaw) : null;
  const statusNameExplicit = lookup(['StatusName', 'Status']);
  const statusObj = statusId != null ? statusesById.get(statusId) : null;
  const statusName = String(statusNameExplicit || statusObj?.Name || statusObj?.name || '').trim();
  const commentRaw = lookup(['Comments', 'Comment']);
  const comment = stripHtmlToText(commentRaw ? String(commentRaw) : '');
  const isPublicVal = lookup(['IsPublic']);
  const isPublic = typeof isPublicVal === 'boolean' ? isPublicVal : null;
  const addedFiles = parseLifetimeFileNames(String(lookup(['AddedFiles', 'Files']) || ''));
  const removedFiles = parseLifetimeFileNames(String(lookup(['RemovedFiles']) || ''));
  const changes = [];
  const executors = lookup(['Executors']);
  if (executors) changes.push(`Исполнители: ${executors}`);
  const deadlineRaw = lookup(['Deadline']);
  if (deadlineRaw) changes.push(`Срок: ${formatApiDateTime(String(deadlineRaw))}`);

  return {
    dateText: formatApiDateTime(dateRaw ? String(dateRaw) : ''),
    editorName,
    statusId: Number.isFinite(statusId) ? statusId : null,
    statusName,
    comment,
    isPublic,
    addedFiles,
    removedFiles,
    changes
  };
}

export function formatGeoSummaryForComment(geo) {
  if (!geo) return '';
  const lines = [];
  const addressPart = String(geo.fullAddress || '').trim();
  if (addressPart) {
    const cleanEntrance = String(geo.entrance || '').trim();
    const fullWithEntrance = cleanEntrance && !addressPart.toLowerCase().includes('подъезд')
      ? `${addressPart}, подъезд ${cleanEntrance}`
      : addressPart;
    lines.push(`Геолокация: ${fullWithEntrance}`);
  } else {
    lines.push('Геолокация: адрес уточняется (офлайн)');
  }
  const cleanPlace = String(geo.placeName || '').trim();
  if (cleanPlace && !addressPart.toLowerCase().includes(cleanPlace.toLowerCase())) {
    lines.push(`Объект: ${cleanPlace}`);
  }
  const accMeters = Number(geo.accuracyMeters || 0);
  let quality = 'не указана';
  if (accMeters > 0) {
    const qLabel = accMeters <= 30 ? 'высокая' : (accMeters <= 80 ? 'средняя' : 'приблизительная');
    quality = `~${Math.round(accMeters)} м (${qLabel})`;
  }
  const coords = (Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude))
    ? `${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)}`
    : '0.000000, 0.000000';
  lines.push(`Координаты: ${coords} (точность ${quality}, источник: ${geo.sourceLabel || 'Браузер'}, время: ${geo.capturedAtText || formatLocalDateTime()})`);
  if (geo.warningNote && String(geo.warningNote).trim()) {
    lines.push(`Примечание по навигации: ${String(geo.warningNote).trim()}`);
  }
  return lines.join('\n');
}

export function buildSubmissionComment({
  userComment = '',
  counterValue = '',
  colorCounterValue = '',
  serialNumber = '',
  serialMatchNote = '',
  photoCounts = { AVR: 0, TEST_LIST: 0, CONFIG_LIST: 0 },
  geo = null,
  noAccess = false,
  deferredRecordedAtText = null
}) {
  const sections = [];
  const trimmedComment = String(userComment || '').trim();
  if (trimmedComment) {
    sections.push(trimmedComment);
  }

  if (noAccess && !trimmedComment.toLowerCase().includes('нет доступа')) {
    sections.push('Примечание: Нет доступа к оборудованию (тест-лист и счётчик не приложены)');
  }

  const cleanCounter = TaskSaveValidator.normalizeCounterDigits(counterValue);
  const cleanColorCounter = TaskSaveValidator.normalizeCounterDigits(colorCounterValue);
  if (cleanCounter && cleanColorCounter) {
    if (!trimmedComment.includes('Счётчик копий (чёрно-белый):')) {
      sections.push(`Счётчик копий (чёрно-белый): ${groupThousands(cleanCounter)}`);
    }
    if (!trimmedComment.includes('Счётчик копий (цветной):')) {
      sections.push(`Счётчик копий (цветной): ${groupThousands(cleanColorCounter)}`);
    }
  } else if (cleanCounter) {
    if (!trimmedComment.includes('Счётчик копий (АВР):')) {
      sections.push(`Счётчик копий (АВР): ${groupThousands(cleanCounter)}`);
    }
  } else if (cleanColorCounter) {
    if (!trimmedComment.includes('Счётчик копий (цветной):')) {
      sections.push(`Счётчик копий (цветной): ${groupThousands(cleanColorCounter)}`);
    }
  }

  const cleanSerial = String(serialNumber || '').trim();
  if (cleanSerial && !trimmedComment.includes('Серийный номер (АВР):')) {
    const noteSuffix = serialMatchNote ? ` (${serialMatchNote})` : '';
    sections.push(`Серийный номер (АВР): ${cleanSerial}${noteSuffix}`);
  }

  const docParts = [];
  if ((photoCounts.AVR || 0) > 0) docParts.push(`АВР (${photoCounts.AVR})`);
  if ((photoCounts.TEST_LIST || 0) > 0) docParts.push(`Тест-лист (${photoCounts.TEST_LIST})`);
  if ((photoCounts.CONFIG_LIST || 0) > 0) docParts.push(`Лист конфигурации (${photoCounts.CONFIG_LIST})`);
  if (docParts.length > 0 && !trimmedComment.includes('Документы:')) {
    sections.push(`Документы: ${docParts.join(', ')}`);
  }

  if (geo && !trimmedComment.includes('Геолокация:')) {
    const geoText = formatGeoSummaryForComment(geo);
    if (geoText) sections.push(geoText);
  }

  let body = sections.join('\n\n').trim();
  if (deferredRecordedAtText) {
    const suffix = `[Отложенная отправка: попытка от ${deferredRecordedAtText}]`;
    body = body ? `${body}\n\n${suffix}` : suffix;
  }
  return body || null;
}

export function buildDeferredPhotoName(docTypeKey, taskId, recordedAtText, index) {
  const meta = PHOTO_DOC_TYPES[docTypeKey] || PHOTO_DOC_TYPES.AVR;
  const stamp = compactTextFromDisplayDate(recordedAtText) || formatCompactStampFromEpoch();
  return `${meta.filePrefix}_task${taskId}_${stamp}_${index + 1}`;
}

export function buildOnlinePhotoName(docTypeKey, taskId, index) {
  const meta = PHOTO_DOC_TYPES[docTypeKey] || PHOTO_DOC_TYPES.AVR;
  return `${meta.filePrefix}_task${taskId}_${formatCompactStampFromEpoch()}_${index}`;
}

export function mergeActiveWithAppCompletedRepaired(activeTickets = [], appCompletedRepaired = []) {
  const byId = new Map();
  for (const t of appCompletedRepaired) {
    if (t && t.id != null) byId.set(t.id, t);
  }
  const result = [];
  const seen = new Set();
  for (const t of activeTickets) {
    seen.add(t.id);
    if (byId.has(t.id)) {
      result.push({ ...t, hasHadRepairedStatus: true, isLifetimeChecked: true });
    } else {
      result.push(t);
    }
  }
  for (const t of appCompletedRepaired) {
    if (!seen.has(t.id)) {
      result.push({ ...t, hasHadRepairedStatus: true, isLifetimeChecked: true });
    }
  }
  return result;
}

export function isRejectedStatusName(name = '') {
  const k = normalizeStatusName(name);
  return k.includes('отклон') || k.includes('отмен');
}

export function findDocumentRequiredStatusIds(statuses = []) {
  return statuses
    .filter((s) => normalizeStatusName(s?.Name).includes('документ'))
    .map((s) => s.Id);
}

export function findClosedStatusIds(statuses = []) {
  return statuses
    .filter((s) => {
      const k = normalizeStatusName(s?.Name);
      return (Boolean(s?.IsFinal) || k.includes('закрыт')) && !isRejectedStatusName(s?.Name);
    })
    .map((s) => s.Id);
}

export function findRejectedStatusIds(statuses = []) {
  return statuses
    .filter((s) => isRejectedStatusName(s?.Name))
    .map((s) => s.Id);
}

export const TICKET_TABS = [
  { key: 'IN_WORK', label: 'В работе', tone: 'blue', icon: 'build' },
  { key: 'COMPLETED', label: 'Выполнено', tone: 'emerald', icon: 'checkCircle' },
  { key: 'REQUIRES_DOCUMENT', label: 'Требуется документ', tone: 'amber', icon: 'docAlert' },
  { key: 'OBSERVER', label: 'В наблюдателях', tone: 'indigo', icon: 'visibility' },
  { key: 'CLOSED', label: 'Закрытые', tone: 'slate', icon: 'archive' },
  { key: 'REJECTED', label: 'Отклонена', tone: 'red', icon: 'cancel' }
];

export const VISIBLE_ENGINEER_TABS = TICKET_TABS.filter((t) => (
  t.key === 'IN_WORK' || t.key === 'COMPLETED' || t.key === 'REQUIRES_DOCUMENT'
));

export function visibleTabsForUser(isManager) {
  return isManager ? TICKET_TABS : VISIBLE_ENGINEER_TABS;
}

export function formatCountSpaced(value) {
  const num = Math.max(0, Math.trunc(Number(value) || 0));
  return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
}

export function matchesTicketSearch(ticket, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;
  if (!ticket) return false;
  return (
    String(ticket.id || '').includes(q) ||
    String(ticket.name || '').toLowerCase().includes(q) ||
    String(ticket.serviceName || '').toLowerCase().includes(q) ||
    String(ticket.categories || '').toLowerCase().includes(q) ||
    String(ticket.creatorName || '').toLowerCase().includes(q) ||
    String(ticket.statusName || '').toLowerCase().includes(q) ||
    String(ticket.descriptionPreview || '').toLowerCase().includes(q) ||
    String(ticket.executors || '').toLowerCase().includes(q)
  );
}

export function computeUnifiedTicketBucketsAndSearch({
  buckets = {},
  selectedTab = 'IN_WORK',
  searchQuery = '',
  searchScopedToTab = false,
  isManager = true
} = {}) {
  const q = String(searchQuery || '').trim().toLowerCase();
  const allowedTabs = isManager ? TICKET_TABS : VISIBLE_ENGINEER_TABS;
  const tabCounts = {};
  const matchedByTab = {};

  for (const tab of allowedTabs) {
    const list = Array.isArray(buckets[tab.key]) ? buckets[tab.key] : [];
    const matched = q ? list.filter((t) => matchesTicketSearch(t, q)) : list;
    matchedByTab[tab.key] = matched;
    tabCounts[tab.key] = q ? matched.length : list.length;
  }

  const effectiveSelected = allowedTabs.some((t) => t.key === selectedTab) ? selectedTab : allowedTabs[0].key;
  const activeList = matchedByTab[effectiveSelected] || [];
  if (!q) {
    return {
      tabCounts,
      matchedByTab,
      selectedTabMatchCount: activeList.length,
      totalSearchMatches: activeList.length,
      visibleTickets: activeList
    };
  }

  const seen = new Set();
  const allMatched = [];
  const pushUnique = (list) => {
    for (const item of list) {
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      allMatched.push(item);
    }
  };

  pushUnique(activeList);
  for (const tab of allowedTabs) {
    if (tab.key !== effectiveSelected) {
      pushUnique(matchedByTab[tab.key] || []);
    }
  }

  return {
    tabCounts,
    matchedByTab,
    selectedTabMatchCount: activeList.length,
    totalSearchMatches: allMatched.length,
    visibleTickets: searchScopedToTab ? activeList : allMatched
  };
}

export const DeadlineUrgencyDetector = {
  parseDeadlineMs(ticket) {
    const raw = String(ticket?.deadlineRaw || '').trim();
    if (raw) {
      const d = parseApiDate(raw);
      if (d) {
        if (!raw.includes(':') && !raw.includes('T') && !raw.startsWith('/Date(')) {
          d.setHours(23, 59, 0, 0);
        }
        return d.getTime();
      }
    }
    const text = String(ticket?.deadlineText || '').trim();
    if (!text || text.toLowerCase() === 'без срока') return null;
    const m = /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?$/.exec(text);
    if (m) {
      const hh = m[4] ? Number(m[4]) : 23;
      const mm = m[5] ? Number(m[5]) : 59;
      return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), hh, mm, 0, 0).getTime();
    }
    const d2 = parseApiDate(text);
    return d2 ? d2.getTime() : null;
  },

  deadlineAlertKey(ticket) {
    const stamp = String(ticket?.deadlineRaw || '').trim() || String(ticket?.deadlineText || '').trim();
    return `${ticket?.id}|${stamp}`;
  },

  findNewTickets(previousSeenIds = new Set(), currentTickets = []) {
    if (!previousSeenIds || previousSeenIds.size === 0) return [];
    return currentTickets.filter(
      (t) => t && !previousSeenIds.has(t.id) && !t.hasHadRepairedStatus && !t.isClosed && !t.isObserverTicket
    );
  },

  findUrgentDeadlines(tickets = [], nowMs = Date.now(), alreadyAlertedKeys = new Set(), thresholdMinutes = 60) {
    const urgent = [];
    for (const ticket of tickets) {
      if (!ticket || ticket.hasHadRepairedStatus || ticket.isClosed || ticket.isObserverTicket) continue;
      const dlMs = this.parseDeadlineMs(ticket);
      if (dlMs == null) continue;
      const minutesLeft = Math.floor((dlMs - nowMs) / 60000);
      if (minutesLeft >= 0 && minutesLeft <= thresholdMinutes) {
        const alertKey = this.deadlineAlertKey(ticket);
        if (!alreadyAlertedKeys.has(alertKey)) {
          urgent.push({ ticket, minutesLeft, alertKey });
        }
      }
    }
    return urgent;
  }
};

export function resolveTabForFilter(filter, currentTab, observerOpenCount = null, observerDoneCount = null) {
  if (filter === 'CLOSED') return 'HAD_REPAIRED';
  if (filter === 'REQUIRES_DOCUMENT') return 'WITHOUT_REPAIRED';
  if (filter === 'OBSERVER' && observerOpenCount != null && observerDoneCount != null) {
    if (currentTab === 'HAD_REPAIRED' && observerDoneCount === 0 && observerOpenCount > 0) return 'WITHOUT_REPAIRED';
    if (currentTab === 'WITHOUT_REPAIRED' && observerOpenCount === 0 && observerDoneCount > 0) return 'HAD_REPAIRED';
  }
  return currentTab;
}

export function isWithinLast30Days(rawDate, formattedDate = '', nowMs = Date.now()) {
  const raw = String(rawDate || '').trim();
  const fmt = String(formattedDate || '').trim();
  if (!raw && !fmt) return true;
  const d = parseApiDate(raw) || parseApiDate(fmt);
  if (!d) {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(fmt || raw);
    if (!m) return true;
    const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 12), Number(m[5] || 0));
    const ms = dt.getTime();
    return ms >= nowMs - 30 * 24 * 3600 * 1000 && ms <= nowMs + 24 * 3600 * 1000;
  }
  const ms = d.getTime();
  return ms >= nowMs - 30 * 24 * 3600 * 1000 && ms <= nowMs + 24 * 3600 * 1000;
}

export function thirtyDaysAgoIsoDate(nowMs = Date.now()) {
  const d = new Date(nowMs - 30 * 24 * 3600 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeCustomFieldName(raw) {
  return String(raw || '')
    .trim()
    .replace(/ё/g, 'е')
    .replace(/Ё/g, 'Е')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function parseTaskTypeFields(rawJson, preferredTypeId = null) {
  if (!rawJson || typeof rawJson !== 'object') return [];
  const taskTypesArr = Array.isArray(rawJson.TaskTypes) ? rawJson.TaskTypes : (Array.isArray(rawJson.taskTypes) ? rawJson.taskTypes : null);
  const taskTypeFromArr = taskTypesArr
    ? (preferredTypeId != null ? taskTypesArr.find((t) => Number(t?.Id) === Number(preferredTypeId)) : null) || taskTypesArr[0]
    : null;
  const taskType = rawJson.TaskType || rawJson.taskType || taskTypeFromArr || rawJson;
  const arr = taskType?.TaskTypeFields || taskType?.Fields || rawJson.TaskTypeFields || rawJson.Fields || rawJson.Data || [];
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((f) => f && (f.Id != null || f.FieldId != null || f.TaskTypeFieldId != null))
    .map((f) => {
      const combos = f.TaskTypeComboBoxes || f.ComboBoxes || f.Options || [];
      return {
        id: Number(f.Id ?? f.FieldId ?? f.TaskTypeFieldId),
        name: String(f.Name || f.Title || f.Caption || ''),
        fieldTypeId: Number(f.FieldTypeId || 1),
        isRequired: Boolean(f.IsRequired),
        defaultValue: String(f.DefaultValue || ''),
        rights: Number(f.Rights || 0),
        options: Array.isArray(combos)
          ? combos
              .filter((o) => o && o.Id != null && String(o.Name || o.Text || o.Title || '').trim())
              .map((o) => ({
                id: Number(o.Id),
                name: String(o.Name || o.Text || o.Title || '').trim(),
                parentId: o.ParentId != null ? Number(o.ParentId) : null,
                path: String(o.Path || '')
              }))
          : []
      };
    });
}

export function needsTaskTypeOptionsFetch(defs) {
  if (!Array.isArray(defs) || defs.length === 0) return true;
  return defs.some((d) => {
    const n = normalizeCustomFieldName(d?.name);
    return (!Array.isArray(d?.options) || d.options.length === 0) &&
      (Number(d?.fieldTypeId) === 5 || n.includes('инженер отс') || n.includes('юридическ'));
  });
}

export function mergeTaskTypeFields(primary, secondary) {
  const p = Array.isArray(primary) ? primary : [];
  const s = Array.isArray(secondary) ? secondary : [];
  if (p.length === 0) return s;
  if (s.length === 0) return p;
  const byId = new Map();
  for (const item of p) byId.set(item.id, item);
  for (const item of s) {
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      byId.set(item.id, {
        ...prev,
        name: prev.name || item.name,
        options: prev.options?.length ? prev.options : (item.options || []),
        defaultValue: prev.defaultValue || item.defaultValue
      });
    }
  }
  return Array.from(byId.values());
}

function stripCdata(raw) {
  const m = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(String(raw || ''));
  return m ? m[1] : String(raw || '');
}

function decodeXmlBasic(raw) {
  return stripCdata(raw)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

function extractValueTextFromAny(v) {
  if (v == null) return '';
  if (typeof v !== 'object') {
    const t = String(v).trim();
    return t && t.toLowerCase() !== 'null' ? t : '';
  }
  if (Array.isArray(v)) {
    return v.map(extractValueTextFromAny).filter(Boolean).join(', ');
  }
  for (const k of ['DisplayValue', 'Name', 'Text', 'Title', 'Caption', 'StringValue', 'Value']) {
    if (v[k] != null && typeof v[k] !== 'object') {
      const t = String(v[k]).trim();
      if (t && t.toLowerCase() !== 'null') return t;
    }
  }
  return v.Id != null ? String(v.Id) : '';
}

export function extractCustomFieldValues(rawJson) {
  const out = {};
  if (!rawJson || typeof rawJson !== 'object') return out;
  const taskObj = rawJson.Task || rawJson;
  const dataXml = String(taskObj?.Data || '');
  if (dataXml) {
    const tokenRx = /<field\b([^>]*)\/>|<field\b([^>]*)>([\s\S]*?)<\/field>/gi;
    const idRx = /\bid=["'](\d+)["']/i;
    const valRx = /\b(?:displayvalue|value|text|name)=["']([^"']+)["']/i;
    let m;
    while ((m = tokenRx.exec(dataXml)) !== null) {
      if (m[1] != null) {
        const idm = idRx.exec(m[1]);
        const vm = valRx.exec(m[1]);
        if (idm && vm) {
          const decoded = decodeXmlBasic(vm[1]);
          if (decoded) out[Number(idm[1])] = decoded;
        }
      } else if (m[2] != null) {
        const idm = idRx.exec(m[2]);
        if (idm) {
          const decoded = decodeXmlBasic(m[3] || '');
          if (decoded) out[Number(idm[1])] = decoded;
        }
      }
    }
    const directRx = /<Field(\d+)\b[^>/]*>([\s\S]*?)<\/Field\1>/gi;
    while ((m = directRx.exec(dataXml)) !== null) {
      const fid = Number(m[1]);
      if (out[fid]) continue;
      const decoded = decodeXmlBasic(m[2]);
      if (decoded) out[fid] = decoded;
    }
  }
  for (const [k, v] of Object.entries(taskObj || {})) {
    const m = /^Field(\d+)$/i.exec(k);
    if (!m || v == null) continue;
    const text = extractValueTextFromAny(v);
    if (text) out[Number(m[1])] = text;
  }
  for (const key of ['FieldValues', 'CustomFields', 'Attributes', 'Fields', 'TaskTypeFieldsData']) {
    const arr = taskObj?.[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const fid = Number(item.Id ?? item.FieldId ?? item.TaskTypeFieldId);
      if (!Number.isFinite(fid) || out[fid]) continue;
      const text = extractValueTextFromAny(item.Value ?? item.StringValue ?? item.DisplayValue ?? item.Text ?? item.Name);
      if (text) out[fid] = text;
    }
  }
  return out;
}

export function extractCustomFieldDisplayOverrides(rawJson) {
  const out = {};
  if (!rawJson || typeof rawJson !== 'object') return out;
  const taskObj = rawJson.Task || rawJson;
  for (const [k, v] of Object.entries(taskObj || {})) {
    const dispM = /^Field(\d+)(?:Name|Text|Display|DisplayValue|Title)$/i.exec(k);
    if (dispM && v != null) {
      const t = extractValueTextFromAny(v);
      if (t) out[Number(dispM[1])] = t;
      continue;
    }
    const baseM = /^Field(\d+)$/i.exec(k);
    if (!baseM || v == null || typeof v !== 'object') continue;
    const fid = Number(baseM[1]);
    const named = extractValueTextFromAny(v);
    if (named) out[fid] = named;
  }
  for (const key of ['FieldValues', 'CustomFields', 'Attributes', 'Fields', 'TaskTypeFieldsData']) {
    const arr = taskObj?.[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const fid = Number(item.Id ?? item.FieldId ?? item.TaskTypeFieldId);
      if (!Number.isFinite(fid) || out[fid]) continue;
      const disp = String(item.DisplayValue || item.Name || item.Text || item.Title || '').trim();
      if (disp) out[fid] = disp;
    }
  }
  return out;
}

function cleanDisplayHtml(raw) {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function resolveInfoDisplayText(fieldDef, fieldValues, displayOverrides) {
  if (!fieldDef) return '';
  const overrideVal = String(displayOverrides?.[fieldDef.id] || '').trim();
  if (overrideVal) return cleanDisplayHtml(overrideVal);

  const raw = String(fieldValues?.[fieldDef.id] || fieldDef.defaultValue || '').trim();
  if (!raw) return '';

  if (Array.isArray(fieldDef.options) && fieldDef.options.length > 0) {
    const tokens = raw.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
    if (tokens.length > 0 && tokens.every((t) => /^\d+$/.test(t))) {
      const names = tokens
        .map((t) => fieldDef.options.find((o) => Number(o.id) === Number(t))?.name)
        .filter(Boolean);
      if (names.length > 0) return names.join(', ');
    }
  }
  return cleanDisplayHtml(raw);
}

export function resolveCustomFieldsMeta({
  typeId = null,
  serviceId = null,
  typeName = '',
  fieldDefs = [],
  fieldValues = {},
  displayOverrides = {},
  fallbackCompanyName = '',
  fallbackAddress = '',
  fallbackDeviceModel = '',
  fallbackDeviceSerial = '',
  fallbackWhatToDo = '',
  fallbackContactName = '',
  fallbackContactPhone = ''
} = {}) {
  const defs = Array.isArray(fieldDefs) ? fieldDefs : [];
  const warehouseField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'инженер отс' || n.includes('инженер отс');
  }) || defs.find((f) => f.fieldTypeId === 5 && normalizeCustomFieldName(f.name).includes('склад')) || null;

  const partNumberField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n.includes('парт-номер') || n.includes('партномер') || n.includes('артикул');
  }) || null;

  const utField = defs.find((f) => {
    if (warehouseField && f.id === warehouseField.id) return false;
    const n = normalizeCustomFieldName(f.name);
    if (n.includes('статус')) return false;
    return n === 'ут' || n.startsWith('ут ') || n.endsWith(' ут') ||
      n.includes('код ут') || n.includes('номер ут') || n.includes('(ут)');
  }) || null;

  const quantityField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n.includes('количество') || n.includes('кол-во') || n.includes('кол.');
  }) || null;

  const combinedItemsField = defs.find((f) => normalizeCustomFieldName(f.name).includes('товары')) || null;

  const isCounterCandidate = (f) => {
    const n = normalizeCustomFieldName(f.name);
    if (n.includes('дата') || n.includes('время') || n.includes('фото') || n.includes('комментар')) return false;
    return n.includes('счётчик') || n.includes('счетчик') || n.includes('counter') ||
      n.includes('пробег') || n.includes('отпечат') || n.includes('копий');
  };
  const colorCounterField = defs.find((f) => {
    if (!isCounterCandidate(f)) return false;
    const n = normalizeCustomFieldName(f.name);
    return n.includes('цвет') || n.includes('color');
  }) || null;
  const bwCounterField = defs.find((f) => {
    if (!isCounterCandidate(f)) return false;
    if (colorCounterField && f.id === colorCounterField.id) return false;
    const n = normalizeCustomFieldName(f.name);
    return n.includes('ч/б') || n.includes('чб') || n.includes('черно') || n.includes('чёрно') || n.includes('моно');
  }) || defs.find((f) => isCounterCandidate(f) && (!colorCounterField || f.id !== colorCounterField.id)) || null;

  const clientField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'юридические лица' || n.includes('юридические лица') || n.includes('юридическое лицо') || n.includes('юр. лицо') || n.includes('юр лицо');
  }) || defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'клиент' || n === 'контрагент' || n === 'организация' || n === 'заказчик' || n.includes('наименование организации') || n.includes('название организации');
  }) || null;
  const addressField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'полный адрес' || n.includes('полный адрес');
  }) || defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'адрес' || n.includes('адрес объекта') || n.includes('адрес клиента') || n.includes('адрес установки') || n.includes('фактический адрес');
  }) || null;
  const modelField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'модель аппарата' || n.includes('модель аппарата');
  }) || defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n.includes('модель оборудования') || n.includes('модель устройства') || n === 'модель' || n === 'оборудование' || n === 'аппарат';
  }) || null;
  const serialField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'серийный номер (важно)' || n.includes('серийный номер (важно)');
  }) || defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'серийный номер' || n.includes('серийный номер') || n.includes('серийный №') || n === 's/n' || n === 'с/н' || n.includes('серийник');
  }) || null;
  const whatToDoField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n === 'итог исследования проблемы' || n.includes('итог исследования проблемы');
  }) || defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return n.includes('итог исследования') || n.includes('суть проблемы') || n === 'что сделать';
  }) || null;
  const contactNameField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return !n.includes('инженер') && !n.includes('исполнитель') &&
      (n === 'фио' || n.includes('фио контакт') || n.includes('фио заявит') || n.includes('фио клиент') || n === 'контактное лицо' || n.includes('контактное лицо'));
  }) || null;
  const contactPhoneField = defs.find((f) => {
    const n = normalizeCustomFieldName(f.name);
    return !n.includes('инженер') && !n.includes('исполнитель') &&
      (n === 'номер телефона' || n.includes('номер телефона') || n.includes('телефон контакт') || n.includes('контактный телефон') || n.includes('телефон заявит') || n === 'телефон');
  }) || null;

  const rawBw = bwCounterField ? String(fieldValues?.[bwCounterField.id] || '').replace(/\D/g, '') : '';
  const initialBwCounter = rawBw.length >= 1 && rawBw.length <= 9 ? rawBw : '';
  const rawColor = colorCounterField ? String(fieldValues?.[colorCounterField.id] || '').replace(/\D/g, '') : '';
  const initialColorCounter = rawColor.length >= 1 && rawColor.length <= 9 ? rawColor : '';

  return {
    typeId,
    serviceId,
    typeName: String(typeName || ''),
    partNumberField,
    utField,
    quantityField,
    combinedItemsField,
    warehouseField,
    bwCounterField,
    colorCounterField,
    initialFieldValues: fieldValues || {},
    initialBwCounter,
    initialColorCounter,
    clientName: resolveInfoDisplayText(clientField, fieldValues, displayOverrides) || String(fallbackCompanyName || '').trim(),
    fullAddress: resolveInfoDisplayText(addressField, fieldValues, displayOverrides) || String(fallbackAddress || '').trim(),
    deviceModel: resolveInfoDisplayText(modelField, fieldValues, displayOverrides) || String(fallbackDeviceModel || '').trim(),
    deviceSerial: resolveInfoDisplayText(serialField, fieldValues, displayOverrides) || String(fallbackDeviceSerial || '').trim(),
    whatToDo: resolveInfoDisplayText(whatToDoField, fieldValues, displayOverrides) || String(fallbackWhatToDo || '').trim(),
    contactName: resolveInfoDisplayText(contactNameField, fieldValues, displayOverrides) || String(fallbackContactName || '').trim(),
    contactPhone: resolveInfoDisplayText(contactPhoneField, fieldValues, displayOverrides) || String(fallbackContactPhone || '').trim()
  };
}

export function parsePartRowsFromFields(meta) {
  if (!meta) return [{ partNumber: '', ut: '', quantity: '' }];
  const vals = meta.initialFieldValues || {};
  const splitRaw = (raw) => {
    const t = String(raw || '').trim();
    if (!t) return [];
    const sep = t.includes('\n') ? '\n' : ';';
    return t.split(sep).map((s) => s.trim());
  };
  const pList = meta.partNumberField ? splitRaw(vals[meta.partNumberField.id]) : [];
  const uList = meta.utField ? splitRaw(vals[meta.utField.id]) : [];
  const qList = meta.quantityField ? splitRaw(vals[meta.quantityField.id]) : [];
  const count = Math.max(pList.length, uList.length, qList.length);
  if (count === 0) return [{ partNumber: '', ut: '', quantity: '' }];
  return Array.from({ length: count }, (_, idx) => ({
    partNumber: pList[idx] || '',
    ut: uList[idx] || '',
    quantity: qList[idx] || ''
  }));
}

const WAREHOUSE_NON_PERSON_WORDS = new Set([
  'склад', 'мед', 'банк', 'промсвязьбанк', 'согаз', 'русгидро',
  'оборудование', 'аренда', 'аренду', 'для', 'сдачи', 'офис',
  'центр', 'центральный', 'филиал', 'отдел', 'сервис', 'климат',
  'москва', 'самара', 'краснодар', 'хакасия', 'екатеринбург',
  'оренбург', 'сыктывкар', 'ростов', 'казань', 'новосибирск',
  'пермь', 'уфа', 'воронеж', 'волгоград', 'тюмень', 'омск',
  'челябинск', 'красноярск', 'иркутск', 'сочи', 'тула', 'рязань',
  'тверь', 'ярославль', 'киржач', 'нижний', 'новгород',
  'петербург', 'санкт', 'спб', 'мск', 'рф', 'россия',
  'регион', 'город', 'область', 'край', 'республика',
  'резерв', 'общий', 'основной', 'транзит', 'возврат',
  'брак', 'зип', 'картридж', 'картриджи', 'ремонт',
  'подмена', 'подменный', 'тест', 'тестовый', 'тестовая'
]);

export const WarehouseSelectorLogic = {
  extractEngineerNameParts(displayName) {
    const tokens = String(displayName || '')
      .replace(/ё/g, 'е')
      .replace(/Ё/g, 'Е')
      .replace(/[^А-Яа-яA-Za-z\s-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length < 2) return null;
    return [tokens[0].toLowerCase(), tokens[1].toLowerCase()];
  },

  matchesEngineerWarehouse(warehouseName, engineerDisplayName) {
    const parts = this.extractEngineerNameParts(engineerDisplayName);
    if (!parts) return false;
    const norm = String(warehouseName || '').replace(/ё/g, 'е').replace(/Ё/g, 'Е').toLowerCase();
    const tokens = new Set(norm.split(/[^а-яa-z0-9]+/).filter(Boolean));
    return tokens.has(parts[0]) && tokens.has(parts[1]);
  },

  hasPersonFullNamePrefix(warehouseName) {
    let prefix = String(warehouseName || '').trim();
    const parenIdx = prefix.indexOf('(');
    if (parenIdx >= 0) prefix = prefix.slice(0, parenIdx);
    const dashSep = prefix.indexOf(' - ');
    if (dashSep >= 0) prefix = prefix.slice(0, dashSep);
    const commaIdx = prefix.indexOf(',');
    if (commaIdx >= 0) prefix = prefix.slice(0, commaIdx);
    prefix = prefix.replace(/\s+УТ\d+.*$/i, '').trim();
    if (!prefix || prefix.includes('-')) return false;
    const tokens = prefix.split(/\s+/).filter(Boolean);
    if (tokens.length < 2 || tokens.length > 3) return false;
    for (const tok of tokens) {
      if (!/^[А-ЯЁ][а-яё]{1,}$/.test(tok)) return false;
      const normTok = tok.replace(/ё/g, 'е').replace(/Ё/g, 'Е').toLowerCase();
      if (WAREHOUSE_NON_PERSON_WORDS.has(normTok)) return false;
    }
    return true;
  },

  resolveSelection({
    warehouseField,
    currentRawValue = '',
    engineerDisplayName = '',
    otherWarehouse = false,
    previousSelection = null,
    manualOverride = false
  }) {
    const allOptions = Array.isArray(warehouseField?.options) ? warehouseField.options : [];
    if (allOptions.length === 0) {
      return {
        visibleOptions: [],
        selectedOption: null,
        autoSelected: false,
        usingGeneralFallback: false,
        shouldEnableOtherWarehouse: false
      };
    }

    const personalMatches = allOptions.filter((o) => this.matchesEngineerWarehouse(o.name, engineerDisplayName));
    const generalOptions = allOptions.filter((o) => !this.hasPersonFullNamePrefix(o.name));

    const effectiveRaw = String(currentRawValue || '').trim();
    const savedMatch = effectiveRaw
      ? allOptions.find((o) => String(o.id) === effectiveRaw || o.name.toLowerCase() === effectiveRaw.toLowerCase()) || null
      : null;

    const baseFiltered = personalMatches.length > 0
      ? personalMatches
      : (generalOptions.length > 0 ? generalOptions : allOptions);

    const needUnlock = Boolean(otherWarehouse || (savedMatch && !baseFiltered.some((o) => o.id === savedMatch.id)));
    const visibleOptions = needUnlock ? allOptions : baseFiltered;

    let selectedOption = null;
    let autoSelected = false;
    if (manualOverride && previousSelection) {
      selectedOption = allOptions.find((o) => o.id === previousSelection.id) || previousSelection;
    } else if (manualOverride) {
      selectedOption = null;
    } else if (savedMatch) {
      selectedOption = savedMatch;
    } else if (!needUnlock && personalMatches.length === 1) {
      selectedOption = personalMatches[0];
      autoSelected = true;
    }

    return {
      visibleOptions,
      selectedOption,
      autoSelected,
      usingGeneralFallback: personalMatches.length === 0 && !needUnlock,
      shouldEnableOtherWarehouse: needUnlock
    };
  }
};

export function formatDetailedApiError(status, rawBody, { stage = '', sentKeys = [] } = {}) {
  const genericBoilerplate = new Set([
    'произошла одна или несколько ошибок.',
    'произошла одна или несколько ошибок',
    'не удалось обновить заявку. причина: произошла одна или несколько ошибок.',
    'не удалось обновить заявку. причина: произошла одна или несколько ошибок',
    'an error has occurred.',
    'an error has occurred',
    'one or more errors occurred.'
  ]);
  const skippedSensitiveKeys = /(stack|trace|pass|auth|token|secret|cookie)/i;
  const specificMessages = [];
  const fallbackGeneric = [];
  const pushMsg = (raw) => {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    if (genericBoilerplate.has(clean.toLowerCase())) {
      if (!fallbackGeneric.includes(clean)) fallbackGeneric.push(clean);
      return;
    }
    if (!specificMessages.includes(clean)) specificMessages.push(clean);
  };

  const walkExceptionNode = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 5) return;
    if (node.Message) pushMsg(node.Message);
    if (node.MessageDetail) pushMsg(node.MessageDetail);
    if (node.ExceptionMessage) pushMsg(node.ExceptionMessage);
    if (node.error_description) pushMsg(node.error_description);
    if (node.detail) pushMsg(node.detail);
    if (node.title && node.title !== node.Message) pushMsg(node.title);
    const modelState = node.ModelState || node.modelState;
    if (modelState && typeof modelState === 'object') {
      for (const [k, v] of Object.entries(modelState)) {
        const list = Array.isArray(v) ? v : [v];
        for (const item of list) {
          if (item != null && String(item).trim()) {
            pushMsg(k ? `${k}: ${String(item).trim()}` : String(item).trim());
          }
        }
      }
    }
    const errorsNode = node.Errors || node.errors;
    if (Array.isArray(errorsNode)) {
      for (const item of errorsNode) {
        if (typeof item === 'string') pushMsg(item);
        else if (item && typeof item === 'object') walkExceptionNode(item, depth + 1);
      }
    } else if (errorsNode && typeof errorsNode === 'object') {
      for (const [k, v] of Object.entries(errorsNode)) {
        if (v != null && String(v).trim()) pushMsg(`${k}: ${String(v).trim()}`);
      }
    }
    const valErrors = node.ValidationErrors || node.validationErrors;
    if (Array.isArray(valErrors)) {
      for (const item of valErrors) {
        if (typeof item === 'string') pushMsg(item);
        else if (item && typeof item === 'object') walkExceptionNode(item, depth + 1);
      }
    } else if (valErrors && typeof valErrors === 'object') {
      walkExceptionNode(valErrors, depth + 1);
    }
    const dataNode = node.Data !== undefined ? node.Data : node.data;
    if (dataNode && typeof dataNode === 'object' && !Array.isArray(dataNode)) {
      for (const [dk, dv] of Object.entries(dataNode)) {
        if (skippedSensitiveKeys.test(dk)) continue;
        if (dv != null && typeof dv === 'object') {
          walkExceptionNode(dv, depth + 1);
        } else if (dv != null && String(dv).trim()) {
          pushMsg(`${dk}: ${String(dv).trim()}`);
        }
      }
    } else if (Array.isArray(dataNode)) {
      for (const item of dataNode) {
        if (typeof item === 'string') pushMsg(item);
        else if (item && typeof item === 'object') walkExceptionNode(item, depth + 1);
      }
    } else if (typeof dataNode === 'string' && dataNode.trim()) {
      pushMsg(dataNode);
    }
    const inner = node.InnerException || node.innerException;
    if (inner) walkExceptionNode(inner, depth + 1);
    const inners = node.InnerExceptions || node.innerExceptions;
    if (Array.isArray(inners)) {
      for (const item of inners) walkExceptionNode(item, depth + 1);
    }
  };

  const trimmedRaw = String(rawBody || '').trim();
  if (trimmedRaw) {
    try {
      const parsed = JSON.parse(trimmedRaw);
      if (parsed && typeof parsed === 'object') {
        walkExceptionNode(parsed, 0);
      } else if (typeof parsed === 'string') {
        pushMsg(parsed);
      }
    } catch {
      const stripped = stripHtmlToText(trimmedRaw);
      if (stripped) pushMsg(stripped.slice(0, 400));
    }
  }

  const lines = [];
  const header = status > 0 ? `Ошибка сервера (HTTP ${status})` : 'Ошибка запроса';
  const chosen = specificMessages.length > 0 ? specificMessages : fallbackGeneric;
  if (chosen.length > 0) {
    lines.push(`${header}: ${chosen[0]}`);
    for (let i = 1; i < Math.min(chosen.length, 5); i += 1) {
      lines.push(`Детали: ${chosen[i]}`);
    }
  } else {
    lines.push(header);
  }
  const metaParts = [];
  if (stage) metaParts.push(`этап: ${stage}`);
  if (Array.isArray(sentKeys) && sentKeys.length > 0) metaParts.push(`поля: ${sentKeys.join(', ')}`);
  if (metaParts.length > 0) {
    lines.push(`[${metaParts.join(' | ')}]`);
  }
  return lines.join('\n');
}

export function buildCustomFieldsUpdatePayload({
  meta,
  partRows = [],
  warehouseOption = null,
  includeWarehouse = true,
  counterValue = '',
  colorCounterValue = ''
}) {
  const fieldValues = {};
  const comboNameFallbacks = {};
  const numericFieldKeys = [];
  const fallbackCommentLines = [];
  const humanFallbackLines = [];

  const nonEmptyRows = (partRows || []).filter((r) => isPartRowComplete(r));
  if (nonEmptyRows.length > 0) {
    const pVals = nonEmptyRows.map((r) => String(r.partNumber || '').trim()).filter(Boolean);
    const uVals = nonEmptyRows.map((r) => String(r.ut || '').trim()).filter(Boolean);
    const qVals = nonEmptyRows.map((r) => String(r.quantity || '').trim()).filter(Boolean);
    const joinForField = (field, values, sumIfNum = false) => {
      if (sumIfNum && field.fieldTypeId === 2) {
        const s = values.reduce((acc, v) => acc + (parseInt(v, 10) || 0), 0);
        return s > 0 ? String(s) : values[0];
      }
      return values.join(field.fieldTypeId === 7 ? '\n' : '; ');
    };
    if (pVals.length > 0 && meta?.partNumberField) {
      fieldValues[`Field${meta.partNumberField.id}`] = joinForField(meta.partNumberField, pVals);
    }
    if (uVals.length > 0 && meta?.utField) {
      fieldValues[`Field${meta.utField.id}`] = joinForField(meta.utField, uVals);
    }
    if (qVals.length > 0 && meta?.quantityField) {
      const qKey = `Field${meta.quantityField.id}`;
      fieldValues[qKey] = joinForField(meta.quantityField, qVals, true);
      if (meta.quantityField.fieldTypeId === 2) numericFieldKeys.push(qKey);
    }
    if (meta?.combinedItemsField) {
      const combined = nonEmptyRows.map((row) => [
        String(row.partNumber || '').trim() ? `Артикул: ${String(row.partNumber).trim()}` : '',
        String(row.ut || '').trim() ? `УТ: ${String(row.ut).trim()}` : '',
        String(row.quantity || '').trim() ? `Кол-во: ${String(row.quantity).trim()}` : ''
      ].filter(Boolean).join(' | ')).filter(Boolean).join('\n');
      if (combined) fieldValues[`Field${meta.combinedItemsField.id}`] = combined;
    }
    const itemsLines = nonEmptyRows.map((row, idx) => {
      const segs = [
        String(row.partNumber || '').trim() ? `Парт-номер: ${String(row.partNumber).trim()}` : '',
        String(row.ut || '').trim() ? `УТ: ${String(row.ut).trim()}` : '',
        String(row.quantity || '').trim() ? `Кол-во: ${String(row.quantity).trim()}` : ''
      ].filter(Boolean);
      return `${idx + 1}. ${segs.join(', ')}`;
    });
    const itemsBlock = `Товары заявки:\n${itemsLines.join('\n')}`;
    humanFallbackLines.push(itemsBlock);
    if (!meta?.partNumberField || !meta?.utField || !meta?.quantityField) {
      fallbackCommentLines.push(itemsBlock);
    }
  }

  const cleanBw = TaskSaveValidator.normalizeCounterDigits(counterValue);
  const cleanColor = TaskSaveValidator.normalizeCounterDigits(colorCounterValue);
  if (cleanBw && meta?.bwCounterField) {
    const key = `Field${meta.bwCounterField.id}`;
    fieldValues[key] = cleanBw;
    if (meta.bwCounterField.fieldTypeId === 2) numericFieldKeys.push(key);
  }
  if (cleanColor && meta?.colorCounterField) {
    const key = `Field${meta.colorCounterField.id}`;
    fieldValues[key] = cleanColor;
    if (meta.colorCounterField.fieldTypeId === 2) numericFieldKeys.push(key);
  }

  if (includeWarehouse && warehouseOption) {
    const whLine = `Склад (Инженер ОТС): ${warehouseOption.name}`;
    humanFallbackLines.push(whLine);
    if (meta?.warehouseField) {
      const key = `Field${meta.warehouseField.id}`;
      fieldValues[key] = warehouseOption.id > 0 ? String(warehouseOption.id) : warehouseOption.name;
      if (warehouseOption.id > 0) numericFieldKeys.push(key);
      comboNameFallbacks[key] = warehouseOption.name;
    } else {
      fallbackCommentLines.push(whLine);
    }
  }

  return {
    fieldValues,
    comboNameFallbacks,
    numericFieldKeys: [...new Set(numericFieldKeys)],
    fallbackCommentLines,
    humanFallbackLines
  };
}
