import { clusterBoxesIntoRows, extractCounterFromLines, extractSerialFromLines, normalizeOcrBoxes } from './ocrParsers.js';

let tesseractWorkerPromise = null;
let zxingModulePromise = null;
let ocrIdleTimer = null;
let _canvasFilterSupported = null;
const OCR_IDLE_TIMEOUT_MS = 3 * 60 * 1000;

export const OCR_OFFLINE_FALLBACK_MESSAGE = 'Локальный OCR недоступен офлайн - введите счётчик вручную';

const TESSERACT_LOCAL_URL = new URL('../vendor/tesseract/tesseract.esm.min.js', import.meta.url).href;
const TESSERACT_WORKER_URL = new URL('../vendor/tesseract/worker.min.js', import.meta.url).href;
const TESSERACT_CORE_SIMD_URL = new URL('../vendor/tesseract/tesseract-core-simd.wasm.js', import.meta.url).href;
const TESSERACT_CORE_PLAIN_URL = new URL('../vendor/tesseract/tesseract-core.wasm.js', import.meta.url).href;
const TESSERACT_LANG_URL = new URL('../vendor/tessdata', import.meta.url).href;
const ZXING_LOCAL_URL = new URL('../vendor/zxing/zxing-browser.min.js', import.meta.url).href;

function resolveVendorUrl(key, fallbackUrl) {
  try {
    const override = typeof window !== 'undefined' && window.__INTRA_VENDOR_URLS__?.[key];
    if (typeof override === 'string' && override.trim()) return override.trim();
  } catch {
    // Ignore
  }
  return fallbackUrl;
}

