import React from 'react';
import { HeliumLogo } from './HeliumLogo';
import {
  BookOpen,
  Box,
  Cpu,
  FilePlus,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { TemplateId } from '../lib/cyrin/templates';
import { ProjectWorkspace } from '../lib/cyrin/workspace';

interface WelcomeViewProps {
  workspaces: ProjectWorkspace[];
  activeWorkspaceId: string | null;
  onCreateFromTemplate: (template: TemplateId, customName?: string) => void;
  onOpenWorkspace: (id: string) => void;
  onDeleteWorkspace: (id: string) => void;
  onOpenImageStudio: () => void;
  onOpenSdkDocs: () => void;
  onOpenInspector: () => void;
  onOpenExtensionKit: () => void;
  onOpenReleases: () => void;
  onImportFiles: () => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  workspaces,
  activeWorkspaceId,
  onCreateFromTemplate,
  onOpenWorkspace,
  onDeleteWorkspace,
  onOpenImageStudio,
  onOpenSdkDocs,
  onOpenInspector,
  onOpenExtensionKit,
  onOpenReleases,
  onImportFiles,
}) => {
  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-4xl mx-auto px-10 py-14 space-y-12">
        {/* Authentic VS Code Start Header with cool Helium logo */}
        <div className="flex items-center gap-4">
          <HeliumLogo className="w-14 h-14 shrink-0" />
          <div>
            <h1 className="text-[32px] font-normal tracking-tight text-[#FFFFFF] leading-tight">
              Helium
            </h1>
            <p className="text-[16px] text-[#9D9D9D] font-normal">
              Fast code editor with extensions, MCP, and Cyrin SDK tools
            </p>
          </div>
        </div>

        {/* Two-column VS Code Welcome Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
          {/* Left: Start + Recent */}
          <div className="space-y-8">
            <section className="space-y-2.5">
              <h2 className="text-[15px] font-normal text-[#CCCCCC]">Start</h2>
              <div className="space-y-1.5">
                <StartLink
                  icon={<FilePlus className="w-4 h-4 text-[#3794FF]" />}
                  label="New Basic App..."
                  onClick={() => onCreateFromTemplate('basic')}
                />
                <StartLink
                  icon={<Layers className="w-4 h-4 text-[#3794FF]" />}
                  label="New Canvas App..."
                  onClick={() => onCreateFromTemplate('canvas')}
                />
                <StartLink
                  icon={<Box className="w-4 h-4 text-[#3794FF]" />}
                  label="New Browser App..."
                  onClick={() => onCreateFromTemplate('browser')}
                />
                <StartLink
                  icon={<FolderOpen className="w-4 h-4 text-[#3794FF]" />}
                  label="Import Files or Assets..."
                  onClick={onImportFiles}
                />
                <StartLink
                  icon={<ImageIcon className="w-4 h-4 text-[#3794FF]" />}
                  label="Open Image & Audio Studio..."
                  onClick={onOpenImageStudio}
                />
              </div>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-[15px] font-normal text-[#CCCCCC]">Recent</h2>
              {workspaces.length === 0 ? (
                <p className="text-xs text-[#8A8A8A]">
                  No recent workspaces yet. Create an app above to get started.
                </p>
              ) : (
                <div className="space-y-1">
                  {workspaces.slice(0, 6).map((ws) => (
                    <div key={ws.id} className="group flex items-center justify-between gap-2 py-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenWorkspace(ws.id)}
                        className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                      >
                        <span
                          className={`text-[13px] truncate ${
                            ws.id === activeWorkspaceId
                              ? 'text-[#3794FF] font-medium'
                              : 'text-[#3794FF] hover:underline'
                          }`}
                        >
                          {ws.name}
                        </span>
                        <span className="text-xs text-[#8A8A8A] truncate">
                          {ws.fileCount !== undefined ? `${ws.fileCount} files` : `${ws.files.length} files`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWorkspace(ws.id)}
                        title="Remove"
                        className="p-1 text-[#6E7681] hover:text-[#F14C4C] opacity-0 group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right: Walkthroughs */}
          <section className="space-y-3">
            <h2 className="text-[15px] font-normal text-[#CCCCCC]">Walkthroughs</h2>
            <div className="space-y-2.5">
              <WalkthroughCard
                icon={<Cpu className="w-4 h-4 text-[#3794FF]" />}
                title="Build & Run Your First .erf"
                subtitle="Compile app.json, verify CRC-32, and run on the sandbox stack VM."
                onClick={onOpenInspector}
              />
              <WalkthroughCard
                icon={<ImageIcon className="w-4 h-4 text-[#3794FF]" />}
                title="Convert Desktop Icons & Wallpapers"
                subtitle="Export multi-size 32-bit BGRA .ico, clean .png, and .wpd bundles."
                onClick={onOpenImageStudio}
              />
              <WalkthroughCard
                icon={<BookOpen className="w-4 h-4 text-[#3794FF]" />}
                title="Explore Cyrin SDK 3.0.0"
                subtitle="Browse Canvas, Window, NetClient, and Browser snippets."
                onClick={onOpenSdkDocs}
              />
              <WalkthroughCard
                icon={<ShieldCheck className="w-4 h-4 text-[#3794FF]" />}
                title="GitHub Releases & Auto-Updates"
                subtitle="Connect your repo so pushed tags update every desktop user."
                onClick={onOpenReleases}
              />
              <WalkthroughCard
                icon={<Box className="w-4 h-4 text-[#3794FF]" />}
                title="Desktop & VS Code Extension Kit"
                subtitle="Download Electron launcher + GitHub release workflow + extension files."
                onClick={onOpenExtensionKit}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

const StartLink: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({
  icon,
  label,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-center gap-2.5 text-[13px] text-[#3794FF] hover:text-[#56A8FF] hover:underline cursor-pointer"
  >
    {icon}
    <span>{label}</span>
  </button>
);

const WalkthroughCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}> = ({ icon, title, subtitle, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full p-3.5 rounded-md bg-[#252526] hover:bg-[#2A2D2E] border border-[#2B2B2B] text-left flex items-start gap-3 transition-colors cursor-pointer"
  >
    <div className="mt-0.5 shrink-0">{icon}</div>
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-[#E6E6E6]">{title}</div>
      <div className="text-xs text-[#9D9D9D] mt-0.5 leading-snug">{subtitle}</div>
    </div>
  </button>
);
