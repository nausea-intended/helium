/**
 * .erf (RVEF) compiler, parser, disassembler, and sandboxed stack VM runner.
 * Matches Cyrin OS reverie-loader/src/erf.rs and src/vm.rs specification.
 */

import {
  CAPABILITIES,
  Diagnostic,
  HEADER_SIZE,
  VM_STEP_LIMIT,
  encodeReverieFile,
  verifyReverieHeader,
} from './formats';

export const VM_OPCODES = [
  { code: 0, name: 'halt', doc: 'Stop execution cleanly' },
  { code: 1, name: 'emit', doc: 'Emit null-terminated UTF-8 string at code[imm]' },
  { code: 2, name: 'push', doc: 'Push 32-bit signed immediate imm onto stack' },
  { code: 3, name: 'add', doc: 'Pop b, a and push a + b' },
  { code: 4, name: 'sub', doc: 'Pop b, a and push a - b' },
  { code: 5, name: 'mul', doc: 'Pop b, a and push a * b' },
  { code: 6, name: 'print_int', doc: 'Pop top integer and emit formatted decimal' },
  { code: 7, name: 'require_cap', doc: 'Abort if capability bit imm is not granted' },
  { code: 8, name: 'jmp', doc: 'Jump to instruction index imm' },
  { code: 9, name: 'jz', doc: 'Pop value; jump to instruction index imm if 0' },
  { code: 10, name: 'dup', doc: 'Duplicate top of stack' },
  { code: 11, name: 'pop', doc: 'Discard top of stack' },
  { code: 12, name: 'syscall', doc: 'Invoke VM syscall imm with top stack argument' },
] as const;

export const OPCODE_BY_NAME: Record<string, number> = Object.fromEntries(
  VM_OPCODES.map((o) => [o.name, o.code])
);

export const OPCODE_BY_CODE: Record<number, string> = Object.fromEntries(
  VM_OPCODES.map((o) => [o.code, o.name])
);

export interface AppJsonInstruction {
  op: string | number;
  imm?: number;
  text?: string;
}

export interface AppJsonSpec {
  name: string;
  flags?: number;
  required_caps?: number | string[];
  emit?: string | string[];
  instructions?: AppJsonInstruction[];
  code_hex?: string;
}

export interface ErfBuildResult {
  ok: boolean;
  bytes?: Uint8Array;
  diagnostics: Diagnostic[];
  summary?: {
    name: string;
    flags: number;
    requiredCaps: number;
    codeLen: number;
    instructionCount: number;
    totalBytes: number;
  };
}

export interface ParsedErf {
  name: string;
  flags: number;
  requiredCaps: number;
  code: Uint8Array;
  disassembly: DisassembledInstruction[];
}

export interface DisassembledInstruction {
  index: number;
  offset: number;
  opcode: number;
  mnemonic: string;
  imm: number;
  note?: string;
}

export interface VmRunResult {
  ok: boolean;
  halted: boolean;
  steps: number;
  output: string[];
  syscalls: string[];
  stack: number[];
  error?: string;
  trace: string[];
}

const CAP_BY_NAME: Record<string, number> = Object.fromEntries(
  CAPABILITIES.map((c) => [c.name, c.mask])
);

function findJsonLine(source: string, key: string): number {
  const lines = source.split('\n');
  const needle = `"${key}"`;
  const idx = lines.findIndex((l) => l.includes(needle));
  return idx >= 0 ? idx + 1 : 1;
}

function resolveCapMask(input: number | string[] | undefined, file: string, source: string, diags: Diagnostic[]): number {
  if (input === undefined) return 0;
  if (typeof input === 'number') {
    if (!Number.isInteger(input) || input < 0 || input > 0xff) {
      diags.push({
        severity: 'error',
        file,
        line: findJsonLine(source, 'required_caps'),
        column: 1,
        message: `Invalid required_caps bitmask ${input} (expected 0..255)`,
      });
    }
    return input >>> 0;
  }
  if (Array.isArray(input)) {
    let mask = 0;
    for (const token of input) {
      const m = CAP_BY_NAME[String(token).toLowerCase()];
      if (!m) {
        diags.push({
          severity: 'error',
          file,
          line: findJsonLine(source, 'required_caps'),
          column: 1,
          message: `Unknown capability "${token}". Valid: ${CAPABILITIES.map((c) => c.name).join(', ')}`,
        });
      } else {
        mask |= m;
      }
    }
    return mask >>> 0;
  }
  diags.push({
    severity: 'error',
    file,
    line: findJsonLine(source, 'required_caps'),
    column: 1,
    message: 'required_caps must be an integer bitmask or array of capability names',
  });
  return 0;
}

function readCString(code: Uint8Array, offset: number): string {
  if (offset < 0 || offset >= code.length) return '';
  let end = offset;
  while (end < code.length && code[end] !== 0 && end - offset < 256) {
    end++;
  }
  return new TextDecoder().decode(code.subarray(offset, end));
}

