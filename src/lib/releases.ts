export interface ReleaseAsset {
  name: string;
  size: number;
  downloadCount: number;
  downloadUrl: string;
}

export interface GithubRelease {
  id: number;
  tagName: string;
  name: string;
  body: string;
  prerelease: boolean;
  publishedAt: string;
  htmlUrl: string;
  assets: ReleaseAsset[];
}

export interface DesktopUpdateState {
  supported: boolean;
  isPackaged: boolean;
  status: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
  currentVersion: string;
  availableVersion: string | null;
  releaseNotes: string | null;
  percent: number;
  bytesPerSecond: number;
  transferred: number;
  total: number;
  error: string | null;
  repo: string;
}

export interface HeliumDesktopBridge {
  isElectron: boolean;
  platform: string;
  getAppVersion: () => Promise<string>;
  getUpdateState: () => Promise<DesktopUpdateState>;
  setUpdateRepo: (repo: string) => Promise<DesktopUpdateState>;
  setUpdatePrefs?: (prefs: {
    autoCheckUpdates?: boolean;
    autoDownloadUpdates?: boolean;
    includePrereleases?: boolean;
  }) => Promise<DesktopUpdateState>;
  checkForUpdates: () => Promise<DesktopUpdateState>;
  downloadUpdate: () => Promise<DesktopUpdateState>;
  quitAndInstall: () => Promise<void>;
  openExternal?: (url: string) => Promise<boolean>;
  onUpdateState: (callback: (state: DesktopUpdateState) => void) => () => void;
  onDeepLink?: (callback: (url: string) => void) => () => void;
}

export function getHeliumDesktop(): HeliumDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { heliumDesktop?: HeliumDesktopBridge };
  return w.heliumDesktop?.isElectron ? w.heliumDesktop : null;
}

export function compareSemver(a: string, b: string): number {
  const parse = (raw: string) => {
    const cleaned = raw.trim().replace(/^v/i, '');
    const [core, pre = ''] = cleaned.split('-', 2);
    const nums = core.split('.').map((n) => parseInt(n, 10) || 0);
    return { nums: [nums[0] || 0, nums[1] || 0, nums[2] || 0], pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] - pb.nums[i];
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

export function normalizeGithubRepo(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^(www\.)?github\.com\//i, '')
    .replace(/\/(releases|tags|tree|blob|issues|pulls)(\/.*)?$/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length === 2) return `${parts[0]}/${parts[1]}`;
  return raw.trim();
}

export function detectClientOs(): { id: 'win' | 'mac' | 'linux'; label: string } {
  if (typeof navigator === 'undefined') return { id: 'linux', label: 'Linux' };
  const ua = `${navigator.userAgent} ${(navigator as unknown as { platform?: string }).platform || ''}`.toLowerCase();
  if (ua.includes('win')) return { id: 'win', label: 'Windows' };
  if (ua.includes('mac')) return { id: 'mac', label: 'macOS' };
  return { id: 'linux', label: 'Linux' };
}

export function pickRecommendedAsset(assets: ReleaseAsset[]): ReleaseAsset | null {
  if (!assets.length) return null;
  const os = detectClientOs().id;
  const matchers: Record<'win' | 'mac' | 'linux', RegExp[]> = {
    win: [/\.exe$/i, /\.msi$/i, /win.*\.zip$/i],
    mac: [/\.dmg$/i, /mac.*\.zip$/i, /\.pkg$/i],
    linux: [/\.appimage$/i, /\.deb$/i, /\.rpm$/i, /linux.*\.tar\.gz$/i],
  };
  for (const re of matchers[os]) {
    const found = assets.find((a) => re.test(a.name) && !/blockmap/i.test(a.name));
    if (found) return found;
  }
  return assets.find((a) => !/\.blockmap$|\.yml$/i.test(a.name)) || null;
}
