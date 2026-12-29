import zlib from 'node:zlib';

// IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const mins = date.getUTCMinutes();
  const secs = Math.floor(date.getUTCSeconds() / 2);
  const dosTime = (hours << 11) | (mins << 5) | secs;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { dosTime, dosDate } = getDosDateTime();

  for (const entry of entries) {
    const nameBuf = Buffer.from(String(entry.name), 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data ?? ''), 'utf8');
    const fileCrc = crc32(rawBuf);
    const deflated = zlib.deflateRawSync(rawBuf, { level: 6 });
    const useDeflate = deflated.length < rawBuf.length;
    const compBuf = useDeflate ? deflated : rawBuf;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + nameLen)
    const lfh = Buffer.allocUnsafe(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed: 2.0
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(fileCrc, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len

    localParts.push(lfh, nameBuf, compBuf);

    // Central directory header (46 bytes + nameLen)
    const cdh = Buffer.allocUnsafe(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(fileCrc, 16);
    cdh.writeUInt32LE(compBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra len
    cdh.writeUInt16LE(0, 32); // comment len
    cdh.writeUInt16LE(0, 34); // disk number start
    cdh.writeUInt16LE(0, 36); // internal attrs
    cdh.writeUInt32LE(0, 38); // external attrs
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.allocUnsafe(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export const XLSX_STYLE = {
  DEFAULT: 0,
  TITLE: 1,
  SUBTITLE: 2,
  HEADER: 3,
  DATA_TEXT: 4,
  DATA_CENTER: 5,
  DATA_INT: 6,
  DATA_PCT: 7,
  GROUP_TEXT: 8,
  GROUP_CENTER: 9,
  GROUP_INT: 10,
  GROUP_PCT: 11,
  TOTAL_TEXT: 12,
  TOTAL_CENTER: 13,
  TOTAL_INT: 14,
  TOTAL_PCT: 15,
  ALERT_CENTER: 16,
  ALERT_INT: 17,
  OK_CENTER: 18
};

export function colLetter(colIdx1Based) {
  let n = Number(colIdx1Based);
  if (!Number.isFinite(n) || n < 1) return 'A';
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function sanitizeXlsxCellText(val) {
  if (val === null || val === undefined) return '';
  const s = String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function sanitizeSheetName(name, usedNames) {
  let clean = String(name || 'Лист')
    .replace(/[\\/*?:[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Лист';
  if (!usedNames.has(clean.toLowerCase())) {
    usedNames.add(clean.toLowerCase());
    return clean;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = ` (${idx})`;
    const cand = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
    if (!usedNames.has(cand.toLowerCase())) {
      usedNames.add(cand.toLowerCase());
      return cand;
    }
    idx += 1;
  }
  return clean;
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="0.0%"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="14"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF334155"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF065F46"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCEBFF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEDF2F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="thin"><color rgb="FF94A3B8"/></top>
      <bottom style="thin"><color rgb="FF94A3B8"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="19">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="1" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="1" fontId="1" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="1" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="1" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

function normalizeCellSpec(rawCell) {
  if (rawCell === null || rawCell === undefined) {
    return { v: '', t: 's', s: XLSX_STYLE.DATA_TEXT };
  }
  if (typeof rawCell === 'number') {
    if (!Number.isFinite(rawCell)) return { v: '', t: 's', s: XLSX_STYLE.DATA_TEXT };
    return { v: rawCell, t: 'n', s: XLSX_STYLE.DATA_INT };
  }
  if (typeof rawCell === 'object' && !Array.isArray(rawCell)) {
    const val = rawCell.v ?? '';
    const style = Number.isInteger(rawCell.s) ? rawCell.s : XLSX_STYLE.DATA_TEXT;
    const isNum = rawCell.t === 'n' || (typeof val === 'number' && Number.isFinite(val));
    if (isNum) {
      const num = Number(val);
      return { v: Number.isFinite(num) ? num : 0, t: 'n', s: style };
    }
    return {
      v: rawCell.skipSanitize ? String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '') : sanitizeXlsxCellText(val),
      t: 's',
      s: style
    };
  }
  return { v: sanitizeXlsxCellText(rawCell), t: 's', s: XLSX_STYLE.DATA_TEXT };
}

function buildWorksheetXml(sheet, sheetIndex) {
  const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
  const freezeRows = Math.max(0, Math.trunc(Number(sheet.freezeRows || 0)));
  const freezeCols = Math.max(0, Math.trunc(Number(sheet.freezeCols || 0)));
  const explicitWidths = Array.isArray(sheet.colWidths) ? sheet.colWidths : [];
  const merges = Array.isArray(sheet.merges) ? sheet.merges : [];
  const autoFilterRef = String(sheet.autoFilterRef || '').trim();
  const hasOutline = Boolean(sheet.hasOutline) || rows.some((r) => Number(r?.outlineLevel || 0) > 0);
  const summaryBelow = sheet.summaryBelow === true ? '1' : '0';

  const maxCols = Math.max(
    explicitWidths.length,
    ...rows.map((r) => (Array.isArray(r?.cells) ? r.cells.length : (Array.isArray(r) ? r.length : 0))),
    1
  );
  const colLengths = new Array(maxCols).fill(8);
  for (let c = 0; c < maxCols; c++) {
    if (Number(explicitWidths[c]) > 0) colLengths[c] = Number(explicitWidths[c]);
  }

  let maxOutline = 0;
  const rowXmlList = [];
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const rowObj = rows[rIdx];
    const isObj = rowObj && !Array.isArray(rowObj);
    const cells = isObj ? (Array.isArray(rowObj.cells) ? rowObj.cells : []) : (Array.isArray(rowObj) ? rowObj : []);
    const rowNum = rIdx + 1;
    const height = Number(isObj ? rowObj.height : 0);
    const outlineLevel = Math.max(0, Math.min(7, Math.trunc(Number(isObj ? rowObj.outlineLevel : 0))));
    if (outlineLevel > maxOutline) maxOutline = outlineLevel;

    const rowAttrs = [`r="${rowNum}"`];
    if (height > 0) {
      rowAttrs.push(`ht="${height}"`, 'customHeight="1"');
    }
    if (outlineLevel > 0) {
      rowAttrs.push(`outlineLevel="${outlineLevel}"`);
    }
    if (isObj && rowObj.hidden) {
      rowAttrs.push('hidden="1"');
    }

    const isMergedRow = merges.some((m) => {
      const match = /^[A-Z]+(\d+):[A-Z]+(\d+)$/i.exec(String(m || ''));
      if (!match) return false;
      return rowNum >= Number(match[1]) && rowNum <= Number(match[2]);
    });

    const cellXmlParts = [];
    for (let cIdx = 0; cIdx < cells.length; cIdx++) {
      const spec = normalizeCellSpec(cells[cIdx]);
      const ref = `${colLetter(cIdx + 1)}${rowNum}`;
      if (!isMergedRow && !explicitWidths[cIdx]) {
        const txtLen = spec.t === 'n' ? String(spec.v).length + 2 : String(spec.v).length;
        const cap = spec.s === XLSX_STYLE.HEADER ? Math.min(34, txtLen + 5) : Math.min(46, txtLen + 3);
        if (cap > colLengths[cIdx]) colLengths[cIdx] = cap;
      }
      if (spec.t === 'n') {
        cellXmlParts.push(`<c r="${ref}" s="${spec.s}" t="n"><v>${spec.v}</v></c>`);
      } else {
        const escaped = xmlEsc(spec.v);
        if (escaped.length === 0) {
          cellXmlParts.push(`<c r="${ref}" s="${spec.s}"/>`);
        } else {
          cellXmlParts.push(`<c r="${ref}" s="${spec.s}" t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`);
        }
      }
    }
    rowXmlList.push(`<row ${rowAttrs.join(' ')}>${cellXmlParts.join('')}</row>`);
  }

  let paneXml = '';
  if (freezeRows > 0 || freezeCols > 0) {
    const attrs = [];
    if (freezeCols > 0) attrs.push(`xSplit="${freezeCols}"`);
    if (freezeRows > 0) attrs.push(`ySplit="${freezeRows}"`);
    attrs.push(`topLeftCell="${colLetter(freezeCols + 1)}${freezeRows + 1}"`);
    const activePane = freezeRows > 0 && freezeCols > 0
      ? 'bottomRight'
      : (freezeCols > 0 ? 'topRight' : 'bottomLeft');
    attrs.push(`activePane="${activePane}"`, 'state="frozen"');
    paneXml = `<pane ${attrs.join(' ')}/>`;
  }

  const colsXml = colLengths.map((w, idx) => {
    const clamped = Math.max(6, Math.min(54, Math.round(w * 10) / 10));
    return `<col min="${idx + 1}" max="${idx + 1}" width="${clamped}" customWidth="1"/>`;
  }).join('');

  const sheetPrXml = hasOutline
    ? `<sheetPr><outlinePr summaryBelow="${summaryBelow}" summaryRight="1"/></sheetPr>`
    : '';

  const sheetFormatXml = `<sheetFormatPr defaultRowHeight="19"${maxOutline > 0 ? ` outlineLevelRow="${maxOutline}"` : ''}/>`;
  const autoFilterXml = autoFilterRef ? `<autoFilter ref="${xmlEsc(autoFilterRef)}"/>` : '';
  const mergesXml = merges.length > 0
    ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${xmlEsc(m)}"/>`).join('')}</mergeCells>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${sheetPrXml}
  <sheetViews>
    <sheetView${sheetIndex === 0 ? ' tabSelected="1"' : ''} workbookViewId="0">
      ${paneXml}
    </sheetView>
  </sheetViews>
  ${sheetFormatXml}
  <cols>${colsXml}</cols>
  <sheetData>${rowXmlList.join('')}</sheetData>
  ${autoFilterXml}
  ${mergesXml}
</worksheet>`;
}

export function buildXlsxWorkbook(sheets = []) {
  const safeSheets = Array.isArray(sheets) && sheets.length > 0
    ? sheets
    : [{ name: 'Отчет', rows: [{ cells: ['Нет данных'] }] }];

  const usedNames = new Set();
  const normalizedSheets = safeSheets.map((s) => ({
    ...s,
    safeName: sanitizeSheetName(s.name, usedNames)
  }));

  const contentTypesOverrides = normalizedSheets
    .map((_, idx) => `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('\n  ');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypesOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbSheetsXml = normalizedSheets
    .map((s, idx) => `<sheet name="${xmlEsc(s.safeName)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
    .join('');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetsXml}</sheets>
</workbook>`;

  const wbRelsList = normalizedSheets
    .map((_, idx) => `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`);
  wbRelsList.push(
    `<Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
  );

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsList.join('')}
</Relationships>`;

  const zipEntries = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: buildStylesXml() }
  ];

  normalizedSheets.forEach((sheet, idx) => {
    zipEntries.push({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: buildWorksheetXml(sheet, idx)
    });
  });

  return buildZipBuffer(zipEntries);
}
