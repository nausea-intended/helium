import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  RotateCw,
  Terminal,
} from 'lucide-react';
import { formatBytes } from '../lib/cyrin/formats';
import {
  compareSemver,
  detectClientOs,
  DesktopUpdateState,
  getHeliumDesktop,
  GithubRelease,
  normalizeGithubRepo,
  pickRecommendedAsset,
} from '../lib/releases';

interface ReleasesViewProps {
  currentVersion: string;
  releaseRepo: string;
  autoCheckUpdates: boolean;
  includePrereleases: boolean;
  desktopUpdateState: DesktopUpdateState | null;
  onSaveConfig: (next: {
    releaseRepo: string;
    autoCheckUpdates: boolean;
    includePrereleases: boolean;
  }) => Promise<void>;
  onUpdateFound?: (tag: string | null) => void;
}

export const ReleasesView: React.FC<ReleasesViewProps> = ({
  currentVersion,
  releaseRepo,
  autoCheckUpdates,
  includePrereleases,
  desktopUpdateState,
  onSaveConfig,
  onUpdateFound,
}) => {
  const [repoInput, setRepoInput] = React.useState(releaseRepo || 'nausea-intended/helium');
  const [autoCheck, setAutoCheck] = React.useState(autoCheckUpdates);
  const [prereleases, setPrereleases] = React.useState(includePrereleases);
  const [releases, setReleases] = React.useState<GithubRelease[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [repoFound, setRepoFound] = React.useState<boolean | null>(null);
  const [lastChecked, setLastChecked] = React.useState<string | null>(null);
  const desktopBridge = React.useMemo(() => getHeliumDesktop(), []);
  const clientOs = React.useMemo(() => detectClientOs(), []);

  React.useEffect(() => {
    setRepoInput(releaseRepo || 'nausea-intended/helium');
  }, [releaseRepo]);

  React.useEffect(() => {
    setAutoCheck(autoCheckUpdates);
  }, [autoCheckUpdates]);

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
    async (targetRepo: string, allowPre: boolean) => {
      const normalized = normalizeGithubRepo(targetRepo);
      if (!normalized) {
        setReleases([]);
        setRepoFound(null);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/releases?repo=${encodeURIComponent(normalized)}`);
        const data = await res.json();
        setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        if (!res.ok) {
          setRepoFound(res.status === 404 ? false : null);
          setError(data.error || 'Could not load releases from GitHub.');
          setReleases([]);
          onUpdateFound?.(null);
          return;
        }
        setRepoFound(true);
        const list = Array.isArray(data.releases) ? (data.releases as GithubRelease[]) : [];
        setReleases(list);
        const latest = computeLatest(list, allowPre);
        if (latest && compareSemver(latest.tagName, currentVersion) > 0) {
          onUpdateFound?.(latest.tagName);
        } else {
          onUpdateFound?.(null);
        }
      } catch {
        setError('Unable to reach GitHub Releases API.');
      } finally {
        setLoading(false);
      }
    },
    [computeLatest, currentVersion, onUpdateFound]
  );

  React.useEffect(() => {
    const active = releaseRepo || 'nausea-intended/helium';
    fetchReleases(active, prereleases);
  }, [releaseRepo, prereleases, fetchReleases]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGithubRepo(repoInput) || 'nausea-intended/helium';
    setRepoInput(normalized);
    setSaving(true);
    try {
      await onSaveConfig({
        releaseRepo: normalized,
        autoCheckUpdates: autoCheck,
        includePrereleases: prereleases,
      });
      await desktopBridge?.setUpdateRepo(normalized);
      await fetchReleases(normalized, prereleases);
      if (desktopBridge) {
        await desktopBridge.checkForUpdates();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCheckAll = async () => {
    const active = releaseRepo || normalizeGithubRepo(repoInput) || 'nausea-intended/helium';
    await fetchReleases(active, prereleases);
    if (desktopBridge) {
      await desktopBridge.checkForUpdates();
    }
  };

  const activeRepoSlug = normalizeGithubRepo(releaseRepo || repoInput) || 'nausea-intended/helium';
  const repoUrl = `https://github.com/${activeRepoSlug}`;
  const newReleaseUrl = `${repoUrl}/releases/new`;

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
            <h1 className="text-2xl font-normal text-white tracking-tight">Releases &amp; Auto-Updates</h1>
            <p className="text-xs text-[#9D9D9D] mt-1">
              Connected to{' '}
              <a
                href={repoUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[#3794FF] hover:underline inline-flex items-center gap-1"
              >
                github.com/{activeRepoSlug}
                <ExternalLink className="w-3 h-3" />
              </a>{' '}
              for live GitHub Releases &amp; in-app updates.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-[#9CDCFE] tabular-nums">
              Installed: v{desktopUpdateState?.currentVersion || currentVersion}
            </span>
          </div>
        </div>

        {/* Repository Connection Form */}
        <form onSubmit={handleConnect} className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[260px] space-y-1.5">
              <label htmlFor="gh-repo" className="text-xs font-medium text-white flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[#3794FF]" />
                GitHub repository or URL
              </label>
              <input
                id="gh-repo"
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="nausea-intended/helium or https://github.com/nausea-intended/helium"
                className="w-full px-3 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white placeholder:text-[#8A8A8A]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || saving}
              className="px-4 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save & Check'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleCheckAll}
              className="px-3 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Check Now
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#2B2B2B] text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <label className="flex items-center gap-2 text-[#CCCCCC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCheck}
                  onChange={async (e) => {
                    const val = e.target.checked;
                    setAutoCheck(val);
                    await onSaveConfig({
                      releaseRepo: normalizeGithubRepo(repoInput) || activeRepoSlug,
                      autoCheckUpdates: val,
                      includePrereleases: prereleases,
                    });
                  }}
                  className="accent-[#0078D4]"
                />
                Check automatically on startup
              </label>
              <label className="flex items-center gap-2 text-[#CCCCCC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prereleases}
                  onChange={async (e) => {
                    const val = e.target.checked;
                    setPrereleases(val);
                    await onSaveConfig({
                      releaseRepo: normalizeGithubRepo(repoInput) || activeRepoSlug,
                      autoCheckUpdates: autoCheck,
                      includePrereleases: val,
                    });
                  }}
                  className="accent-[#0078D4]"
                />
                Include pre-releases
              </label>
            </div>
            {lastChecked && (
              <span className="text-[11px] text-[#8A8A8A] tabular-nums">
                Last checked at {lastChecked}
              </span>
            )}
          </div>
        </form>

        {/* Electron Desktop Live Updater Progress / Install Controls */}
        {desktopBridge && desktopUpdateState && (desktopStatus === 'downloading' || desktopStatus === 'downloaded' || desktopStatus === 'checking' || desktopUpdateState.error) && (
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
                    Checking desktop binary feed on {desktopUpdateState.repo}...
                  </>
                )}
                {desktopUpdateState.error && !['downloading', 'downloaded', 'checking'].includes(desktopStatus) && (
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
            Fetching live releases from github.com/{activeRepoSlug}...
          </div>
        )}

        {/* Repository 404 / Not Published Yet Guidance */}
        {!loading && error && repoFound === false && (
          <div className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#CCA700] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-medium text-white">
                    Waiting for <span className="font-mono">{activeRepoSlug}</span> on GitHub
                  </div>
                  <p className="text-xs text-[#9D9D9D] mt-1 leading-relaxed">
                    GitHub returned 404 for <span className="font-mono text-[#CCCCCC]">{repoUrl}</span> — either the repository
                    hasn&apos;t been pushed publicly yet or is currently private. Once published with a release tag, updates
                    appear here automatically.
                  </p>
                </div>
              </div>
              <a
                href={newReleaseUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                Open GitHub Releases
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="p-3 bg-[#181818] border border-[#2B2B2B] text-xs font-mono text-[#CCCCCC] flex items-center gap-2 overflow-x-auto">
              <Terminal className="w-3.5 h-3.5 text-[#3794FF] shrink-0" />
              <span>git tag v1.0.1 &amp;&amp; git push origin v1.0.1</span>
            </div>
          </div>
        )}

        {/* Other GitHub API Error */}
        {!loading && error && repoFound !== false && (
          <div className="p-3.5 bg-[#5A1D1D]/40 border border-[#F14C4C]/40 flex items-start gap-2.5 text-xs text-[#F48771]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Repo Exists but 0 Releases Yet */}
        {!loading && !error && repoFound === true && visibleReleases.length === 0 && (
          <div className="p-5 bg-[#252526] border border-[#2B2B2B] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#89D185] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-white">
                  Connected to github.com/{activeRepoSlug}
                </div>
                <p className="text-xs text-[#9D9D9D] mt-1">
                  No {prereleases ? '' : 'stable '}GitHub releases have been published yet. Push a{' '}
                  <span className="font-mono text-[#CCCCCC]">v1.0.1</span> tag to trigger the automated release workflow.
                </p>
              </div>
            </div>
            <a
              href={newReleaseUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              Publish First Release
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* Status Banner when Latest Release is Found */}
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
                  Published {new Date(latest.publishedAt).toLocaleDateString()}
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
                  Download &amp; Install In-App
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
              <a
                href={latest.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                Release Notes
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}

        {/* Release History */}
        {visibleReleases.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-medium text-white">Published Releases</h2>
            <div className="divide-y divide-[#2B2B2B] border border-[#2B2B2B] bg-[#252526]">
              {visibleReleases.map((rel) => (
                <article key={rel.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-white">{rel.name}</span>
                      <span className="text-xs font-mono text-[#9CDCFE]">{rel.tagName}</span>
                      {rel.prerelease && (
                        <span className="text-[11px] text-[#CCA700]">Pre-release</span>
                      )}
                    </div>
                    <a
                      href={rel.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[#3794FF] hover:underline inline-flex items-center gap-1 tabular-nums"
                    >
                      {new Date(rel.publishedAt).toLocaleDateString()}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {rel.body && (
                    <pre className="text-xs font-sans text-[#CCCCCC] whitespace-pre-wrap leading-relaxed">
                      {rel.body}
                    </pre>
                  )}
                  {rel.assets.length > 0 && (
                    <div className="pt-2 border-t border-[#2B2B2B] space-y-1">
                      {rel.assets.map((asset) => (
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
                            {formatBytes(asset.size)} · {asset.downloadCount.toLocaleString()} downloads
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

        {/* How In-App Updates Work */}
        <div className="p-5 bg-[#252526] border border-[#2B2B2B] text-xs text-[#9D9D9D] space-y-2">
          <div className="text-sm text-white font-medium">Real GitHub Releases &amp; Desktop Auto-Updater</div>
          <p className="leading-relaxed">
            Every release published on{' '}
            <span className="font-mono text-[#CCCCCC]">github.com/{activeRepoSlug}/releases</span> is fetched live.
            Desktop builds (<span className="font-mono text-[#CCCCCC]">desktop/</span>) include{' '}
            <span className="font-mono text-[#CCCCCC]">electron-updater</span> configured for{' '}
            <span className="font-mono text-[#CCCCCC]">{activeRepoSlug}</span> and the included{' '}
            <span className="font-mono text-[#CCCCCC]">.github/workflows/release.yml</span> workflow automatically builds and
            publishes Windows, macOS, and Linux installers whenever you push a{' '}
            <span className="font-mono text-[#CCCCCC]">v*.*.*</span> tag.
          </p>
        </div>
      </div>
    </div>
  );
};
