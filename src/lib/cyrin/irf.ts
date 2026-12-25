/**
 * .irf (RVIF) package builder, parser, and verifier.
 * Matches Cyrin OS manifest.json rules and reverie-loader/src/irf.rs layout.
 */

import {
  Diagnostic,
  HEADER_SIZE,
  MAX_IRF_ENTRY_BYTES,
  MAX_IRF_FILES,
  MAX_IRF_PATH_LEN,
  PERMISSION_NAMES,
  encodeReverieFile,
  hexToBytes,
  verifyReverieHeader,
} from './formats';

export interface ManifestFileEntry {
  path: string;
  text?: string;
  source?: string;
  hex?: string;
}

export interface PackageManifest {
  name: string;
  version: number;
  permissions?: string[];
  files: ManifestFileEntry[];
}

export interface IrfBuildResult {
  ok: boolean;
  bytes?: Uint8Array;
  diagnostics: Diagnostic[];
  summary?: {
    name: string;
    version: number;
    permissions: string[];
    fileCount: number;
    totalBytes: number;
    entries: Array<{ path: string; size: number }>;
  };
}

export interface ParsedIrf {
  name: string;
  version: number;
  permissions: string[];
  files: Array<{ path: string; data: Uint8Array }>;
}

function findLine(source: string, needle: string): number {
  const lines = source.split('\n');
  const idx = lines.findIndex((l) => l.includes(needle));
  return idx >= 0 ? idx + 1 : 1;
}

