import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderX,
  ListCollapse,
  MoreHorizontal,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ProjectWorkspace } from '../lib/cyrin/workspace';
import { FileTree, fileIcon } from './FileTree';

interface OpenEditorItem {
  id: string;
  label: string;
  subLabel?: string;
  dirty?: boolean;
  isSpecial?: boolean;
}

interface ExplorerSidebarProps {
  workspaces: ProjectWorkspace[];
  activeWs: ProjectWorkspace | null;
  emptyFolders: string[];
  activeTab: string;
  openEditors: OpenEditorItem[];
  gitStatuses: Record<string, string>;
  newEntryMode: 'file' | 'folder' | null;
  newEntryName: string;
  onSetNewEntryMode: (mode: 'file' | 'folder' | null) => void;
  onSetNewEntryName: (val: string) => void;
  onCreateEntry: (rawPath: string, kind: 'file' | 'folder') => void;
  onOpenFile: (path: string) => void;
  onOpenToSide: (path: string) => void;
  onPreviewFile: (path: string) => void;
  onCloseTab: (id: string) => void;
  onCloseAllTabs: () => void;
  onSaveAll: () => void;
  onRenamePath: (oldPath: string, newPath: string) => void;
  onRenameFolder: (oldDir: string, newDir: string) => void;
  onDuplicateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onDeleteFolder: (dirPath: string) => void;
  onDropEntries: (
    entries: Array<{ path: string; content: string; binaryBase64?: string }>,
    targetDir: string
  ) => void;
  onCreateProject: (customName?: string) => void;
  onOpenWorkspace: (id: string) => void;
  onCloseWorkspace: () => void;
  onRenameWorkspace: (id: string, nextName: string) => void;
  onDeleteWorkspace: (id: string) => void;
  onOpenFolder: () => void;
  onImportFiles: () => void;
  onExportZip: (wsId?: string) => void;
  onOpenWelcome: () => void;
  onOpenPackages: () => void;
}

