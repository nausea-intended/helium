import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Columns2,
  Eye,
  FileCode,
  FileJson,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Package,
  Pencil,
  Trash2,
} from 'lucide-react';
import { WorkspaceFile } from '../lib/cyrin/workspace';

interface TreeNode {
  name: string;
  path: string;
  kind: 'folder' | 'file';
  children: TreeNode[];
  file?: WorkspaceFile;
}

export interface GitFileBadge {
  status: string;
}

interface FileTreeProps {
  files: WorkspaceFile[];
  emptyFolders: string[];
  activePath: string;
  gitStatuses: Record<string, string>;
  collapseAllToken?: number;
  onOpenFile: (path: string) => void;
  onOpenToSide: (path: string) => void;
  onPreviewFile: (path: string) => void;
  onCreateFileIn: (dirPath: string) => void;
  onCreateFolderIn: (dirPath: string) => void;
  onRenamePath: (oldPath: string, newPath: string) => void;
  onRenameFolder?: (oldDir: string, newDir: string) => void;
  onDuplicateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onDeleteFolder?: (dirPath: string) => void;
  onDropEntries?: (
    entries: Array<{ path: string; content: string; binaryBase64?: string }>,
    targetDir: string
  ) => void;
}

export function fileIcon(path: string): React.ReactNode {
  const lower = path.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) return <FileJson className="w-3.5 h-3.5 text-[#CBCB41] shrink-0" />;
  if (lower.endsWith('.rs') || lower.endsWith('.go') || lower.endsWith('.py')) return <FileCode className="w-3.5 h-3.5 text-[#CE9178] shrink-0" />;
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return <FileCode className="w-3.5 h-3.5 text-[#519ABA] shrink-0" />;
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) return <FileCode className="w-3.5 h-3.5 text-[#DCDCAA] shrink-0" />;
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return <FileCode className="w-3.5 h-3.5 text-[#569CD6] shrink-0" />;
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return <FileCode className="w-3.5 h-3.5 text-[#E37933] shrink-0" />;
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) return <FileText className="w-3.5 h-3.5 text-[#519ABA] shrink-0" />;
  if (lower.endsWith('.erf') || lower.endsWith('.irf')) return <Package className="w-3.5 h-3.5 text-[#89D185] shrink-0" />;
  if (/\.(ico|png|jpg|jpeg|webp|gif|bmp|svg|wpd)$/i.test(lower)) {
    return <ImageIcon className="w-3.5 h-3.5 text-[#C586C0] shrink-0" />;
  }
  return <FileText className="w-3.5 h-3.5 text-[#9D9D9D] shrink-0" />;
}

function statusColor(status?: string): string {
  if (status === 'U' || status === 'A') return 'text-[#89D185]';
  if (status === 'M') return 'text-[#E2C08D]';
  if (status === 'D') return 'text-[#F14C4C]';
  return 'text-[#CCCCCC]';
}

function buildTree(files: WorkspaceFile[], emptyFolders: string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', kind: 'folder', children: [] };

  const ensureFolder = (folderPath: string): TreeNode => {
    const segs = folderPath.split('/').filter(Boolean);
    let cur = root;
    let built = '';
    for (const seg of segs) {
      built = built ? `${built}/${seg}` : seg;
      let next = cur.children.find((c) => c.kind === 'folder' && c.name === seg);
      if (!next) {
        next = { name: seg, path: built, kind: 'folder', children: [] };
        cur.children.push(next);
      }
      cur = next;
    }
    return cur;
  };

  for (const ef of emptyFolders) {
    ensureFolder(ef);
  }

  for (const file of files) {
    const segs = file.path.split('/').filter(Boolean);
    const fileName = segs.pop();
    if (!fileName) continue;
    const parent = segs.length > 0 ? ensureFolder(segs.join('/')) : root;
    parent.children.push({
      name: fileName,
      path: file.path,
      kind: 'file',
      children: [],
      file,
    });
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) if (n.kind === 'folder') sortNodes(n.children);
    return nodes;
  };

  return sortNodes(root.children);
}

function collectFolderPaths(nodes: TreeNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.kind === 'folder') {
      out.push(n.path);
      out.push(...collectFolderPaths(n.children));
    }
  }
  return out;
}

const isPreviewable = (path: string) => /\.(md|markdown|html|htm|svg|png|jpg|jpeg|webp|gif|bmp|ico)$/i.test(path);

