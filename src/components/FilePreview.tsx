import React from 'react';
import { Grid, ZoomIn, ZoomOut } from 'lucide-react';
import { WorkspaceFile } from '../lib/cyrin/workspace';

interface FilePreviewProps {
  file: WorkspaceFile;
}

function safeHref(raw: string): string | null {
  try {
    const u = new URL(raw, window.location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') return u.href;
    return null;
  } catch {
    return null;
  }
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) tokens.push(text.slice(last, match.index));
    const raw = match[0];
    if (raw.startsWith('`')) {
      tokens.push(
        <code key={k++} className="px-1 py-0.5 bg-[#252526] border border-[#3C3C3C] rounded-[3px] font-mono text-[0.9em] text-[#CE9178]">
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**')) {
      tokens.push(<strong key={k++} className="font-semibold text-white">{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('*')) {
      tokens.push(<em key={k++} className="italic">{raw.slice(1, -1)}</em>);
    } else if (raw.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
      if (m) {
        const href = safeHref(m[2]);
        if (href) {
          tokens.push(
            <a key={k++} href={href} target="_blank" rel="noreferrer" className="text-[#3794FF] hover:underline">
              {m[1]}
            </a>
          );
        } else {
          tokens.push(m[1]);
        }
      }
    }
    last = match.index + raw.length;
  }
  if (last < text.length) tokens.push(text.slice(last));
  return tokens;
}

const MarkdownPreview: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(
        <pre key={`c-${i}`} className="p-3.5 bg-[#181818] border border-[#2B2B2B] font-mono text-xs text-[#9CDCFE] overflow-x-auto leading-relaxed">
          {codeLines.join('\n')}
        </pre>
      );
      i++;
      continue;
    }
    const h = /^(#{1,6})\s+(.+)$/.exec(line);
    if (h) {
      const lvl = h[1].length;
      const cls =
        lvl === 1
          ? 'text-2xl font-semibold text-white pb-2 border-b border-[#2B2B2B]'
          : lvl === 2
          ? 'text-xl font-medium text-white pt-2'
          : 'text-base font-medium text-[#E6E6E6] pt-1';
      blocks.push(<div key={`h-${i}`} className={cls}>{renderInlineMarkdown(h[2])}</div>);
      i++;
      continue;
    }
    if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={`q-${i}`} className="pl-3.5 border-l-2 border-[#0078D4] text-[#9D9D9D] italic">
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-6 space-y-1 text-sm text-[#CCCCCC]">
          {items.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
        </ul>
      );
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-6 space-y-1 text-sm text-[#CCCCCC]">
          {items.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
        </ol>
      );
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="border-[#2B2B2B]" />);
      i++;
      continue;
    }
    if (line.trim() === '') {
      i++;
      continue;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-sm text-[#CCCCCC] leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
    i++;
  }
  return <div className="max-w-3xl mx-auto px-8 py-8 space-y-4">{blocks}</div>;
};

export const FilePreview: React.FC<FilePreviewProps> = ({ file }) => {
  const lower = file.path.toLowerCase();
  const [checker, setChecker] = React.useState(true);
  const [zoom, setZoom] = React.useState(1);
  const [dims, setDims] = React.useState<{ w: number; h: number } | null>(null);

  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return (
      <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
        <div className="h-[26px] px-3 flex items-center text-[11px] text-[#9D9D9D] bg-[#181818] border-b border-[#2B2B2B]">
          PREVIEW · {file.path}
        </div>
        <MarkdownPreview content={file.content} />
      </div>
    );
  }

  if (lower.endsWith('.html') || lower.endsWith('.htm') || (lower.endsWith('.svg') && !file.binaryBase64)) {
    const srcDoc = lower.endsWith('.svg')
      ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#1f1f1f;">${file.content}</body></html>`
      : file.content;
    return (
      <div className="h-full flex flex-col bg-[#1F1F1F]">
        <div className="h-[26px] px-3 flex items-center justify-between text-[11px] text-[#9D9D9D] bg-[#181818] border-b border-[#2B2B2B]">
          <span>SANDBOXED PREVIEW · {file.path}</span>
          <span>Scripts disabled</span>
        </div>
        <iframe
          title={`Preview ${file.path}`}
          sandbox=""
          srcDoc={srcDoc}
          className="flex-1 w-full bg-white border-0"
        />
      </div>
    );
  }

  // Image preview (PNG, JPG, WebP, GIF, BMP, ICO)
  const mime =
    file.mime ||
    (lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
      ? 'image/webp'
      : lower.endsWith('.gif')
      ? 'image/gif'
      : lower.endsWith('.ico')
      ? 'image/x-icon'
      : lower.endsWith('.bmp')
      ? 'image/bmp'
      : 'image/jpeg');
  const src = file.binaryBase64 ? `data:${mime};base64,${file.binaryBase64}` : '';

  return (
    <div className="h-full flex flex-col bg-[#1F1F1F]">
      <div className="h-[30px] px-3 flex items-center justify-between text-[11px] text-[#9D9D9D] bg-[#181818] border-b border-[#2B2B2B]">
        <span className="truncate font-mono">
          {file.path}
          {dims ? ` · ${dims.w} × ${dims.h}px` : ''}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setChecker((v) => !v)}
            title="Toggle checkerboard"
            className={`p-1 rounded hover:bg-[#2A2D2E] cursor-pointer ${checker ? 'text-white' : 'text-[#8A8A8A]'}`}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
            title="Zoom out"
            className="p-1 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
            title="Zoom in"
            className="p-1 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className={`flex-1 overflow-auto flex items-center justify-center p-8 ${checker ? 'checkerboard' : 'bg-[#1F1F1F]'}`}>
        {src ? (
          <img
            src={src}
            alt={file.path}
            onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
            className="max-w-full max-h-full object-contain transition-transform"
          />
        ) : (
          <p className="text-xs text-[#8A8A8A]">No image bytes available to preview.</p>
        )}
      </div>
    </div>
  );
};
