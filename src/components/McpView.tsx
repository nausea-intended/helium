import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  Plug,
  Play,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import {
  CURSOR_COLOR_PRESETS,
  MCP_DELTA_PATH,
  buildHexGradientPair,
  buildMcpDeltaCursorCss,
  isValidHexColor,
  loadMcpCursorColor,
  saveMcpCursorColor,
} from '../lib/collab';
import { ConfirmDialog } from './ConfirmDialog';

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface McpServerEntry {
  id: string;
  name: string;
  url: string;
  transport: 'http' | 'sse';
  enabled: boolean;
  status?: 'connected' | 'disconnected' | 'error';
  lastError?: string;
  serverInfo?: { name: string; version?: string };
  tools?: McpTool[];
  lastCheckedAt?: number;
}

interface McpLogItem {
  id: string;
  time: string;
  method: string;
  detail: string;
  status: 'ok' | 'error';
}

export interface McpApprovalItem {
  id: string;
  tool: string;
  workspace: string;
  path: string;
  originalContent?: string;
  nextContent?: string;
  createdAt: number;
}

interface McpViewProps {
  onServersChange?: (servers: McpServerEntry[]) => void;
  liveApprovals?: McpApprovalItem[];
  onApprovalsChange?: (items: McpApprovalItem[]) => void;
  mcpCursorColor?: string;
  onChangeMcpCursorColor?: (color: string) => void;
}

type ClientPreset = 'claude' | 'cursor' | 'vscode' | 'generic';

