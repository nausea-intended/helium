/**
 * Cyrin OS (Reverie) core binary format definitions, constants, CRC-32,
 * and 24-byte ReverieHeader encoder/decoder/verifier.
 */

export const HEADER_SIZE = 24;
export const FORMAT_VERSION = 1;
export const MAX_PNG_PIXELS = 2_097_152;
export const MAX_IRF_FILES = 64;
export const MAX_IRF_PATH_LEN = 120;
export const MAX_IRF_ENTRY_BYTES = 8 * 1024 * 1024;
export const VM_STEP_LIMIT = 100_000;

export type ReverieMagic =
  | 'RVEF'
  | 'RVIF'
  | 'RVAU'
  | 'RVWP'
  | 'RVSL'
  | 'RVCF'
  | 'RVSP'
  | 'RVFN';

export interface FormatInfo {
  ext: string;
  magic: ReverieMagic;
  name: string;
  description: string;
}

export const FORMAT_TABLE: FormatInfo[] = [
  { ext: '.erf', magic: 'RVEF', name: 'Executable Run File', description: 'Sandboxed stack-VM app executable' },
  { ext: '.irf', magic: 'RVIF', name: 'Installable Package', description: 'Signed/checked package unpacked to /apps/<name>/' },
  { ext: '.res', magic: 'RVAU', name: 'Audio Resource', description: 'IMA ADPCM4 or PCM16 audio asset' },
  { ext: '.wpd', magic: 'RVWP', name: 'Wallpaper Bundle', description: 'Wallpaper mood or embedded PNG image bundle' },
  { ext: '.swl', magic: 'RVSL', name: 'Saved Window Layout', description: 'Persisted desktop window geometry layout' },
  { ext: '.cfg', magic: 'RVCF', name: 'Configuration File', description: 'Key/value configuration file' },
  { ext: '.cmd', magic: 'RVSP', name: 'Command Script', description: 'Shell automation command script' },
  { ext: '.fnt', magic: 'RVFN', name: 'Bitmap Font', description: 'Raster bitmap glyph font resource' },
];

export const MAGIC_TO_FORMAT: Record<string, FormatInfo> = Object.fromEntries(
  FORMAT_TABLE.map((f) => [f.magic, f])
);

export const PERMISSION_NAMES = [
  'net_client',
  'fs_shared_read',
  'fs_shared_write',
  'audio_playback',
  'clipboard_read',
  'system_notify',
  'icylinne_pill',
] as const;

export type PermissionName = (typeof PERMISSION_NAMES)[number];

export const PERMISSION_DESCRIPTIONS: Record<PermissionName, string> = {
  net_client: 'Make outbound HTTP requests via reverie_sdk::net',
  fs_shared_read: 'Read files in the shared OS filesystem namespace',
  fs_shared_write: 'Write files in the shared OS filesystem namespace',
  audio_playback: 'Play audio resources (.res) through the audio mixer',
  clipboard_read: 'Read current text contents from the system clipboard',
  system_notify: 'Post toast notifications to the Cyrin OS shell',
  icylinne_pill: 'Display live compact status inside the top pill',
};

export interface CapabilityInfo {
  bit: number;
  mask: number;
  name: string;
  label: string;
}

export const CAPABILITIES: CapabilityInfo[] = [
  { bit: 0, mask: 1 << 0, name: 'display', label: 'Display / UI' },
  { bit: 1, mask: 1 << 1, name: 'storage', label: 'Storage / FS' },
  { bit: 2, mask: 1 << 2, name: 'audio', label: 'Audio' },
  { bit: 3, mask: 1 << 3, name: 'system', label: 'System / Log' },
  { bit: 4, mask: 1 << 4, name: 'input', label: 'Input / Notify' },
  { bit: 5, mask: 1 << 5, name: 'network', label: 'Network' },
];

export interface ReverieHeader {
  magic: string;
  version: number;
  flags: number;
  payloadLen: bigint;
  crc32: number;
  reserved: number;
}

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  file: string;
  line: number;
  column: number;
  message: string;
}

// Precomputed IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function encodeReverieFile(
  magic: ReverieMagic,
  payload: Uint8Array,
  flags = 0,
  version = FORMAT_VERSION
): Uint8Array {
  const out = new Uint8Array(HEADER_SIZE + payload.length);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) {
    out[i] = magic.charCodeAt(i);
  }
  view.setUint16(4, version, true);
  view.setUint16(6, flags, true);
  view.setBigUint64(8, BigInt(payload.length), true);
  view.setUint32(16, crc32(payload), true);
  view.setUint32(20, 0, true);
  out.set(payload, HEADER_SIZE);
  return out;
}

export function parseReverieHeader(bytes: Uint8Array): ReverieHeader | null {
  if (bytes.length < HEADER_SIZE) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  return {
    magic,
    version: view.getUint16(4, true),
    flags: view.getUint16(6, true),
    payloadLen: view.getBigUint64(8, true),
    crc32: view.getUint32(16, true),
    reserved: view.getUint32(20, true),
  };
}

export interface HeaderVerifyResult {
  valid: boolean;
  header: ReverieHeader | null;
  format: FormatInfo | null;
  computedCrc: number | null;
  errors: string[];
  warnings: string[];
}

export function verifyReverieHeader(bytes: Uint8Array): HeaderVerifyResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (bytes.length < HEADER_SIZE) {
    return {
      valid: false,
      header: null,
      format: null,
      computedCrc: null,
      errors: [`File too short for 24-byte ReverieHeader (${bytes.length} bytes)`],
      warnings,
    };
  }
  const header = parseReverieHeader(bytes)!;
  const format = MAGIC_TO_FORMAT[header.magic] ?? null;
  if (!format) {
    errors.push(`Unknown magic "${header.magic.replace(/[^\x20-\x7e]/g, '?')}" (expected RVEF, RVIF, RVAU, RVWP, RVSL, RVCF, RVSP, or RVFN)`);
  }
  if (header.version !== FORMAT_VERSION) {
    errors.push(`Unsupported format version ${header.version} (expected ${FORMAT_VERSION})`);
  }
  if (header.reserved !== 0) {
    warnings.push(`Reserved field is 0x${header.reserved.toString(16).padStart(8, '0')} (expected 0)`);
  }
  const expectedTotal = BigInt(HEADER_SIZE) + header.payloadLen;
  if (BigInt(bytes.length) !== expectedTotal) {
    errors.push(
      `Payload length mismatch: header declares ${header.payloadLen.toString()} bytes, actual payload is ${bytes.length - HEADER_SIZE} bytes`
    );
  }
  const payload = bytes.subarray(HEADER_SIZE, Math.min(bytes.length, HEADER_SIZE + Number(header.payloadLen)));
  const computed = crc32(payload);
  if (computed !== header.crc32) {
    errors.push(
      `CRC-32 mismatch: header 0x${header.crc32.toString(16).toUpperCase().padStart(8, '0')}, computed 0x${computed.toString(16).toUpperCase().padStart(8, '0')}`
    );
  }
  return {
    valid: errors.length === 0,
    header,
    format,
    computedCrc: computed,
    errors,
    warnings,
  };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function toHex(n: number, width = 8): string {
  return `0x${(n >>> 0).toString(16).toUpperCase().padStart(width, '0')}`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Invalid hex string: must contain an even number of hexadecimal characters');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function downloadBytes(bytes: Uint8Array, filename: string, mime = 'application/octet-stream'): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
