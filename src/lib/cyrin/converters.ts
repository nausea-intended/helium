/**
 * Host-side image & audio conversion engine for Cyrin OS:
 * - Image -> multi-size 32-bit BGRA DIB .ico with AND mask (alpha preserved)
 * - Round-trip .ico parser matching reverie-shell/src/icons.rs rules
 * - Image -> 8-bit non-interlaced .png respecting the 2,097,152 pixel limit
 * - Image -> .wpd (RVWP) wallpaper bundle wrapping PNG payload + CRC-32
 * - WAV -> .res (RVAU) with PCM16 or IMA ADPCM4 codec
 */

import { MAX_PNG_PIXELS, encodeReverieFile, verifyReverieHeader } from './formats';

export const DEFAULT_ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

export interface LoadedImageInfo {
  name: string;
  mime: string;
  width: number;
  height: number;
  sourceBytes: number;
  hasAlpha: boolean;
  element: HTMLImageElement;
}

export interface IcoFrameVerify {
  width: number;
  height: number;
  bitCount: number;
  bytesInRes: number;
  offset: number;
  validDib: boolean;
  alphaSamples: number;
  hasTransparency: boolean;
  previewDataUrl?: string;
}

export interface IcoConvertResult {
  bytes: Uint8Array;
  sizes: number[];
  frames: IcoFrameVerify[];
  verified: boolean;
  errors: string[];
}

export interface PngConvertResult {
  bytes: Uint8Array;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  downscaled: boolean;
  hasAlpha: boolean;
  pixels: number;
  dataUrl: string;
}

export interface WpdConvertResult {
  bytes: Uint8Array;
  pngWidth: number;
  pngHeight: number;
  pngBytes: number;
  title: string;
}

export interface ResConvertResult {
  bytes: Uint8Array;
  codec: 'ima' | 'pcm16';
  sampleRate: number;
  sampleCount: number;
  durationSec: number;
}

/** Decode any browser-supported image (PNG, JPEG, WebP, GIF, BMP, SVG, ICO). */
export function loadImageFromUrl(url: string, name: string, sourceBytes = 0, mime = 'image/*'): Promise<LoadedImageInfo> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        reject(new Error(`Unable to read image dimensions for "${name}"`));
        return;
      }
      // Sample alpha channel on a bounded canvas
      const sw = Math.min(w, 128);
      const sh = Math.min(h, 128);
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      const ctx = c.getContext('2d');
      let hasAlpha = false;
      if (ctx) {
        ctx.drawImage(img, 0, 0, sw, sh);
        const data = ctx.getImageData(0, 0, sw, sh).data;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] < 250) {
            hasAlpha = true;
            break;
          }
        }
      }
      resolve({ name, mime, width: w, height: h, sourceBytes, hasAlpha, element: img });
    };
    img.onerror = () => reject(new Error(`Unsupported or corrupted image format for "${name}"`));
    img.src = url;
  });
}

export async function loadImageFromFile(file: File): Promise<LoadedImageInfo> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}"`));
    reader.readAsDataURL(file);
  });
  return loadImageFromUrl(url, file.name, file.size, file.type || 'image/unknown');
}

/**
 * Multi-step downscale (area-averaging approximation by halving steps) to avoid
 * aliasing and nearest-neighbor jaggedness when shrinking large images to 16px/24px icons.
 */
function renderScaledSquareCanvas(
  img: HTMLImageElement,
  size: number,
  roundedMask = false
): HTMLCanvasElement {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // Crop centered square from source first
  const cropSide = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - cropSide) / 2);
  const sy = Math.floor((srcH - cropSide) / 2);

  let current = document.createElement('canvas');
  let curSize = Math.max(size, Math.min(cropSide, 1024));
  current.width = curSize;
  current.height = curSize;
  const c0 = current.getContext('2d')!;
  c0.imageSmoothingEnabled = true;
  c0.imageSmoothingQuality = 'high';
  c0.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, curSize, curSize);

  // Step down by half until within 2x of target size
  while (curSize / 2 >= size) {
    const nextSize = Math.floor(curSize / 2);
    const next = document.createElement('canvas');
    next.width = nextSize;
    next.height = nextSize;
    const ctx = next.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(current, 0, 0, nextSize, nextSize);
    current = next;
    curSize = nextSize;
  }

  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';

  if (roundedMask) {
    const r = Math.max(2, Math.round(size * 0.22));
    octx.beginPath();
    octx.moveTo(r, 0);
    octx.lineTo(size - r, 0);
    octx.quadraticCurveTo(size, 0, size, r);
    octx.lineTo(size, size - r);
    octx.quadraticCurveTo(size, size, size - r, size);
    octx.lineTo(r, size);
    octx.quadraticCurveTo(0, size, 0, size - r);
    octx.lineTo(0, r);
    octx.quadraticCurveTo(0, 0, r, 0);
    octx.closePath();
    octx.clip();
  }

  octx.drawImage(current, 0, 0, size, size);
  return out;
}