function encodeString(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

export function buildIrfFromManifest(
  manifestSource: string,
  resolveSourceFile: (relPath: string) => Uint8Array | null,
  manifestFile = 'manifest.json'
): IrfBuildResult {
  const diagnostics: Diagnostic[] = [];
  let manifest: PackageManifest;
  try {
    manifest = JSON.parse(manifestSource);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    return {
      ok: false,
      diagnostics: [{ severity: 'error', file: manifestFile, line: 1, column: 1, message: `JSON syntax error: ${msg}` }],
    };
  }

  const name = typeof manifest.name === 'string' ? manifest.name : '';
  if (!/^[a-z0-9-_]{1,32}$/.test(name)) {
    diagnostics.push({
      severity: 'error',
      file: manifestFile,
      line: findLine(manifestSource, '"name"'),
      column: 1,
      message: `Package name "${name}" must match ^[a-z0-9-_]{1,32}$ (lowercase alphanumeric, hyphen, underscore)`,
    });
  }

  const version = manifest.version;
  if (!Number.isInteger(version) || version < 1) {
    diagnostics.push({
      severity: 'error',
      file: manifestFile,
      line: findLine(manifestSource, '"version"'),
      column: 1,
      message: `Package version must be an integer >= 1 (got ${String(version)})`,
    });
  }

  const permissions: string[] = [];
  if (Array.isArray(manifest.permissions)) {
    for (const p of manifest.permissions) {
      if (!(PERMISSION_NAMES as readonly string[]).includes(p)) {
        diagnostics.push({
          severity: 'error',
          file: manifestFile,
          line: findLine(manifestSource, `"${p}"`),
          column: 1,
          message: `Unknown permission token "${p}". Valid: ${PERMISSION_NAMES.join(', ')}`,
        });
      } else if (!permissions.includes(p)) {
        permissions.push(p);
      }
    }
  }

  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    diagnostics.push({
      severity: 'error',
      file: manifestFile,
      line: findLine(manifestSource, '"files"'),
      column: 1,
      message: 'manifest.json must declare a non-empty "files" array',
    });
  } else if (manifest.files.length > MAX_IRF_FILES) {
    diagnostics.push({
      severity: 'error',
      file: manifestFile,
      line: findLine(manifestSource, '"files"'),
      column: 1,
      message: `Too many files (${manifest.files.length}); maximum is ${MAX_IRF_FILES}`,
    });
  }

  const packedEntries: Array<{ path: string; data: Uint8Array }> = [];
  const seenPaths = new Set<string>();

  if (Array.isArray(manifest.files)) {
    for (const entry of manifest.files) {
      const rel = typeof entry.path === 'string' ? entry.path : '';
      const line = findLine(manifestSource, rel || '"files"');
      if (!rel || rel.length > MAX_IRF_PATH_LEN) {
        diagnostics.push({
          severity: 'error',
          file: manifestFile,
          line,
          column: 1,
          message: `Entry path "${rel}" must be 1..=${MAX_IRF_PATH_LEN} characters`,
        });
        continue;
      }
      if (rel.startsWith('/') || rel.startsWith('\\') || rel.includes('..') || /^[a-zA-Z]:/.test(rel)) {
        diagnostics.push({
          severity: 'error',
          file: manifestFile,
          line,
          column: 1,
          message: `Entry path "${rel}" must be a clean relative path without ".." or leading slash`,
        });
        continue;
      }
      if (seenPaths.has(rel)) {
        diagnostics.push({
          severity: 'error',
          file: manifestFile,
          line,
          column: 1,
          message: `Duplicate entry path "${rel}"`,
        });
        continue;
      }
      seenPaths.add(rel);

      let data: Uint8Array | null = null;
      if (typeof entry.text === 'string') {
        data = encodeString(entry.text);
      } else if (typeof entry.hex === 'string') {
        try {
          data = hexToBytes(entry.hex);
        } catch (err) {
          diagnostics.push({
            severity: 'error',
            file: manifestFile,
            line,
            column: 1,
            message: err instanceof Error ? err.message : `Invalid hex data for "${rel}"`,
          });
          continue;
        }
      } else if (typeof entry.source === 'string') {
        data = resolveSourceFile(entry.source);
        if (!data) {
          diagnostics.push({
            severity: 'error',
            file: manifestFile,
            line,
            column: 1,
            message: `Source file "${entry.source}" not found in workspace (run Build .erf first if referencing app.erf)`,
          });
          continue;
        }
      } else {
        diagnostics.push({
          severity: 'error',
          file: manifestFile,
          line,
          column: 1,
          message: `Entry "${rel}" must define one of "text", "source", or "hex"`,
        });
        continue;
      }

      if (data.length > MAX_IRF_ENTRY_BYTES) {
        diagnostics.push({
          severity: 'error',
          file: manifestFile,
          line,
          column: 1,
          message: `Entry "${rel}" exceeds 8 MiB limit (${data.length} bytes)`,
        });
        continue;
      }

      packedEntries.push({ path: rel, data });
    }
  }

  if (diagnostics.some((d) => d.severity === 'error')) {
    return { ok: false, diagnostics };
  }

  // Deterministic RVIF payload layout:
  // name_len u16 | version u32 | perm_count u16 | file_count u16
  // | name
  // | permissions: [len u16 | utf8]*
  // | files: [path_len u16 | data_len u32 | path | data]*
  const nameBytes = encodeString(name);
  const permByteList = permissions.map(encodeString);
  const pathByteList = packedEntries.map((e) => encodeString(e.path));

  let payloadLen = 10 + nameBytes.length;
  for (const pb of permByteList) payloadLen += 2 + pb.length;
  for (let i = 0; i < packedEntries.length; i++) {
    payloadLen += 6 + pathByteList[i].length + packedEntries[i].data.length;
  }

  const payload = new Uint8Array(payloadLen);
  const view = new DataView(payload.buffer);
  let off = 0;
  view.setUint16(off, nameBytes.length, true); off += 2;
  view.setUint32(off, version, true); off += 4;
  view.setUint16(off, permByteList.length, true); off += 2;
  view.setUint16(off, packedEntries.length, true); off += 2;
  payload.set(nameBytes, off); off += nameBytes.length;

  for (const pb of permByteList) {
    view.setUint16(off, pb.length, true); off += 2;
    payload.set(pb, off); off += pb.length;
  }

  for (let i = 0; i < packedEntries.length; i++) {
    const pBytes = pathByteList[i];
    const data = packedEntries[i].data;
    view.setUint16(off, pBytes.length, true); off += 2;
    view.setUint32(off, data.length, true); off += 4;
    payload.set(pBytes, off); off += pBytes.length;
    payload.set(data, off); off += data.length;
  }

  const bytes = encodeReverieFile('RVIF', payload, 0);
  return {
    ok: true,
    bytes,
    diagnostics,
    summary: {
      name,
      version,
      permissions,
      fileCount: packedEntries.length,
      totalBytes: bytes.length,
      entries: packedEntries.map((e) => ({ path: e.path, size: e.data.length })),
    },
  };
}

