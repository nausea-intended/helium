import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderPlus,
  Image as ImageIcon,
  Music,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_ICO_SIZES,
  IcoFrameVerify,
  LoadedImageInfo,
  convertImageToIco,
  convertImageToPng,
  convertImageToWpd,
  convertWavToRes,
  loadImageFromFile,
} from '../lib/cyrin/converters';
import { MAX_PNG_PIXELS, downloadBytes, formatBytes } from '../lib/cyrin/formats';

interface ImageStudioProps {
  onSaveBinaryToWorkspace: (filename: string, bytes: Uint8Array, mime: string) => void;
  onLog: (level: 'info' | 'ok' | 'warn' | 'error', text: string) => void;
  hasWorkspace: boolean;
}

interface GeneratedArtifact {
  id: string;
  filename: string;
  kind: 'ico' | 'png' | 'wpd' | 'res';
  bytes: Uint8Array;
  mime: string;
  summary: string;
  verified: boolean;
  details: string[];
  icoFrames?: IcoFrameVerify[];
  previewUrl?: string;
}

export const ImageStudio: React.FC<ImageStudioProps> = ({
  onSaveBinaryToWorkspace,
  onLog,
  hasWorkspace,
}) => {
  const [mode, setMode] = React.useState<'image' | 'audio'>('image');
  const [imageInfo, setImageInfo] = React.useState<LoadedImageInfo | null>(null);
  const [imageUrl, setImageUrl] = React.useState<string>('');
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Conversion options
  const [selectedSizes, setSelectedSizes] = React.useState<number[]>(DEFAULT_ICO_SIZES);
  const [roundedMask, setRoundedMask] = React.useState(false);
  const [pngMaxWidth, setPngMaxWidth] = React.useState<number>(1280);
  const [wpdTitle, setWpdTitle] = React.useState('');
  const [outputs, setOutputs] = React.useState<GeneratedArtifact[]>([]);

  // Audio options
  const [wavBytes, setWavBytes] = React.useState<Uint8Array | null>(null);
  const [wavName, setWavName] = React.useState<string>('');
  const [audioCodec, setAudioCodec] = React.useState<'ima' | 'pcm16'>('ima');
  const [audioPreviewUrl, setAudioPreviewUrl] = React.useState<string | null>(null);

  const imgInputRef = React.useRef<HTMLInputElement | null>(null);
  const wavInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleLoadImageFile = async (file: File) => {
    setError(null);
    try {
      const info = await loadImageFromFile(file);
      const url = URL.createObjectURL(file);
      setImageInfo(info);
      setImageUrl(url);
      setWpdTitle(file.name.replace(/\.[^.]+$/, ''));
      onLog('info', `Loaded image "${file.name}" (${info.width}×${info.height}, ${formatBytes(file.size)})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unsupported image file';
      setError(msg);
      onLog('error', msg);
    }
  };

  const toggleSize = (s: number) => {
    setSelectedSizes((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s].sort((a, b) => a - b)
    );
  };

  const baseStem = (imageInfo?.name || 'asset').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9-_]+/g, '-');

  const runConvertIco = () => {
    if (!imageInfo) return;
    setError(null);
    setBusy(true);
    try {
      const res = convertImageToIco(imageInfo, selectedSizes, roundedMask);
      const filename = `${baseStem}.ico`;
      const artifact: GeneratedArtifact = {
        id: `ico-${Date.now()}`,
        filename,
        kind: 'ico',
        bytes: res.bytes,
        mime: 'image/x-icon',
        summary: `${res.sizes.length} DIB frames (${res.sizes.join(', ')} px) · ${formatBytes(res.bytes.length)}`,
        verified: res.verified,
        details: res.verified
          ? [
              '32-bit BGRA bottom-up BITMAPINFOHEADER (biHeight = h × 2)',
              '1-bit AND transparency mask included for every frame',
              'Round-trip verified against reverie-shell/src/icons.rs rules',
            ]
          : res.errors,
        icoFrames: res.frames,
      };
      setOutputs((prev) => [artifact, ...prev]);
      onLog(
        res.verified ? 'ok' : 'warn',
        `Converted ${filename}: ${res.sizes.length} frames, ${formatBytes(res.bytes.length)} (${res.verified ? 'DIB verified' : 'check warnings'})`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ICO conversion failed';
      setError(msg);
      onLog('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const runConvertPng = async () => {
    if (!imageInfo) return;
    setError(null);
    setBusy(true);
    try {
      const res = await convertImageToPng(imageInfo, pngMaxWidth);
      const filename = `${baseStem}.png`;
      const artifact: GeneratedArtifact = {
        id: `png-${Date.now()}`,
        filename,
        kind: 'png',
        bytes: res.bytes,
        mime: 'image/png',
        summary: `${res.width}×${res.height} px · ${formatBytes(res.bytes.length)}`,
        verified: res.pixels <= MAX_PNG_PIXELS,
        details: [
          `8-bit non-interlaced PNG (${res.pixels.toLocaleString()} / ${MAX_PNG_PIXELS.toLocaleString()} max pixels)`,
          res.downscaled
            ? `Downscaled from ${res.originalWidth}×${res.originalHeight} to fit shell limit`
            : 'Dimensions already within shell limit',
          res.hasAlpha ? 'Alpha channel preserved' : 'Opaque image',
        ],
        previewUrl: res.dataUrl,
      };
      setOutputs((prev) => [artifact, ...prev]);
      onLog('ok', `Converted ${filename}: ${res.width}×${res.height}, ${formatBytes(res.bytes.length)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PNG conversion failed';
      setError(msg);
      onLog('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const runConvertWpd = async () => {
    if (!imageInfo) return;
    setError(null);
    setBusy(true);
    try {
      const res = await convertImageToWpd(imageInfo, wpdTitle || baseStem, pngMaxWidth);
      const filename = `${baseStem}.wpd`;
      const artifact: GeneratedArtifact = {
        id: `wpd-${Date.now()}`,
        filename,
        kind: 'wpd',
        bytes: res.bytes,
        mime: 'application/octet-stream',
        summary: `RVWP bundle · ${res.pngWidth}×${res.pngHeight} · ${formatBytes(res.bytes.length)}`,
        verified: true,
        details: [
          '24-byte ReverieHeader (magic RVWP, version 1, CRC-32 verified)',
          `Embedded clean PNG payload (${formatBytes(res.pngBytes)})`,
          `Bundle title: "${res.title}"`,
        ],
      };
      setOutputs((prev) => [artifact, ...prev]);
      onLog('ok', `Packed wallpaper ${filename} (RVWP, ${formatBytes(res.bytes.length)})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WPD conversion failed';
      setError(msg);
      onLog('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const runConvertAll = async () => {
    runConvertIco();
    await runConvertPng();
    await runConvertWpd();
  };

  const handleLoadWavFile = async (file: File) => {
    setError(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      setWavBytes(buf);
      setWavName(file.name);
      setAudioPreviewUrl(URL.createObjectURL(file));
    } catch {
      setError(`Failed to read audio file "${file.name}"`);
    }
  };

  const runConvertRes = () => {
    if (!wavBytes) return;
    setError(null);
    try {
      const res = convertWavToRes(wavBytes, audioCodec);
      const stem = (wavName || 'sound').replace(/\.[^.]+$/, '').toLowerCase();
      const filename = `${stem}.res`;
      const artifact: GeneratedArtifact = {
        id: `res-${Date.now()}`,
        filename,
        kind: 'res',
        bytes: res.bytes,
        mime: 'application/octet-stream',
        summary: `RVAU · ${res.codec.toUpperCase()} · ${res.sampleRate} Hz · ${formatBytes(res.bytes.length)}`,
        verified: true,
        details: [
          '24-byte ReverieHeader (magic RVAU, version 1, CRC-32 verified)',
          `${res.sampleCount.toLocaleString()} mono samples (${res.durationSec.toFixed(2)} s)`,
          `Compression: ${res.codec === 'ima' ? 'IMA ADPCM4 (~4:1 vs PCM16)' : 'Uncompressed PCM16'}`,
        ],
      };
      setOutputs((prev) => [artifact, ...prev]);
      onLog('ok', `Converted ${filename} (${res.codec}, ${formatBytes(res.bytes.length)})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WAV conversion failed';
      setError(msg);
      onLog('error', msg);
    }
  };

  const sourcePixels = imageInfo ? imageInfo.width * imageInfo.height : 0;

  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Image & Audio Studio</h1>
            <p className="text-xs text-[#9D9D9D] mt-1">
              Convert images into multi-size 32-bit BGRA <span className="font-mono">.ico</span>, clean{' '}
              <span className="font-mono">.png</span>, and <span className="font-mono">.wpd</span> bundles, or WAV to{' '}
              <span className="font-mono">.res</span>.
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-lg bg-[#252526] border border-[#2B2B2B]">
            <button
              type="button"
              onClick={() => setMode('image')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                mode === 'image' ? 'bg-[#1D2638] text-[#FFFFFF]' : 'text-[#9D9D9D] hover:text-[#CCCCCC]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Images
            </button>
            <button
              type="button"
              onClick={() => setMode('audio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                mode === 'audio' ? 'bg-[#1D2638] text-[#FFFFFF]' : 'text-[#9D9D9D] hover:text-[#CCCCCC]'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              Audio (.res)
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F87171]/10 border border-[#F87171]/30 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'image' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Source Drop + Preview */}
            <div className="lg:col-span-7 space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleLoadImageFile(f);
                }}
                className={`rounded-xl border transition-colors overflow-hidden ${
                  dragging ? 'border-[#0078D4] bg-[#0078D4]/10' : 'border-[#2B2B2B] bg-[#252526]'
                }`}
              >
                <div className="checkerboard h-72 flex items-center justify-center p-6 relative">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={imageInfo?.name || 'Source image preview'}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain rounded-md shadow-lg"
                    />
                  ) : (
                    <div className="text-center text-xs text-[#9D9D9D]">
                      Drop PNG, JPEG, WebP, GIF, BMP, SVG, or ICO here
                    </div>
                  )}
                </div>
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#2B2B2B]">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#CCCCCC] truncate">
                      {imageInfo?.name || 'No image selected'}
                    </div>
                    {imageInfo && (
                      <div className="text-[11px] text-[#9D9D9D] tabular-nums">
                        {imageInfo.width}×{imageInfo.height} px · {sourcePixels.toLocaleString()} px
                        {sourcePixels > MAX_PNG_PIXELS ? ' · exceeds shell limit (will downscale)' : ''}
                        {' · '}
                        {imageInfo.hasAlpha ? 'alpha detected' : 'opaque'}
                      </div>
                    )}
                  </div>
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/*,.ico,.svg,.webp,.bmp,.gif,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleLoadImageFile(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#313131] hover:bg-[#232D41] border border-[#3C3C3C] text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose image
                  </button>
                </div>
              </div>
            </div>

            {/* Settings & Actions */}
            <div className="lg:col-span-5 space-y-5 p-5 rounded-xl bg-[#252526] border border-[#2B2B2B]">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#CCCCCC]">Icon frames (.ico)</span>
                  <span className="text-[11px] text-[#8A8A8A] tabular-nums">
                    {selectedSizes.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_ICO_SIZES.map((s) => {
                    const active = selectedSizes.includes(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => toggleSize(s)}
                        className={`px-2.5 py-1 rounded text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#0078D4]/20 border-[#0078D4] text-[#9CDCFE]'
                            : 'bg-[#1F1F1F] border-[#3C3C3C] text-[#9D9D9D] hover:text-[#CCCCCC]'
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center gap-2 text-xs text-[#9D9D9D] pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={roundedMask}
                    onChange={(e) => setRoundedMask(e.target.checked)}
                    className="accent-[#0078D4]"
                  />
                  Apply rounded corner alpha mask
                </label>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#2B2B2B]">
                <div className="flex items-center justify-between">
                  <label htmlFor="png-max-width" className="text-xs font-semibold text-[#CCCCCC]">
                    PNG / WPD max width
                  </label>
                  <span className="text-xs font-mono text-[#9D9D9D] tabular-nums">{pngMaxWidth} px</span>
                </div>
                <input
                  id="png-max-width"
                  type="range"
                  min={320}
                  max={1920}
                  step={160}
                  value={pngMaxWidth}
                  onChange={(e) => setPngMaxWidth(Number(e.target.value))}
                  className="w-full accent-[#0078D4]"
                />
              </div>

              <div className="space-y-1.5 pt-3 border-t border-[#2B2B2B]">
                <label htmlFor="wpd-title" className="text-xs font-semibold text-[#CCCCCC]">
                  Wallpaper bundle title
                </label>
                <input
                  id="wpd-title"
                  type="text"
                  value={wpdTitle}
                  onChange={(e) => setWpdTitle(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md bg-[#1F1F1F] border border-[#3C3C3C] focus:border-[#0078D4] focus:outline-none text-xs font-mono text-[#CCCCCC]"
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-[#2B2B2B]">
                <button
                  type="button"
                  disabled={!imageInfo || busy || selectedSizes.length === 0}
                  onClick={runConvertAll}
                  className="w-full py-2 px-4 rounded-lg bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-[#FFFFFF] text-sm font-semibold cursor-pointer transition-colors"
                >
                  Convert all (.ico, .png, .wpd)
                </button>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={!imageInfo || busy || selectedSizes.length === 0}
                    onClick={runConvertIco}
                    className="py-1.5 rounded-md bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-mono text-[#CCCCCC] disabled:opacity-50 cursor-pointer"
                  >
                    .ico
                  </button>
                  <button
                    type="button"
                    disabled={!imageInfo || busy}
                    onClick={runConvertPng}
                    className="py-1.5 rounded-md bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-mono text-[#CCCCCC] disabled:opacity-50 cursor-pointer"
                  >
                    .png
                  </button>
                  <button
                    type="button"
                    disabled={!imageInfo || busy}
                    onClick={runConvertWpd}
                    className="py-1.5 rounded-md bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-mono text-[#CCCCCC] disabled:opacity-50 cursor-pointer"
                  >
                    .wpd
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Audio WAV -> .res Mode */
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-7 p-6 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-4">
              <h2 className="text-base font-semibold">Source WAV audio</h2>
              <p className="text-xs text-[#9D9D9D] leading-relaxed">
                Supports uncompressed 8-bit or 16-bit PCM RIFF/WAVE files. Automatically mixes to mono
                and encodes into a verified <span className="font-mono text-[#CCCCCC]">RVAU</span> (.res) resource.
              </p>
              <div className="flex flex-wrap gap-3">
                <input
                  ref={wavInputRef}
                  type="file"
                  accept=".wav,audio/wav"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLoadWavFile(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => wavInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-medium cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload WAV file
                </button>
              </div>
              {wavName && wavBytes && (
                <div className="pt-3 border-t border-[#2B2B2B] space-y-2.5">
                  <div className="text-xs text-[#CCCCCC] font-mono">
                    {wavName} · {formatBytes(wavBytes.length)}
                  </div>
                  {audioPreviewUrl && <audio controls src={audioPreviewUrl} className="w-full h-9" />}
                </div>
              )}
            </div>

            <div className="md:col-span-5 p-6 rounded-xl bg-[#252526] border border-[#2B2B2B] space-y-4">
              <div className="text-xs font-semibold text-[#CCCCCC]">Output codec</div>
              <div className="grid grid-cols-2 gap-2">
                {(['ima', 'pcm16'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAudioCodec(c)}
                    className={`p-3 rounded-lg border text-left cursor-pointer ${
                      audioCodec === c
                        ? 'bg-[#0078D4]/15 border-[#0078D4] text-[#FFFFFF]'
                        : 'bg-[#1F1F1F] border-[#3C3C3C] text-[#9D9D9D]'
                    }`}
                  >
                    <div className="text-xs font-mono font-semibold">{c === 'ima' ? 'IMA ADPCM4' : 'PCM16'}</div>
                    <div className="text-[11px] mt-0.5 text-[#9D9D9D]">
                      {c === 'ima' ? 'Compact ~4:1' : 'Lossless 16-bit'}
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!wavBytes}
                onClick={runConvertRes}
                className="w-full py-2 px-4 rounded-lg bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-[#FFFFFF] text-sm font-semibold cursor-pointer"
              >
                Convert to .res
              </button>
            </div>
          </div>
        )}

        {/* Conversion Output List */}
        {outputs.length > 0 && (
          <section className="space-y-3 pt-4 border-t border-[#2B2B2B]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Converted outputs</h2>
              <button
                type="button"
                onClick={() => setOutputs([])}
                className="text-xs text-[#9D9D9D] hover:text-[#CCCCCC] cursor-pointer"
              >
                Clear list
              </button>
            </div>
            <div className="divide-y divide-[#2B2B2B] border border-[#2B2B2B] rounded-xl bg-[#252526] overflow-hidden">
              {outputs.map((art) => (
                <div key={art.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {art.verified ? (
                          <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0" />
                        )}
                        <span className="text-sm font-mono font-medium text-[#CCCCCC]">{art.filename}</span>
                      </div>
                      <div className="text-xs text-[#9D9D9D] mt-0.5 tabular-nums">{art.summary}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasWorkspace && (
                        <button
                          type="button"
                          onClick={() => onSaveBinaryToWorkspace(`assets/${art.filename}`, art.bytes, art.mime)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-medium cursor-pointer"
                        >
                          <FolderPlus className="w-3.5 h-3.5" />
                          Save to workspace
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadBytes(art.bytes, art.filename, art.mime)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0078D4] hover:bg-[#1F8AD2] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#9D9D9D] space-y-0.5">
                    {art.details.map((d, i) => (
                      <div key={i}>{d}</div>
                    ))}
                  </div>
                  {art.icoFrames && (
                    <div className="flex flex-wrap items-end gap-3 pt-1">
                      {art.icoFrames.map((fr, idx) => (
                        <div key={idx} className="text-center space-y-1">
                          <div className="checkerboard p-1.5 rounded border border-[#3C3C3C] inline-flex items-center justify-center min-w-[36px] min-h-[36px]">
                            {fr.previewDataUrl && (
                              <img
                                src={fr.previewDataUrl}
                                alt={`${fr.width}x${fr.height} icon frame`}
                                style={{ width: Math.min(fr.width, 56), height: Math.min(fr.height, 56) }}
                                className="object-contain"
                              />
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-[#8A8A8A] tabular-nums">
                            {fr.width}×{fr.height}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
