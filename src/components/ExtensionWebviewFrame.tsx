import React from 'react';
import { AlertCircle, Loader2, Maximize2, Play, RefreshCw } from 'lucide-react';
import { ExtractedCommand } from '../lib/themes';

interface ExtensionWebviewFrameProps {
  extId: string;
  targetKind: 'view' | 'panel';
  targetId: string;
  title: string;
  commands?: ExtractedCommand[];
  views?: Array<{ id: string; name: string }>;
  onSelectView?: (viewId: string) => void;
  onPopOutToTab?: () => void;
  onRunCommand?: (cmd: string) => void;
}

export const ExtensionWebviewFrame: React.FC<ExtensionWebviewFrameProps> = ({
  extId,
  targetKind,
  targetId,
  title,
  commands = [],
  views = [],
  onSelectView,
  onPopOutToTab,
  onRunCommand,
}) => {
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const loadingRef = React.useRef(true);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [blankDiag, setBlankDiag] = React.useState<string | null>(null);
  const [frameKey, setFrameKey] = React.useState(0);

  const resolveAndMount = React.useCallback(async () => {
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    setBlankDiag(null);
    if (targetKind === 'view') {
      try {
        const res = await fetch(`/api/extensions/runtime/${encodeURIComponent(extId)}/resolve-view`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ viewId: targetId }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          setError(data.error || `Failed to start view "${targetId}"`);
          loadingRef.current = false;
          setLoading(false);
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach extension runtime.');
        loadingRef.current = false;
        setLoading(false);
        return;
      }
    }
    loadingRef.current = false;
    setFrameKey((k) => k + 1);
    setLoading(false);
  }, [extId, targetId, targetKind]);

  React.useEffect(() => {
    resolveAndMount();
  }, [resolveAndMount]);

  // Listen to live host -> webview messages & HTML reloads relayed by App.tsx over /ws/events
  React.useEffect(() => {
    const onHostEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || detail.extId !== extId) return;
      if (detail.type === 'ext:webview-message' && detail.targetId === targetId) {
        iframeRef.current?.contentWindow?.postMessage(
          { __heliumHostEnvelope: true, seq: detail.seq, payload: detail.message },
          '*'
        );
      } else if (detail.type === 'ext:webview-html' && detail.targetId === targetId && !loadingRef.current) {
        setFrameKey((k) => k + 1);
      }
    };
    window.addEventListener('helium:ext-host-event', onHostEvent);
    return () => window.removeEventListener('helium:ext-host-event', onHostEvent);
  }, [extId, targetId]);

  // Verify the iframe actually painted visible UI content and surface actionable error details if blank
  React.useEffect(() => {
    if (loading || error) return;
    setBlankDiag(null);

    const onBridgeDiag = (ev: MessageEvent) => {
      const data = ev.data as {
        __heliumWebviewDiag?: boolean;
        __heliumOpenExternal?: boolean;
        url?: string;
        extId?: string;
        targetId?: string;
        diag?: {
          bridgeLoaded?: boolean;
          acquireCalled?: boolean;
          sent?: number;
          received?: number;
          sseState?: string;
          lastError?: string | null;
          rootHeight?: number;
          rootTextLen?: number;
          uiCount?: number;
          painted?: boolean;
        };
      } | null;
      if (data?.__heliumOpenExternal && typeof data.url === 'string' && ev.source === iframeRef.current?.contentWindow) {
        window.dispatchEvent(
          new CustomEvent('helium:ext-host-event', {
            detail: { type: 'ext:open-external', extId, url: data.url },
          })
        );
        return;
      }
      if (!data?.__heliumWebviewDiag || data.extId !== extId || data.targetId !== targetId || !data.diag) return;
      const d = data.diag;
      if (d.painted) {
        setBlankDiag(null);
      } else if (d.lastError) {
        setBlankDiag(d.lastError);
      }
    };
    window.addEventListener('message', onBridgeDiag);

    const check = () => {
      try {
        const win = iframeRef.current?.contentWindow as (Window & {
          __heliumBridgeDiag?: {
            bridgeLoaded?: boolean;
            acquireCalled?: boolean;
            sent?: number;
            received?: number;
            sseState?: string;
            lastError?: string | null;
            rootHeight?: number;
            rootTextLen?: number;
            uiCount?: number;
            painted?: boolean;
          };
        }) | null;
        const doc = iframeRef.current?.contentDocument;
        if (!win || !doc) {
          setBlankDiag('Frame document could not be accessed (blocked by browser frame policy).');
          return;
        }
        const root = doc.getElementById('root') || doc.body;
        const rect = root?.getBoundingClientRect();
        const textLen = (root?.innerText || '').trim().length;
        const uiCount = root?.querySelectorAll('svg,button,input,textarea,vscode-button,h1,h2,h3,p,a').length || 0;
        const hasRendered = Boolean(rect && rect.height > 12 && (textLen > 0 || uiCount > 0));
        if (hasRendered) {
          setBlankDiag(null);
          return;
        }
        const d = win.__heliumBridgeDiag;
        if (!d) {
          setBlankDiag(`Webview scripts did not execute (${doc.title || 'empty document'}).`);
        } else {
          setBlankDiag(
            d.lastError ||
              `Waiting for extension UI (bridge=${Boolean(d.bridgeLoaded)}, api=${Boolean(d.acquireCalled)}, sent=${d.sent ?? 0}, recv=${d.received ?? 0}, sse=${d.sseState || 'n/a'}, h=${Math.round(rect?.height || 0)}).`
          );
        }
      } catch (e) {
        setBlankDiag(e instanceof Error ? e.message : 'Unable to inspect webview frame.');
      }
    };
    const t0 = window.setTimeout(check, 2000);
    const t1 = window.setTimeout(check, 4500);
    const t2 = window.setTimeout(check, 8500);
    return () => {
      window.removeEventListener('message', onBridgeDiag);
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [loading, error, frameKey, extId, targetId]);

  const iframeSrc =
    targetKind === 'panel'
      ? `/api/extensions/runtime/${encodeURIComponent(extId)}/panel/${encodeURIComponent(targetId)}?v=${frameKey}`
      : `/api/extensions/runtime/${encodeURIComponent(extId)}/webview/${encodeURIComponent(targetId)}?v=${frameKey}`;

  // Pick up to 3 common header actions (e.g. New Task, History, Settings) if extension exposes them
  const headerCmds = React.useMemo(() => {
    return commands
      .filter((c) => /plus|new|history|settings|account|mcp/i.test(c.command))
      .slice(0, 3);
  }, [commands]);

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[#181818] text-[#CCCCCC]">
      <div className="px-3 h-[35px] flex items-center justify-between border-b border-[#2B2B2B] shrink-0 gap-2">
        <span className="text-[11px] font-medium tracking-wide text-[#BBBBBB] uppercase truncate">
          {title}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          {headerCmds.map((cmd) => (
            <button
              key={cmd.command}
              type="button"
              title={cmd.title}
              onClick={() => onRunCommand?.(cmd.command)}
              className="px-1.5 py-0.5 text-[10px] text-[#CCCCCC] hover:bg-[#2A2D2E] hover:text-white cursor-pointer truncate max-w-[78px]"
            >
              {cmd.title}
            </button>
          ))}
          <button
            type="button"
            onClick={resolveAndMount}
            title="Reload Extension View"
            className="p-1 hover:bg-[#2A2D2E] text-[#9D9D9D] hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onPopOutToTab && (
            <button
              type="button"
              onClick={onPopOutToTab}
              title="Open in Editor Tab"
              className="p-1 hover:bg-[#2A2D2E] text-[#9D9D9D] hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {targetKind === 'view' && views.length > 1 && onSelectView && (
        <div className="flex items-center gap-0.5 px-2 py-1 border-b border-[#2B2B2B] bg-[#1E1E1E] overflow-x-auto shrink-0">
          {views.map((v) => {
            const active = v.id === targetId;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectView(v.id)}
                className={`px-2 py-0.5 text-[10px] whitespace-nowrap cursor-pointer ${
                  active ? 'bg-[#04395E] text-white' : 'text-[#9D9D9D] hover:text-white hover:bg-[#2A2D2E]'
                }`}
              >
                {v.name || v.id}
              </button>
            );
          })}
        </div>
      )}

      <div className="relative flex-1 min-h-0 overflow-hidden bg-[#181818]">
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-[#9D9D9D] p-4">
            <Loader2 className="w-5 h-5 animate-spin text-[#3794FF]" />
            <span>Starting {title}...</span>
          </div>
        ) : error ? (
          <div className="p-4 space-y-3 text-xs">
            <div className="p-3 bg-[#2D1F1F] border border-[#5A2D2D] text-[#F48771] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed break-words">{error}</span>
            </div>
            <button
              type="button"
              onClick={resolveAndMount}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer"
            >
              <Play className="w-3 h-3" />
              Retry Activation
            </button>
          </div>
        ) : (
          <>
            <iframe
              ref={iframeRef}
              key={frameKey}
              src={iframeSrc}
              title={title}
              allow="clipboard-read; clipboard-write"
              className="absolute inset-0 w-full h-full border-0 block bg-[#181818]"
            />
            {blankDiag && (
              <div className="absolute inset-x-3 bottom-3 z-20 p-3 bg-[#252526] border border-[#3C3C3C] text-xs text-[#CCCCCC] space-y-2 shadow-lg">
                <div className="flex items-start gap-2 text-[#F48771]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words leading-relaxed">{blankDiag}</span>
                </div>
                <button
                  type="button"
                  onClick={resolveAndMount}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-[11px] font-medium cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Reload Extension View
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
