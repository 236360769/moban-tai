import { readFile } from "node:fs/promises";
import path from "node:path";
import { releaseDownloads, safeDownloadUrl, type UpdateDownloads } from "@/lib/update-download";

export type VersionCheck = {
  current: string;
  latest: string;
  newer: boolean;
  releaseUrl: string;
  note: string;
  desktop: boolean;
  platform: string;
  arch: string;
  downloads: UpdateDownloads;
};

function appRoot(): string {
  return process.env.MOBAN_APP_ROOT?.trim() || process.cwd();
}

async function currentVersion(): Promise<string> {
  try {
    const raw = await readFile(path.join(appRoot(), "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version?.trim() || "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function parts(version: string): number[] {
  return version
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0));
}

export function isNewer(latest: string, current: string): boolean {
  const left = parts(latest);
  const right = parts(current);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

function assetUrl(assets: { name?: string; browser_download_url?: string }[] | undefined, name: string, fallback: string): string {
  const found = assets?.find((asset) => asset.name === name)?.browser_download_url;
  return safeDownloadUrl(found, fallback);
}

export async function checkVersion(): Promise<VersionCheck> {
  const current = await currentVersion();
  const releaseUrl = "https://github.com/236360769/moban-tai/releases";
  const desktop = process.env.MOBAN_DESKTOP === "1";
  const fallback = releaseDownloads(current);
  const base = {
    current,
    latest: current,
    newer: false,
    releaseUrl,
    desktop,
    platform: process.platform,
    arch: process.arch,
    downloads: fallback,
  };
  try {
    const response = await fetch("https://api.github.com/repos/236360769/moban-tai/releases/latest", {
      headers: { accept: "application/vnd.github+json", "user-agent": "zhaocai-moban-tai" },
      cache: "no-store",
    });
    if (!response.ok) {
      return { ...base, note: "暂时查不到新版本。" };
    }
    const data = (await response.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const latest = (data.tag_name ?? "").replace(/^v/i, "") || current;
    const newer = isNewer(latest, current);
    const ahead = isNewer(current, latest);
    const planned = releaseDownloads(latest);
    return {
      ...base,
      latest,
      newer,
      releaseUrl: data.html_url || releaseUrl,
      downloads: {
        macArm64: assetUrl(data.assets, "moban-tai-mac-arm64.dmg", planned.macArm64),
        macX64: assetUrl(data.assets, "moban-tai-mac-x64.dmg", planned.macX64),
        windows: assetUrl(data.assets, "moban-tai-windows-x64.exe", planned.windows),
      },
      note: newer
        ? `发现新版本 ${latest}。当前是 ${current}。安装包没有代码签名，下载后需要自行安装。`
        : ahead
          ? `当前版本 ${current} 还没有出现在发布页。`
          : "当前已是已发布的版本。",
    };
  } catch {
    return { ...base, note: "暂时查不到新版本。" };
  }
}