export const ExplorerSidebar: React.FC<ExplorerSidebarProps> = ({
  workspaces,
  activeWs,
  emptyFolders,
  activeTab,
  openEditors,
  gitStatuses,
  newEntryMode,
  newEntryName,
  onSetNewEntryMode,
  onSetNewEntryName,
  onCreateEntry,
  onOpenFile,
  onOpenToSide,
  onPreviewFile,
  onCloseTab,
  onCloseAllTabs,
  onSaveAll,
  onRenamePath,
  onRenameFolder,
  onDuplicateFile,
  onDeleteFile,
  onDeleteFolder,
  onDropEntries,
  onCreateProject,
  onOpenWorkspace,
  onCloseWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onOpenFolder,
  onImportFiles,
  onExportZip,
  onOpenWelcome,
  onOpenPackages,
}) => {
  const [openEditorsExpanded, setOpenEditorsExpanded] = React.useState(false);
  const [folderExpanded, setFolderExpanded] = React.useState(true);
  const [projectsExpanded, setProjectsExpanded] = React.useState(true);
  const [collapseAllToken, setCollapseAllToken] = React.useState(0);

  const [creatingProject, setCreatingProject] = React.useState(false);
  const [projectDraftName, setProjectDraftName] = React.useState('');

  const [renamingWsId, setRenamingWsId] = React.useState<string | null>(null);
  const [wsRenameDraft, setWsRenameDraft] = React.useState('');

  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);

  React.useEffect(() => {
    if (!moreMenuOpen) return;
    const close = () => setMoreMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [moreMenuOpen]);

  const commitNewProject = () => {
    const trimmed = projectDraftName.trim();
    onCreateProject(trimmed || undefined);
    setCreatingProject(false);
    setProjectDraftName('');
  };

  const commitRenameWorkspace = () => {
    if (!renamingWsId) return;
    const trimmed = wsRenameDraft.trim();
    if (trimmed) {
      onRenameWorkspace(renamingWsId, trimmed);
    }
    setRenamingWsId(null);
    setWsRenameDraft('');
  };

  const startNewProjectPrompt = () => {
    setProjectsExpanded(true);
    setCreatingProject(true);
    setProjectDraftName('');
  };

  const hasFiles = Boolean(activeWs && (activeWs.files.length > 0 || emptyFolders.length > 0));

  return (
    <div className="flex-1 min-h-0 flex flex-col select-none">
      {/* Top EXPLORER Title Row */}
      <div className="px-3 h-[35px] flex items-center justify-between text-[11px] font-medium tracking-wide text-[#BBBBBB] shrink-0">
        <span className="pl-1">EXPLORER</span>
        <div className="flex items-center gap-0.5 relative">
          <button
            type="button"
            onClick={onOpenFolder}
            title="Open Folder from Computer"
            className="p-1 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] hover:text-white cursor-pointer"
          >
            <FolderInput className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={startNewProjectPrompt}
            title="New Project"
            className="p-1 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] hover:text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {activeWs && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMoreMenuOpen((v) => !v);
              }}
              title="More Explorer Actions"
              className="p-1 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] hover:text-white cursor-pointer"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          )}

          {moreMenuOpen && activeWs && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-[28px] z-50 w-[184px] py-1 bg-[#252526] border border-[#3C3C3C] shadow-[0_8px_24px_rgba(0,0,0,0.5)] text-[12px] text-[#CCCCCC]"
            >
              <MenuRow
                icon={<FolderInput className="w-3.5 h-3.5" />}
                label="Open Folder..."
                onClick={() => {
                  setMoreMenuOpen(false);
                  onOpenFolder();
                }}
              />
              <MenuRow
                icon={<Plus className="w-3.5 h-3.5" />}
                label="New Project..."
                onClick={() => {
                  setMoreMenuOpen(false);
                  startNewProjectPrompt();
                }}
              />
              <MenuRow
                icon={<Upload className="w-3.5 h-3.5" />}
                label="Import Files..."
                onClick={() => {
                  setMoreMenuOpen(false);
                  onImportFiles();
                }}
              />
              <div className="my-1 border-t border-[#3C3C3C]" />
              <MenuRow
                icon={<Pencil className="w-3.5 h-3.5" />}
                label="Rename Project"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setProjectsExpanded(true);
                  setRenamingWsId(activeWs.id);
                  setWsRenameDraft(activeWs.name);
                }}
              />
              <MenuRow
                icon={<Download className="w-3.5 h-3.5" />}
                label="Export .zip"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onExportZip(activeWs.id);
                }}
              />
              <div className="my-1 border-t border-[#3C3C3C]" />
              <MenuRow
                icon={<FolderX className="w-3.5 h-3.5" />}
                label="Close Folder"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onCloseWorkspace();
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Section 1: OPEN EDITORS (Collapsible Accordion) */}
      {openEditors.length > 0 && (
        <div className="shrink-0 border-t border-[#2B2B2B]">
          <div className="group px-2 h-[22px] bg-[#222222] flex items-center justify-between gap-1 text-[11px] font-semibold tracking-wide text-[#CCCCCC]">
            <button
              type="button"
              onClick={() => setOpenEditorsExpanded((v) => !v)}
              className="flex-1 min-w-0 flex items-center gap-1 text-left cursor-pointer"
            >
              {openEditorsExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
              )}
              <span className="truncate">OPEN EDITORS</span>
              <span className="ml-1 text-[10px] font-normal font-mono tabular-nums text-[#8A8A8A]">
                {openEditors.length}
              </span>
            </button>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
              <button
                type="button"
                onClick={onSaveAll}
                title="Save All"
                className="p-0.5 hover:bg-[#333333] text-[#CCCCCC] cursor-pointer"
              >
                <Save className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onCloseAllTabs}
                title="Close All Editors"
                className="p-0.5 hover:bg-[#333333] text-[#CCCCCC] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>

          {openEditorsExpanded && (
            <div className="max-h-[150px] overflow-y-auto py-0.5">
              {openEditors.map((ed) => {
                const isSelected = activeTab === ed.id;
                return (
                  <div
                    key={ed.id}
                    className={`group h-[22px] pl-3 pr-2 flex items-center justify-between gap-1.5 text-[12px] ${
                      isSelected ? 'bg-[#04395E] text-white' : 'text-[#CCCCCC] hover:bg-[#2A2D2E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenFile(ed.id)}
                      className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                    >
                      {!ed.isSpecial && fileIcon(ed.id)}
                      <span className="truncate">{ed.label}</span>
                      {ed.subLabel && (
                        <span className={`text-[11px] truncate ${isSelected ? 'text-[#9CDCFE]' : 'text-[#7E8796]'}`}>
                          {ed.subLabel}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseTab(ed.id);
                      }}
                      title="Close"
                      className="w-4 h-4 flex items-center justify-center rounded hover:bg-white/10 text-[#9D9D9D] hover:text-white cursor-pointer shrink-0"
                    >
                      {ed.dirty ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-[#CCCCCC] group-hover:hidden" />
                          <X className="w-3 h-3 hidden group-hover:block" />
                        </>
                      ) : (
                        <X className="w-3 h-3 opacity-0 group-hover:opacity-100" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Section 2: ACTIVE FOLDER / WORKSPACE */}
      <div className="flex-1 min-h-0 flex flex-col border-t border-[#2B2B2B]">
        {activeWs ? (
          <>
            <div className="group px-2 h-[24px] bg-[#222222] border-b border-[#2B2B2B] flex items-center justify-between gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setFolderExpanded((v) => !v)}
                className="flex-1 min-w-0 flex items-center gap-1 text-left text-[11px] font-semibold tracking-wide text-[#E6E6E6] cursor-pointer"
                title={activeWs.name}
              >
                {folderExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                )}
                <span className="truncate uppercase">{activeWs.name}</span>
              </button>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setFolderExpanded(true);
                    onSetNewEntryMode('file');
                    onSetNewEntryName('');
                  }}
                  title="New File..."
                  className="p-0.5 rounded hover:bg-[#333333] text-[#CCCCCC] hover:text-white cursor-pointer"
                >
                  <FilePlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFolderExpanded(true);
                    onSetNewEntryMode('folder');
                    onSetNewEntryName('');
                  }}
                  title="New Folder..."
                  className="p-0.5 rounded hover:bg-[#333333] text-[#CCCCCC] hover:text-white cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onImportFiles}
                  title="Import Files into Folder"
                  className="p-0.5 rounded hover:bg-[#333333] text-[#CCCCCC] hover:text-white cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCollapseAllToken((t) => t + 1)}
                  title="Collapse Folders in Explorer"
                  className="p-0.5 rounded hover:bg-[#333333] text-[#CCCCCC] hover:text-white cursor-pointer"
                >
                  <ListCollapse className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {folderExpanded && (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {newEntryMode && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onCreateEntry(newEntryName, newEntryMode);
                    }}
                    className="p-2 border-b border-[#2B2B2B] shrink-0"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={newEntryName}
                      onChange={(e) => onSetNewEntryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') onSetNewEntryMode(null);
                      }}
                      placeholder={newEntryMode === 'folder' ? 'src/components' : 'src/main.ts'}
                      className="w-full px-2 py-1 bg-[#313131] border border-[#0078D4] outline-none text-xs font-mono text-white"
                    />
                  </form>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto">
                  {!hasFiles ? (
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={async (e) => {
                        e.preventDefault();
                        const dropped = Array.from(e.dataTransfer.files || []).slice(0, 60);
                        if (dropped.length === 0) return;
                        const items: Array<{ path: string; content: string }> = [];
                        for (const f of dropped) {
                          if (f.size <= 2_000_000) {
                            items.push({ path: f.name, content: await f.text() });
                          }
                        }
                        if (items.length > 0) onDropEntries(items, '');
                      }}
                      className="p-4 text-[12px] text-[#9D9D9D] space-y-2.5"
                    >
                      <p className="leading-relaxed">
                        <span className="text-[#E0E0E0] font-medium">{activeWs.name}</span> is empty. Add a file or open a folder from your computer.
                      </p>
                      <div className="space-y-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSetNewEntryMode('file');
                            onSetNewEntryName('');
                          }}
                          className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#198CE3] text-white text-[12px] font-medium cursor-pointer text-center"
                        >
                          New File
                        </button>
                        <button
                          type="button"
                          onClick={onOpenFolder}
                          className="w-full py-1.5 px-3 bg-[#2A2D2E] hover:bg-[#34383B] border border-[#3C3C3C] text-[#E0E0E0] text-[12px] cursor-pointer text-center"
                        >
                          Open Folder...
                        </button>
                        <button
                          type="button"
                          onClick={onImportFiles}
                          className="w-full py-1.5 px-3 bg-transparent hover:bg-[#2A2D2E] text-[#9D9D9D] hover:text-white text-[12px] cursor-pointer text-center"
                        >
                          Import Files...
                        </button>
                      </div>
                    </div>
                  ) : (
                    <FileTree
                      files={activeWs.files}
                      emptyFolders={emptyFolders}
                      activePath={activeTab}
                      gitStatuses={gitStatuses}
                      collapseAllToken={collapseAllToken}
                      onOpenFile={onOpenFile}
                      onOpenToSide={onOpenToSide}
                      onPreviewFile={onPreviewFile}
                      onCreateFileIn={(dir) => {
                        onSetNewEntryMode('file');
                        onSetNewEntryName(`${dir}/`);
                      }}
                      onCreateFolderIn={(dir) => {
                        onSetNewEntryMode('folder');
                        onSetNewEntryName(`${dir}/`);
                      }}
                      onRenamePath={onRenamePath}
                      onRenameFolder={onRenameFolder}
                      onDuplicateFile={onDuplicateFile}
                      onDeleteFile={onDeleteFile}
                      onDeleteFolder={onDeleteFolder}
                      onDropEntries={onDropEntries}
                    />
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 text-[12px] text-[#9D9D9D] space-y-3">
            <div className="space-y-1">
              <p className="text-[#CCCCCC] font-medium">No Folder Opened</p>
              <p className="text-[11.5px] leading-relaxed text-[#8E97A6]">
                Open a folder from your computer or start a fresh workspace project.
              </p>
            </div>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onOpenFolder}
                className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#198CE3] text-white text-[12px] font-medium cursor-pointer"
              >
                Open Folder
              </button>
              <button
                type="button"
                onClick={startNewProjectPrompt}
                className="w-full py-1.5 px-3 bg-[#2A2D2E] hover:bg-[#34383B] border border-[#3C3C3C] text-[#E0E0E0] text-[12px] cursor-pointer"
              >
                New Project
              </button>
              <button
                type="button"
                onClick={onOpenWelcome}
                className="w-full py-1.5 px-3 bg-transparent hover:bg-[#2A2D2E] text-[#9D9D9D] hover:text-white text-[12px] cursor-pointer"
              >
                Welcome &amp; Setup
              </button>
            </div>
            <p className="pt-2 border-t border-[#2B2B2B] text-[11px] text-[#7E8796] leading-relaxed">
              Looking for Cyrin OS templates?{' '}
              <button
                type="button"
                onClick={onOpenPackages}
                className="text-[#56A8FF] hover:underline cursor-pointer"
              >
                Open Packages &amp; SDK
              </button>
              .
            </p>
          </div>
        )}
      </div>

      {/* Section 3: PROJECTS (Switch, Create, Rename, or Remove Workspaces) */}
      <div className="shrink-0 border-t border-[#2B2B2B] flex flex-col">
        <div className="group px-2 h-[24px] bg-[#222222] flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setProjectsExpanded((v) => !v)}
            className="flex-1 min-w-0 flex items-center gap-1 text-left text-[11px] font-semibold tracking-wide text-[#CCCCCC] cursor-pointer"
          >
            {projectsExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
            )}
            <span className="truncate">PROJECTS</span>
            <span className="ml-1 text-[10px] font-normal font-mono tabular-nums text-[#8A8A8A]">
              {workspaces.length}
            </span>
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={startNewProjectPrompt}
              title="New Project"
              className="p-0.5 rounded hover:bg-[#333333] text-[#CCCCCC] hover:text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenFolder}
              title="Open Folder from Computer"
              className="p-0.5 rounded hover:bg-[#333333] text-[#CCCCCC] hover:text-white cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {projectsExpanded && (
          <div className="max-h-[168px] overflow-y-auto border-t border-[#2B2B2B] py-0.5">
            {creatingProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitNewProject();
                }}
                className="px-2 py-1"
              >
                <input
                  autoFocus
                  type="text"
                  value={projectDraftName}
                  onChange={(e) => setProjectDraftName(e.target.value)}
                  onBlur={() => {
                    if (projectDraftName.trim()) commitNewProject();
                    else setCreatingProject(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setCreatingProject(false);
                      setProjectDraftName('');
                    }
                  }}
                  placeholder="Project name (Enter)..."
                  className="w-full px-2 py-1 bg-[#313131] border border-[#0078D4] outline-none text-[11.5px] text-white"
                />
              </form>
            )}

            {workspaces.length === 0 && !creatingProject ? (
              <div className="px-3 py-2 text-[11.5px] text-[#7E8796]">
                No saved projects yet.
              </div>
            ) : (
              workspaces.map((ws) => {
                const isSelected = activeWs?.id === ws.id;
                const count = ws.fileCount !== undefined ? ws.fileCount : ws.files.length;

                if (renamingWsId === ws.id) {
                  return (
                    <div key={ws.id} className="px-2 py-0.5">
                      <input
                        autoFocus
                        type="text"
                        value={wsRenameDraft}
                        onChange={(e) => setWsRenameDraft(e.target.value)}
                        onBlur={commitRenameWorkspace}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRenameWorkspace();
                          if (e.key === 'Escape') {
                            setRenamingWsId(null);
                            setWsRenameDraft('');
                          }
                        }}
                        className="w-full px-2 py-0.5 bg-[#313131] border border-[#0078D4] outline-none text-[12px] text-white"
                      />
                    </div>
                  );
                }

                return (
                  <div
                    key={ws.id}
                    className={`group h-[23px] pl-3 pr-2 flex items-center justify-between gap-1.5 text-[12px] ${
                      isSelected ? 'bg-[#04395E]/70 text-white' : 'text-[#CCCCCC] hover:bg-[#2A2D2E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace(ws.id)}
                      className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                    >
                      {isSelected ? (
                        <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#56A8FF]" />
                      ) : (
                        <Folder className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                      )}
                      <span className="truncate">{ws.name}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10.5px] font-mono tabular-nums text-[#7E8796] group-hover:hidden">
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingWsId(ws.id);
                          setWsRenameDraft(ws.name);
                        }}
                        title="Rename Project"
                        className="hidden group-hover:block p-0.5 text-[#9D9D9D] hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteWorkspace(ws.id);
                        }}
                        title="Remove Project"
                        className="hidden group-hover:block p-0.5 text-[#9D9D9D] hover:text-[#F14C4C] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const MenuRow: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({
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
