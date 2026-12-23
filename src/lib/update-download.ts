export type UpdateDownloads = {
  macArm64: string;
  macX64: string;
  windows: string;
};

export type DownloadChoice = {
  url: string;
  label: string;
};

const RELEASE_PREFIX = "https://github.com/236360769/moban-tai/releases/download/";

export function releaseDownloads(version: string): UpdateDownloads {
  const tag = version.startsWith("v") ? version : `v${version}`;
  const base = `${RELEASE_PREFIX}${tag}`;
  return {
    macArm64: `${base}/moban-tai-mac-arm64.dmg`,
    macX64: `${base}/moban-tai-mac-x64.dmg`,
    windows: `${base}/moban-tai-windows-x64.exe`,
  };
}

export function safeDownloadUrl(url: string | undefined, fallback: string): string {
  if (!url) return fallback;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && parsed.href.startsWith(RELEASE_PREFIX)) return parsed.href;
  } catch {
    return fallback;
  }
  return fallback;
}

export function pickDownloads(input: {
  desktop: boolean;
  platform: string;
  arch: string;
  userAgent: string;
  downloads: UpdateDownloads;
  releaseUrl: string;
}): DownloadChoice[] {
  if (input.desktop && input.platform === "darwin" && input.arch === "arm64") {
    return [{ url: input.downloads.macArm64, label: "下载 Mac 更新" }];
  }
  if (input.desktop && input.platform === "darwin") {
    return [{ url: input.downloads.macX64, label: "下载 Mac 更新" }];
  }
  if (input.desktop && input.platform === "win32") {
    return [{ url: input.downloads.windows, label: "下载 Windows 更新" }];
  }
  if (/Windows/i.test(input.userAgent)) {
    return [{ url: input.downloads.windows, label: "下载 Windows 更新" }];
  }
  if (/Mac/i.test(input.userAgent)) {
    return [
      { url: input.downloads.macArm64, label: "下载 Apple 芯片版" },
      { url: input.downloads.macX64, label: "下载 Intel 版" },
    ];
  }
  return [{ url: input.releaseUrl, label: "打开发布页下载" }];
}
