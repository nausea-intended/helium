import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import { formatBytes } from '../lib/cyrin/formats';
import {
  compareSemver,
  detectClientOs,
  DesktopUpdateState,
  getHeliumDesktop,
  GithubRelease,
  pickRecommendedAsset,
} from '../lib/releases';

interface ReleasesViewProps {
  currentVersion: string;
  autoCheckUpdates: boolean;
  autoDownloadUpdates: boolean;
  includePrereleases: boolean;
  desktopUpdateState: DesktopUpdateState | null;
  onSaveConfig: (next: {
    autoCheckUpdates: boolean;
    autoDownloadUpdates: boolean;
    includePrereleases: boolean;
  }) => Promise<void>;
  onUpdateFound?: (tag: string | null) => void;
}

export const ReleasesView: React.FC<ReleasesViewProps> = ({
  currentVersion,
  autoCheckUpdates,
  autoDownloadUpdates,
  includePrereleases,
  desktopUpdateState,
  onSaveConfig,
  onUpdateFound,
}) => {
  const [autoCheck, setAutoCheck] = React.useState(autoCheckUpdates);
  const [autoDownload, setAutoDownload] = React.useState(autoDownloadUpdates);
  const [prereleases, setPrereleases] = React.useState(includePrereleases);
  const [releases, setReleases] = React.useState<GithubRelease[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lastChecked, setLastChecked] = React.useState<string | null>(null);
  const desktopBridge = React.useMemo(() => getHeliumDesktop(), []);
  const clientOs = React.useMemo(() => detectClientOs(), []);

  React.useEffect(() => {
    setAutoCheck(autoCheckUpdates);
  }, [autoCheckUpdates]);

  React.useEffect(() => {
    setAutoDownload(autoDownloadUpdates);
  }, [autoDownloadUpdates]);

  React.useEffect(() => {
    setPrereleases(includePrereleases);
  }, [includePrereleases]);

  const computeLatest = React.useCallback(
    (list: GithubRelease[], allowPre: boolean) => {
      const eligible = allowPre ? list : list.filter((r) => !r.prerelease);
      return eligible[0] || null;
    },
    []
  );

  const fetchReleases = React.useCallback(
    async (allowPre: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/releases');
        const data = await res.json();
        setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        if (!res.ok) {
          setError('Unable to check for updates right now. Please try again shortly.');
          setReleases([]);
          onUpdateFound?.(null);
          return;
        }
        const list = Array.isArray(data.releases) ? (data.releases as GithubRelease[]) : [];
        setReleases(list);
        const latest = computeLatest(list, allowPre);
        if (latest && compareSemver(latest.tagName, currentVersion) > 0) {
          onUpdateFound?.(latest.tagName);
        } else {
          onUpdateFound?.(null);
        }
      } catch {
        setError('Unable to reach the update service.');
      } finally {
        setLoading(false);
      }
    },
    [computeLatest, currentVersion, onUpdateFound]
  );

  React.useEffect(() => {
    fetchReleases(prereleases);
  }, [prereleases, fetchReleases]);

  const handleCheckAll = async () => {
    await fetchReleases(prereleases);
    if (desktopBridge) {
      await desktopBridge.checkForUpdates();
    }
  };

  const visibleReleases = prereleases ? releases : releases.filter((r) => !r.prerelease);
  const latest = computeLatest(releases, prereleases);
  const hasUpdate = latest ? compareSemver(latest.tagName, currentVersion) > 0 : false;
  const recommendedAsset = latest ? pickRecommendedAsset(latest.assets) : null;

  const desktopStatus = desktopUpdateState?.status || 'idle';
  const desktopSupported = Boolean(desktopUpdateState?.supported);

  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-4xl mx-auto px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-normal text-white tracking-tight">Updates</h1>
            <p className="text-xs text-[#9D9D9D] mt-1">
              Manage automatic updates, update notifications, and release notes.
            </p>
          </div>
          <span className="text-xs font-mono text-[#9CDCFE] tabular-nums">
            Installed: v{desktopUpdateState?.currentVersion || currentVersion}
          </span>
        </div>

        {/* Clean Preferences & Manual Check Card */}
        <div className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-4">
          <div className="space-y-3 text-xs">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-[13px] font-medium text-white">Notify when updates are available</div>
                <div className="text-[11px] text-[#9D9D9D] mt-0.5">
                  Check automatically on startup and show a notification when a new release arrives.
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoCheck}
                onChange={async (e) => {
                  const val = e.target.checked;
                  setAutoCheck(val);
                  await onSaveConfig({
                    autoCheckUpdates: val,
                    autoDownloadUpdates: autoDownload,
                    includePrereleases: prereleases,
                  });
                }}
                className="w-4 h-4 accent-[#0078D4] mt-0.5 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-[13px] font-medium text-white">Download and install updates automatically</div>
                <div className="text-[11px] text-[#9D9D9D] mt-0.5">
                  Download new versions automatically in the background and apply on restart.
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoDownload}
                onChange={async (e) => {
                  const val = e.target.checked;
                  setAutoDownload(val);
                  await onSaveConfig({
                    autoCheckUpdates: autoCheck,
                    autoDownloadUpdates: val,
                    includePrereleases: prereleases,
                  });
                }}
                className="w-4 h-4 accent-[#0078D4] mt-0.5 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-[13px] font-medium text-white">Include pre-releases</div>
                <div className="text-[11px] text-[#9D9D9D] mt-0.5">
                  Include beta and preview builds alongside stable versions.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prereleases}
                onChange={async (e) => {
                  const val = e.target.checked;
                  setPrereleases(val);
                  await onSaveConfig({
                    autoCheckUpdates: autoCheck,
                    autoDownloadUpdates: autoDownload,
                    includePrereleases: val,
                  });
                }}
                className="w-4 h-4 accent-[#0078D4] mt-0.5 shrink-0"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#2B2B2B]">
            <button
              type="button"
              disabled={loading}
              onClick={handleCheckAll}
              className="px-4 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Check for Updates
            </button>
            {lastChecked && (
              <span className="text-[11px] text-[#8A8A8A] tabular-nums">
                Last checked at {lastChecked}
              </span>
            )}
          </div>
        </div>

        {/* Desktop Updater Progress / Install Controls */}
        {desktopBridge &&
          desktopUpdateState &&
          (desktopStatus === 'downloading' ||
            desktopStatus === 'downloaded' ||
            desktopStatus === 'checking' ||
            desktopUpdateState.error) && (
            <div className="p-4 bg-[#252526] border border-[#0078D4]/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-white font-medium flex items-center gap-2">
                  {desktopStatus === 'downloading' && (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#3794FF]" />
                      Downloading Helium v{desktopUpdateState.availableVersion}... ({desktopUpdateState.percent}%)
                    </>
                  )}
                  {desktopStatus === 'downloaded' && (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#89D185]" />
                      Update v{desktopUpdateState.availableVersion} is ready to install
                    </>
                  )}
                  {desktopStatus === 'checking' && (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#3794FF]" />
                      Checking for updates...
                    </>
                  )}
                  {desktopUpdateState.error &&
                    !['downloading', 'downloaded', 'checking'].includes(desktopStatus) && (
                      <span className="text-[#9D9D9D] font-normal">{desktopUpdateState.error}</span>
                    )}
                </div>
                {desktopStatus === 'downloaded' && (
                  <button
                    type="button"
                    onClick={() => desktopBridge.quitAndInstall()}
                    className="px-3.5 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Restart &amp; Install Update
                  </button>
                )}
              </div>
              {desktopStatus === 'downloading' && (
                <div className="space-y-1">
                  <div className="h-1.5 bg-[#181818] overflow-hidden">
                    <div
                      className="h-full bg-[#0078D4] transition-all duration-200"
                      style={{ width: `${Math.min(100, Math.max(2, desktopUpdateState.percent))}%` }}
                    />
                  </div>
                  {desktopUpdateState.total > 0 && (
                    <div className="flex justify-between text-[11px] text-[#8A8A8A] tabular-nums">
                      <span>
                        {formatBytes(desktopUpdateState.transferred)} / {formatBytes(desktopUpdateState.total)}
                      </span>
                      <span>{formatBytes(desktopUpdateState.bytesPerSecond)}/s</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        {/* Loading State */}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-[#9D9D9D]">
            <Loader2 className="w-4 h-4 animate-spin text-[#3794FF]" />
            Checking for updates...
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="p-3.5 bg-[#5A1D1D]/40 border border-[#F14C4C]/40 flex items-start gap-2.5 text-xs text-[#F48771]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Status Banner */}
        {!loading && !error && latest && (
          <div
            className={`p-4 border flex flex-wrap items-center justify-between gap-3 ${
              hasUpdate
                ? 'bg-[#04395E]/50 border-[#0078D4]'
                : 'bg-[#252526] border-[#2B2B2B]'
            }`}
          >
            <div className="flex items-center gap-2.5 text-sm">
              {hasUpdate ? (
                <Download className="w-4 h-4 text-[#3794FF]" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#89D185]" />
              )}
              <div>
                <div className="text-white font-medium">
                  {hasUpdate
                    ? `Update available: v${currentVersion} → ${latest.tagName}`
                    : `You are up to date (${latest.tagName})`}
                </div>
                <div className="text-xs text-[#9D9D9D]">
                  Released {new Date(latest.publishedAt).toLocaleDateString()}
                  {latest.prerelease ? ' · Pre-release' : ''}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasUpdate && desktopBridge && desktopSupported && desktopStatus !== 'downloaded' && desktopStatus !== 'downloading' && (
                <button
                  type="button"
                  onClick={() => desktopBridge.downloadUpdate()}
                  className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download &amp; Install Update
                </button>
              )}
              {hasUpdate && recommendedAsset && (!desktopBridge || !desktopSupported) && (
                <a
                  href={recommendedAsset.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download for {clientOs.label} ({formatBytes(recommendedAsset.size)})
                </a>
              )}
            </div>
          </div>
        )}

        {/* Release Notes & History */}
        {visibleReleases.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-medium text-white">Release Notes</h2>
            <div className="divide-y divide-[#2B2B2B] border border-[#2B2B2B] bg-[#252526]">
              {visibleReleases.map((rel) => (
                <article key={rel.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-white">{rel.name}</span>
                      <span className="text-xs font-mono text-[#9CDCFE]">{rel.tagName}</span>
                      {rel.prerelease && <span className="text-[11px] text-[#CCA700]">Pre-release</span>}
                    </div>
                    <span className="text-xs text-[#8A8A8A] tabular-nums">
                      {new Date(rel.publishedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {rel.body && (
                    <pre className="text-xs font-sans text-[#CCCCCC] whitespace-pre-wrap leading-relaxed">
                      {rel.body}
                    </pre>
                  )}
                  {rel.assets.length > 0 && (
                    <div className="pt-2 border-t border-[#2B2B2B] space-y-1">
                      {rel.assets
                        .filter((a) => !/\.blockmap$|\.yml$/i.test(a.name))
                        .map((asset) => (
                          <div key={asset.name} className="flex items-center justify-between text-xs gap-3">
                            <a
                              href={asset.downloadUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[#3794FF] hover:underline inline-flex items-center gap-1.5 truncate"
                            >
                              <Download className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{asset.name}</span>
                            </a>
                            <span className="text-[#8A8A8A] tabular-nums shrink-0">
                              {formatBytes(asset.size)}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