/** Encode a single 32-bit BGRA bottom-up DIB + 1-bit AND mask for an ICO frame. */
function encodeDibFrame(canvas: HTMLCanvasElement): Uint8Array {
  const w = canvas.width;
  const h = canvas.height;
  const rgba = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;

  const headerSize = 40; // BITMAPINFOHEADER
  const xorSize = w * h * 4;
  const maskRowBytes = Math.ceil(w / 32) * 4; // 4-byte aligned rows
  const maskSize = maskRowBytes * h;
  const buf = new Uint8Array(headerSize + xorSize + maskSize);
  const view = new DataView(buf.buffer);

  // BITMAPINFOHEADER (biHeight = h * 2 for XOR + AND mask)
  view.setUint32(0, headerSize, true);
  view.setInt32(4, w, true);
  view.setInt32(8, h * 2, true);
  view.setUint16(12, 1, true); // biPlanes
  view.setUint16(14, 32, true); // biBitCount (32-bit BGRA)
  view.setUint32(16, 0, true); // BI_RGB (uncompressed)
  view.setUint32(20, xorSize + maskSize, true);
  view.setInt32(24, 0, true);
  view.setInt32(28, 0, true);
  view.setUint32(32, 0, true);
  view.setUint32(36, 0, true);

  // XOR bitmap (bottom-up rows, BGRA order)
  for (let y = 0; y < h; y++) {
    const srcY = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const si = (srcY * w + x) * 4;
      const di = headerSize + (y * w + x) * 4;
      buf[di + 0] = rgba[si + 2]; // B
      buf[di + 1] = rgba[si + 1]; // G
      buf[di + 2] = rgba[si + 0]; // R
      buf[di + 3] = rgba[si + 3]; // A
    }
  }

  // AND mask (bottom-up rows, 1 = transparent)
  const maskBase = headerSize + xorSize;
  for (let y = 0; y < h; y++) {
    const srcY = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const a = rgba[(srcY * w + x) * 4 + 3];
      if (a < 16) {
        const byteIdx = maskBase + y * maskRowBytes + (x >> 3);
        buf[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }

  return buf;
}

/**
 * Parse and verify an ICO file using the exact DIB rules of Cyrin OS
 * reverie-shell/src/icons.rs (ICONDIR, ICONDIRENTRY, BITMAPINFOHEADER h*2, 24/32-bit BGRA).
 */
export function parseIcoDIB(bytes: Uint8Array, renderPreviews = false): {
  valid: boolean;
  frames: IcoFrameVerify[];
  errors: string[];
} {
  const errors: string[] = [];
  const frames: IcoFrameVerify[] = [];
  if (bytes.length < 6) {
    return { valid: false, frames, errors: ['File too short for 6-byte ICONDIR header'] };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reserved = view.getUint16(0, true);
  const type = view.getUint16(2, true);
  const count = view.getUint16(4, true);

  if (reserved !== 0 || type !== 1) {
    errors.push(`Invalid ICO magic: reserved=${reserved}, type=${type} (expected 0, 1)`);
    return { valid: false, frames, errors };
  }
  if (count === 0) {
    errors.push('ICO contains zero icon frames');
    return { valid: false, frames, errors };
  }
  if (bytes.length < 6 + count * 16) {
    errors.push('Truncated ICONDIRENTRY table');
    return { valid: false, frames, errors };
  }

  for (let i = 0; i < count; i++) {
    const entryOff = 6 + i * 16;
    const rawW = bytes[entryOff];
    const rawH = bytes[entryOff + 1];
    const width = rawW === 0 ? 256 : rawW;
    const height = rawH === 0 ? 256 : rawH;
    const bitCount = view.getUint16(entryOff + 6, true);
    const bytesInRes = view.getUint32(entryOff + 8, true);
    const offset = view.getUint32(entryOff + 12, true);

    if (offset + bytesInRes > bytes.length) {
      errors.push(`Frame ${i} (${width}x${height}) points outside file bounds`);
      continue;
    }

    const frameData = bytes.subarray(offset, offset + bytesInRes);
    const isPng =
      frameData.length >= 8 &&
      frameData[0] === 0x89 &&
      frameData[1] === 0x50 &&
      frameData[2] === 0x4e &&
      frameData[3] === 0x47;

    if (isPng) {
      frames.push({
        width,
        height,
        bitCount: 32,
        bytesInRes,
        offset,
        validDib: false,
        alphaSamples: 0,
        hasTransparency: false,
      });
      continue;
    }

    if (frameData.length < 40) {
      errors.push(`Frame ${i} DIB header truncated`);
      continue;
    }
    const fv = new DataView(frameData.buffer, frameData.byteOffset, frameData.byteLength);
    const biSize = fv.getUint32(0, true);
    const biWidth = fv.getInt32(4, true);
    const biHeight = fv.getInt32(8, true);
    const biBitCount = fv.getUint16(14, true);

    const validDib =
      biSize >= 40 &&
      biWidth === width &&
      biHeight === height * 2 &&
      (biBitCount === 32 || biBitCount === 24);

    if (!validDib) {
      errors.push(
        `Frame ${i} failed DIB check (biSize=${biSize}, ${biWidth}x${biHeight}, ${biBitCount}bpp; expected ${width}x${height * 2})`
      );
    }

    let alphaSamples = 0;
    let hasTransparency = false;
    let previewDataUrl: string | undefined;

    if (validDib && biBitCount === 32 && frameData.length >= 40 + width * height * 4) {
      const sampleStep = Math.max(1, Math.floor((width * height) / 64));
      for (let p = 0; p < width * height; p += sampleStep) {
        const a = frameData[40 + p * 4 + 3];
        if (a < 255) hasTransparency = true;
        alphaSamples++;
      }
      if (renderPreviews && typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const ctx = c.getContext('2d');
        if (ctx) {
          const outImg = ctx.createImageData(width, height);
          for (let y = 0; y < height; y++) {
            const srcY = height - 1 - y;
            for (let x = 0; x < width; x++) {
              const si = 40 + (srcY * width + x) * 4;
              const di = (y * width + x) * 4;
              outImg.data[di + 0] = frameData[si + 2]; // R
              outImg.data[di + 1] = frameData[si + 1]; // G
              outImg.data[di + 2] = frameData[si + 0]; // B
              outImg.data[di + 3] = frameData[si + 3]; // A
            }
          }
          ctx.putImageData(outImg, 0, 0);
          previewDataUrl = c.toDataURL('image/png');
        }
      }
    }

    frames.push({
      width,
      height,
      bitCount: biBitCount || bitCount,
      bytesInRes,
      offset,
      validDib,
      alphaSamples,
      hasTransparency,
      previewDataUrl,
    });
  }

  return { valid: errors.length === 0, frames, errors };
}

export function convertImageToIco(
  info: LoadedImageInfo,
  sizes: number[] = DEFAULT_ICO_SIZES,
  roundedMask = false
): IcoConvertResult {
  const uniqueSizes = [...new Set(sizes.filter((s) => s >= 8 && s <= 256))].sort((a, b) => a - b);
  if (uniqueSizes.length === 0) {
    throw new Error('Select at least one valid icon size between 8 and 256 px');
  }

  const dibBlobs = uniqueSizes.map((s) => encodeDibFrame(renderScaledSquareCanvas(info.element, s, roundedMask)));
  const dirSize = 6 + uniqueSizes.length * 16;
  const totalSize = dirSize + dibBlobs.reduce((acc, b) => acc + b.length, 0);
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  // ICONDIR
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type = 1 (icon)
  view.setUint16(4, uniqueSizes.length, true); // count

  let offset = dirSize;
  for (let i = 0; i < uniqueSizes.length; i++) {
    const s = uniqueSizes[i];
    const dib = dibBlobs[i];
    const e = 6 + i * 16;
    out[e + 0] = s >= 256 ? 0 : s;
    out[e + 1] = s >= 256 ? 0 : s;
    out[e + 2] = 0; // palette count
    out[e + 3] = 0; // reserved
    view.setUint16(e + 4, 1, true); // color planes
    view.setUint16(e + 6, 32, true); // 32 bpp
    view.setUint32(e + 8, dib.length, true);
    view.setUint32(e + 12, offset, true);
    out.set(dib, offset);
    offset += dib.length;
  }

  // Automatic round-trip verification matching reverie-shell/src/icons.rs
  const check = parseIcoDIB(out, true);
  return {
    bytes: out,
    sizes: uniqueSizes,
    frames: check.frames,
    verified: check.valid,
    errors: check.errors,
  };
}

export async function convertImageToPng(
  info: LoadedImageInfo,
  maxWidth = 1920
): Promise<PngConvertResult> {
  const origW = info.width;
  const origH = info.height;
  let targetW = origW;
  let targetH = origH;

  if (maxWidth > 0 && targetW > maxWidth) {
    const ratio = maxWidth / targetW;
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }
  if (targetW * targetH > MAX_PNG_PIXELS) {
    const scale = Math.sqrt(MAX_PNG_PIXELS / (targetW * targetH));
    targetW = Math.max(1, Math.floor(targetW * scale));
    targetH = Math.max(1, Math.floor(targetH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(info.element, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png')
  );
  const bytes = new Uint8Array(await blob.arrayBuffer());

  return {
    bytes,
    width: targetW,
    height: targetH,
    originalWidth: origW,
    originalHeight: origH,
    downscaled: targetW !== origW || targetH !== origH,
    hasAlpha: info.hasAlpha,
    pixels: targetW * targetH,
    dataUrl,
  };
}

/**
 * Wrap clean PNG bytes inside a valid RVWP (.wpd) wallpaper bundle.
 * Payload: title_len u16 | width u32 | height u32 | png_len u32 | title UTF-8 | png bytes
 */
export async function convertImageToWpd(
  info: LoadedImageInfo,
  title?: string,
  maxWidth = 1280
): Promise<WpdConvertResult> {
  const png = await convertImageToPng(info, maxWidth);
  const cleanTitle = (title || info.name.replace(/\.[^.]+$/, '') || 'wallpaper').slice(0, 64);
  const titleBytes = new TextEncoder().encode(cleanTitle);

  const payload = new Uint8Array(14 + titleBytes.length + png.bytes.length);
  const view = new DataView(payload.buffer);
  view.setUint16(0, titleBytes.length, true);
  view.setUint32(2, png.width, true);
  view.setUint32(6, png.height, true);
  view.setUint32(10, png.bytes.length, true);
  payload.set(titleBytes, 14);
  payload.set(png.bytes, 14 + titleBytes.length);

  const bytes = encodeReverieFile('RVWP', payload, 0);
  return {
    bytes,
    pngWidth: png.width,
    pngHeight: png.height,
    pngBytes: png.bytes.length,
    title: cleanTitle,
  };
}

export function parseWpd(bytes: Uint8Array): {
  valid: boolean;
  title?: string;
  width?: number;
  height?: number;
  pngBytes?: Uint8Array;
  errors: string[];
} {
  const hdr = verifyReverieHeader(bytes);
  if (!hdr.valid || hdr.header?.magic !== 'RVWP') {
    return { valid: false, errors: hdr.errors.length ? hdr.errors : ['Not an RVWP wallpaper bundle'] };
  }
  const payload = bytes.subarray(24);
  if (payload.length < 14) {
    return { valid: false, errors: ['RVWP payload truncated'] };
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const titleLen = view.getUint16(0, true);
  const width = view.getUint32(2, true);
  const height = view.getUint32(6, true);
  const pngLen = view.getUint32(10, true);
  if (14 + titleLen + pngLen > payload.length) {
    return { valid: false, errors: ['RVWP image payload truncated'] };
  }
  const title = new TextDecoder().decode(payload.subarray(14, 14 + titleLen));
  const pngBytes = payload.slice(14 + titleLen, 14 + titleLen + pngLen);
  return { valid: true, title, width, height, pngBytes, errors: [] };
}

// IMA ADPCM4 encoder tables
const IMA_INDEX_TABLE = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
const IMA_STEP_TABLE = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73,
  80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494,
  544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499,
  2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487,
  12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];

function encodeImaAdpcm4(samples: Int16Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(samples.length / 2));
  let predictor = 0;
  let stepIndex = 0;

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    const step = IMA_STEP_TABLE[stepIndex];
    let diff = sample - predictor;
    let code = 0;
    if (diff < 0) {
      code = 8;
      diff = -diff;
    }
    let vpdiff = step >> 3;
    if (diff >= step) { code |= 4; diff -= step; vpdiff += step; }
    if (diff >= (step >> 1)) { code |= 2; diff -= step >> 1; vpdiff += step >> 1; }
    if (diff >= (step >> 2)) { code |= 1; vpdiff += step >> 2; }

    predictor += (code & 8) ? -vpdiff : vpdiff;
    predictor = Math.max(-32768, Math.min(32767, predictor));
    stepIndex = Math.max(0, Math.min(88, stepIndex + IMA_INDEX_TABLE[code]));

    const byteIdx = i >> 1;
    if ((i & 1) === 0) out[byteIdx] = code & 0x0f;
    else out[byteIdx] |= (code & 0x0f) << 4;
  }
  return out;
}

/** Synthesize a clean mono 16-bit PCM WAV chime for instant testing. */
export function synthesizeSampleWav(): Uint8Array {
  const sampleRate = 22050;
  const duration = 0.65;
  const count = Math.floor(sampleRate * duration);
  const dataSize = count * 2;
  const buf = new Uint8Array(44 + dataSize);
  const view = new DataView(buf.buffer);
  const writeStr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 5.2) * Math.min(1, t * 80);
    const tone =
      0.55 * Math.sin(2 * Math.PI * 523.25 * t) +
      0.3 * Math.sin(2 * Math.PI * 659.25 * t) +
      0.15 * Math.sin(2 * Math.PI * 783.99 * t);
    const pcm = Math.max(-32767, Math.min(32767, Math.round(tone * env * 24000)));
    view.setInt16(44 + i * 2, pcm, true);
  }
  return buf;
}

export function convertWavToRes(wavBytes: Uint8Array, codec: 'ima' | 'pcm16' = 'ima'): ResConvertResult {
  if (wavBytes.length < 44) {
    throw new Error('Invalid WAV file: shorter than 44-byte RIFF header');
  }
  const riff = String.fromCharCode(wavBytes[0], wavBytes[1], wavBytes[2], wavBytes[3]);
  const wave = String.fromCharCode(wavBytes[8], wavBytes[9], wavBytes[10], wavBytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Unsupported audio input: expected RIFF/WAVE header');
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  let off = 12;
  let sampleRate = 22050;
  let channels = 1;
  let bitsPerSample = 16;
  let pcmStart = -1;
  let pcmLen = 0;

  while (off + 8 <= wavBytes.length) {
    const id = String.fromCharCode(wavBytes[off], wavBytes[off + 1], wavBytes[off + 2], wavBytes[off + 3]);
    const size = view.getUint32(off + 4, true);
    if (id === 'fmt ' && off + 24 <= wavBytes.length) {
      const fmt = view.getUint16(off + 8, true);
      if (fmt !== 1) throw new Error(`Unsupported WAV format code ${fmt} (only uncompressed PCM is supported)`);
      channels = view.getUint16(off + 10, true);
      sampleRate = view.getUint32(off + 12, true);
      bitsPerSample = view.getUint16(off + 22, true);
    } else if (id === 'data') {
      pcmStart = off + 8;
      pcmLen = Math.min(size, wavBytes.length - pcmStart);
      break;
    }
    off += 8 + size + (size & 1);
  }

  if (pcmStart < 0 || pcmLen <= 0) {
    throw new Error('WAV file contains no audio data chunk');
  }
  if (bitsPerSample !== 16 && bitsPerSample !== 8) {
    throw new Error(`Unsupported WAV bit depth ${bitsPerSample}-bit (expected 8-bit or 16-bit PCM)`);
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameCount = Math.floor(pcmLen / (channels * bytesPerSample));
  const mono = new Int16Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const p = pcmStart + (i * channels + ch) * bytesPerSample;
      const val = bitsPerSample === 16 ? view.getInt16(p, true) : (wavBytes[p] - 128) * 256;
      sum += val;
    }
    mono[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
  }

  let audioBody: Uint8Array;
  let codecId: number;
  if (codec === 'ima') {
    audioBody = encodeImaAdpcm4(mono);
    codecId = 1;
  } else {
    audioBody = new Uint8Array(mono.length * 2);
    const av = new DataView(audioBody.buffer);
    for (let i = 0; i < mono.length; i++) av.setInt16(i * 2, mono[i], true);
    codecId = 0;
  }

  // Payload: codec u8 | channels u8 | sample_rate u32 | sample_count u32 | data
  const payload = new Uint8Array(10 + audioBody.length);
  const pv = new DataView(payload.buffer);
  pv.setUint8(0, codecId);
  pv.setUint8(1, 1);
  pv.setUint32(2, sampleRate, true);
  pv.setUint32(6, mono.length, true);
  payload.set(audioBody, 10);

  return {
    bytes: encodeReverieFile('RVAU', payload, 0),
    codec,
    sampleRate,
    sampleCount: mono.length,
    durationSec: sampleRate > 0 ? mono.length / sampleRate : 0,
  };
}