export function buildErfFromJson(source: string, file = 'app.json'): ErfBuildResult {
  const diagnostics: Diagnostic[] = [];
  let spec: AppJsonSpec;
  try {
    spec = JSON.parse(source);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    const posMatch = /position (\d+)/.exec(msg);
    let line = 1;
    let column = 1;
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const before = source.slice(0, pos).split('\n');
      line = before.length;
      column = before[before.length - 1].length + 1;
    }
    return {
      ok: false,
      diagnostics: [{ severity: 'error', file, line, column, message: `JSON syntax error: ${msg}` }],
    };
  }

  const encoder = new TextEncoder();
  const name = typeof spec.name === 'string' ? spec.name.trim() : '';
  const nameBytes = encoder.encode(name);
  if (nameBytes.length < 1 || nameBytes.length > 64) {
    diagnostics.push({
      severity: 'error',
      file,
      line: findJsonLine(source, 'name'),
      column: 1,
      message: `App name must be 1..=64 UTF-8 bytes (got ${nameBytes.length})`,
    });
  }

  const flags = typeof spec.flags === 'number' ? spec.flags >>> 0 : 0;
  if ((flags & 1) !== 0) {
    diagnostics.push({
      severity: 'warning',
      file,
      line: findJsonLine(source, 'flags'),
      column: 1,
      message: 'flags bit 0 (native) is currently denied at run time on Cyrin OS; leave 0 for VM execution',
    });
  }

  const requiredCaps = resolveCapMask(spec.required_caps, file, source, diagnostics);

  // Build code blob: 8-byte instructions + optional string pool aligned to 8 bytes
  let codeBytes: Uint8Array;
  let instructionCount = 0;

  if (Array.isArray(spec.instructions) && spec.instructions.length > 0) {
    const instList = spec.instructions;
    instructionCount = instList.length;
    const stringPoolParts: Uint8Array[] = [];
    const instStartLen = instList.length * 8;
    let stringCursor = instStartLen;

    const encodedInsts: Array<{ op: number; imm: number }> = [];
    for (let i = 0; i < instList.length; i++) {
      const ins = instList[i];
      const opNum =
        typeof ins.op === 'number'
          ? ins.op
          : OPCODE_BY_NAME[String(ins.op ?? '').toLowerCase()];

      if (opNum === undefined || opNum < 0 || opNum > 12) {
        diagnostics.push({
          severity: 'error',
          file,
          line: findJsonLine(source, 'instructions'),
          column: 1,
          message: `Instruction [${i}]: unknown opcode "${ins.op}". Valid: ${VM_OPCODES.map((o) => o.name).join(', ')}`,
        });
        encodedInsts.push({ op: 0, imm: 0 });
        continue;
      }

      if (opNum === 1 && typeof ins.text === 'string') {
        const strBytes = encoder.encode(ins.text + '\0');
        encodedInsts.push({ op: 1, imm: stringCursor });
        stringPoolParts.push(strBytes);
        stringCursor += strBytes.length;
      } else {
        encodedInsts.push({ op: opNum, imm: (ins.imm ?? 0) | 0 });
      }
    }

    // Pad total code blob to multiple of 8 bytes (required by .erf format)
    const rawTotal = stringCursor;
    const alignedTotal = Math.ceil(rawTotal / 8) * 8;
    codeBytes = new Uint8Array(alignedTotal);
    const view = new DataView(codeBytes.buffer);
    encodedInsts.forEach((ins, i) => {
      view.setUint32(i * 8, ins.op >>> 0, true);
      view.setInt32(i * 8 + 4, ins.imm | 0, true);
    });
    let offset = instStartLen;
    for (const part of stringPoolParts) {
      codeBytes.set(part, offset);
      offset += part.length;
    }
  } else if (spec.emit !== undefined) {
    const lines = Array.isArray(spec.emit) ? spec.emit : [String(spec.emit)];
    const insts: Array<{ op: number; imm: number }> = [];
    if (requiredCaps > 0) {
      for (const cap of CAPABILITIES) {
        if ((requiredCaps & cap.mask) !== 0) {
          insts.push({ op: 7, imm: cap.bit });
        }
      }
    }
    const instCount = insts.length + lines.length + 1;
    let strCursor = instCount * 8;
    const parts: Uint8Array[] = [];
    for (const line of lines) {
      const b = encoder.encode(line + '\0');
      insts.push({ op: 1, imm: strCursor });
      parts.push(b);
      strCursor += b.length;
    }
    insts.push({ op: 0, imm: 0 });
    instructionCount = insts.length;
    const aligned = Math.ceil(strCursor / 8) * 8;
    codeBytes = new Uint8Array(aligned);
    const view = new DataView(codeBytes.buffer);
    insts.forEach((ins, i) => {
      view.setUint32(i * 8, ins.op >>> 0, true);
      view.setInt32(i * 8 + 4, ins.imm | 0, true);
    });
    let off = instCount * 8;
    for (const p of parts) {
      codeBytes.set(p, off);
      off += p.length;
    }
  } else {
    // Default minimal valid program: emit greeting + halt
    const greeting = encoder.encode(`${name || 'app'}: ready\0`);
    instructionCount = 2;
    const aligned = Math.ceil((16 + greeting.length) / 8) * 8;
    codeBytes = new Uint8Array(aligned);
    const view = new DataView(codeBytes.buffer);
    view.setUint32(0, 1, true); // emit
    view.setInt32(4, 16, true); // offset 16
    view.setUint32(8, 0, true); // halt
    view.setInt32(12, 0, true);
    codeBytes.set(greeting, 16);
    diagnostics.push({
      severity: 'info',
      file,
      line: 1,
      column: 1,
      message: 'No "instructions" or "emit" specified; synthesized minimal greeting + halt program',
    });
  }

  if (codeBytes.length === 0 || codeBytes.length % 8 !== 0) {
    diagnostics.push({
      severity: 'error',
      file,
      line: 1,
      column: 1,
      message: `Code length (${codeBytes.length}) must be > 0 and a multiple of 8 bytes`,
    });
  }

  if (diagnostics.some((d) => d.severity === 'error')) {
    return { ok: false, diagnostics };
  }

  // Payload: name_len u16 | flags u32 | required_caps u32 | code_len u32 | name | code
  const payload = new Uint8Array(14 + nameBytes.length + codeBytes.length);
  const pv = new DataView(payload.buffer);
  pv.setUint16(0, nameBytes.length, true);
  pv.setUint32(2, flags, true);
  pv.setUint32(6, requiredCaps, true);
  pv.setUint32(10, codeBytes.length, true);
  payload.set(nameBytes, 14);
  payload.set(codeBytes, 14 + nameBytes.length);

  const bytes = encodeReverieFile('RVEF', payload, 0);
  return {
    ok: true,
    bytes,
    diagnostics,
    summary: {
      name,
      flags,
      requiredCaps,
      codeLen: codeBytes.length,
      instructionCount,
      totalBytes: bytes.length,
    },
  };
}

