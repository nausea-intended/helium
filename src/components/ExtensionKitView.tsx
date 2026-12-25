import React from 'react';
import { Check, Copy, Download, FileCode } from 'lucide-react';
import { getVscodeExtensionFiles } from '../lib/cyrin/extensionKit';
import { downloadBytes } from '../lib/cyrin/formats';
import { highlightCode } from '../lib/cyrin/syntax';
import { buildZipArchive, detectLanguage } from '../lib/cyrin/workspace';

export const ExtensionKitView: React.FC = () => {
  const files = React.useMemo(() => getVscodeExtensionFiles(), []);
  const [selectedPath, setSelectedPath] = React.useState(files[0].path);
  const [copied, setCopied] = React.useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];
  const lang = detectLanguage(activeFile.path);

  const handleDownloadZip = () => {
    const enc = new TextEncoder();
    const zip = buildZipArchive(files.map((f) => ({ path: f.path, data: enc.encode(f.content) })));
    downloadBytes(zip, 'helium-vscode-extension.zip', 'application/zip');
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(activeFile.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">VS Code Extension Kit</h1>
            <p className="text-xs text-[#9D9D9D] mt-1">
              Ready-to-drop <span className="font-mono text-[#CCCCCC]">editors/vscode/</span> scaffold and{' '}
              <span className="font-mono text-[#CCCCCC]">docs/helium.md</span> for local Cyrin OS repositories.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0078D4] hover:bg-[#1F8AD2] text-[#FFFFFF] text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download extension .zip
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-xl bg-[#252526] border border-[#2B2B2B] divide-y divide-[#2B2B2B] overflow-hidden">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setSelectedPath(f.path)}
                className={`w-full px-4 py-3 text-left cursor-pointer transition-colors ${
                  selectedPath === f.path ? 'bg-[#04395E] text-[#FFFFFF]' : 'hover:bg-white/[0.02] text-[#9D9D9D]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-mono truncate">
                  <FileCode className="w-3.5 h-3.5 shrink-0 text-[#3794FF]" />
                  <span className="truncate">{f.path}</span>
                </div>
                <p className="text-[11px] text-[#8A8A8A] mt-1 leading-snug">{f.description}</p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-xl bg-[#252526] border border-[#2B2B2B] overflow-hidden">
            <div className="px-4 py-2.5 flex items-center justify-between border-b border-[#2B2B2B]">
              <span className="text-xs font-mono text-[#CCCCCC]">{activeFile.path}</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre
              className="p-4 bg-[#181818] font-mono text-xs leading-relaxed overflow-auto max-h-[60vh] text-[#CCCCCC]"
              dangerouslySetInnerHTML={{ __html: highlightCode(activeFile.content, lang) }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