export function parseIrf(bytes: Uint8Array): { parsed?: ParsedIrf; errors: string[]; warnings: string[] } {
  const hdr = verifyReverieHeader(bytes);
  const errors = [...hdr.errors];
  const warnings = [...hdr.warnings];
  if (!hdr.header || hdr.header.magic !== 'RVIF') {
    if (!errors.some((e) => e.includes('magic'))) {
      errors.push(`Expected magic "RVIF", found "${hdr.header?.magic ?? 'none'}"`);
    }
    return { errors, warnings };
  }

  const payload = bytes.subarray(HEADER_SIZE);
  if (payload.length < 10) {
    errors.push(`RVIF payload too small (${payload.length} bytes)`);
    return { errors, warnings };
  }

  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const decoder = new TextDecoder();
  let off = 0;
  const nameLen = view.getUint16(off, true); off += 2;
  const version = view.getUint32(off, true); off += 4;
  const permCount = view.getUint16(off, true); off += 2;
  const fileCount = view.getUint16(off, true); off += 2;

  if (off + nameLen > payload.length) {
    errors.push('Truncated package name in RVIF payload');
    return { errors, warnings };
  }
  const name = decoder.decode(payload.subarray(off, off + nameLen)); off += nameLen;
  if (!/^[a-z0-9-_]{1,32}$/.test(name)) {
    errors.push(`Invalid package name "${name}"`);
  }
  if (version < 1) {
    errors.push(`Invalid package version ${version}`);
  }
  if (fileCount > MAX_IRF_FILES) {
    errors.push(`Package file count ${fileCount} exceeds ${MAX_IRF_FILES}`);
  }

  const permissions: string[] = [];
  for (let i = 0; i < permCount; i++) {
    if (off + 2 > payload.length) {
      errors.push('Truncated permissions table');
      return { errors, warnings };
    }
    const len = view.getUint16(off, true); off += 2;
    if (off + len > payload.length) {
      errors.push('Truncated permission string');
      return { errors, warnings };
    }
    const token = decoder.decode(payload.subarray(off, off + len)); off += len;
    if (!(PERMISSION_NAMES as readonly string[]).includes(token)) {
      warnings.push(`Unknown permission token "${token}"`);
    }
    permissions.push(token);
  }

  const files: Array<{ path: string; data: Uint8Array }> = [];
  for (let i = 0; i < fileCount; i++) {
    if (off + 6 > payload.length) {
      errors.push(`Truncated file entry header #${i}`);
      return { errors, warnings };
    }
    const pathLen = view.getUint16(off, true); off += 2;
    const dataLen = view.getUint32(off, true); off += 4;
    if (off + pathLen + dataLen > payload.length) {
      errors.push(`Truncated file entry payload #${i}`);
      return { errors, warnings };
    }
    const path = decoder.decode(payload.subarray(off, off + pathLen)); off += pathLen;
    const data = payload.slice(off, off + dataLen); off += dataLen;
    if (path.length > MAX_IRF_PATH_LEN || path.startsWith('/') || path.includes('..')) {
      errors.push(`Unsafe or invalid package entry path "${path}"`);
    }
    files.push({ path, data });
  }

  return { parsed: { name, version, permissions, files }, errors, warnings };
}