export function parseErf(bytes: Uint8Array): { parsed?: ParsedErf; errors: string[]; warnings: string[] } {
  const hdr = verifyReverieHeader(bytes);
  const errors = [...hdr.errors];
  const warnings = [...hdr.warnings];
  if (!hdr.header || hdr.header.magic !== 'RVEF') {
    if (!errors.some((e) => e.includes('magic'))) {
      errors.push(`Expected magic "RVEF", found "${hdr.header?.magic ?? 'none'}"`);
    }
    return { errors, warnings };
  }
  const payload = bytes.subarray(HEADER_SIZE);
  if (payload.length < 14) {
    errors.push(`RVEF payload too small (${payload.length} bytes, minimum 14)`);
    return { errors, warnings };
  }
  const pv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const nameLen = pv.getUint16(0, true);
  const flags = pv.getUint32(2, true);
  const requiredCaps = pv.getUint32(6, true);
  const codeLen = pv.getUint32(10, true);
  if (nameLen < 1 || nameLen > 64) {
    errors.push(`Invalid app name_len ${nameLen} (must be 1..=64)`);
  }
  if (codeLen === 0 || codeLen % 8 !== 0) {
    errors.push(`Invalid code_len ${codeLen} (must be > 0 and multiple of 8)`);
  }
  if (14 + nameLen + codeLen > payload.length) {
    errors.push(`Truncated RVEF payload: need ${14 + nameLen + codeLen} bytes, have ${payload.length}`);
    return { errors, warnings };
  }
  if ((flags & 1) !== 0) {
    warnings.push('flags bit 0 (native) is set; Cyrin OS VM denies native execution at run time');
  }
  const name = new TextDecoder().decode(payload.subarray(14, 14 + nameLen));
  const code = payload.subarray(14 + nameLen, 14 + nameLen + codeLen);
  const cv = new DataView(code.buffer, code.byteOffset, code.byteLength);

  // Stop disassembly cleanly when we enter string data after halt/emit pool boundary
  const disassembly: DisassembledInstruction[] = [];
  const maxInst = Math.floor(code.length / 8);
  let seenStringOffset = code.length;
  for (let i = 0; i < maxInst; i++) {
    const offset = i * 8;
    if (offset >= seenStringOffset) break;
    const opcode = cv.getUint32(offset, true);
    const imm = cv.getInt32(offset + 4, true);
    const mnemonic = OPCODE_BY_CODE[opcode];
    if (!mnemonic) break;
    let note: string | undefined;
    if (opcode === 1 && imm >= 0 && imm < code.length) {
      seenStringOffset = Math.min(seenStringOffset, imm);
      note = JSON.stringify(readCString(code, imm));
    } else if (opcode === 7) {
      const cap = CAPABILITIES.find((c) => c.bit === imm);
      note = cap ? cap.label : `bit ${imm}`;
    } else if (opcode === 8 || opcode === 9) {
      note = `-> #${imm}`;
    }
    disassembly.push({ index: i, offset, opcode, mnemonic, imm, note });
    if (opcode === 0 && i + 1 < maxInst) {
      // Check if next instruction is after a jump target or is just string pool
      const nextOp = cv.getUint32((i + 1) * 8, true);
      if (nextOp > 12) break;
    }
  }

  return {
    parsed: { name, flags, requiredCaps, code, disassembly },
    errors,
    warnings,
  };
}