function supportsWasmSimd() {
  try {
    if (typeof WebAssembly === 'undefined' || typeof WebAssembly.validate !== 'function') return false;
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch {
    return false;
  }
}

function loadClassicScript(url) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('DOM недоступен'));
      return;
    }
    const existing = document.querySelector(`script[data-vendor-src="${url}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Ошибка загрузки скрипта')), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.dataset.vendorSrc = url;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = () => reject(new Error('Ошибка загрузки локального сканера'));
    document.head.appendChild(s);
  });
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function resetOcrIdleTimer() {
  if (ocrIdleTimer) clearTimeout(ocrIdleTimer);
  ocrIdleTimer = setTimeout(() => {
    terminateOcrWorker();
  }, OCR_IDLE_TIMEOUT_MS);
}

export function terminateOcrWorker() {
  if (ocrIdleTimer) {
    clearTimeout(ocrIdleTimer);
    ocrIdleTimer = null;
  }
  const pending = tesseractWorkerPromise;
  tesseractWorkerPromise = null;
  if (pending) {
    pending
      .then((worker) => {
        if (worker && typeof worker.terminate === 'function') {
          return worker.terminate();
        }
        return undefined;
      })
      .catch(() => {});
  }
}

function supportsCanvasFilter() {
  if (_canvasFilterSupported !== null) return _canvasFilterSupported;
  try {
    const tc = document.createElement('canvas');
    tc.width = 2;
    tc.height = 1;
    const tctx = tc.getContext('2d');
    if (!tctx || typeof tctx.filter !== 'string') {
      _canvasFilterSupported = false;
      return false;
    }
    tctx.fillStyle = '#00ff00';
    tctx.fillRect(0, 0, 2, 1);
    tctx.filter = 'grayscale(1)';
    tctx.fillStyle = '#ff0000';
    tctx.fillRect(1, 0, 1, 1);
    const d = tctx.getImageData(1, 0, 1, 1).data;
    tc.width = 0;
    tc.height = 0;
    _canvasFilterSupported = Math.abs(d[0] - d[1]) < 15 && Math.abs(d[1] - d[2]) < 15;
  } catch {
    _canvasFilterSupported = false;
  }
  return _canvasFilterSupported;
}

async function getOcrWorker() {
  if (tesseractWorkerPromise) {
    resetOcrIdleTimer();
    return tesseractWorkerPromise;
  }
  tesseractWorkerPromise = (async () => {
    const modUrl = resolveVendorUrl('tesseract', TESSERACT_LOCAL_URL);
    const mod = await import(modUrl);
    const createWorker = mod.createWorker || mod.default?.createWorker;
    if (!createWorker) return null;
    const workerPath = resolveVendorUrl('tesseractWorker', TESSERACT_WORKER_URL);
    const corePath = resolveVendorUrl('tesseractCore', supportsWasmSimd() ? TESSERACT_CORE_SIMD_URL : TESSERACT_CORE_PLAIN_URL);
    const langPath = resolveVendorUrl('tesseractLang', TESSERACT_LANG_URL);
    const worker = await createWorker('rus+eng', 1, {
      workerPath,
      corePath,
      langPath,
      workerBlobURL: false,
      logger: () => {}
    });
    resetOcrIdleTimer();
    return worker;
  })().catch(() => {
    tesseractWorkerPromise = null;
    return null;
  });
  return tesseractWorkerPromise;
}

export async function getZxingBrowser() {
  if (typeof globalThis !== 'undefined' && globalThis.ZXingBrowser?.BrowserMultiFormatReader) {
    return globalThis.ZXingBrowser;
  }
  if (zxingModulePromise) return zxingModulePromise;
  const override = resolveVendorUrl('zxing', '');
  zxingModulePromise = (async () => {
    if (override) {
      return await import(override);
    }
    await loadClassicScript(ZXING_LOCAL_URL);
    return globalThis.ZXingBrowser || null;
  })().catch(() => {
    zxingModulePromise = null;
    return null;
  });
  return zxingModulePromise;
}

function loadImageFromFileOrBlob(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export function canvasToJpegBlob(canvas, quality = 0.84) {
  return new Promise((resolve, reject) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      reject(new Error('Не удалось подготовить изображение (canvas недоступен)'));
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Не удалось сжать изображение в JPEG'));
        return;
      }
      resolve(blob);
    }, 'image/jpeg', quality);
  });
}

/**
 * Generates 3 variants from a raw image file/blob:
 * - SCAN_BW: illumination-normalized adaptive B&W scan (similar to Android DOCUMENT_SCAN_BW)
 * - COLOR: clarity-boosted color image
 * - ORIGINAL: resized clean JPEG
 */
export async function processCapturedDocument(fileOrBlob, maxDim = 1600) {
  const img = await loadImageFromFileOrBlob(fileOrBlob);
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  // Base original canvas
  const origCanvas = document.createElement('canvas');
  origCanvas.width = w;
  origCanvas.height = h;
  const origCtx = origCanvas.getContext('2d');
  origCtx.drawImage(img, 0, 0, w, h);

  // Color enhanced canvas (sequential encode + immediate release)
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const colorCtx = colorCanvas.getContext('2d');
  if (typeof colorCtx.filter === 'string') {
    colorCtx.filter = 'contrast(1.16) saturate(1.06) brightness(1.04)';
  }
  colorCtx.drawImage(origCanvas, 0, 0);
  if (typeof colorCtx.filter === 'string') {
    colorCtx.filter = 'none';
  }
  const colorBlob = await canvasToJpegBlob(colorCanvas, 0.84);
  colorCanvas.width = 0;
  colorCanvas.height = 0;
  await yieldToEventLoop();

  // B&W Scan illumination-flattened canvas
  const bwCanvas = document.createElement('canvas');
  bwCanvas.width = w;
  bwCanvas.height = h;
  const bwCtx = bwCanvas.getContext('2d');
  bwCtx.drawImage(origCanvas, 0, 0);

  // Estimate local paper background using downscaled blur canvas
  const bgW = Math.max(16, Math.round(w / 24));
  const bgH = Math.max(16, Math.round(h / 24));
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = bgW;
  smallCanvas.height = bgH;
  const smallCtx = smallCanvas.getContext('2d');
  smallCtx.drawImage(origCanvas, 0, 0, bgW, bgH);

  const bgUpCanvas = document.createElement('canvas');
  bgUpCanvas.width = w;
  bgUpCanvas.height = h;
  const bgUpCtx = bgUpCanvas.getContext('2d');
  bgUpCtx.imageSmoothingEnabled = true;
  bgUpCtx.drawImage(smallCanvas, 0, 0, w, h);
  smallCanvas.width = 0;
  smallCanvas.height = 0;

  const srcData = bwCtx.getImageData(0, 0, w, h);
  const bgData = bgUpCtx.getImageData(0, 0, w, h);
  bgUpCanvas.width = 0;
  bgUpCanvas.height = 0;
  const px = srcData.data;
  const bgPx = bgData.data;

  const whiteClip = 220;
  const blackKnee = 135;
  const rowStride = w * 4;

  for (let y = 0; y < h; y += 1) {
    const rowStart = y * rowStride;
    const rowEnd = rowStart + rowStride;
    for (let i = rowStart; i < rowEnd; i += 4) {
      const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const bgLuma = Math.max(40, 0.299 * bgPx[i] + 0.587 * bgPx[i + 1] + 0.114 * bgPx[i + 2]);
      let norm = Math.min(255, (luma / bgLuma) * 238);
      if (norm >= whiteClip) {
        norm = 255;
      } else if (norm < blackKnee) {
        norm = Math.max(0, (norm / blackKnee) * 110);
      } else {
        norm = 110 + ((norm - blackKnee) / (whiteClip - blackKnee)) * 145;
      }
      const v = Math.round(Math.max(0, Math.min(255, norm)));
      px[i] = v;
      px[i + 1] = v;
      px[i + 2] = v;
    }
    if (y > 0 && y % 160 === 0) {
      await yieldToEventLoop();
    }
  }
  bwCtx.putImageData(srcData, 0, 0);
  const bwBlob = await canvasToJpegBlob(bwCanvas, 0.84);
  bwCanvas.width = 0;
  bwCanvas.height = 0;

  const origBlob = await canvasToJpegBlob(origCanvas, 0.85);
  origCanvas.width = 0;
  origCanvas.height = 0;

  return {
    width: w,
    height: h,
    variants: {
      SCAN_BW: bwBlob,
      COLOR: colorBlob,
      ORIGINAL: origBlob
    }
  };
}

export async function runAvrOcrAnalysis(blob) {
  const worker = await getOcrWorker();
  if (!worker) return { counter: null, counterBox: null, serial: null, normalizedBoxes: [], lines: [], offline: true };
  try {
    let imgW = 0;
    let imgH = 0;
    try {
      const img = await loadImageFromFileOrBlob(blob);
      imgW = img.naturalWidth || img.width || 0;
      imgH = img.naturalHeight || img.height || 0;
    } catch {
      // Fallback to bbox extent below
    }
    resetOcrIdleTimer();
    const result = await worker.recognize(blob);
    const words = (result?.data?.words || []).map((w) => ({
      text: w.text,
      left: w.bbox?.x0 ?? 0,
      top: w.bbox?.y0 ?? 0,
      right: w.bbox?.x1 ?? 0,
      bottom: w.bbox?.y1 ?? 0
    }));
    const lineItems = (result?.data?.lines || []).map((ln) => ({
      text: String(ln.text || '').trim(),
      left: ln.bbox?.x0 ?? 0,
      top: ln.bbox?.y0 ?? 0,
      right: ln.bbox?.x1 ?? 0,
      bottom: ln.bbox?.y1 ?? 0
    })).filter((ln) => ln.text);
    const boxSource = lineItems.length > 0 ? lineItems : words;
    if (!imgW && boxSource.length > 0) imgW = Math.max(1, ...boxSource.map((b) => b.right));
    if (!imgH && boxSource.length > 0) imgH = Math.max(1, ...boxSource.map((b) => b.bottom));
    const normalizedBoxes = normalizeOcrBoxes(boxSource, imgW, imgH);
    const clusteredLines = clusterBoxesIntoRows(words);
    const rawLines = (result?.data?.text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const lines = clusteredLines.length > 0 ? clusteredLines : rawLines;
    const counter = extractCounterFromLines(lines) || extractCounterFromLines(rawLines);
    const serial = extractSerialFromLines(lines) || extractSerialFromLines(rawLines);

    let counterBox = null;
    if (counter?.value) {
      const matched = normalizedBoxes.find((b) => b.text.includes(counter.value));
      if (matched) {
        counterBox = { x: matched.x, y: matched.y, w: matched.w, h: matched.h };
      }
    }
    return { counter, counterBox, serial, normalizedBoxes, lines, offline: false };
  } catch {
    return { counter: null, counterBox: null, serial: null, normalizedBoxes: [], lines: [], offline: false };
  }
}

export function extractFallbackCropCounter(text) {
  const cleaned = String(text || '')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');
  const digitsMatches = [...cleaned.matchAll(/\b(\d{1,3}(?:[\s.]\d{3})+|\d{1,9})\b/g)];
  if (digitsMatches.length === 0) return null;
  const nums = digitsMatches
    .map((m) => m[1].replace(/\D+/g, ''))
    .filter((d) => {
      if (d.length < 1 || d.length > 9) return false;
      const n = Number(d);
      // Filter obvious standalone calendar years 1990..2035 when no keyword is present
      if (d.length === 4 && n >= 1990 && n <= 2035) return false;
      return true;
    });
  if (nums.length === 0) return null;
  return nums.sort((a, b) => Number(b) - Number(a))[0];
}

export async function recognizeCounterInCropRect(blob, normRect) {
  const img = await loadImageFromFileOrBlob(blob);
  const sx = Math.max(0, Math.round(normRect.x * img.naturalWidth));
  const sy = Math.max(0, Math.round(normRect.y * img.naturalHeight));
  const sw = Math.max(20, Math.round(normRect.w * img.naturalWidth));
  const sh = Math.max(20, Math.round(normRect.h * img.naturalHeight));

  const scale = Math.min(2.5, 1600 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const ctx = c.getContext('2d');
  if (supportsCanvasFilter()) {
    ctx.filter = 'grayscale(1) contrast(1.4)';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const imgData = ctx.getImageData(0, 0, c.width, c.height);
    const px = imgData.data;
    for (let i = 0; i < px.length; i += 4) {
      const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const v = Math.max(0, Math.min(255, Math.round((luma - 128) * 1.4 + 128)));
      px[i] = v;
      px[i + 1] = v;
      px[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const cropBlob = await canvasToJpegBlob(c, 0.92);
  c.width = 0;
  c.height = 0;
  const worker = await getOcrWorker();
  if (!worker) return null;
  try {
    resetOcrIdleTimer();
    const res = await worker.recognize(cropBlob);
    const text = String(res?.data?.text || '').trim();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const structured = extractCounterFromLines(lines);
    if (structured) return structured.value;
    return extractFallbackCropCounter(text);
  } catch {
    return null;
  }
}
