import React from 'react';
import {
  ArrowRight,
  Blocks,
  FilePlus,
  FolderOpen,
  Image as ImageIcon,
  Package,
  Plug,
  Settings,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import { HeliumLogo } from './HeliumLogo';
import { ProjectWorkspace } from '../lib/cyrin/workspace';
import heroStudioImg from '../assets/images/setup_hero_studio_1798204295021.jpg';
import collabGlobalImg from '../assets/images/setup_collab_global_1798204295758.jpg';
import extensionsImg from '../assets/images/setup_extensions_ecosystem_1798204296265.jpg';

interface WelcomeViewProps {
  workspaces: ProjectWorkspace[];
  activeWorkspaceId: string | null;
  onCreateBlankWorkspace: () => void;
  onOpenFolder?: () => void;
  onOpenWorkspace: (id: string) => void;
  onDeleteWorkspace: (id: string) => void;
  onImportFiles: () => void;
  onOpenCollab: () => void;
  onOpenExtensions: () => void;
  onOpenMcp: () => void;
  onOpenPackages: () => void;
  onOpenImageStudio: () => void;
  onOpenReleases: () => void;
  onOpenSettings: () => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  workspaces,
  activeWorkspaceId,
  onCreateBlankWorkspace,
  onOpenFolder,
  onOpenWorkspace,
  onDeleteWorkspace,
  onImportFiles,
  onOpenCollab,
  onOpenExtensions,
  onOpenMcp,
  onOpenPackages,
  onOpenImageStudio,
  onOpenReleases,
  onOpenSettings,
}) => {
  return (
    <div
      className="h-full overflow-y-auto bg-[#16181D] text-[#D4D8DF]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" }}
    >
      <div className="max-w-5xl mx-auto px-8 lg:px-12 py-10 space-y-10">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-xl border border-[#282C35] bg-[#14161B] min-h-[268px] flex items-center">
          <img
            src={heroStudioImg}
            alt="Precision dark aluminum and optical glass studio surface"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#111318] via-[#111318]/88 to-[#111318]/25"
          />
          <div className="relative z-10 p-8 sm:p-10 max-w-2xl space-y-5">
            <div className="flex items-center gap-3">
              <HeliumLogo className="w-10 h-10 shrink-0" />
              <span className="text-[15px] font-semibold tracking-tight text-white">Helium</span>
            </div>
            <div className="space-y-2.5">
              <h1
                className="text-3xl sm:text-[38px] font-semibold tracking-tight text-white leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Code together. Build anything.
              </h1>
              <p className="text-[15px] text-[#AEB6C4] leading-relaxed max-w-[54ch]">
                A clean, fast desktop editor with global live collaboration, Open VSX extensions, Git source control, and MCP server support.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {onOpenFolder && (
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0078D4] hover:bg-[#198CE3] text-white text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="w-4 h-4" />
                  Open Folder
                </button>
              )}
              <button
                type="button"
                onClick={onCreateBlankWorkspace}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                  onOpenFolder
                    ? 'bg-[#22262E]/90 hover:bg-[#2B303A] border border-[#343A46] text-[#E6E9EF]'
                    : 'bg-[#0078D4] hover:bg-[#198CE3] text-white'
                }`}
              >
                <FilePlus className="w-4 h-4" />
                New Project
              </button>
              <button
                type="button"
                onClick={onImportFiles}
                className="inline-flex items-center gap-2 px-3 py-2.5 rounded-lg bg-transparent hover:bg-[#22262E]/90 text-[#AEB6C4] hover:text-white text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                Import Files
              </button>
              <button
                type="button"
                onClick={onOpenCollab}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-[13px] font-medium text-[#7FC0FF] hover:text-white transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                Start Live Session
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Two-Column Visual Feature Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          <div className="group flex flex-col overflow-hidden rounded-xl border border-[#282C35] bg-[#1B1E24]">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-[#1B2230] to-[#111318]">
              <img
                src={collabGlobalImg}
                alt="Dark architectural towers linked by fine blue collaboration arcs"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1B1E24] to-transparent"
              />
            </div>
            <div className="flex-1 flex flex-col p-6 pt-3 gap-3">
              <div className="flex items-center gap-2 text-white">
                <Users className="w-4 h-4 text-[#56A8FF] shrink-0" />
                <h2 className="text-[17px] font-semibold tracking-tight">Global Collaboration</h2>
              </div>
              <p className="text-[13.5px] text-[#A2AAB8] leading-relaxed flex-1">
                Host rooms across networks with zero-config Worldwide P2P—or use your own relay server. Share a single link for real-time edits, live cursors, comments, snapshots, and host controls.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onOpenCollab}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#56A8FF] hover:text-[#8EC7FF] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Collaboration
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="group flex flex-col overflow-hidden rounded-xl border border-[#282C35] bg-[#1B1E24]">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-[#1E232B] to-[#111318]">
              <img
                src={extensionsImg}
                alt="Precision-machined dark aluminum and smoked glass modular blocks"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1B1E24] to-transparent"
              />
            </div>
            <div className="flex-1 flex flex-col p-6 pt-3 gap-3">
              <div className="flex items-center gap-2 text-white">
                <Blocks className="w-4 h-4 text-[#56A8FF] shrink-0" />
                <h2 className="text-[17px] font-semibold tracking-tight">Extensions &amp; MCP</h2>
              </div>
              <p className="text-[13.5px] text-[#A2AAB8] leading-relaxed flex-1">
                Customize your editor with Open VSX themes, snippets, and webview extensions, or connect external tools through Helium&apos;s built-in MCP server.
              </p>
              <div className="flex items-center gap-5 pt-1">
                <button
                  type="button"
                  onClick={onOpenExtensions}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#56A8FF] hover:text-[#8EC7FF] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Browse Extensions
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onOpenMcp}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#A2AAB8] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plug className="w-3.5 h-3.5" />
                  MCP Servers
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Hairline Section: Recent Projects & Optional Toolkits */}
        <section className="pt-8 border-t border-[#262A33] grid grid-cols-1 md:grid-cols-2 gap-10">
          <div className="space-y-4">
            <h3 className="text-[14px] font-semibold text-white">Recent Projects</h3>
            {workspaces.length === 0 ? (
              <div className="space-y-2">
                <p className="text-[13px] text-[#8E97A6] leading-relaxed">
                  Your explorer starts completely clean. Create a blank project or import files from your computer whenever you&apos;re ready.
                </p>
                <button
                  type="button"
                  onClick={onCreateBlankWorkspace}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#56A8FF] hover:underline cursor-pointer"
                >
                  Create your first project
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#232730]">
                {workspaces.slice(0, 6).map((ws) => {
                  const count = ws.fileCount !== undefined ? ws.fileCount : ws.files.length;
                  const isActive = ws.id === activeWorkspaceId;
                  return (
                    <div key={ws.id} className="group flex items-center justify-between gap-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenWorkspace(ws.id)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <FolderOpen className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#56A8FF]' : 'text-[#6E7685]'}`} />
                        <span className={`text-[13px] truncate ${isActive ? 'text-white font-medium' : 'text-[#D4D8DF] group-hover:text-white'}`}>
                          {ws.name}
                        </span>
                        <span className="text-[12px] text-[#7E8796] shrink-0">·</span>
                        <span className="text-[12px] text-[#7E8796] font-mono tabular-nums shrink-0">
                          {count} {count === 1 ? 'file' : 'files'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWorkspace(ws.id)}
                        title="Remove project"
                        className="p-1 text-[#6E7685] hover:text-[#F48771] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <h3 className="text-[14px] font-semibold text-white">Optional Toolkits</h3>
            <div className="divide-y divide-[#232730]">
              <ToolkitRow
                icon={<Package className="w-4 h-4 text-[#89D185]" />}
                title="Packages & SDK (Cyrin OS)"
                description="Starter templates, .erf / .irf builder, VM runner, and binary inspector."
                onClick={onOpenPackages}
              />
              <ToolkitRow
                icon={<ImageIcon className="w-4 h-4 text-[#C586C0]" />}
                title="Image & Audio Studio"
                description="Convert multi-size .ico icons, clean .png, .wpd bundles, and audio assets."
                onClick={onOpenImageStudio}
              />
              <ToolkitRow
                icon={<Tag className="w-4 h-4 text-[#56A8FF]" />}
                title="Updates & Release Notes"
                description="Manage update notifications, auto-updates, and version release notes."
                onClick={onOpenReleases}
              />
              <ToolkitRow
                icon={<Settings className="w-4 h-4 text-[#9DA5B4]" />}
                title="Settings & Preferences"
                description="Customize color themes, editor fonts, keybindings, and startup view."
                onClick={onOpenSettings}
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

const ToolkitRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}> = ({ icon, title, description, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full py-2.5 flex items-start justify-between gap-3 text-left group cursor-pointer"
  >
    <div className="flex items-start gap-3 min-w-0">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[#E4E7ED] group-hover:text-white transition-colors">
          {title}
        </div>
        <div className="text-[12px] text-[#8E97A6] mt-0.5 leading-snug">{description}</div>
      </div>
    </div>
    <ArrowRight className="w-3.5 h-3.5 text-[#5A6270] group-hover:text-[#D4D8DF] mt-1 shrink-0 transition-colors" />
  </button>
);