export const FileTree: React.FC<FileTreeProps> = ({
  files,
  emptyFolders,
  activePath,
  gitStatuses,
  collapseAllToken = 0,
  onOpenFile,
  onOpenToSide,
  onPreviewFile,
  onCreateFileIn,
  onCreateFolderIn,
  onRenamePath,
  onRenameFolder,
  onDuplicateFile,
  onDeleteFile,
  onDeleteFolder,
  onDropEntries,
}) => {
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = React.useState<{ path: string; kind: 'file' | 'folder' } | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');
  const [menu, setMenu] = React.useState<{ x: number; y: number; node: TreeNode } | null>(null);
  const [dropActive, setDropActive] = React.useState(false);

  const tree = React.useMemo(() => buildTree(files, emptyFolders), [files, emptyFolders]);

  // Collapse all folders when user triggers "Collapse Folders in Explorer"
  React.useEffect(() => {
    if (!collapseAllToken) return;
    const collapsedMap: Record<string, boolean> = {};
    for (const fp of collectFolderPaths(tree)) {
      collapsedMap[fp] = false;
    }
    setExpanded(collapsedMap);
  }, [collapseAllToken]);

  // Auto-reveal parent folders when activePath changes
  React.useEffect(() => {
    if (!activePath || !activePath.includes('/')) return;
    const segs = activePath.split('/').filter(Boolean);
    segs.pop();
    if (segs.length === 0) return;
    setExpanded((prev) => {
      let changed = false;
      const next = { ...prev };
      let built = '';
      for (const seg of segs) {
        built = built ? `${built}/${seg}` : seg;
        if (next[built] === false) {
          next[built] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activePath]);

  const isBinaryFile = (name: string) =>
    /\.(png|jpe?g|webp|gif|bmp|ico|pdf|zip|woff2?|ttf|otf|mp3|wav|mp4|webm|erf|irf|bin|wasm)$/i.test(name);

  const readFileEntryPayload = async (
    file: File,
    relPath: string
  ): Promise<{ path: string; content: string; binaryBase64?: string } | null> => {
    const cleanPath = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanPath) return null;
    if (isBinaryFile(cleanPath) || (file.type && !file.type.startsWith('text/') && !/json|javascript|xml|svg/.test(file.type))) {
      if (file.size > 1_048_576) return null;
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return { path: cleanPath, content: '', binaryBase64: btoa(bin) };
    }
    if (file.size > 2_000_000) return null;
    const content = await file.text();
    return { path: cleanPath, content };
  };

  const traverseEntry = async (
    entry: FileSystemEntry,
    prefix: string,
    out: Array<{ path: string; content: string; binaryBase64?: string }>
  ): Promise<void> => {
    if (out.length >= 200) return;
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File | null>((resolve) =>
        fileEntry.file((f) => resolve(f), () => resolve(null))
      );
      if (!file) return;
      const rel = prefix ? `${prefix}/${file.name}` : file.name;
      const item = await readFileEntryPayload(file, rel);
      if (item) out.push(item);
      return;
    }
    if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      if (dirEntry.name === 'node_modules' || dirEntry.name === '.git') return;
      const reader = dirEntry.createReader();
      const nextPrefix = prefix ? `${prefix}/${dirEntry.name}` : dirEntry.name;
      while (out.length < 200) {
        const batch = await new Promise<FileSystemEntry[]>((resolve) =>
          reader.readEntries((items) => resolve(items), () => resolve([]))
        );
        if (!batch.length) break;
        for (const child of batch) {
          await traverseEntry(child, nextPrefix, out);
          if (out.length >= 200) break;
        }
      }
    }
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    if (!onDropEntries) return;
    e.preventDefault();
    e.stopPropagation();
    setDropActive(false);
    const out: Array<{ path: string; content: string; binaryBase64?: string }> = [];
    const items = Array.from(e.dataTransfer.items || []);
    const entries = items
      .map((it) => (it as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() || null)
      .filter((en): en is FileSystemEntry => Boolean(en));
    if (entries.length > 0) {
      for (const entry of entries) {
        await traverseEntry(entry, '', out);
      }
    } else {
      for (const file of Array.from(e.dataTransfer.files || []).slice(0, 80)) {
        const item = await readFileEntryPayload(file, file.name);
        if (item) out.push(item);
      }
    }
    if (out.length > 0) onDropEntries(out, '');
  };

  React.useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
    };
  }, [menu]);

  const toggleFolder = (path: string) => {
    setExpanded((prev) => ({ ...prev, [path]: prev[path] === false ? true : !(prev[path] ?? true) }));
  };

  const commitRename = () => {
    if (!renaming) return;
    const next = renameDraft.trim().replace(/^\/+|\/+$/g, '');
    if (next && next !== renaming.path) {
      if (renaming.kind === 'folder') {
        onRenameFolder?.(renaming.path, next);
      } else {
        onRenamePath(renaming.path, next);
      }
    }
    setRenaming(null);
    setRenameDraft('');
  };

  const renderIndentGuides = (depth: number) =>
    depth > 0 ? (
      <span aria-hidden="true" className="pointer-events-none">
        {Array.from({ length: depth }).map((_, i) => (
          <span
            key={i}
            style={{ left: 13 + i * 12 }}
            className="absolute top-0 bottom-0 w-px bg-[#2A2D32]"
          />
        ))}
      </span>
    ) : null;

  const renderNodes = (nodes: TreeNode[], depth: number): React.ReactNode =>
    nodes.map((node) => {
      const isOpen = expanded[node.path] !== false;
      const isActive = activePath === node.path;
      const isRenaming = renaming?.path === node.path && renaming.kind === node.kind;
      const dirty = node.file && !node.file.binaryBase64 && node.file.content !== node.file.savedContent;
      const gStatus = node.kind === 'file' ? gitStatuses[node.path] : undefined;

      if (isRenaming) {
        return (
          <div key={`${node.kind}:${node.path}`} style={{ paddingLeft: 10 + depth * 12 }} className="pr-2 py-0.5 relative">
            {renderIndentGuides(depth)}
            <input
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') {
                  setRenaming(null);
                  setRenameDraft('');
                }
              }}
              className="w-full px-1.5 py-0.5 bg-[#313131] border border-[#0078D4] outline-none text-[12px] font-mono text-white"
            />
          </div>
        );
      }

      if (node.kind === 'folder') {
        return (
          <div key={`folder:${node.path}`}>
            <div
              style={{ paddingLeft: 8 + depth * 12 }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenu({ x: e.clientX, y: e.clientY, node });
              }}
              className="group relative pr-1.5 h-[22px] flex items-center justify-between gap-1 text-[12px] text-[#CCCCCC] hover:bg-[#2A2D2E]"
            >
              {renderIndentGuides(depth)}
              <button
                type="button"
                onClick={() => toggleFolder(node.path)}
                className="flex-1 min-w-0 flex items-center gap-1 text-left cursor-pointer"
              >
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                )}
                {isOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#DCB67A]" />
                ) : (
                  <Folder className="w-3.5 h-3.5 shrink-0 text-[#DCB67A]" />
                )}
                <span className="truncate">{node.name}</span>
              </button>
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((prev) => ({ ...prev, [node.path]: true }));
                    onCreateFileIn(node.path);
                  }}
                  title="New File..."
                  className="p-0.5 text-[#9D9D9D] hover:text-white cursor-pointer"
                >
                  <FilePlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((prev) => ({ ...prev, [node.path]: true }));
                    onCreateFolderIn(node.path);
                  }}
                  title="New Folder..."
                  className="p-0.5 text-[#9D9D9D] hover:text-white cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                </button>
              </div>
            </div>
            {isOpen && node.children.length > 0 && renderNodes(node.children, depth + 1)}
          </div>
        );
      }

      return (
        <div
          key={`file:${node.path}`}
          style={{ paddingLeft: 20 + depth * 12 }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenu({ x: e.clientX, y: e.clientY, node });
          }}
          className={`group relative pr-2 h-[22px] flex items-center justify-between gap-1.5 text-[12px] cursor-pointer ${
            isActive ? 'bg-[#04395E] text-white' : 'hover:bg-[#2A2D2E]'
          }`}
        >
          {renderIndentGuides(depth)}
          <button
            type="button"
            onClick={() => onOpenFile(node.path)}
            className={`flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer ${
              isActive ? 'text-white' : statusColor(gStatus)
            }`}
          >
            {fileIcon(node.path)}
            <span className="truncate">{node.name}</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {dirty && <span className="w-1.5 h-1.5 rounded-full bg-[#CCCCCC]" />}
            {gStatus && (
              <span className={`text-[10px] font-semibold font-mono ${statusColor(gStatus)}`}>
                {gStatus}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRenaming({ path: node.path, kind: 'file' });
                setRenameDraft(node.path);
              }}
              title="Rename"
              className="opacity-0 group-hover:opacity-100 text-[#9D9D9D] hover:text-white cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteFile(node.path);
              }}
              title="Delete"
              className="opacity-0 group-hover:opacity-100 text-[#9D9D9D] hover:text-[#F14C4C] cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      );
    });

  return (
    <div
      onDragOver={
        onDropEntries
          ? (e) => {
              e.preventDefault();
              setDropActive(true);
            }
          : undefined
      }
      onDragLeave={onDropEntries ? () => setDropActive(false) : undefined}
      onDrop={onDropEntries ? handleDropFiles : undefined}
      className={`py-1 select-none relative min-h-full transition-colors ${
        dropActive ? 'bg-[#04395E]/30 outline outline-1 outline-dashed outline-[#0078D4] -outline-offset-2' : ''
      }`}
    >
      {dropActive && (
        <div className="mx-2 mb-1.5 py-1.5 text-center text-[10px] text-[#9CDCFE] bg-[#04395E]/50 border border-dashed border-[#0078D4]">
          Drop files or folders to import
        </div>
      )}
      {renderNodes(tree, 0)}

      {menu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: Math.min(menu.x, window.innerWidth - 190), top: Math.min(menu.y, window.innerHeight - 250) }}
          className="fixed z-50 min-w-[178px] py-1 bg-[#252526] border border-[#3C3C3C] shadow-[0_8px_24px_rgba(0,0,0,0.5)] text-[12px]"
        >
          {menu.node.kind === 'folder' ? (
            <>
              <CtxItem icon={<FilePlus className="w-3.5 h-3.5" />} label="New File..." onClick={() => { setMenu(null); onCreateFileIn(menu.node.path); }} />
              <CtxItem icon={<FolderPlus className="w-3.5 h-3.5" />} label="New Folder..." onClick={() => { setMenu(null); onCreateFolderIn(menu.node.path); }} />
              <div className="my-1 border-t border-[#3C3C3C]" />
              {onRenameFolder && (
                <CtxItem
                  icon={<Pencil className="w-3.5 h-3.5" />}
                  label="Rename Folder"
                  onClick={() => {
                    setRenaming({ path: menu.node.path, kind: 'folder' });
                    setRenameDraft(menu.node.path);
                    setMenu(null);
                  }}
                />
              )}
              <CtxItem icon={<Copy className="w-3.5 h-3.5" />} label="Copy Path" onClick={() => { navigator.clipboard?.writeText(menu.node.path).catch(() => {}); setMenu(null); }} />
              {onDeleteFolder && (
                <>
                  <div className="my-1 border-t border-[#3C3C3C]" />
                  <CtxItem
                    icon={<Trash2 className="w-3.5 h-3.5 text-[#F14C4C]" />}
                    label="Delete Folder"
                    onClick={() => {
                      const target = menu.node.path;
                      setMenu(null);
                      onDeleteFolder(target);
                    }}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <CtxItem icon={<FileText className="w-3.5 h-3.5" />} label="Open" onClick={() => { setMenu(null); onOpenFile(menu.node.path); }} />
              <CtxItem icon={<Columns2 className="w-3.5 h-3.5" />} label="Open to Side" onClick={() => { setMenu(null); onOpenToSide(menu.node.path); }} />
              {isPreviewable(menu.node.path) && (
                <CtxItem icon={<Eye className="w-3.5 h-3.5" />} label="Open Preview" onClick={() => { setMenu(null); onPreviewFile(menu.node.path); }} />
              )}
              <div className="my-1 border-t border-[#3C3C3C]" />
              <CtxItem icon={<Pencil className="w-3.5 h-3.5" />} label="Rename" onClick={() => { setRenaming({ path: menu.node.path, kind: 'file' }); setRenameDraft(menu.node.path); setMenu(null); }} />
              <CtxItem icon={<Copy className="w-3.5 h-3.5" />} label="Duplicate" onClick={() => { setMenu(null); onDuplicateFile(menu.node.path); }} />
              <CtxItem icon={<Copy className="w-3.5 h-3.5" />} label="Copy Path" onClick={() => { navigator.clipboard?.writeText(menu.node.path).catch(() => {}); setMenu(null); }} />
              <div className="my-1 border-t border-[#3C3C3C]" />
              <CtxItem icon={<Trash2 className="w-3.5 h-3.5 text-[#F14C4C]" />} label="Delete" onClick={() => { setMenu(null); onDeleteFile(menu.node.path); }} />
            </>
          )}
        </div>
      )}
    </div>
  );
};

const CtxItem: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({
  icon,
  label,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[#CCCCCC] hover:bg-[#04395E] hover:text-white cursor-pointer"
  >
    {icon}
    <span>{label}</span>
  </button>
);
