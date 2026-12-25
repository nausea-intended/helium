import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Play,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  CAPABILITIES,
  downloadBytes,
  formatBytes,
  toHex,
  verifyReverieHeader,
} from '../lib/cyrin/formats';
import { parseErf, runErfInVm, VmRunResult } from '../lib/cyrin/erf';
import { parseIrf } from '../lib/cyrin/irf';
import { parseIcoDIB, parseWpd } from '../lib/cyrin/converters';

export interface InspectableArtifact {
  name: string;
  bytes: Uint8Array;
}

interface BinaryInspectorProps {
  artifacts: InspectableArtifact[];
  onLog: (level: 'info' | 'ok' | 'warn' | 'error', text: string) => void;
}

export const BinaryInspector: React.FC<BinaryInspectorProps> = ({ artifacts, onLog }) => {
  const [uploaded, setUploaded] = React.useState<InspectableArtifact | null>(null);
  const [selectedName, setSelectedName] = React.useState<string>('');
  const [grantedCaps, setGrantedCaps] = React.useState<number>(0b111111);
  const [vmRun, setVmRun] = React.useState<VmRunResult | null>(null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  const allItems = React.useMemo(
    () => (uploaded ? [uploaded, ...artifacts] : artifacts),
    [uploaded, artifacts]
  );

  const current = React.useMemo(() => {
    if (!allItems.length) return null;
    return allItems.find((a) => a.name === selectedName) ?? allItems[0];
  }, [allItems, selectedName]);

  React.useEffect(() => {
    setVmRun(null);
  }, [current?.name]);

  const handleUpload = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    setUploaded({ name: file.name, bytes });
    setSelectedName(file.name);
    onLog('info', `Loaded "${file.name}" (${formatBytes(bytes.length)}) into Binary Inspector`);
  };

  const lower = current?.name.toLowerCase() ?? '';
  const isIco = lower.endsWith('.ico');
  const headerCheck = current && !isIco ? verifyReverieHeader(current.bytes) : null;
  const erfParsed = current && headerCheck?.header?.magic === 'RVEF' ? parseErf(current.bytes) : null;
  const irfParsed = current && headerCheck?.header?.magic === 'RVIF' ? parseIrf(current.bytes) : null;
  const wpdParsed = current && headerCheck?.header?.magic === 'RVWP' ? parseWpd(current.bytes) : null;
  const icoParsed = current && isIco ? parseIcoDIB(current.bytes, true) : null;

  const wpdPreviewUrl = React.useMemo(() => {
    if (!wpdParsed?.pngBytes) return null;
    const copy = new Uint8Array(wpdParsed.pngBytes.byteLength);
    copy.set(wpdParsed.pngBytes);
    return URL.createObjectURL(new Blob([copy], { type: 'image/png' }));
  }, [wpdParsed?.pngBytes]);

  React.useEffect(() => {
    return () => {
      if (wpdPreviewUrl) URL.revokeObjectURL(wpdPreviewUrl);
    };
  }, [wpdPreviewUrl]);

  const runCurrentErf = () => {
    if (!erfParsed?.parsed) return;
    const res = runErfInVm(erfParsed.parsed, grantedCaps);
    setVmRun(res);
    onLog(
      res.ok ? 'ok' : 'error',
      res.ok
        ? `VM executed ${current?.name} cleanly (${res.steps} steps)`
        : `VM error in ${current?.name}: ${res.error}`
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Binary Inspector & VM</h1>
            <p className="text-xs text-[#9D9D9D] mt-1">
              Verify 24-byte <span className="font-mono">ReverieHeader</span> magic, version, CRC-32, package entries, ICO DIB tables, and run <span className="font-mono">.erf</span> bytecode.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".erf,.irf,.wpd,.res,.ico,.swl,.cfg,.cmd,.fnt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#252526] hover:bg-[#2A2D2E] border border-[#3C3C3C] text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Inspect local binary
            </button>
          </div>
        </div>

        {/* Artifact selector */}
        {allItems.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {allItems.map((it) => (
              <button
                key={it.name}
                type="button"
                onClick={() => setSelectedName(it.name)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono border cursor-pointer transition-colors ${
                  current?.name === it.name
                    ? 'bg-[#0078D4]/20 border-[#0078D4] text-[#9CDCFE]'
                    : 'bg-[#252526] border-[#2B2B2B] text-[#9D9D9D] hover:text-[#CCCCCC]'
                }`}
              >
                {it.name} · {formatBytes(it.bytes.length)}
              </button>
            ))}
          </div>
        )}

        {!current ? (
          <div className="p-10 rounded-xl bg-[#252526] border border-[#2B2B2B] text-center space-y-3">
            <ShieldCheck className="w-8 h-8 text-[#0078D4] mx-auto opacity-80" />
            <div className="text-sm font-medium text-[#CCCCCC]">No binary artifact selected</div>
            <p className="text-xs text-[#9D9D9D] max-w-md mx-auto">
              Run Build .erf or Pack .irf on your active workspace, convert an image in Image Studio, or upload any local Cyrin OS binary file to verify it.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Reverie Header Verification Card */}
            {headerCheck && (
              <div className="p-5 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {headerCheck.valid ? (
                      <CheckCircle2 className="w-5 h-5 text-[#34D399]" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-[#F87171]" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-[#CCCCCC]">
                        {current.name} · {headerCheck.valid ? 'Verification passed' : 'Verification failed'}
                      </div>
                      <div className="text-xs text-[#9D9D9D]">
                        {headerCheck.format ? `${headerCheck.format.name} (${headerCheck.format.ext})` : 'Unknown format'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadBytes(current.bytes, current.name)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                </div>

                {headerCheck.header && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-3 border-t border-[#2B2B2B] text-xs">
                    <Field label="Magic" value={headerCheck.header.magic} />
                    <Field label="Version" value={String(headerCheck.header.version)} />
                    <Field label="Flags" value={toHex(headerCheck.header.flags, 4)} />
                    <Field label="Payload Len" value={`${headerCheck.header.payloadLen.toString()} B`} />
                    <Field label="Header CRC-32" value={toHex(headerCheck.header.crc32)} />
                    <Field label="Computed CRC-32" value={headerCheck.computedCrc !== null ? toHex(headerCheck.computedCrc) : '—'} />
                  </div>
                )}

                {headerCheck.errors.map((err, i) => (
                  <div key={i} className="text-xs text-[#F87171]">{err}</div>
                ))}
                {headerCheck.warnings.map((w, i) => (
                  <div key={i} className="text-xs text-[#FBBF24]">{w}</div>
                ))}
              </div>
            )}

            {/* .erf Disassembly & VM Runner */}
            {erfParsed?.parsed && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 p-5 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">RVEF Bytecode Disassembly</h2>
                    <span className="text-xs font-mono text-[#8A8A8A] tabular-nums">
                      {erfParsed.parsed.code.length} B code
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#181818] border border-[#2B2B2B] divide-y divide-[#252526] font-mono text-xs overflow-hidden">
                    {erfParsed.parsed.disassembly.map((ins) => (
                      <div key={ins.index} className="px-3 py-1.5 flex items-center gap-3 tabular-nums">
                        <span className="text-[#55637A] w-8">#{ins.index.toString().padStart(2, '0')}</span>
                        <span className="text-[#C4B5FD] w-28">{ins.mnemonic}</span>
                        <span className="text-[#FCD34D] w-16">{ins.imm}</span>
                        <span className="text-[#A7F3D0] truncate">{ins.note || ''}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 p-5 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Sandbox VM Runner</h2>
                    <button
                      type="button"
                      onClick={runCurrentErf}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0078D4] hover:bg-[#1F8AD2] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Run in VM
                    </button>
                  </div>
                  <div className="space-y-2">
                    <div className="text-[11px] text-[#9D9D9D]">Granted capabilities</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {CAPABILITIES.map((c) => {
                        const checked = (grantedCaps & c.mask) !== 0;
                        return (
                          <label key={c.bit} className="flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setGrantedCaps((prev) => prev ^ c.mask)}
                              className="accent-[#0078D4]"
                            />
                            <span>{c.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  {vmRun && (
                    <div className="pt-3 border-t border-[#2B2B2B] space-y-2 font-mono text-xs">
                      <div className={vmRun.ok ? 'text-[#34D399]' : 'text-[#F87171]'}>
                        {vmRun.ok ? `Halted cleanly · ${vmRun.steps} steps` : vmRun.error}
                      </div>
                      {vmRun.output.length > 0 && (
                        <pre className="p-2.5 rounded bg-[#181818] border border-[#2B2B2B] text-[#CCCCCC] whitespace-pre-wrap">
                          {vmRun.output.join('')}
                        </pre>
                      )}
                      {vmRun.syscalls.length > 0 && (
                        <div className="text-[#C4B5FD]">{vmRun.syscalls.join(', ')}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* .irf Package Contents */}
            {irfParsed?.parsed && (
              <div className="p-5 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Package: {irfParsed.parsed.name} (version {irfParsed.parsed.version})
                    </h2>
                    <div className="text-xs text-[#9D9D9D] mt-0.5">
                      Permissions: {irfParsed.parsed.permissions.length ? irfParsed.parsed.permissions.join(' · ') : 'none'}
                    </div>
                  </div>
                  <div className="text-xs text-[#8A8A8A] tabular-nums">
                    Unpacks to /apps/{irfParsed.parsed.name}/
                  </div>
                </div>
                <div className="divide-y divide-[#2B2B2B] border border-[#2B2B2B] rounded-lg overflow-hidden">
                  {irfParsed.parsed.files.map((f) => (
                    <div key={f.path} className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#181818]">
                      <span className="font-mono text-xs text-[#CCCCCC]">{f.path}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs text-[#8A8A8A] tabular-nums">
                          {formatBytes(f.data.length)}
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadBytes(f.data, f.path.split('/').pop() || f.path)}
                          className="text-xs text-[#3794FF] hover:underline cursor-pointer"
                        >
                          Extract
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* .wpd Wallpaper Preview */}
            {wpdParsed?.valid && (
              <div className="p-5 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Wallpaper: {wpdParsed.title}</h2>
                  <span className="text-xs font-mono text-[#9D9D9D] tabular-nums">
                    {wpdParsed.width}×{wpdParsed.height} px
                  </span>
                </div>
                {wpdPreviewUrl && (
                  <img
                    src={wpdPreviewUrl}
                    alt={wpdParsed.title || 'WPD wallpaper preview'}
                    className="max-h-72 rounded-lg border border-[#2B2B2B] object-contain"
                  />
                )}
              </div>
            )}

            {/* .ico DIB Frame Table */}
            {icoParsed && (
              <div className="p-5 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-4">
                <div className="flex items-center gap-2">
                  {icoParsed.valid ? (
                    <CheckCircle2 className="w-5 h-5 text-[#34D399]" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-[#F87171]" />
                  )}
                  <h2 className="text-sm font-semibold">
                    ICO Icon Container · {icoParsed.frames.length} frame(s)
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-[#8A8A8A] border-b border-[#2B2B2B]">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Preview</th>
                        <th className="py-2 pr-4 font-medium">Dimensions</th>
                        <th className="py-2 pr-4 font-medium">Bit Depth</th>
                        <th className="py-2 pr-4 font-medium">DIB Check</th>
                        <th className="py-2 pr-4 font-medium">Alpha</th>
                        <th className="py-2 text-right font-medium">Bytes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2B2B2B] tabular-nums">
                      {icoParsed.frames.map((fr, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-4">
                            {fr.previewDataUrl ? (
                              <img
                                src={fr.previewDataUrl}
                                alt={`${fr.width}x${fr.height}`}
                                className="w-7 h-7 checkerboard rounded border border-[#3C3C3C] object-contain"
                              />
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 pr-4 font-mono">{fr.width}×{fr.height}</td>
                          <td className="py-2 pr-4 font-mono">{fr.bitCount}-bit</td>
                          <td className="py-2 pr-4">{fr.validDib ? 'Valid BGRA DIB' : 'PNG / Non-DIB'}</td>
                          <td className="py-2 pr-4">{fr.hasTransparency ? 'Transparent pixels' : 'Opaque'}</td>
                          <td className="py-2 text-right font-mono text-[#9D9D9D]">{formatBytes(fr.bytesInRes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const Field: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div className="text-[11px] text-[#8A8A8A]">{label}</div>
    <div className="text-xs font-mono text-[#CCCCCC] mt-0.5 tabular-nums">{value}</div>
  </div>
);