export const McpView: React.FC<McpViewProps> = ({
  onServersChange,
  liveApprovals,
  onApprovalsChange,
  mcpCursorColor: externalMcpColor,
  onChangeMcpCursorColor,
}) => {
  const [tab, setTab] = React.useState<'host' | 'client'>('host');
  const [hostEnabled, setHostEnabled] = React.useState(true);
  const [localOnly, setLocalOnly] = React.useState(true);
  const [port, setPort] = React.useState(3000);
  const [hostToken, setHostToken] = React.useState('');
  const [endpointPath, setEndpointPath] = React.useState('/mcp');
  const [publicBaseUrl, setPublicBaseUrl] = React.useState('');
  const [urlError, setUrlError] = React.useState<string | null>(null);
  const [clientPreset, setClientPreset] = React.useState<ClientPreset>('claude');
  const [readOnlyMode, setReadOnlyMode] = React.useState(false);
  const [requireWriteApproval, setRequireWriteApproval] = React.useState(false);
  const [approvals, setApprovals] = React.useState<McpApprovalItem[]>(liveApprovals || []);
  const [approvalBusyId, setApprovalBusyId] = React.useState<string | null>(null);
  const [allowedTools, setAllowedTools] = React.useState<Record<string, boolean>>({});
  const [allowedWorkspaces, setAllowedWorkspaces] = React.useState<string[]>([]);
  const [availableWorkspaces, setAvailableWorkspaces] = React.useState<string[]>([]);
  const [hostTools, setHostTools] = React.useState<McpTool[]>([]);
  const [servers, setServers] = React.useState<McpServerEntry[]>([]);
  const [logs, setLogs] = React.useState<McpLogItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [pingResult, setPingResult] = React.useState<{ ok: boolean; text: string } | null>(null);

  // Add client server form
  const [newName, setNewName] = React.useState('');
  const [newUrl, setNewUrl] = React.useState('');
  const [newTransport, setNewTransport] = React.useState<'http' | 'sse'>('http');
  const [newAuth, setNewAuth] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Tool call playground
  const [selectedTool, setSelectedTool] = React.useState<{ serverId: string; tool: McpTool } | null>(null);
  const [toolArgs, setToolArgs] = React.useState('{}');
  const [toolOutput, setToolOutput] = React.useState<string | null>(null);

  // Exclusive MCP-only concave delta cursor color
  const [localMcpColor, setLocalMcpColor] = React.useState<string>(() => loadMcpCursorColor());
  const mcpCursorColor = externalMcpColor && isValidHexColor(externalMcpColor) ? externalMcpColor : localMcpColor;
  const [mcpHexDraft, setMcpHexDraft] = React.useState<string>(mcpCursorColor);
  const mcpStyleElRef = React.useRef<HTMLStyleElement | null>(null);
  const [pendingDeleteServer, setPendingDeleteServer] = React.useState<McpServerEntry | null>(null);

  React.useEffect(() => {
    setMcpHexDraft(mcpCursorColor);
  }, [mcpCursorColor]);

  React.useEffect(() => {
    if (Array.isArray(liveApprovals)) {
      setApprovals(liveApprovals);
    }
  }, [liveApprovals]);

  const applyMcpColor = (next: string) => {
    setMcpHexDraft(next);
    if (isValidHexColor(next)) {
      setLocalMcpColor(next);
      saveMcpCursorColor(next);
      onChangeMcpCursorColor?.(next);
    }
  };

  React.useEffect(() => {
    if (!mcpStyleElRef.current) {
      const el = document.createElement('style');
      el.dataset.heliumMcpCursor = 'true';
      document.head.appendChild(el);
      mcpStyleElRef.current = el;
    }
    const css = buildMcpDeltaCursorCss(mcpCursorColor);
    mcpStyleElRef.current.textContent =
      `[data-helium-mcp-cursor="true"], [data-helium-mcp-cursor="true"] *, ` +
      `[data-helium-custom-cursor="true"] [data-helium-mcp-cursor="true"], ` +
      `[data-helium-custom-cursor="true"] [data-helium-mcp-cursor="true"] * { cursor: ${css} !important; }`;
  }, [mcpCursorColor]);

  React.useEffect(() => {
    return () => {
      if (mcpStyleElRef.current) {
        mcpStyleElRef.current.remove();
        mcpStyleElRef.current = null;
      }
    };
  }, []);

  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath || 'mcp'}`;
  const localUrl = `http://127.0.0.1:${port}${cleanPath}`;
  const activeUrl =
    !localOnly && publicBaseUrl.trim()
      ? `${publicBaseUrl.trim().replace(/\/+$/, '')}${cleanPath}`
      : localUrl;

  const loadState = React.useCallback(async () => {
    try {
      const res = await fetch('/api/mcp');
      if (!res.ok) return;
      const data = await res.json();
      setHostEnabled(Boolean(data.hostEnabled));
      setLocalOnly(data.localOnly !== false);
      if (typeof data.port === 'number') setPort(data.port);
      setHostToken(typeof data.hostToken === 'string' ? data.hostToken : '');
      setEndpointPath(typeof data.endpointPath === 'string' ? data.endpointPath : '/mcp');
      setPublicBaseUrl(typeof data.publicBaseUrl === 'string' ? data.publicBaseUrl : '');
      setReadOnlyMode(Boolean(data.readOnlyMode));
      setRequireWriteApproval(Boolean(data.requireWriteApproval));
      setAllowedTools(data.allowedTools && typeof data.allowedTools === 'object' ? data.allowedTools : {});
      setAllowedWorkspaces(Array.isArray(data.allowedWorkspaces) ? data.allowedWorkspaces : []);
      setAvailableWorkspaces(Array.isArray(data.availableWorkspaces) ? data.availableWorkspaces : []);
      setHostTools(Array.isArray(data.tools) ? data.tools : []);
      const apprList = Array.isArray(data.approvals) ? data.approvals : [];
      setApprovals(apprList);
      onApprovalsChange?.(apprList);
      const srvList = Array.isArray(data.servers) ? data.servers : [];
      setServers(srvList);
      onServersChange?.(srvList);
      setLogs(Array.isArray(data.log) ? data.log : []);
    } finally {
      setLoading(false);
    }
  }, [onServersChange, onApprovalsChange]);

  React.useEffect(() => {
    loadState();
  }, [loadState]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const clientConfigSnippet = React.useMemo(() => {
    const headers = hostToken.trim() ? { Authorization: `Bearer ${hostToken.trim()}` } : undefined;
    if (clientPreset === 'vscode') {
      return JSON.stringify(
        {
          servers: {
            helium: {
              type: 'http',
              url: activeUrl,
              ...(headers ? { headers } : {}),
            },
          },
        },
        null,
        2
      );
    }
    if (clientPreset === 'cursor') {
      return JSON.stringify(
        {
          mcpServers: {
            helium: {
              url: activeUrl,
              ...(headers ? { headers } : {}),
            },
          },
        },
        null,
        2
      );
    }
    return JSON.stringify(
      {
        mcpServers: {
          helium: {
            url: activeUrl,
            ...(headers ? { headers } : {}),
          },
        },
      },
      null,
      2
    );
  }, [clientPreset, activeUrl, hostToken]);

  const saveHost = async (
    nextEnabled: boolean,
    nextToken: string,
    patch?: {
      localOnly?: boolean;
      endpointPath?: string;
      publicBaseUrl?: string;
      readOnlyMode?: boolean;
      requireWriteApproval?: boolean;
      allowedTools?: Record<string, boolean>;
      allowedWorkspaces?: string[];
    }
  ) => {
    setUrlError(null);
    const body = {
      hostEnabled: nextEnabled,
      hostToken: nextToken,
      ...(patch?.localOnly !== undefined ? { localOnly: patch.localOnly } : {}),
      ...(patch?.endpointPath !== undefined ? { endpointPath: patch.endpointPath } : {}),
      ...(patch?.publicBaseUrl !== undefined ? { publicBaseUrl: patch.publicBaseUrl } : {}),
      ...(patch?.readOnlyMode !== undefined ? { readOnlyMode: patch.readOnlyMode } : {}),
      ...(patch?.requireWriteApproval !== undefined ? { requireWriteApproval: patch.requireWriteApproval } : {}),
      ...(patch?.allowedTools ? { allowedTools: patch.allowedTools } : {}),
      ...(patch?.allowedWorkspaces ? { allowedWorkspaces: patch.allowedWorkspaces } : {}),
    };
    const res = await fetch('/api/mcp/host', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      setUrlError(data.error || 'Could not save MCP settings.');
      return;
    }
    setHostEnabled(nextEnabled);
    setHostToken(nextToken);
    if (typeof data.localOnly === 'boolean') setLocalOnly(data.localOnly);
    if (typeof data.endpointPath === 'string') setEndpointPath(data.endpointPath);
    if (typeof data.publicBaseUrl === 'string') setPublicBaseUrl(data.publicBaseUrl);
    if (patch?.readOnlyMode !== undefined) setReadOnlyMode(patch.readOnlyMode);
    if (patch?.requireWriteApproval !== undefined) setRequireWriteApproval(patch.requireWriteApproval);
    if (patch?.allowedTools) setAllowedTools(patch.allowedTools);
    if (patch?.allowedWorkspaces) setAllowedWorkspaces(patch.allowedWorkspaces);
  };

  const handleApprovalDecision = async (id: string, decision: 'approve' | 'reject') => {
    setApprovalBusyId(id);
    try {
      const res = await fetch(`/api/mcp/approvals/${encodeURIComponent(id)}/${decision}`, { method: 'POST' });
      if (res.ok) {
        const next = approvals.filter((a) => a.id !== id);
        setApprovals(next);
        onApprovalsChange?.(next);
        loadState();
      }
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handlePingSelf = async () => {
    setPingResult(null);
    const t0 = performance.now();
    try {
      const res = await fetch('/api/mcp/self-test', { method: 'POST' });
      const data = await res.json();
      const ms = Math.max(1, Math.round(performance.now() - t0));
      if (!res.ok || !data.ok) {
        setPingResult({ ok: false, text: data.error || `HTTP ${res.status}` });
      } else {
        setPingResult({
          ok: true,
          text: `Listening locally at ${data.localUrl} · ${data.toolCount} tools ready (${ms} ms)`,
        });
      }
      loadState();
    } catch {
      setPingResult({ ok: false, text: 'Unable to reach local MCP endpoint' });
    }
  };

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const res = await fetch('/api/mcp/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newName,
        url: newUrl,
        transport: newTransport,
        authHeader: newAuth,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFormError(data.error || 'Could not add MCP server.');
      return;
    }
    setServers(data.servers || []);
    onServersChange?.(data.servers || []);
    setNewName('');
    setNewUrl('');
    setNewAuth('');
  };

  const handleConnect = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/mcp/servers/${encodeURIComponent(id)}/connect`, { method: 'POST' });
      const data = await res.json();
      if (data.servers) {
        setServers(data.servers);
        onServersChange?.(data.servers);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/mcp/servers/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      setServers(data.servers || []);
      onServersChange?.(data.servers || []);
      if (selectedTool?.serverId === id) setSelectedTool(null);
    }
  };

  const handleRunRemoteTool = async () => {
    if (!selectedTool) return;
    setToolOutput(null);
    let parsedArgs = {};
    try {
      parsedArgs = JSON.parse(toolArgs || '{}');
    } catch {
      setToolOutput('Invalid JSON arguments.');
      return;
    }
    const res = await fetch(`/api/mcp/servers/${encodeURIComponent(selectedTool.serverId)}/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: selectedTool.tool.name, arguments: parsedArgs }),
    });
    const data = await res.json();
    setToolOutput(JSON.stringify(data.response || data, null, 2));
  };

  const [mcpGradStart, mcpGradEnd] = buildHexGradientPair(mcpCursorColor, 52);

  return (
    <div data-helium-mcp-cursor="true" className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-4xl mx-auto px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-normal text-white tracking-tight">MCP Servers</h1>
            <p className="text-xs text-[#9D9D9D] mt-1">
              Host Helium&apos;s local Model Context Protocol server for desktop AI agents or connect to external MCP servers.
            </p>
          </div>

          <div className="inline-flex items-center p-0.5 bg-[#181818] border border-[#2B2B2B]">
            <button
              type="button"
              onClick={() => setTab('host')}
              className={`px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'host' ? 'bg-[#313131] text-white' : 'text-[#9D9D9D] hover:text-white'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              Local Host
            </button>
            <button
              type="button"
              onClick={() => setTab('client')}
              className={`px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'client' ? 'bg-[#313131] text-white' : 'text-[#9D9D9D] hover:text-white'
              }`}
            >
              <Plug className="w-3.5 h-3.5" />
              Connections ({servers.length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center gap-2 text-xs text-[#9D9D9D]">
            <Loader2 className="w-4 h-4 animate-spin text-[#3794FF]" />
            Loading MCP configuration...
          </div>
        ) : tab === 'host' ? (
          <div className="space-y-6">
            {/* Pending Write / Delete Approvals */}
            {approvals.length > 0 && (
              <section className="p-4 bg-[#2A2418] border border-[#CCA700]/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E2C08D]">
                    Pending Write / Delete Approvals ({approvals.length})
                  </span>
                  <span className="text-[11px] text-[#9D9D9D]">Requests auto-expire after 60s</span>
                </div>
                <div className="space-y-2.5">
                  {approvals.map((ap) => {
                    const isDelete = ap.tool === 'delete_file';
                    const origLines = (ap.originalContent || '').split('\n');
                    const nextLines = (ap.nextContent || '').split('\n');
                    const previewLines = Math.min(18, Math.max(origLines.length, nextLines.length));
                    const changedPreview: Array<{ type: 'del' | 'add' | 'ctx'; text: string }> = [];
                    for (let i = 0; i < previewLines; i++) {
                      const a = origLines[i];
                      const b = nextLines[i];
                      if (isDelete) {
                        if (a !== undefined) changedPreview.push({ type: 'del', text: a });
                      } else if (a !== b) {
                        if (a !== undefined && ap.originalContent !== undefined) changedPreview.push({ type: 'del', text: a });
                        if (b !== undefined) changedPreview.push({ type: 'add', text: b });
                      } else if (a !== undefined && changedPreview.length < 14) {
                        changedPreview.push({ type: 'ctx', text: a });
                      }
                    }
                    return (
                      <div key={ap.id} className="bg-[#181818] border border-[#3C3C3C] overflow-hidden">
                        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2B2B]">
                          <div className="text-xs min-w-0">
                            <span className={`font-mono font-medium ${isDelete ? 'text-[#F48771]' : 'text-[#DCDCAA]'}`}>
                              {ap.tool}
                            </span>
                            <span className="text-[#9D9D9D] mx-1.5">·</span>
                            <span className="font-mono text-[#9CDCFE]">{ap.workspace}/{ap.path}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={approvalBusyId === ap.id}
                              onClick={() => handleApprovalDecision(ap.id, 'approve')}
                              className="px-2.5 py-1 bg-[#238636] hover:bg-[#2EA043] disabled:opacity-50 text-white text-[11px] font-medium cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={approvalBusyId === ap.id}
                              onClick={() => handleApprovalDecision(ap.id, 'reject')}
                              className="px-2.5 py-1 bg-[#5A1D1D] hover:bg-[#7A2828] disabled:opacity-50 text-[#F48771] hover:text-white text-[11px] cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                        {changedPreview.length > 0 && (
                          <pre className="p-2.5 text-[11px] font-mono overflow-x-auto max-h-40 leading-relaxed">
                            {changedPreview.map((ln, idx) => (
                              <div
                                key={`${ap.id}-${idx}`}
                                className={
                                  ln.type === 'del'
                                    ? 'bg-[#5A1D1D]/45 text-[#F48771] px-1'
                                    : ln.type === 'add'
                                    ? 'bg-[#1B3A24]/55 text-[#89D185] px-1'
                                    : 'text-[#9D9D9D] px-1'
                                }
                              >
                                {ln.type === 'del' ? '- ' : ln.type === 'add' ? '+ ' : '  '}
                                {ln.text}
                              </div>
                            ))}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Clean Local Endpoint Card */}
            <section className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <span>Local MCP Endpoint</span>
                    {localOnly && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#89D185]">
                        <Lock className="w-3 h-3" />
                        Local only
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#9D9D9D] mt-0.5">
                    {localOnly
                      ? 'Bound for local agents only — non-localhost requests are blocked automatically.'
                      : 'Remote access enabled — protect this endpoint with a Bearer token.'}
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hostEnabled}
                    onChange={(e) => saveHost(e.target.checked, hostToken)}
                    className="w-4 h-4 accent-[#0078D4]"
                  />
                  <span>{hostEnabled ? 'Running' : 'Disabled'}</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 min-w-[240px] px-3 py-2 bg-[#181818] border border-[#3C3C3C] text-[13px] font-mono text-[#9CDCFE] select-all overflow-x-auto">
                  {activeUrl}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('url', activeUrl)}
                  className="px-3 py-2 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'url' ? 'Copied' : 'Copy URL'}
                </button>
                <button
                  type="button"
                  onClick={handlePingSelf}
                  className="px-3 py-2 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Test
                </button>
              </div>

              {pingResult && (
                <div className={`flex items-center gap-2 text-xs ${pingResult.ok ? 'text-[#89D185]' : 'text-[#F14C4C]'}`}>
                  {pingResult.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                  <span>{pingResult.text}</span>
                </div>
              )}

              {/* Local Path + Local-Only Switch */}
              <div className="pt-3 border-t border-[#2B2B2B] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localOnly}
                      onChange={(e) => saveHost(hostEnabled, hostToken, { localOnly: e.target.checked })}
                      className="w-3.5 h-3.5 accent-[#0078D4]"
                    />
                    <span>Local-only mode (block all external traffic)</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#9D9D9D]">Route</span>
                    <input
                      type="text"
                      value={endpointPath}
                      onChange={(e) => setEndpointPath(e.target.value)}
                      placeholder="/mcp"
                      className="w-28 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => saveHost(hostEnabled, hostToken, { endpointPath })}
                      className="px-2.5 py-1 bg-[#313131] hover:bg-[#3E3E42] text-xs text-white cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>

                {!localOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      value={publicBaseUrl}
                      onChange={(e) => setPublicBaseUrl(e.target.value)}
                      placeholder="Optional custom base URL (e.g. https://mcp.yourdomain.com)"
                      className="flex-1 min-w-[240px] px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => saveHost(hostEnabled, hostToken, { publicBaseUrl })}
                      className="px-3 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-white cursor-pointer"
                    >
                      Save Base URL
                    </button>
                  </div>
                )}

                {urlError && <p className="text-[11px] text-[#F14C4C]">{urlError}</p>}
              </div>

              <div className="pt-3 border-t border-[#2B2B2B] flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[220px] space-y-1">
                  <label htmlFor="mcp-token" className="text-[11px] text-[#9D9D9D]">
                    Optional Bearer Token (recommended if sharing locally)
                  </label>
                  <input
                    id="mcp-token"
                    type="text"
                    value={hostToken}
                    onChange={(e) => setHostToken(e.target.value)}
                    placeholder="Leave blank for open localhost access"
                    className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => saveHost(hostEnabled, hostToken)}
                  className="px-3 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-white cursor-pointer"
                >
                  Save Token
                </button>
              </div>
            </section>

            {/* Ready-to-copy Local Client Configs */}
            <section className="bg-[#252526] border border-[#2B2B2B] overflow-hidden">
              <div className="px-4 py-2 border-b border-[#2B2B2B] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {([
                    ['claude', 'Claude Desktop'],
                    ['cursor', 'Cursor'],
                    ['vscode', 'VS Code'],
                    ['generic', 'JSON'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setClientPreset(id)}
                      className={`px-2.5 py-1 text-xs cursor-pointer ${
                        clientPreset === id ? 'bg-[#313131] text-white' : 'text-[#9D9D9D] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copyText('cfg', clientConfigSnippet)}
                  className="px-2.5 py-1 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'cfg' ? <Check className="w-3 h-3 text-[#89D185]" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'cfg' ? 'Copied' : 'Copy Config'}
                </button>
              </div>
              <pre className="p-4 bg-[#181818] text-xs font-mono text-[#9CDCFE] overflow-x-auto leading-relaxed">
                {clientConfigSnippet}
              </pre>
            </section>

            {/* Permissions & Workspace Scoping */}
            <section className="bg-[#252526] border border-[#2B2B2B]">
              <div className="px-4 py-2.5 border-b border-[#2B2B2B] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-white">Tool Permissions &amp; Workspace Scope</span>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireWriteApproval}
                      disabled={readOnlyMode}
                      onChange={(e) => saveHost(hostEnabled, hostToken, { requireWriteApproval: e.target.checked })}
                      className="w-3.5 h-3.5 accent-[#0078D4]"
                    />
                    <span>Require approval before write/delete</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={readOnlyMode}
                      onChange={(e) => saveHost(hostEnabled, hostToken, { readOnlyMode: e.target.checked })}
                      className="w-3.5 h-3.5 accent-[#0078D4]"
                    />
                    <span>Read-only mode</span>
                  </label>
                </div>
              </div>
              <div className="divide-y divide-[#2B2B2B]">
                {hostTools.map((t) => {
                  const writeTool = t.name === 'write_file' || t.name === 'delete_file';
                  const blockedByRo = readOnlyMode && writeTool;
                  const checked = !blockedByRo && allowedTools[t.name] !== false;
                  return (
                    <label
                      key={t.name}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer hover:bg-[#2A2D2E]/40"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={blockedByRo}
                          checked={checked}
                          onChange={(e) =>
                            saveHost(hostEnabled, hostToken, {
                              allowedTools: { ...allowedTools, [t.name]: e.target.checked },
                            })
                          }
                          className="w-3.5 h-3.5 accent-[#0078D4]"
                        />
                        <span className={`font-mono ${checked ? 'text-[#DCDCAA]' : 'text-[#6E7681] line-through'}`}>
                          {t.name}
                        </span>
                      </div>
                      <span className="text-[#9D9D9D] truncate">{blockedByRo ? 'Blocked (read-only)' : t.description}</span>
                    </label>
                  );
                })}
              </div>
              {availableWorkspaces.length > 0 && (
                <div className="px-4 py-3 border-t border-[#2B2B2B] space-y-2">
                  <div className="text-[11px] text-[#9D9D9D]">
                    Allowed Workspaces (leave all unchecked to allow all workspaces)
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {availableWorkspaces.map((ws) => {
                      const active = allowedWorkspaces.includes(ws);
                      return (
                        <label key={ws} className="inline-flex items-center gap-1.5 text-xs text-[#CCCCCC] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...allowedWorkspaces, ws]
                                : allowedWorkspaces.filter((x) => x !== ws);
                              saveHost(hostEnabled, hostToken, { allowedWorkspaces: next });
                            }}
                            className="w-3.5 h-3.5 accent-[#0078D4]"
                          />
                          <span className="font-mono">{ws}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Live Request Activity */}
            <section className="bg-[#252526] border border-[#2B2B2B]">
              <div className="px-4 py-2.5 border-b border-[#2B2B2B] flex items-center justify-between">
                <span className="text-xs font-medium text-white">Recent Local Agent Requests</span>
                <button
                  type="button"
                  onClick={loadState}
                  className="text-[11px] text-[#3794FF] hover:underline cursor-pointer"
                >
                  Refresh
                </button>
              </div>
              {logs.length === 0 ? (
                <p className="px-4 py-5 text-xs text-[#8A8A8A]">
                  No requests yet. Click Test or connect a local agent to {localUrl}.
                </p>
              ) : (
                <div className="divide-y divide-[#2B2B2B] max-h-56 overflow-y-auto font-mono text-[11px]">
                  {logs.map((l) => (
                    <div key={l.id} className="px-4 py-1.5 flex items-center gap-3 tabular-nums">
                      <span className="text-[#6E7681] shrink-0">{l.time}</span>
                      <span className={l.status === 'ok' ? 'text-[#89D185] w-28 shrink-0' : 'text-[#F14C4C] w-28 shrink-0'}>
                        {l.method}
                      </span>
                      <span className="text-[#CCCCCC] truncate">{l.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Exclusive MCP Connection Cursor (concave gradient delta pointer only) */}
            <section className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-medium text-white">MCP Connection Cursor</h2>
                  <p className="text-xs text-[#9D9D9D] mt-0.5">
                    Used exclusively for MCP connections and this view — customize the gradient color below.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 px-3 py-2 bg-[#1F1F1F] border border-[#3C3C3C] rounded-md">
                  <svg width="32" height="32" viewBox="0 0 28 28" aria-label="MCP delta cursor preview">
                    <defs>
                      <linearGradient id="he-mcp-delta-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor={mcpGradStart} />
                        <stop offset="100%" stopColor={mcpGradEnd} />
                      </linearGradient>
                    </defs>
                    <path d={MCP_DELTA_PATH} transform="translate(0.4 1.2)" fill="#000000" fillOpacity="0.28" />
                    <path d={MCP_DELTA_PATH} fill="url(#he-mcp-delta-grad)" />
                  </svg>
                  <div className="text-[10px] leading-tight">
                    <div className="text-white font-medium">Delta</div>
                    <div className="text-[#8A8A8A] font-mono">{mcpCursorColor.toUpperCase()}</div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {CURSOR_COLOR_PRESETS.map((c) => {
                  const active = mcpCursorColor.toUpperCase() === c.toUpperCase();
                  return (
                    <button
                      key={`mcp-${c}`}
                      type="button"
                      onClick={() => applyMcpColor(c)}
                      title={c}
                      className={`w-6 h-6 rounded-sm border cursor-pointer ${
                        active ? 'border-white scale-110' : 'border-transparent hover:border-[#8A8A8A]'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  );
                })}
                <div className="flex items-center gap-1.5 ml-1">
                  <input
                    type="color"
                    value={isValidHexColor(mcpCursorColor) ? mcpCursorColor : '#1FA2FF'}
                    onChange={(e) => applyMcpColor(e.target.value)}
                    className="w-7 h-6 bg-transparent border border-[#3C3C3C] p-0 cursor-pointer"
                    title="Custom MCP cursor color"
                  />
                  <input
                    type="text"
                    value={mcpHexDraft}
                    onChange={(e) => applyMcpColor(e.target.value)}
                    placeholder="#1FA2FF"
                    className="w-24 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[11px] font-mono text-white"
                  />
                </div>
              </div>

              <div className="rounded-md border border-dashed border-[#3C3C3C] bg-[#1F1F1F] py-2 text-center text-[11px] text-[#9D9D9D]">
                Move your pointer anywhere inside MCP to use your custom Delta cursor
              </div>
            </section>
          </div>
        ) : (
          /* Client Connections Tab */
          <div className="space-y-6">
            <form onSubmit={handleAddServer} className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3">
              <div className="text-sm font-medium text-white">Connect External MCP Server</div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name (e.g. filesystem)"
                  className="md:col-span-3 px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white"
                />
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://example.com/mcp"
                  className="md:col-span-5 px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
                />
                <select
                  value={newTransport}
                  onChange={(e) => setNewTransport(e.target.value as 'http' | 'sse')}
                  className="md:col-span-2 px-2 py-1.5 bg-[#313131] border border-[#3C3C3C] text-xs text-white"
                >
                  <option value="http">HTTP</option>
                  <option value="sse">SSE</option>
                </select>
                <button
                  type="submit"
                  className="md:col-span-2 px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
              <input
                type="text"
                value={newAuth}
                onChange={(e) => setNewAuth(e.target.value)}
                placeholder="Optional Authorization header (e.g. Bearer sk-...)"
                className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
              />
              {formError && <div className="text-xs text-[#F14C4C]">{formError}</div>}
            </form>

            {servers.length === 0 ? (
              <div className="p-8 bg-[#252526] border border-[#2B2B2B] text-center text-xs text-[#8A8A8A]">
                No external MCP servers added yet. Paste any HTTP/SSE MCP endpoint above to connect and inspect its tools.
              </div>
            ) : (
              <div className="space-y-3">
                {servers.map((srv) => (
                  <div key={srv.id} className="bg-[#252526] border border-[#2B2B2B] overflow-hidden">
                    <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-white">{srv.name}</span>
                          <span
                            className={`text-[11px] ${
                              srv.status === 'connected'
                                ? 'text-[#89D185]'
                                : srv.status === 'error'
                                ? 'text-[#F14C4C]'
                                : 'text-[#8A8A8A]'
                            }`}
                          >
                            · {srv.status || 'disconnected'}
                          </span>
                        </div>
                        <div className="text-xs font-mono text-[#9D9D9D] truncate mt-0.5">{srv.url}</div>
                        {srv.lastError && <div className="text-xs text-[#F14C4C] mt-1">{srv.lastError}</div>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === srv.id}
                          onClick={() => handleConnect(srv.id)}
                          className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                        >
                          {busyId === srv.id ? 'Connecting...' : 'Connect'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteServer(srv)}
                          className="p-1.5 bg-[#313131] hover:bg-[#5A1D1D] text-[#CCCCCC] hover:text-white cursor-pointer"
                          title="Remove server"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {srv.tools && srv.tools.length > 0 && (
                      <div className="border-t border-[#2B2B2B] divide-y divide-[#2B2B2B] bg-[#1E1E1E]">
                        {srv.tools.map((tool) => (
                          <div key={tool.name} className="px-4 py-2 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-mono text-[#DCDCAA]">{tool.name}</div>
                              {tool.description && (
                                <div className="text-[11px] text-[#9D9D9D] truncate">{tool.description}</div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTool({ serverId: srv.id, tool });
                                setToolArgs('{}');
                                setToolOutput(null);
                              }}
                              className="px-2 py-1 bg-[#313131] hover:bg-[#3E3E42] text-[11px] text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Play className="w-3 h-3" />
                              Run
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {selectedTool && (
              <div className="p-4 bg-[#252526] border border-[#0078D4] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-mono text-[#DCDCAA]">Run tool: {selectedTool.tool.name}</div>
                  <button
                    type="button"
                    onClick={() => setSelectedTool(null)}
                    className="text-xs text-[#9D9D9D] hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <textarea
                  value={toolArgs}
                  onChange={(e) => setToolArgs(e.target.value)}
                  rows={3}
                  className="w-full p-2.5 bg-[#181818] border border-[#3C3C3C] text-xs font-mono text-white outline-none focus:border-[#0078D4]"
                />
                <button
                  type="button"
                  onClick={handleRunRemoteTool}
                  className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer"
                >
                  Execute Tool
                </button>
                {toolOutput && (
                  <pre className="p-3 bg-[#181818] border border-[#2B2B2B] text-[11px] font-mono text-[#CCCCCC] overflow-x-auto max-h-60">
                    {toolOutput}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteServer)}
        title="Remove MCP Server"
        message={`Remove connected MCP server "${pendingDeleteServer?.name || ''}"?`}
        detail={pendingDeleteServer?.url}
        confirmLabel="Remove Server"
        danger
        onCancel={() => setPendingDeleteServer(null)}
        onConfirm={() => {
          const target = pendingDeleteServer;
          setPendingDeleteServer(null);
          if (target) handleDelete(target.id);
        }}
      />
    </div>
  );
};
