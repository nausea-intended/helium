import React from 'react';
import {
  Ban,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crown,
  Eye,
  EyeOff,
  FileDiff,
  FilePlus,
  FolderLock,
  Globe,
  History,
  Lock,
  LogOut,
  MessageSquare,
  Pencil,
  PencilOff,
  Radio,
  RotateCcw,
  ScrollText,
  Send,
  Shield,
  Trash2,
  Unlock,
  Upload,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { HeliumLogo } from './HeliumLogo';
import {
  ActivityPrefs,
  ActivityStatusMode,
  CURSOR_COLOR_PRESETS,
  CollabChatMessage,
  CollabHistorySummary,
  CollabLineComment,
  CollabMember,
  CollabPendingShare,
  CollabPermissions,
  CollabRoomSettings,
  CollabRoomSnapshot,
  CursorStyle,
  FolderAccessLevel,
  LocalCursorPrefs,
  MCP_DELTA_PATH,
  POINTER_ARROW_PATH,
  buildAppCursorCss,
  buildCollabInviteUrl,
  buildHexGradientPair,
  extractFoldersFromPaths,
  extractInviteP2p,
  extractInviteServer,
  extractInviteToken,
  extractRoomCode,
  formatElapsed,
  getCollabServerDisplayHost,
  getCursorContrastText,
  isLocalWindowOrigin,
  isValidHexColor,
  normalizeCollabWsUrl,
} from '../lib/collab';
import { ConfirmDialog } from './ConfirmDialog';

interface CollabSidebarProps {
  room: CollabRoomSnapshot | null;
  connState: 'idle' | 'connecting' | 'connected' | 'reconnecting';
  displayName: string;
  onChangeDisplayName: (name: string) => void;
  cursorPrefs: LocalCursorPrefs;
  onChangeCursorPrefs: (prefs: LocalCursorPrefs) => void;
  showAllCursors: boolean;
  onToggleShowAllCursors: (show: boolean) => void;
  hiddenCursorIds: string[];
  onToggleMemberCursor: (memberId: string) => void;
  error: string | null;
  onClearError: () => void;
  workspaceName: string | null;
  watchingId: string | null;
  unreadChat: number;
  onClearUnreadChat: () => void;
  lockedFiles: Record<string, string | null>;
  workspaceFiles: string[];
  onHostSession: (defaultRole: 'editor' | 'viewer') => void;
  onJoinSession: (
    code: string,
    password?: string,
    inviteToken?: string,
    serverUrl?: string,
    p2pPeerId?: string
  ) => void;
  collabServerUrl: string;
  onChangeCollabServerUrl: (raw: string) => void;
  p2pPeerId?: string | null;
  p2pStatus?: 'idle' | 'connecting' | 'ready' | 'error';
  onLeaveSession: () => void;
  onEndSession: () => void;
  onWatchMember: (memberId: string | null) => void;
  onSummonAll: () => void;
  onSetMemberRole: (memberId: string, role: 'editor' | 'viewer') => void;
  onToggleBanEdit: (memberId: string) => void;
  onSetMemberPermissions: (memberId: string, perms: CollabPermissions) => void;
  onTransferHost: (memberId: string) => void;
  onKickMember: (memberId: string) => void;
  onBanMember: (memberId: string) => void;
  onUnbanClient: (clientKey: string) => void;
  onToggleFileLock: (path: string) => void;
  onUpdateSettings: (patch: Partial<CollabRoomSettings> & { password?: string; inviteExpiresInMin?: number }) => void;
  onCreateSnapshot: (label?: string) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
  onRequestSnapshotDiff?: (snapshotId: string) => void;
  onRestoreSnapshotFile?: (snapshotId: string, path: string) => void;
  onSendChat: (text: string) => void;
  onJumpToFile: (path: string, line?: number) => void;
  activeFile: string | null;
  activityPrefs: ActivityPrefs;
  onChangeActivityPrefs: (prefs: ActivityPrefs) => void;
  sessionStartedAt: number;
  onAddFilesToSession: (files: Array<{ path: string; content: string; binaryBase64?: string }>) => void;
  onShareFile: (file: { path: string; content: string; binaryBase64?: string }) => void;
  onAcceptShare: (shareId: string, targetFolder: string) => void;
  onRejectShare: (shareId: string) => void;
  onPreviewShareDiff: (share: CollabPendingShare, targetFolder: string) => void;
  onSetMemberFolderOverride: (memberId: string, folder: string, level: FolderAccessLevel | 'inherit') => void;
  onReopenSession: (code: string) => void;
  activeLine: number;
  onAddComment: (file: string, line: number, text: string) => void;
  onReplyComment: (commentId: string, text: string) => void;
  onResolveComment: (commentId: string, resolved: boolean) => void;
  onDeleteComment: (commentId: string) => void;
  knockingState?: { code: string; name: string } | null;
  onCancelKnock?: () => void;
  onApproveKnock?: (knockId: string) => void;
  onDenyKnock?: (knockId: string) => void;
  mcpCursorColor?: string;
  onChangeMcpCursorColor?: (color: string) => void;
}

type InnerTab = 'people' | 'chat' | 'snaps' | 'access';

const PERM_LABELS: Array<{ key: keyof CollabPermissions; label: string }> = [
  { key: 'canEdit', label: 'Edit files' },
  { key: 'canCreateFiles', label: 'Create files' },
  { key: 'canDeleteFiles', label: 'Delete files' },
  { key: 'canRenameFiles', label: 'Rename files' },
  { key: 'canSave', label: 'Save to host disk' },
  { key: 'canChat', label: 'Send chat messages' },
  { key: 'canManageSnapshots', label: 'Create / restore snapshots' },
];

const CURSOR_STYLES: Array<{ id: CursorStyle; label: string }> = [
  { id: 'line', label: 'Pointer' },
  { id: 'bar', label: 'Pill' },
  { id: 'block', label: 'Frame' },
  { id: 'underline', label: 'Under' },
  { id: 'arrow', label: 'Rim' },
];

export const CollabSidebar: React.FC<CollabSidebarProps> = ({
  room,
  connState,
  displayName,
  onChangeDisplayName,
  cursorPrefs,
  onChangeCursorPrefs,
  showAllCursors,
  onToggleShowAllCursors,
  hiddenCursorIds,
  onToggleMemberCursor,
  error,
  onClearError,
  workspaceName,
  watchingId,
  unreadChat,
  onClearUnreadChat,
  lockedFiles,
  workspaceFiles,
  onHostSession,
  onJoinSession,
  collabServerUrl,
  onChangeCollabServerUrl,
  p2pPeerId = null,
  p2pStatus = 'idle',
  onLeaveSession,
  onEndSession,
  onWatchMember,
  onSummonAll,
  onSetMemberRole,
  onToggleBanEdit,
  onSetMemberPermissions,
  onTransferHost,
  onKickMember,
  onBanMember,
  onUnbanClient,
  onToggleFileLock,
  onUpdateSettings,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onRequestSnapshotDiff,
  onRestoreSnapshotFile,
  onSendChat,
  onJumpToFile,
  activeFile,
  activityPrefs,
  onChangeActivityPrefs,
  sessionStartedAt,
  onAddFilesToSession,
  onShareFile,
  onAcceptShare,
  onRejectShare,
  onPreviewShareDiff,
  onSetMemberFolderOverride,
  onReopenSession,
  activeLine,
  onAddComment,
  onReplyComment,
  onResolveComment,
  onDeleteComment,
  knockingState,
  onCancelKnock,
  onApproveKnock,
  onDenyKnock,
  mcpCursorColor,
  onChangeMcpCursorColor,
}) => {
  const [joinInput, setJoinInput] = React.useState('');
  const [joinPassword, setJoinPassword] = React.useState('');
  const [serverDraft, setServerDraft] = React.useState(collabServerUrl);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [serverSaved, setServerSaved] = React.useState(false);
  const [roomPasswordDraft, setRoomPasswordDraft] = React.useState('');
  const [confirmReopenCode, setConfirmReopenCode] = React.useState<string | null>(null);
  const [restoreFilePick, setRestoreFilePick] = React.useState<Record<string, string>>({});
  const [defaultRole, setDefaultRole] = React.useState<'editor' | 'viewer'>('editor');
  const [innerTab, setInnerTab] = React.useState<InnerTab>('people');
  const [chatMode, setChatMode] = React.useState<'chat' | 'comments'>('chat');
  const [snapsMode, setSnapsMode] = React.useState<'snaps' | 'audit'>('snaps');
  const [chatInput, setChatInput] = React.useState('');
  const [commentInput, setCommentInput] = React.useState('');
  const [replyDrafts, setReplyDrafts] = React.useState<Record<string, string>>({});
  const [showResolvedComments, setShowResolvedComments] = React.useState(false);
  const [snapLabel, setSnapLabel] = React.useState('');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [editingName, setEditingName] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState(displayName);
  const [expandedMemberId, setExpandedMemberId] = React.useState<string | null>(null);
  const [hexDraft, setHexDraft] = React.useState(cursorPrefs.color);
  const [shareFolders, setShareFolders] = React.useState<Record<string, string>>({});
  const [dropActive, setDropActive] = React.useState(false);
  const [savedRooms, setSavedRooms] = React.useState<CollabHistorySummary[]>([]);
  const [lanUrls, setLanUrls] = React.useState<string[]>([]);
  const [serverTesting, setServerTesting] = React.useState(false);
  const [pendingConfirm, setPendingConfirm] = React.useState<{
    title: string;
    message: string;
    detail?: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [nowTick, setNowTick] = React.useState(() => Date.now());
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const addFilesInputRef = React.useRef<HTMLInputElement | null>(null);
  const shareFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const loadHistory = React.useCallback(async () => {
    try {
      const res = await fetch('/api/collab/history');
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: CollabHistorySummary[] };
      if (Array.isArray(data.rooms)) setSavedRooms(data.rooms);
    } catch {
      // ignore
    }
  }, []);

  React.useEffect(() => {
    if (!room) loadHistory();
  }, [room, loadHistory]);

  React.useEffect(() => {
    let active = true;
    fetch('/api/collab/endpoints')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { lanUrls?: string[] } | null) => {
        if (!active || !data || !Array.isArray(data.lanUrls)) return;
        setLanUrls(data.lanUrls.filter((u): u is string => typeof u === 'string'));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [room?.code]);

  React.useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const readTextFiles = async (
    fileList: FileList | null
  ): Promise<Array<{ path: string; content: string; binaryBase64?: string }>> => {
    if (!fileList || fileList.length === 0) return [];
    const results: Array<{ path: string; content: string; binaryBase64?: string }> = [];
    for (const file of Array.from(fileList).slice(0, 40)) {
      try {
        const rel = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, '/');
        const isBin =
          /\.(png|jpe?g|webp|gif|bmp|ico|pdf|zip|woff2?|ttf|otf|mp3|wav|mp4|webm|erf|irf|bin|wasm)$/i.test(rel) ||
          (file.type && !file.type.startsWith('text/') && !/json|javascript|xml|svg/.test(file.type));
        if (isBin) {
          if (file.size > 1_048_576) continue;
          const bytes = new Uint8Array(await file.arrayBuffer());
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          results.push({ path: rel, content: '', binaryBase64: btoa(bin) });
        } else {
          const text = await file.text();
          results.push({ path: rel, content: text });
        }
      } catch {
        // skip unreadable file
      }
    }
    return results;
  };

  const sessionFolders = React.useMemo(
    () => extractFoldersFromPaths(workspaceFiles),
    [workspaceFiles]
  );

  const pendingShares = room?.pendingShares || [];

  React.useEffect(() => {
    setNameDraft(displayName);
  }, [displayName]);

  React.useEffect(() => {
    setHexDraft(cursorPrefs.color);
  }, [cursorPrefs.color]);

  React.useEffect(() => {
    setServerDraft(collabServerUrl);
    setServerError(null);
  }, [collabServerUrl]);

  React.useEffect(() => {
    if (innerTab === 'chat') {
      onClearUnreadChat();
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [innerTab, room?.chat.length, onClearUnreadChat]);

  const copy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const selfMember = room?.members.find((m) => m.id === room.selfId) ?? null;
  const isHost = Boolean(room && selfMember?.role === 'host');
  const canSnap = isHost || Boolean(selfMember?.permissions?.canManageSnapshots);
  const canChat = !room || isHost || Boolean(selfMember?.permissions?.canChat);

  const renderChatText = (msg: CollabChatMessage) => {
    const pattern = /([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+(?::\d+)?)/g;
    const parts = msg.text.split(pattern);
    return parts.map((part, idx) => {
      if (idx % 2 === 1) {
        const [file, lineRaw] = part.split(':');
        if (workspaceFiles.includes(file)) {
          const line = lineRaw ? Math.max(1, Number(lineRaw) || 1) : undefined;
          return (
            <button
              key={`${msg.id}-${idx}`}
              type="button"
              onClick={() => onJumpToFile(file, line)}
              className="text-[#3794FF] hover:underline font-mono cursor-pointer"
            >
              {part}
            </button>
          );
        }
      }
      return <React.Fragment key={`${msg.id}-${idx}`}>{part}</React.Fragment>;
    });
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean || !canChat) return;
    onSendChat(clean);
    setChatInput('');
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = extractRoomCode(joinInput);
    if (!code) return;
    const token = extractInviteToken(joinInput);
    const server = extractInviteServer(joinInput);
    const p2p = extractInviteP2p(joinInput);
    onClearError();
    onJoinSession(
      code,
      joinPassword.trim() || undefined,
      token || undefined,
      server || undefined,
      p2p || undefined
    );
  };

  const handleSaveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = serverDraft.trim();
    if (!trimmed) {
      setServerError(null);
      onChangeCollabServerUrl('');
      setServerSaved(true);
      window.setTimeout(() => setServerSaved(false), 1500);
      return;
    }
    const normalized = normalizeCollabWsUrl(trimmed);
    if (!normalized) {
      setServerError('Enter a valid https:// or wss:// Helium relay URL.');
      return;
    }
    setServerTesting(true);
    setServerError(null);
    try {
      const wsUrl = new URL(normalized);
      const httpOrigin = `${wsUrl.protocol === 'wss:' ? 'https:' : 'http:'}//${wsUrl.host}`;
      const res = await fetch(`${httpOrigin}/api/health`, {
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) {
        setServerError(`Relay server responded with HTTP ${res.status}. Make sure it is a live Helium server.`);
        return;
      }
      onChangeCollabServerUrl(normalized);
      setServerSaved(true);
      window.setTimeout(() => setServerSaved(false), 1800);
    } catch {
      setServerError(`Could not reach ${normalized.replace(/^wss?:\/\//, '')} — check the URL and make sure it is running.`);
    } finally {
      setServerTesting(false);
    }
  };

  const saveName = () => {
    const clean = nameDraft.trim().slice(0, 28);
    if (clean) onChangeDisplayName(clean);
    setEditingName(false);
  };

  const applyHex = (val: string) => {
    setHexDraft(val);
    if (isValidHexColor(val)) {
      onChangeCursorPrefs({ ...cursorPrefs, color: val });
    }
  };

  const renderCursorCustomizer = () => (
    <section className="space-y-2.5">
      <div className="text-[11px] font-medium text-[#BBBBBB]">MY CURSOR</div>
      <div className="grid grid-cols-6 gap-1.5">
        {CURSOR_COLOR_PRESETS.map((c) => {
          const active = cursorPrefs.color.toUpperCase() === c.toUpperCase();
          return (
            <button
              key={c}
              type="button"
              onClick={() => onChangeCursorPrefs({ ...cursorPrefs, color: c })}
              title={c}
              className={`h-5 w-full cursor-pointer border ${
                active ? 'border-white scale-110' : 'border-transparent hover:border-[#8A8A8A]'
              }`}
              style={{ backgroundColor: c }}
            />
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={isValidHexColor(cursorPrefs.color) ? cursorPrefs.color : '#3794FF'}
          onChange={(e) => onChangeCursorPrefs({ ...cursorPrefs, color: e.target.value })}
          className="w-7 h-6 bg-transparent border border-[#3C3C3C] cursor-pointer p-0 shrink-0"
          title="Pick custom color"
        />
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => applyHex(e.target.value)}
          placeholder="#3794FF"
          className="flex-1 min-w-0 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[11px] font-mono text-white"
        />
      </div>
      {/* Live visual preview of the selected cursor style & color inside the editor */}
      {(() => {
        const safeColor = isValidHexColor(cursorPrefs.color) ? cursorPrefs.color : '#3794FF';
        const [gradStart, gradEnd] = buildHexGradientPair(safeColor, 14);
        const pillText = getCursorContrastText(safeColor);
        const previewName = (displayName || 'You').slice(0, 14);
        const isArrow = cursorPrefs.style === 'arrow';
        const pointerCss = buildAppCursorCss(safeColor, cursorPrefs.style);
        const gradId = `he-ptr-grad-${safeColor.slice(1)}`;
        return (
          <div className="space-y-2">
            {/* Mini code editor preview */}
            <div className="rounded-md bg-[#1F1F1F] border border-[#2B2B2B] px-2.5 pt-7 pb-2.5 font-mono text-[11px] leading-[18px] overflow-hidden">
              <div className="flex items-center text-[#9CDCFE] whitespace-nowrap">
                <span className="text-[#6E7681] w-4 shrink-0 select-none text-[10px]">1</span>
                <span className="text-[#C586C0]">const</span>
                <span className="text-[#CCCCCC] mx-1">name</span>
                <span className="text-[#CCCCCC] mr-1">=</span>
                <span className="relative inline-flex items-end">
                  <span
                    className="absolute -top-[20px] left-0 inline-flex items-center gap-0.5 px-2 py-[2px] text-[9.5px] font-sans font-semibold leading-none whitespace-nowrap pointer-events-none shadow-md border border-white/25"
                    style={{
                      backgroundColor: safeColor,
                      color: pillText,
                      borderRadius: cursorPrefs.style === 'block' ? '5px' : '999px',
                    }}
                  >
                    {(isArrow || cursorPrefs.style === 'line') && (
                      <svg width="10" height="10" viewBox="0 0 28 28" aria-hidden="true" className="-ml-1 shrink-0">
                        <path
                          d={POINTER_ARROW_PATH}
                          fill={isArrow ? safeColor : gradStart}
                          stroke={isArrow ? '#FFFFFF' : 'none'}
                          strokeWidth={isArrow ? '2.4' : '0'}
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    {previewName}
                  </span>
                  {cursorPrefs.style === 'block' ? (
                    <span
                      className="inline-block px-[1px] text-white rounded-[3px]"
                      style={{ backgroundColor: `${safeColor}44`, boxShadow: `inset 0 0 0 1.2px ${safeColor}` }}
                    >
                      &quot;
                    </span>
                  ) : cursorPrefs.style === 'underline' ? (
                    <span
                      className="inline-block px-[1px] text-[#CE9178]"
                      style={{ borderBottom: `3px solid ${safeColor}`, borderRadius: '2px' }}
                    >
                      &quot;
                    </span>
                  ) : (
                    <>
                      <span
                        className="inline-block h-[15px] self-center mr-[1px] rounded-full"
                        style={{
                          width: cursorPrefs.style === 'bar' ? '4px' : '2px',
                          backgroundColor: safeColor,
                          boxShadow:
                            cursorPrefs.style === 'bar'
                              ? `0 0 0 2px ${safeColor}26`
                              : isArrow
                                ? `0 0 8px ${safeColor}66`
                                : undefined,
                        }}
                      />
                      <span className="text-[#CE9178]">&quot;</span>
                    </>
                  )}
                  <span
                    className="text-[#CE9178] px-0.5 rounded-[3px]"
                    style={{ backgroundColor: `${safeColor}2B` }}
                  >
                    helium&quot;
                  </span>
                </span>
                <span className="text-[#CCCCCC]">;</span>
              </div>
            </div>

            {/* Visual gallery of all 5 smooth rounded clicking pointer SVG icons */}
            <div className="grid grid-cols-5 gap-1">
              {CURSOR_STYLES.map((st) => {
                const selected = cursorPrefs.style === st.id;
                return (
                  <button
                    key={`preview-${st.id}`}
                    type="button"
                    onClick={() => onChangeCursorPrefs({ ...cursorPrefs, style: st.id })}
                    title={`Select ${st.label} cursor`}
                    className={`flex flex-col items-center justify-center gap-1 py-2 rounded-md border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#252D38] border-[#0078D4] text-white shadow-inner'
                        : 'bg-[#1F1F1F] border-[#2B2B2B] text-[#9D9D9D] hover:bg-[#2A2D2E] hover:text-[#E6E6E6]'
                    }`}
                  >
                    <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true">
                      <defs>
                        <linearGradient id={`${gradId}-${st.id}`} x1="0%" y1="0%" x2="20%" y2="100%">
                          <stop offset="0%" stopColor={gradStart} />
                          <stop offset="100%" stopColor={gradEnd} />
                        </linearGradient>
                      </defs>
                      {st.id === 'line' ? (
                        <>
                          <path d={POINTER_ARROW_PATH} transform="translate(0.3 1.2)" fill="#000000" fillOpacity="0.26" />
                          <path d={POINTER_ARROW_PATH} fill={`url(#${gradId}-${st.id})`} />
                        </>
                      ) : st.id === 'bar' ? (
                        <>
                          <rect x="10.5" y="4.8" width="7" height="20.4" rx="3.5" fill="#000000" fillOpacity="0.28" />
                          <circle cx="14" cy="14" r="9.5" fill={safeColor} fillOpacity="0.14" stroke={safeColor} strokeOpacity="0.4" strokeWidth="1.1" />
                          <rect x="10.8" y="3.8" width="6.4" height="20.4" rx="3.2" fill={safeColor} stroke="#FFFFFF" strokeWidth="1.8" />
                        </>
                      ) : st.id === 'block' ? (
                        <>
                          <rect x="4.8" y="5.8" width="18.4" height="18.4" rx="6.2" fill="none" stroke="#000000" strokeOpacity="0.28" strokeWidth="3" />
                          <rect x="4.8" y="4.8" width="18.4" height="18.4" rx="6.2" fill={safeColor} fillOpacity="0.22" stroke="#FFFFFF" strokeWidth="3" />
                          <rect x="4.8" y="4.8" width="18.4" height="18.4" rx="6.2" fill="none" stroke={safeColor} strokeWidth="1.8" />
                          <circle cx="14" cy="14" r="2.6" fill={safeColor} stroke="#FFFFFF" strokeWidth="1.2" />
                        </>
                      ) : st.id === 'underline' ? (
                        <>
                          <g transform="translate(0.5 0.2) scale(0.76)">
                            <path d={POINTER_ARROW_PATH} transform="translate(0.3 1.4)" fill="#000000" fillOpacity="0.26" />
                            <path d={POINTER_ARROW_PATH} fill={`url(#${gradId}-${st.id})`} />
                          </g>
                          <rect x="4.2" y="22.0" width="19.6" height="3.8" rx="1.9" fill="#000000" fillOpacity="0.24" />
                          <rect x="4.2" y="20.8" width="19.6" height="3.8" rx="1.9" fill={safeColor} stroke="#FFFFFF" strokeWidth="1.4" />
                        </>
                      ) : (
                        <>
                          <path d={POINTER_ARROW_PATH} transform="translate(0.3 1.3)" fill="#000000" fillOpacity="0.26" />
                          <path d={POINTER_ARROW_PATH} fill={safeColor} stroke="#FFFFFF" strokeWidth="2.0" strokeLinejoin="round" strokeLinecap="round" />
                        </>
                      )}
                    </svg>
                    <span className="text-[9px] leading-none">{st.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Interactive hover pad showing the real OS/browser cursor */}
            <div
              className="rounded-md border border-dashed border-[#3C3C3C] bg-[#1F1F1F]/70 py-2 text-center text-[10px] text-[#9D9D9D] select-none transition-colors hover:border-[#0078D4]/70 hover:text-[#E6E6E6]"
              style={{ cursor: pointerCss }}
            >
              Hover here to try your smooth pointer
            </div>
          </div>
        );
      })()}

      <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer pt-0.5">
        <span>Apply custom cursor across app</span>
        <input
          type="checkbox"
          checked={cursorPrefs.applyToApp}
          onChange={(e) => onChangeCursorPrefs({ ...cursorPrefs, applyToApp: e.target.checked })}
          className="accent-[#0078D4]"
        />
      </label>

      <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer">
        <span>Smooth spring motion</span>
        <input
          type="checkbox"
          checked={cursorPrefs.springSmoothing !== false}
          onChange={(e) => onChangeCursorPrefs({ ...cursorPrefs, springSmoothing: e.target.checked })}
          className="accent-[#0078D4]"
        />
      </label>

      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Idle fade</span>
        <select
          value={cursorPrefs.idleFadeSec ?? 10}
          onChange={(e) => onChangeCursorPrefs({ ...cursorPrefs, idleFadeSec: Number(e.target.value) })}
          className="px-2 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[11px] text-white outline-none"
        >
          <option value={0}>Off</option>
          <option value={5}>5s</option>
          <option value={10}>10s</option>
          <option value={20}>20s</option>
        </select>
      </label>

      {mcpCursorColor && onChangeMcpCursorColor && (() => {
        const safeMcp = isValidHexColor(mcpCursorColor) ? mcpCursorColor : '#1FA2FF';
        const [mStart, mEnd] = buildHexGradientPair(safeMcp, 52);
        return (
          <div className="pt-2 border-t border-[#2B2B2B] space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-[#9D9D9D]">
              <span className="font-medium text-[#BBBBBB]">MCP DELTA CURSOR</span>
              <span className="inline-flex items-center gap-1 font-mono">
                <svg width="14" height="14" viewBox="0 0 28 28" aria-hidden="true">
                  <defs>
                    <linearGradient id="he-cs-mcp-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={mStart} />
                      <stop offset="100%" stopColor={mEnd} />
                    </linearGradient>
                  </defs>
                  <path d={MCP_DELTA_PATH} fill="url(#he-cs-mcp-grad)" />
                </svg>
                {safeMcp.toUpperCase()}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {CURSOR_COLOR_PRESETS.slice(0, 8).map((c) => {
                const active = safeMcp.toUpperCase() === c.toUpperCase();
                return (
                  <button
                    key={`cs-mcp-${c}`}
                    type="button"
                    onClick={() => onChangeMcpCursorColor(c)}
                    title={`MCP Delta ${c}`}
                    className={`w-4 h-4 rounded-sm border cursor-pointer ${
                      active ? 'border-white scale-110' : 'border-transparent hover:border-[#8A8A8A]'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                );
              })}
              <input
                type="color"
                value={safeMcp}
                onChange={(e) => onChangeMcpCursorColor(e.target.value)}
                className="w-5 h-4 bg-transparent border border-[#3C3C3C] p-0 cursor-pointer ml-auto"
                title="Custom MCP delta color"
              />
            </div>
          </div>
        );
      })()}
    </section>
  );

  return (
    <div className="h-full flex flex-col bg-[#181818] text-[#CCCCCC]">
      <div className="px-4 h-[35px] flex items-center justify-between text-[11px] font-medium tracking-wide text-[#BBBBBB] shrink-0">
        <span>COLLABORATION</span>
        {room && (
          <span
            className={`inline-flex items-center gap-1 text-[10px] ${
              connState === 'connected' ? 'text-[#89D185]' : 'text-[#CCA700]'
            }`}
            title={connState}
          >
            {connState === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {connState === 'connected' ? 'Live' : 'Reconnecting'}
          </span>
        )}
      </div>

      {/* Display name row */}
      <div className="px-3 py-2 border-y border-[#2B2B2B] flex items-center justify-between gap-2 text-xs shrink-0">
        {editingName ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveName();
            }}
            className="flex-1 flex items-center gap-1"
          >
            <input
              autoFocus
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={saveName}
              maxLength={28}
              className="flex-1 px-1.5 py-0.5 bg-[#313131] border border-[#0078D4] outline-none text-xs text-white"
            />
          </form>
        ) : (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selfMember?.color || cursorPrefs.color }}
              />
              <span className="truncate text-[#E6E6E6]">{displayName}</span>
            </div>
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="text-[11px] text-[#3794FF] hover:underline cursor-pointer shrink-0"
            >
              Rename
            </button>
          </>
        )}
      </div>

      {error && (
        <div className="mx-3 mt-2 p-2 bg-[#5A1D1D]/60 border border-[#F14C4C]/40 text-[11px] text-[#F48771] flex items-start justify-between gap-2 shrink-0">
          <span>{error}</span>
          <button
            type="button"
            onClick={onClearError}
            className="text-[#CCCCCC] hover:text-white cursor-pointer shrink-0"
          >
            ×
          </button>
        </div>
      )}

      {!room ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <section className="space-y-2.5">
            <div className="text-[11px] font-medium text-[#BBBBBB]">HOST LIVE SESSION</div>
            <p className="text-[11px] text-[#8A8A8A] leading-relaxed">
              Share {workspaceName ? `"${workspaceName}"` : 'your active workspace'} with live letter-by-letter sync, independent windows, host camera view, kick/ban/edit-ban controls, auto-snapshots, and custom cursors.
            </p>
            <label className="flex items-center justify-between gap-2 text-[11px] text-[#CCCCCC]">
              <span>Default guest role</span>
              <select
                value={defaultRole}
                onChange={(e) => setDefaultRole(e.target.value as 'editor' | 'viewer')}
                className="px-2 py-1 bg-[#313131] border border-[#3C3C3C] text-[11px] text-white outline-none"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer (read-only)</option>
              </select>
            </label>
            <button
              type="button"
              disabled={connState === 'connecting' || !workspaceName}
              onClick={() => onHostSession(defaultRole)}
              className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5" />
              {connState === 'connecting' ? 'Starting...' : 'Host Session'}
            </button>
          </section>

          <div className="border-t border-[#2B2B2B]" />

          {knockingState ? (
            <div className="p-3 bg-[#1E2A3A] border border-[#0078D4]/50 space-y-2 text-[11px]">
              <div className="font-medium text-white">Waiting for host approval...</div>
              <p className="text-[#B5C6DC] leading-relaxed">
                Asked to join <span className="font-mono text-white">{knockingState.code}</span> as{' '}
                <span className="text-white">{knockingState.name}</span>.
              </p>
              {onCancelKnock && (
                <button
                  type="button"
                  onClick={onCancelKnock}
                  className="w-full py-1 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] hover:text-white text-[11px] cursor-pointer"
                >
                  Cancel Request
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={handleJoinSubmit} className="space-y-2">
              <div className="text-[11px] font-medium text-[#BBBBBB]">JOIN SESSION</div>
              <input
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="Paste invite link or room code (HE-4K9M)"
                className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
              />
              <input
                type="password"
                value={joinPassword}
                onChange={(e) => setJoinPassword(e.target.value)}
                placeholder="Room password (if required)"
                className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white"
              />
              <button
                type="submit"
                disabled={!joinInput.trim() || connState === 'connecting'}
                className="w-full py-1.5 px-3 bg-[#313131] hover:bg-[#3E3E42] disabled:opacity-50 text-[#CCCCCC] hover:text-white text-xs cursor-pointer"
              >
                {connState === 'connecting' ? 'Connecting...' : 'Join Room'}
              </button>
            </form>
          )}

          <div className="border-t border-[#2B2B2B] pt-3">
            <form onSubmit={handleSaveServer} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#BBBBBB]">
                  <Globe className="w-3.5 h-3.5 text-[#3794FF]" />
                  SHARING MODE
                </span>
                <span
                  className="text-[10px] truncate max-w-[140px] text-[#89D185]"
                  title={collabServerUrl || 'Automatic Worldwide P2P WebRTC'}
                >
                  {collabServerUrl
                    ? getCollabServerDisplayHost(collabServerUrl)
                    : !isLocalWindowOrigin()
                      ? 'Cloud Live'
                      : 'Worldwide P2P'}
                </span>
              </div>
              <input
                type="text"
                value={serverDraft}
                onChange={(e) => {
                  setServerDraft(e.target.value);
                  if (serverError) setServerError(null);
                }}
                placeholder="Optional custom Relay URL (https://...)"
                className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[11px] font-mono text-white"
              />
              {serverError && (
                <div className="text-[10px] text-[#F48771] leading-snug">{serverError}</div>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  disabled={serverTesting}
                  className="flex-1 py-1 px-2 bg-[#313131] hover:bg-[#3E3E42] disabled:opacity-50 text-[#CCCCCC] hover:text-white text-[11px] cursor-pointer"
                >
                  {serverTesting ? 'Checking...' : serverSaved ? 'Verified & Saved' : 'Verify & Save Relay'}
                </button>
                {collabServerUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setServerDraft('');
                      setServerError(null);
                      onChangeCollabServerUrl('');
                    }}
                    className="py-1 px-2 bg-[#252526] hover:bg-[#3E3E42] border border-[#3C3C3C] text-[#9D9D9D] hover:text-white text-[11px] cursor-pointer"
                  >
                    Use P2P
                  </button>
                )}
              </div>
              <p className="text-[10px] text-[#8A8A8A] leading-relaxed">
                {collabServerUrl
                  ? 'Invite links use your custom Relay server.'
                  : !isLocalWindowOrigin()
                    ? 'You are on a public Helium host — copied invite links work anywhere.'
                    : 'Zero setup required: Host Session creates a Worldwide P2P link automatically so friends anywhere can paste it into Helium and join.'}
              </p>
            </form>
          </div>

          <div className="border-t border-[#2B2B2B] pt-3">
            {renderCursorCustomizer()}
          </div>

          {savedRooms.length > 0 && (
            <div className="border-t border-[#2B2B2B] pt-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#BBBBBB]">
                <span>RECENT SESSIONS</span>
                <button
                  type="button"
                  onClick={loadHistory}
                  className="text-[10px] text-[#3794FF] hover:underline font-normal cursor-pointer"
                >
                  Refresh
                </button>
              </div>
              <div className="space-y-1.5">
                {savedRooms.slice(0, 6).map((hr) => (
                  <div
                    key={hr.code}
                    className="p-2 bg-[#222222] border border-[#2B2B2B] space-y-1 text-[10px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-white">{hr.code}</span>
                      <span className="text-[#8A8A8A] truncate">{hr.workspaceName}</span>
                    </div>
                    <div className="text-[#9D9D9D] tabular-nums">
                      {hr.fileCount} files · {hr.snapshotCount} snaps · {hr.commentCount} comments
                    </div>
                    <div className="flex items-center gap-1 pt-0.5">
                      {!hr.active && confirmReopenCode === hr.code ? (
                        <>
                          <span className="flex-1 text-[9.5px] text-[#E2C08D]">Replace open edits?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmReopenCode(null);
                              onReopenSession(hr.code);
                            }}
                            className="px-2 py-0.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReopenCode(null)}
                            className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            hr.active
                              ? onJoinSession(hr.code, undefined, undefined, '')
                              : setConfirmReopenCode(hr.code)
                          }
                          className="flex-1 py-0.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white cursor-pointer"
                        >
                          {hr.active ? 'Join Live' : 'Reopen'}
                        </button>
                      )}
                      {!hr.active && (
                        <button
                          type="button"
                          title="Delete saved session"
                          onClick={() =>
                            setPendingConfirm({
                              title: 'Delete Saved Session',
                              message: `Delete saved collaboration session "${hr.code}"?`,
                              detail: `Workspace: ${hr.workspaceName} (${hr.snapshotCount} snapshots). This cannot be undone.`,
                              confirmLabel: 'Delete Session',
                              onConfirm: async () => {
                                setPendingConfirm(null);
                                try {
                                  await fetch(`/api/collab/history/${encodeURIComponent(hr.code)}`, { method: 'DELETE' });
                                  loadHistory();
                                } catch {
                                  // ignore
                                }
                              },
                            })
                          }
                          className="p-1 bg-[#313131] hover:bg-[#5A1D1D] text-[#9D9D9D] hover:text-white cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Active Room Banner */}
          <div className="p-3 bg-[#222222] border-b border-[#2B2B2B] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] text-[#9D9D9D] uppercase tracking-wide">Room Code</div>
                <div className="text-sm font-mono font-semibold text-white tracking-wider">{room.code}</div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => copy('code', room.code)}
                  title="Copy room code"
                  className="p-1.5 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] cursor-pointer"
                >
                  {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-[#89D185]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  disabled={!collabServerUrl && isLocalWindowOrigin() && isHost && p2pStatus === 'connecting'}
                  onClick={() => {
                    const preferredOrigin =
                      !collabServerUrl && isLocalWindowOrigin() && lanUrls[0] ? lanUrls[0] : undefined;
                    copy(
                      'link',
                      buildCollabInviteUrl(
                        room.code,
                        room.settings.inviteToken,
                        collabServerUrl,
                        preferredOrigin,
                        isHost ? p2pPeerId : null
                      )
                    );
                  }}
                  title="Copy invite link to share anywhere"
                  className="px-2 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-60 text-white text-[11px] font-medium cursor-pointer"
                >
                  {copiedKey === 'link'
                    ? 'Copied Link'
                    : !collabServerUrl && isLocalWindowOrigin() && isHost && p2pStatus === 'connecting'
                      ? 'Preparing Link...'
                      : 'Copy Link'}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#9D9D9D]">
              <span className="truncate">
                {room.workspaceName}
                {selfMember?.editBanned && <span className="ml-1.5 text-[#F48771]">· edit-banned</span>}
              </span>
              <span className="shrink-0 capitalize">{selfMember?.role || 'viewer'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="flex items-center gap-1 min-w-0">
                <Globe
                  className={`w-3 h-3 shrink-0 ${
                    collabServerUrl || !isLocalWindowOrigin() || (p2pStatus === 'ready' && p2pPeerId)
                      ? 'text-[#89D185]'
                      : p2pStatus === 'connecting' || lanUrls[0]
                        ? 'text-[#9CDCFE]'
                        : 'text-[#CCA700]'
                  }`}
                />
                <span
                  className={`truncate ${
                    collabServerUrl || !isLocalWindowOrigin() || (p2pStatus === 'ready' && p2pPeerId)
                      ? 'text-[#89D185]'
                      : p2pStatus === 'connecting' || lanUrls[0]
                        ? 'text-[#9CDCFE]'
                        : 'text-[#CCA700]'
                  }`}
                >
                  {collabServerUrl
                    ? `Relay: ${getCollabServerDisplayHost(collabServerUrl)}`
                    : !isLocalWindowOrigin()
                      ? `Cloud Live (${getCollabServerDisplayHost('')})`
                      : !isHost
                        ? 'Connected to host'
                        : p2pStatus === 'ready' && p2pPeerId
                          ? 'Worldwide P2P ready'
                          : p2pStatus === 'connecting'
                            ? 'Connecting Worldwide P2P...'
                            : lanUrls[0]
                              ? `Same Wi-Fi: ${lanUrls[0].replace(/^https?:\/\//, '')}`
                              : 'This PC only'}
                </span>
              </span>
              {!collabServerUrl && isLocalWindowOrigin() && isHost && lanUrls[0] && (
                <button
                  type="button"
                  onClick={() =>
                    copy(
                      'wifi',
                      buildCollabInviteUrl(room.code, room.settings.inviteToken, '', lanUrls[0], null)
                    )
                  }
                  className="text-[10px] text-[#3794FF] hover:underline shrink-0 cursor-pointer"
                  title="Copy browser-friendly link for someone on your same Wi-Fi"
                >
                  {copiedKey === 'wifi' ? 'Wi-Fi Copied' : 'Wi-Fi Link'}
                </button>
              )}
            </div>
            {!collabServerUrl && isLocalWindowOrigin() && isHost && p2pStatus === 'ready' && p2pPeerId && (
              <p className="text-[10px] text-[#8A8A8A] leading-snug">
                Send the copied link to any friend (anywhere). They paste it into Helium → Join Room to connect live.
              </p>
            )}
            {!collabServerUrl && isLocalWindowOrigin() && isHost && p2pStatus === 'error' && (
              <p className="text-[10px] text-[#F48771] leading-snug">
                P2P signaling unavailable on this network{lanUrls[0] ? ' — Wi-Fi Link still works locally' : ' — configure a Relay URL for remote friends'}.
              </p>
            )}
            <div className="flex items-center gap-1.5">
              {isHost && (
                <button
                  type="button"
                  onClick={onSummonAll}
                  className="flex-1 py-1 bg-[#313131] hover:bg-[#3E3E42] text-[11px] text-[#CCCCCC] hover:text-white cursor-pointer"
                  title="Pull everyone to your active file and line"
                >
                  Summon All
                </button>
              )}
              <button
                type="button"
                onClick={isHost ? onEndSession : onLeaveSession}
                className="flex-1 py-1 bg-[#313131] hover:bg-[#5A1D1D] text-[11px] text-[#F48771] hover:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                {isHost ? 'End Session' : 'Leave'}
              </button>
            </div>
          </div>

          {/* 4 Clean Sub-tabs */}
          <div className="grid grid-cols-4 border-b border-[#2B2B2B] bg-[#181818] text-[10px] shrink-0">
            <button
              type="button"
              onClick={() => setInnerTab('people')}
              className={`relative py-1.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                innerTab === 'people'
                  ? 'text-white border-b-2 border-[#0078D4]'
                  : 'text-[#9D9D9D] hover:text-white'
              }`}
            >
              <Users className="w-3 h-3" />
              {room.members.length}
              {(pendingShares.length + (isHost ? (room.knocking || []).length : 0)) > 0 && innerTab !== 'people' && (
                <span className="px-1 rounded-full bg-[#CCA700] text-[#111111] text-[9px] font-semibold tabular-nums">
                  {pendingShares.length + (isHost ? (room.knocking || []).length : 0)}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('chat')}
              className={`relative py-1.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                innerTab === 'chat'
                  ? 'text-white border-b-2 border-[#0078D4]'
                  : 'text-[#9D9D9D] hover:text-white'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              Chat
              {unreadChat > 0 && innerTab !== 'chat' && (
                <span className="px-1 rounded-full bg-[#0078D4] text-white text-[9px] font-semibold tabular-nums">
                  {unreadChat}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('snaps')}
              className={`py-1.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                innerTab === 'snaps'
                  ? 'text-white border-b-2 border-[#0078D4]'
                  : 'text-[#9D9D9D] hover:text-white'
              }`}
            >
              <History className="w-3 h-3" />
              Snaps
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('access')}
              className={`py-1.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                innerTab === 'access'
                  ? 'text-white border-b-2 border-[#0078D4]'
                  : 'text-[#9D9D9D] hover:text-white'
              }`}
            >
              <Shield className="w-3 h-3" />
              Access
            </button>
          </div>

          {/* People + Discord-Style Activity + Share Queue + Camera Monitor */}
          {innerTab === 'people' && (
            <div className="flex-1 overflow-y-auto">
              {/* Hidden file pickers for Host Add Files and Member Share File */}
              <input
                ref={addFilesInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const items = await readTextFiles(e.target.files);
                  if (items.length > 0) onAddFilesToSession(items);
                  e.target.value = '';
                }}
              />
              <input
                ref={shareFileInputRef}
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const items = await readTextFiles(e.target.files);
                  if (items[0]) onShareFile(items[0]);
                  e.target.value = '';
                }}
              />

              {/* Compact Discord-style Live Activity Card */}
              {activityPrefs.enabled && (
                <div className="px-3 py-2.5 border-b border-[#2B2B2B] bg-[#1E1F22] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold tracking-wide text-[#9D9D9D]">
                      PLAYING HELIUM
                    </span>
                    <select
                      value={activityPrefs.status}
                      onChange={(e) =>
                        onChangeActivityPrefs({
                          ...activityPrefs,
                          status: e.target.value as ActivityStatusMode,
                        })
                      }
                      className="bg-[#2B2D31] text-[10px] text-[#E6E6E6] px-1.5 py-0.5 rounded border border-[#3C3C3C] outline-none cursor-pointer"
                    >
                      <option value="coding">Coding</option>
                      <option value="debugging">Debugging</option>
                      <option value="reviewing">Reviewing</option>
                      <option value="idle">Idle</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="relative w-9 h-9 rounded-md bg-[#2B2D31] flex items-center justify-center shrink-0">
                      <HeliumLogo className="w-6 h-6" />
                      <span
                        className={`w-2.5 h-2.5 rounded-full border-2 border-[#1E1F22] absolute -bottom-0.5 -right-0.5 ${
                          activityPrefs.status === 'idle'
                            ? 'bg-[#CCA700]'
                            : activityPrefs.status === 'debugging'
                              ? 'bg-[#F48771]'
                              : 'bg-[#23A55A]'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="text-[11px] font-medium text-white truncate">
                        {activityPrefs.showFile && activeFile
                          ? `${activityPrefs.status === 'reviewing' ? 'Reviewing' : activityPrefs.status === 'debugging' ? 'Debugging' : 'Editing'} ${activeFile.split('/').pop()}`
                          : activityPrefs.customNote || 'In Helium workspace'}
                      </div>
                      {activityPrefs.showWorkspace && workspaceName && (
                        <div className="text-[10px] text-[#B5BAC1] truncate">
                          {workspaceName} ({room.members.length} online)
                        </div>
                      )}
                      {activityPrefs.showElapsed && (
                        <div className="text-[10px] text-[#949BA4] tabular-nums">
                          {formatElapsed(nowTick - sessionStartedAt)} elapsed
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Quick Host Add / Member Share bar + Drag & Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropActive(true);
                }}
                onDragLeave={() => setDropActive(false)}
                onDrop={async (e) => {
                  e.preventDefault();
                  setDropActive(false);
                  const items = await readTextFiles(e.dataTransfer.files);
                  if (items.length === 0) return;
                  if (isHost) onAddFilesToSession(items);
                  else items.forEach((it) => onShareFile(it));
                }}
                className={`px-3 py-2 border-b space-y-1.5 transition-colors ${
                  dropActive
                    ? 'bg-[#04395E]/40 border-[#0078D4] border-dashed'
                    : 'border-[#2B2B2B]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => addFilesInputRef.current?.click()}
                      className="flex-1 py-1 px-2 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <FilePlus className="w-3 h-3" />
                      Add Files
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => shareFileInputRef.current?.click()}
                    className="flex-1 py-1 px-2 bg-[#313131] hover:bg-[#3E3E42] text-[#E6E6E6] text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    Share File
                  </button>
                </div>
                <div className="text-[9.5px] text-[#8A8A8A] text-center">
                  {dropActive
                    ? isHost
                      ? 'Drop to add files to this session'
                      : 'Drop to propose file for host approval'
                    : 'Drag & drop files here to add or share'}
                </div>
              </div>

              {/* Host Knock-to-Join Approval Queue */}
              {isHost && (room.knocking || []).length > 0 && (
                <div className="px-3 py-2 border-b border-[#2B2B2B] bg-[#1D2836] space-y-1.5">
                  <div className="text-[10px] font-medium text-[#9CDCFE]">
                    WAITING TO JOIN ({room.knocking!.length})
                  </div>
                  {room.knocking!.map((kn) => (
                    <div key={kn.id} className="p-2 bg-[#181818] border border-[#3C3C3C] flex items-center justify-between gap-2 text-[10px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: kn.color }} />
                        <span className="text-white truncate">{kn.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onApproveKnock?.(kn.id)}
                          className="px-1.5 py-0.5 bg-[#238636] hover:bg-[#2EA043] text-white cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onDenyKnock?.(kn.id)}
                          className="px-1.5 py-0.5 bg-[#3C2222] hover:bg-[#5C2626] text-[#F48771] cursor-pointer"
                        >
                          Deny
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Pending Shared Files Queue (Host Approval + Diff Preview) */}
              {pendingShares.length > 0 && (
                <div className="px-3 py-2 border-b border-[#2B2B2B] bg-[#242016] space-y-1.5">
                  <div className="text-[10px] font-medium text-[#E2C08D]">
                    {isHost ? `PENDING SHARED FILES (${pendingShares.length})` : `YOUR SHARED FILES (${pendingShares.length})`}
                  </div>
                  {pendingShares.map((sh) => {
                    const targetFolder = shareFolders[sh.id] ?? '';
                    const baseName = sh.path.split('/').pop() || sh.path;
                    const finalPath = targetFolder ? `${targetFolder}/${baseName}` : sh.path;
                    const existsInRoom = workspaceFiles.includes(finalPath);
                    return (
                      <div key={sh.id} className="p-2 bg-[#1F1F1F] border border-[#3C3C3C] space-y-1.5 text-[10px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-white truncate">{sh.path}</span>
                          <span className="text-[#8A8A8A] shrink-0 tabular-nums">{Math.max(1, Math.round(sh.size / 1024))} KB</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[#9D9D9D]">
                          <span className="truncate">
                            From <span style={{ color: sh.senderColor }}>{sh.senderName}</span>
                            {!isHost && ' · waiting for host'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onPreviewShareDiff(sh, targetFolder)}
                            className="inline-flex items-center gap-0.5 text-[#3794FF] hover:underline shrink-0 cursor-pointer"
                            title={existsInRoom ? 'Compare side-by-side with existing file' : 'Preview new file'}
                          >
                            <FileDiff className="w-3 h-3" />
                            {existsInRoom ? 'Diff' : 'Preview'}
                          </button>
                        </div>
                        {isHost && (
                          <div className="flex items-center gap-1">
                            <select
                              value={targetFolder}
                              onChange={(e) => setShareFolders((prev) => ({ ...prev, [sh.id]: e.target.value }))}
                              className="flex-1 min-w-0 px-1 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[10px] text-white"
                            >
                              <option value="">/ (root)</option>
                              {sessionFolders.map((f) => (
                                <option key={f} value={f}>{f}/</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => onAcceptShare(sh.id, targetFolder)}
                              className="px-1.5 py-0.5 bg-[#238636] hover:bg-[#2EA043] text-white cursor-pointer shrink-0"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => onRejectShare(sh.id)}
                              className="px-1.5 py-0.5 bg-[#3C2222] hover:bg-[#5C2626] text-[#F48771] cursor-pointer shrink-0"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Master Hide/Show Cursors checkbox */}
              <div className="px-3 py-2 border-b border-[#2B2B2B] flex items-center justify-between gap-2 text-[11px]">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#CCCCCC]">
                  <input
                    type="checkbox"
                    checked={showAllCursors}
                    onChange={(e) => onToggleShowAllCursors(e.target.checked)}
                    className="accent-[#0078D4]"
                  />
                  <span>Show team cursors</span>
                </label>
                {watchingId && (
                  <button
                    type="button"
                    onClick={() => onWatchMember(null)}
                    className="text-[10px] text-[#3794FF] hover:underline cursor-pointer"
                  >
                    Free View
                  </button>
                )}
              </div>

              {/* Camera Monitor Strip (switch between what anyone is viewing) */}
              {room.members.length > 1 && (
                <div className="p-2 border-b border-[#2B2B2B] bg-[#1E1E1E] space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] text-[#9D9D9D] font-medium px-0.5">
                    <Camera className="w-3 h-3" />
                    <span>LIVE CAMERAS (CLICK TO VIEW)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {room.members
                      .filter((m) => m.id !== room.selfId)
                      .map((m) => {
                        const activeCam = watchingId === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onWatchMember(activeCam ? null : m.id)}
                            className={`p-1.5 text-left border cursor-pointer transition-colors ${
                              activeCam
                                ? 'bg-[#04395E] border-[#0078D4] text-white'
                                : 'bg-[#252526] border-[#2B2B2B] hover:border-[#3C3C3C]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-[10px] font-medium truncate">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: m.color }}
                              />
                              <span className="truncate">{m.name}</span>
                            </div>
                            <div className="text-[9px] font-mono text-[#9CDCFE] truncate mt-0.5">
                              {m.activeFile
                                ? `${m.activeFile.split('/').pop()}${m.cursor ? `:${m.cursor.line}` : ''}`
                                : 'Idle'}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Participant List & Per-Member Host Controls */}
              <div className="divide-y divide-[#2B2B2B]">
                {room.members.map((m: CollabMember) => {
                  const isSelf = m.id === room.selfId;
                  const isWatching = watchingId === m.id;
                  const cursorHidden = !showAllCursors || hiddenCursorIds.includes(m.id);
                  const expanded = expandedMemberId === m.id;

                  return (
                    <div key={m.id} className="p-2.5 space-y-1.5 hover:bg-[#2A2D2E]/35">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/30"
                            style={{ backgroundColor: m.color }}
                            title={`Cursor: ${m.color} (${m.cursorStyle})`}
                          />
                          <span className="text-xs text-[#E6E6E6] truncate">
                            {m.name} {isSelf && <span className="text-[#8A8A8A]">(you)</span>}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {m.editBanned && (
                            <span title="Editing banned by host" className="text-[#F48771]">
                              <PencilOff className="w-3 h-3" />
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[10px] text-[#9D9D9D] capitalize">
                            {m.role === 'host' && <Crown className="w-3 h-3 text-[#CCA700]" />}
                            {m.role === 'editor' && !m.editBanned && <Pencil className="w-2.5 h-2.5 text-[#89D185]" />}
                            {m.role === 'viewer' && <Eye className="w-2.5 h-2.5 text-[#9D9D9D]" />}
                            {m.role}
                          </span>
                        </div>
                      </div>

                      {m.activeFile && (
                        <button
                          type="button"
                          onClick={() => onJumpToFile(m.activeFile!, m.cursor?.line)}
                          className="text-[11px] font-mono text-[#9CDCFE] hover:underline truncate block max-w-full cursor-pointer text-left"
                          title="Click to peek at this file (won't affect them)"
                        >
                          Viewing: {m.activeFile}
                          {m.cursor ? `:${m.cursor.line}` : ''}
                        </button>
                      )}

                      {!isSelf && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => onWatchMember(isWatching ? null : m.id)}
                            className={`px-1.5 py-0.5 text-[10px] inline-flex items-center gap-1 cursor-pointer ${
                              isWatching
                                ? 'bg-[#0078D4] text-white'
                                : 'bg-[#313131] text-[#CCCCCC] hover:bg-[#3E3E42]'
                            }`}
                            title="Switch camera to watch this person live"
                          >
                            <Camera className="w-2.5 h-2.5" />
                            {isWatching ? 'Watching' : 'Cam'}
                          </button>

                          <button
                            type="button"
                            disabled={!showAllCursors}
                            onClick={() => onToggleMemberCursor(m.id)}
                            className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#3E3E42] disabled:opacity-40 text-[10px] text-[#CCCCCC] inline-flex items-center gap-1 cursor-pointer"
                            title={cursorHidden ? 'Show their cursor' : 'Hide their cursor'}
                          >
                            {cursorHidden ? <EyeOff className="w-2.5 h-2.5 text-[#8A8A8A]" /> : <Eye className="w-2.5 h-2.5 text-[#89D185]" />}
                            {cursorHidden ? 'Hidden' : 'Cursor'}
                          </button>

                          {isHost && (
                            <>
                              <button
                                type="button"
                                onClick={() => onToggleBanEdit(m.id)}
                                className={`px-1.5 py-0.5 text-[10px] inline-flex items-center gap-1 cursor-pointer ${
                                  m.editBanned
                                    ? 'bg-[#5A1D1D] text-[#F48771]'
                                    : 'bg-[#313131] text-[#CCCCCC] hover:bg-[#3E3E42]'
                                }`}
                                title={m.editBanned ? 'Allow editing again' : 'Ban editing (read-only)'}
                              >
                                <PencilOff className="w-2.5 h-2.5" />
                                {m.editBanned ? 'Unban Edit' : 'Ban Edit'}
                              </button>

                              <button
                                type="button"
                                onClick={() => setExpandedMemberId(expanded ? null : m.id)}
                                className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-[#CCCCCC] inline-flex items-center gap-0.5 cursor-pointer"
                                title="Granular permissions"
                              >
                                {expanded ? <ChevronDown className="w-2.5 h-2.5" /> : <ChevronRight className="w-2.5 h-2.5" />}
                                Perms
                              </button>

                              <button
                                type="button"
                                onClick={() => onKickMember(m.id)}
                                className="p-0.5 bg-[#313131] hover:bg-[#5A1D1D] text-[#CCCCCC] hover:text-white cursor-pointer"
                                title="Kick (can rejoin)"
                              >
                                <UserMinus className="w-3 h-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onBanMember(m.id)}
                                className="p-0.5 bg-[#313131] hover:bg-[#5A1D1D] text-[#F48771] hover:text-white cursor-pointer"
                                title="Ban from session"
                              >
                                <Ban className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {/* Expandable per-member permissions */}
                      {isHost && !isSelf && expanded && (
                        <div className="mt-2 p-2 bg-[#1E1E1E] border border-[#2B2B2B] space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#2B2B2B]">
                            <span className="text-[#9D9D9D]">Role</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onSetMemberRole(m.id, m.role === 'editor' ? 'viewer' : 'editor')}
                                className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-white cursor-pointer"
                              >
                                Make {m.role === 'editor' ? 'Viewer' : 'Editor'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onTransferHost(m.id)}
                                className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-[#CCA700] cursor-pointer inline-flex items-center gap-1"
                              >
                                <Crown className="w-2.5 h-2.5" />
                                Host
                              </button>
                            </div>
                          </div>
                          {PERM_LABELS.map((p) => (
                            <label key={p.key} className="flex items-center justify-between gap-2 cursor-pointer">
                              <span className="text-[#CCCCCC]">{p.label}</span>
                              <input
                                type="checkbox"
                                checked={Boolean(m.permissions[p.key])}
                                onChange={(e) =>
                                  onSetMemberPermissions(m.id, {
                                    ...m.permissions,
                                    [p.key]: e.target.checked,
                                  })
                                }
                                className="accent-[#0078D4]"
                              />
                            </label>
                          ))}
                          {sessionFolders.length > 0 && (
                            <div className="pt-1.5 border-t border-[#2B2B2B] space-y-1">
                              <div className="text-[10px] text-[#9D9D9D] font-medium">Folder overrides</div>
                              {sessionFolders.map((folder) => {
                                const ov = m.folderOverrides?.[folder] || 'inherit';
                                return (
                                  <div key={`${m.id}-${folder}`} className="flex items-center justify-between gap-1.5 text-[10px]">
                                    <span className="font-mono text-[#CCCCCC] truncate">{folder}/</span>
                                    <select
                                      value={ov}
                                      onChange={(e) =>
                                        onSetMemberFolderOverride(
                                          m.id,
                                          folder,
                                          e.target.value as FolderAccessLevel | 'inherit'
                                        )
                                      }
                                      className="px-1 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[10px] text-white"
                                    >
                                      <option value="inherit">Inherit</option>
                                      <option value="editable">Editable</option>
                                      <option value="readonly">Read-Only</option>
                                      <option value="hidden">Hidden</option>
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chat & Line Comments Tab */}
          {innerTab === 'chat' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="grid grid-cols-2 border-b border-[#2B2B2B] text-[10px] shrink-0">
                <button
                  type="button"
                  onClick={() => setChatMode('chat')}
                  className={`py-1 cursor-pointer ${
                    chatMode === 'chat' ? 'bg-[#252526] text-white font-medium' : 'text-[#9D9D9D] hover:text-white'
                  }`}
                >
                  Room Chat
                </button>
                <button
                  type="button"
                  onClick={() => setChatMode('comments')}
                  className={`py-1 cursor-pointer ${
                    chatMode === 'comments' ? 'bg-[#252526] text-white font-medium' : 'text-[#9D9D9D] hover:text-white'
                  }`}
                >
                  Comments ({(room.comments || []).filter((c) => !c.resolved).length})
                </button>
              </div>

              {chatMode === 'chat' ? (
                <>
                  <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
                    {room.chat.length === 0 ? (
                      <p className="text-[11px] text-[#8A8A8A]">
                        No messages yet. Mention a file like <code className="font-mono">app.json:3</code> to create a quick link.
                      </p>
                    ) : (
                      room.chat.map((msg) =>
                        msg.kind === 'system' ? (
                          <div key={msg.id} className="text-[10px] text-[#8A8A8A] text-center py-0.5">
                            {msg.text}
                          </div>
                        ) : (
                          <div key={msg.id} className="space-y-0.5">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-medium truncate" style={{ color: msg.senderColor }}>
                                {msg.senderName}
                              </span>
                              <span className="text-[#6E7681] tabular-nums shrink-0">
                                {new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                              </span>
                            </div>
                            <div className="text-[#CCCCCC] break-words leading-relaxed">{renderChatText(msg)}</div>
                          </div>
                        )
                      )
                    )}
                    <div ref={chatEndRef} />
                  </div>
                  <form onSubmit={handleChatSubmit} className="p-2 border-t border-[#2B2B2B] flex items-center gap-1.5 shrink-0">
                    <input
                      type="text"
                      disabled={!canChat}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={canChat ? 'Message room...' : 'Chat disabled by host'}
                      className="flex-1 min-w-0 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] disabled:opacity-50 outline-none text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={!canChat}
                      className="p-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-white cursor-pointer shrink-0"
                      title="Send"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex flex-col min-h-0">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const txt = commentInput.trim();
                      if (!txt || !activeFile) return;
                      onAddComment(activeFile, activeLine, txt);
                      setCommentInput('');
                    }}
                    className="p-2 border-b border-[#2B2B2B] space-y-1.5 shrink-0"
                  >
                    <div className="flex items-center justify-between text-[10px] text-[#9D9D9D]">
                      <span className="font-mono truncate">
                        {activeFile ? `${activeFile}:${activeLine}` : 'Open a file to comment'}
                      </span>
                      <label className="inline-flex items-center gap-1 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={showResolvedComments}
                          onChange={(e) => setShowResolvedComments(e.target.checked)}
                          className="accent-[#0078D4]"
                        />
                        Resolved
                      </label>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        disabled={!activeFile}
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder={activeFile ? `Pin comment on line ${activeLine}...` : 'No active file'}
                        className="flex-1 min-w-0 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] disabled:opacity-50 outline-none text-[11px] text-white"
                      />
                      <button
                        type="submit"
                        disabled={!activeFile || !commentInput.trim()}
                        className="px-2 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-[10px] text-white cursor-pointer shrink-0"
                      >
                        Pin
                      </button>
                    </div>
                  </form>
                  <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-[11px]">
                    {(room.comments || []).filter((c) => showResolvedComments || !c.resolved).length === 0 ? (
                      <p className="text-[11px] text-[#8A8A8A]">
                        No {showResolvedComments ? '' : 'open '}line comments yet.
                      </p>
                    ) : (
                      (room.comments || [])
                        .filter((c: CollabLineComment) => showResolvedComments || !c.resolved)
                        .map((c: CollabLineComment) => {
                          const canDel = isHost || c.authorId === room.selfId;
                          return (
                            <div
                              key={c.id}
                              className={`p-2 bg-[#222222] border border-[#2B2B2B] space-y-1.5 ${
                                c.resolved ? 'opacity-65' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => onJumpToFile(c.file, c.line)}
                                  className="font-mono text-[#9CDCFE] hover:underline truncate cursor-pointer"
                                >
                                  {c.file}:{c.line}
                                </button>
                                <span style={{ color: c.authorColor }} className="shrink-0 font-medium">
                                  {c.authorName}
                                </span>
                              </div>
                              <div className="text-[#E6E6E6] break-words">{c.text}</div>
                              {c.replies.length > 0 && (
                                <div className="pl-2 border-l border-[#3C3C3C] space-y-1 text-[10px]">
                                  {c.replies.map((r) => (
                                    <div key={r.id}>
                                      <span style={{ color: r.authorColor }} className="font-medium mr-1">
                                        {r.authorName}:
                                      </span>
                                      <span className="text-[#CCCCCC]">{r.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5 pt-0.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => onResolveComment(c.id, !c.resolved)}
                                  className="text-[#89D185] hover:underline cursor-pointer"
                                >
                                  {c.resolved ? 'Reopen' : 'Resolve'}
                                </button>
                                {canDel && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteComment(c.id)}
                                    className="text-[#F48771] hover:underline cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const txt = (replyDrafts[c.id] || '').trim();
                                  if (!txt) return;
                                  onReplyComment(c.id, txt);
                                  setReplyDrafts((prev) => ({ ...prev, [c.id]: '' }));
                                }}
                                className="flex items-center gap-1 pt-0.5"
                              >
                                <input
                                  type="text"
                                  value={replyDrafts[c.id] || ''}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                                  }
                                  placeholder="Reply..."
                                  className="flex-1 min-w-0 px-1.5 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[10px] text-white outline-none"
                                />
                                <button
                                  type="submit"
                                  className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-white cursor-pointer"
                                >
                                  Reply
                                </button>
                              </form>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Auto-Snapshots & Audit Log Tab */}
          {innerTab === 'snaps' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="grid grid-cols-2 border-b border-[#2B2B2B] text-[10px] shrink-0">
                <button
                  type="button"
                  onClick={() => setSnapsMode('snaps')}
                  className={`py-1 cursor-pointer ${
                    snapsMode === 'snaps' ? 'bg-[#252526] text-white font-medium' : 'text-[#9D9D9D] hover:text-white'
                  }`}
                >
                  Snapshots
                </button>
                <button
                  type="button"
                  onClick={() => setSnapsMode('audit')}
                  className={`py-1 inline-flex items-center justify-center gap-1 cursor-pointer ${
                    snapsMode === 'audit' ? 'bg-[#252526] text-white font-medium' : 'text-[#9D9D9D] hover:text-white'
                  }`}
                >
                  <ScrollText className="w-3 h-3" />
                  Audit ({(room.auditLog || []).length})
                </button>
              </div>

              {snapsMode === 'snaps' ? (
                <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                  <div className="space-y-2">
                    <label className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#BBBBBB]">Auto-snapshot</span>
                      <select
                        disabled={!isHost}
                        value={room.settings.autoSnapshotIntervalSec}
                        onChange={(e) =>
                          onUpdateSettings({ autoSnapshotIntervalSec: Number(e.target.value) })
                        }
                        className="px-2 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[11px] text-white disabled:opacity-60"
                      >
                        <option value={30}>Every 30s</option>
                        <option value={60}>Every 1m</option>
                        <option value={120}>Every 2m</option>
                        <option value={300}>Every 5m</option>
                        <option value={0}>Off</option>
                      </select>
                    </label>

                    {canSnap && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onCreateSnapshot(snapLabel.trim() || undefined);
                          setSnapLabel('');
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={snapLabel}
                          onChange={(e) => setSnapLabel(e.target.value)}
                          placeholder="Optional label..."
                          className="flex-1 min-w-0 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[11px] text-white"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          Save
                        </button>
                      </form>
                    )}
                  </div>

                  <div className="divide-y divide-[#2B2B2B] border-t border-[#2B2B2B]">
                    {(room.snapshots || []).length === 0 ? (
                      <p className="py-4 text-[11px] text-[#8A8A8A]">No snapshots captured yet.</p>
                    ) : (
                      (room.snapshots || []).map((s) => (
                        <div key={s.id} className="py-2 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-[#E6E6E6] truncate">{s.label}</span>
                            <span className="text-[9px] uppercase text-[#9D9D9D] shrink-0">{s.kind}</span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[#8A8A8A] tabular-nums">
                            <span>
                              {new Date(s.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                              {' · '}
                              {s.author}
                            </span>
                            <span>{s.fileCount} files</span>
                          </div>
                          {(canSnap || onRequestSnapshotDiff) && (
                            <div className="space-y-1 pt-0.5">
                              <div className="flex items-center gap-1">
                                {onRequestSnapshotDiff && (
                                  <button
                                    type="button"
                                    onClick={() => onRequestSnapshotDiff(s.id)}
                                    className="px-2 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-[#9CDCFE] inline-flex items-center gap-1 cursor-pointer"
                                    title="Compare snapshot with current workspace"
                                  >
                                    <FileDiff className="w-2.5 h-2.5" />
                                    Diff
                                  </button>
                                )}
                                {canSnap && (
                                  <button
                                    type="button"
                                    onClick={() => onRestoreSnapshot(s.id)}
                                    className="px-2 py-0.5 bg-[#313131] hover:bg-[#0078D4] text-[10px] text-[#CCCCCC] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-2.5 h-2.5" />
                                    Restore All
                                  </button>
                                )}
                                {isHost && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingConfirm({
                                        title: 'Delete Snapshot',
                                        message: `Delete snapshot "${s.label || 'Untitled'}"?`,
                                        detail: 'This snapshot will be permanently removed from the session history.',
                                        confirmLabel: 'Delete Snapshot',
                                        onConfirm: () => {
                                          setPendingConfirm(null);
                                          onDeleteSnapshot(s.id);
                                        },
                                      })
                                    }
                                    className="p-0.5 bg-[#313131] hover:bg-[#5A1D1D] text-[#9D9D9D] hover:text-white cursor-pointer ml-auto"
                                    title="Delete snapshot"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                              {canSnap && onRestoreSnapshotFile && workspaceFiles.length > 0 && (
                                <div className="flex items-center gap-1">
                                  <select
                                    value={restoreFilePick[s.id] || ''}
                                    onChange={(e) => setRestoreFilePick((prev) => ({ ...prev, [s.id]: e.target.value }))}
                                    className="flex-1 min-w-0 px-1 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[10px] text-white"
                                  >
                                    <option value="">Restore single file...</option>
                                    {workspaceFiles.map((wf) => (
                                      <option key={`${s.id}-${wf}`} value={wf}>{wf}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={!restoreFilePick[s.id]}
                                    onClick={() => {
                                      const target = restoreFilePick[s.id];
                                      if (target) onRestoreSnapshotFile(s.id, target);
                                    }}
                                    className="px-1.5 py-0.5 bg-[#313131] hover:bg-[#0078D4] disabled:opacity-40 text-[10px] text-white cursor-pointer shrink-0"
                                  >
                                    Apply
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-2.5 divide-y divide-[#2B2B2B] text-[10px]">
                  {(room.auditLog || []).length === 0 ? (
                    <p className="py-4 text-[11px] text-[#8A8A8A]">No audit events recorded yet.</p>
                  ) : (
                    (room.auditLog || []).map((a) => (
                      <div key={a.id} className="py-1.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[#9CDCFE]">{a.action}</span>
                          <span className="text-[#6E7681] tabular-nums shrink-0">
                            {new Date(a.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                          </span>
                        </div>
                        <div className="text-[#CCCCCC] truncate">
                          <span className="text-white font-medium">{a.actor}</span>
                          {a.target ? ` → ${a.target}` : ''}
                          {a.detail ? <span className="text-[#8A8A8A]"> ({a.detail})</span> : ''}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Access, Cursor Customizer, Locks & Ban List */}
          {innerTab === 'access' && (
            <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
              {renderCursorCustomizer()}

              <section className="pt-3 border-t border-[#2B2B2B] space-y-2">
                <div className="text-[11px] font-medium text-[#BBBBBB]">ROOM SETTINGS</div>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Allow new participants</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={room.settings.allowJoin}
                    onChange={(e) => onUpdateSettings({ allowJoin: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span>Default role</span>
                  <select
                    disabled={!isHost}
                    value={room.settings.defaultRole}
                    onChange={(e) => onUpdateSettings({ defaultRole: e.target.value as 'editor' | 'viewer' })}
                    className="px-2 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[11px] text-white disabled:opacity-60"
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Guests can create/delete files</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={room.settings.allowGuestFileOps}
                    onChange={(e) => onUpdateSettings({ allowGuestFileOps: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Save edits to host disk</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={room.settings.persistToDisk}
                    onChange={(e) => onUpdateSettings({ persistToDisk: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Auto-accept shares from editors</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={Boolean(room.settings.autoAcceptShares)}
                    onChange={(e) => onUpdateSettings({ autoAcceptShares: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Broadcast host terminal output</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={Boolean(room.settings.terminalBroadcast)}
                    onChange={(e) => onUpdateSettings({ terminalBroadcast: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Require host approval (knock-to-join)</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={Boolean(room.settings.requireApproval)}
                    onChange={(e) => onUpdateSettings({ requireApproval: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span>Invite link expiry</span>
                  <select
                    disabled={!isHost}
                    defaultValue="0"
                    onChange={(e) => onUpdateSettings({ inviteExpiresInMin: Number(e.target.value) })}
                    className="px-2 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[11px] text-white disabled:opacity-60"
                  >
                    <option value="0">Never</option>
                    <option value="15">15 min</option>
                    <option value="60">1 hour</option>
                    <option value="1440">24 hours</option>
                  </select>
                </label>
                {room.settings.inviteExpiresAt ? (
                  <div className="text-[10px] text-[#9D9D9D] tabular-nums">
                    Link expires {new Date(room.settings.inviteExpiresAt).toLocaleString()}
                  </div>
                ) : null}
                {isHost && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[10px] text-[#9D9D9D]">
                      <span>Room password</span>
                      {room.hasPassword && <span className="text-[#89D185]">Protected</span>}
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="password"
                        value={roomPasswordDraft}
                        onChange={(e) => setRoomPasswordDraft(e.target.value)}
                        placeholder={room.hasPassword ? 'New password...' : 'Set optional password'}
                        className="flex-1 min-w-0 px-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!roomPasswordDraft.trim()) return;
                          onUpdateSettings({ password: roomPasswordDraft.trim() });
                          setRoomPasswordDraft('');
                        }}
                        className="px-2 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] text-[10px] text-white cursor-pointer shrink-0"
                      >
                        Set
                      </button>
                      {room.hasPassword && (
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ password: '' })}
                          className="px-2 py-1 bg-[#313131] hover:bg-[#5A1D1D] text-[10px] text-[#F48771] cursor-pointer shrink-0"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Folder-Level Edit / Read-Only / Hidden Scope Control */}
              <section className="pt-3 border-t border-[#2B2B2B] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#BBBBBB]">
                  <FolderLock className="w-3.5 h-3.5" />
                  FOLDER ACCESS
                </div>
                {sessionFolders.length === 0 ? (
                  <p className="text-[11px] text-[#8A8A8A]">No subfolders in this session yet.</p>
                ) : (
                  <div className="space-y-1">
                    {sessionFolders.map((folder) => {
                      const level: FolderAccessLevel = room.settings.folderRules?.[folder] || 'editable';
                      return (
                        <div key={folder} className="flex items-center justify-between gap-2 px-2 py-1 bg-[#222222] text-[11px]">
                          <span className="font-mono truncate text-[#CCCCCC]">{folder}/</span>
                          <select
                            disabled={!isHost}
                            value={level}
                            onChange={(e) =>
                              onUpdateSettings({
                                folderRules: {
                                  ...(room.settings.folderRules || {}),
                                  [folder]: e.target.value as FolderAccessLevel,
                                },
                              })
                            }
                            className={`px-1.5 py-0.5 bg-[#313131] border border-[#3C3C3C] text-[10px] disabled:opacity-60 ${
                              level === 'hidden'
                                ? 'text-[#F48771]'
                                : level === 'readonly'
                                  ? 'text-[#CCA700]'
                                  : 'text-[#89D185]'
                            }`}
                          >
                            <option value="editable">Editable</option>
                            <option value="readonly">Read-Only</option>
                            <option value="hidden">Hidden</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="pt-3 border-t border-[#2B2B2B] space-y-1.5">
                <div className="text-[11px] font-medium text-[#BBBBBB]">DEFAULT GUEST PERMISSIONS</div>
                {PERM_LABELS.map((p) => (
                  <label key={p.key} className="flex items-center justify-between gap-2 cursor-pointer text-[11px]">
                    <span className="text-[#CCCCCC]">{p.label}</span>
                    <input
                      type="checkbox"
                      disabled={!isHost}
                      checked={Boolean(room.settings.defaultPermissions?.[p.key])}
                      onChange={(e) =>
                        onUpdateSettings({
                          defaultPermissions: {
                            ...room.settings.defaultPermissions,
                            [p.key]: e.target.checked,
                          },
                        })
                      }
                      className="accent-[#0078D4]"
                    />
                  </label>
                ))}
              </section>

              <section className="pt-3 border-t border-[#2B2B2B] space-y-1.5">
                <div className="text-[11px] font-medium text-[#BBBBBB]">FILE LOCKS</div>
                <div className="space-y-1">
                  {workspaceFiles.map((filePath) => {
                    const isLocked = Boolean(lockedFiles[filePath]);
                    return (
                      <div
                        key={filePath}
                        className="flex items-center justify-between gap-2 px-2 py-1 bg-[#222222] text-[11px]"
                      >
                        <span className="font-mono truncate text-[#CCCCCC]">{filePath}</span>
                        {isHost ? (
                          <button
                            type="button"
                            onClick={() => onToggleFileLock(filePath)}
                            className={`p-0.5 cursor-pointer shrink-0 ${
                              isLocked ? 'text-[#CCA700]' : 'text-[#8A8A8A] hover:text-white'
                            }`}
                            title={isLocked ? 'Unlock file' : 'Lock file (host only)'}
                          >
                            {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          </button>
                        ) : isLocked ? (
                          <Lock className="w-3 h-3 text-[#CCA700] shrink-0" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>

              {(room.banned || []).length > 0 && (
                <section className="pt-3 border-t border-[#2B2B2B] space-y-1.5">
                  <div className="text-[11px] font-medium text-[#F48771]">BANNED USERS</div>
                  <div className="space-y-1">
                    {room.banned.map((b) => (
                      <div
                        key={b.clientKey}
                        className="flex items-center justify-between gap-2 px-2 py-1 bg-[#222222] text-[11px]"
                      >
                        <span className="truncate text-[#CCCCCC]">{b.name}</span>
                        {isHost && (
                          <button
                            type="button"
                            onClick={() => onUnbanClient(b.clientKey)}
                            className="text-[10px] text-[#3794FF] hover:underline cursor-pointer shrink-0"
                          >
                            Unban
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || 'Confirm'}
        message={pendingConfirm?.message || ''}
        detail={pendingConfirm?.detail}
        confirmLabel={pendingConfirm?.confirmLabel || 'Delete'}
        danger
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  );
};