export function runErfInVm(erf: ParsedErf, grantedCapsMask: number): VmRunResult {
  const cv = new DataView(erf.code.buffer, erf.code.byteOffset, erf.code.byteLength);
  const maxInst = Math.floor(erf.code.length / 8);
  const stack: number[] = [];
  const output: string[] = [];
  const syscalls: string[] = [];
  const trace: string[] = [];
  let pc = 0;
  let steps = 0;

  if ((erf.flags & 1) !== 0) {
    return {
      ok: false,
      halted: false,
      steps: 0,
      output,
      syscalls,
      stack,
      error: 'Execution denied: native flag (bit 0) is not permitted in the Cyrin VM',
      trace,
    };
  }

  while (steps < VM_STEP_LIMIT) {
    if (pc < 0 || pc >= maxInst) {
      return {
        ok: false,
        halted: false,
        steps,
        output,
        syscalls,
        stack,
        error: `Program counter out of bounds: pc=${pc} (max ${maxInst - 1})`,
        trace,
      };
    }
    const op = cv.getUint32(pc * 8, true);
    const imm = cv.getInt32(pc * 8 + 4, true);
    steps++;
    const name = OPCODE_BY_CODE[op] ?? `op_${op}`;
    if (trace.length < 64) {
      trace.push(`#${pc.toString().padStart(2, '0')} ${name} ${imm}`);
    }

    switch (op) {
      case 0: // halt
        return { ok: true, halted: true, steps, output, syscalls, stack, trace };
      case 1: { // emit
        const str = readCString(erf.code, imm);
        output.push(str);
        pc++;
        break;
      }
      case 2: // push
        stack.push(imm | 0);
        pc++;
        break;
      case 3: { // add
        if (stack.length < 2) return fail('Stack underflow on add');
        const b = stack.pop()!;
        const a = stack.pop()!;
        stack.push((a + b) | 0);
        pc++;
        break;
      }
      case 4: { // sub
        if (stack.length < 2) return fail('Stack underflow on sub');
        const b = stack.pop()!;
        const a = stack.pop()!;
        stack.push((a - b) | 0);
        pc++;
        break;
      }
      case 5: { // mul
        if (stack.length < 2) return fail('Stack underflow on mul');
        const b = stack.pop()!;
        const a = stack.pop()!;
        stack.push(Math.imul(a, b));
        pc++;
        break;
      }
      case 6: { // print_int
        if (stack.length < 1) return fail('Stack underflow on print_int');
        output.push(String(stack.pop()!));
        pc++;
        break;
      }
      case 7: { // require_cap
        const mask = 1 << imm;
        if ((grantedCapsMask & mask) === 0) {
          const capName = CAPABILITIES.find((c) => c.bit === imm)?.label ?? `bit ${imm}`;
          return fail(`Missing required capability: ${capName} (bit ${imm})`);
        }
        pc++;
        break;
      }
      case 8: // jmp
        pc = imm;
        break;
      case 9: { // jz
        if (stack.length < 1) return fail('Stack underflow on jz');
        const val = stack.pop()!;
        pc = val === 0 ? imm : pc + 1;
        break;
      }
      case 10: { // dup
        if (stack.length < 1) return fail('Stack underflow on dup');
        stack.push(stack[stack.length - 1]);
        pc++;
        break;
      }
      case 11: { // pop
        if (stack.length < 1) return fail('Stack underflow on pop');
        stack.pop();
        pc++;
        break;
      }
      case 12: { // syscall
        const arg = stack.length > 0 ? stack[stack.length - 1] : 0;
        syscalls.push(`syscall(${imm}, arg=${arg})`);
        pc++;
        break;
      }
      default:
        return fail(`Illegal opcode ${op} at pc=${pc}`);
    }
  }

  return fail(`Step limit exceeded (${VM_STEP_LIMIT} steps)`);

  function fail(error: string): VmRunResult {
    return { ok: false, halted: false, steps, output, syscalls, stack, error, trace };
  }
}
