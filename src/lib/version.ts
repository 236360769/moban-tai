import { readFile } from "node:fs/promises";
import path from "node:path";

export type VersionCheck = {
  current: string;
  latest: string;
  newer: boolean;
  releaseUrl: string;
  note: string;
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

function isNewer(latest: string, current: string): boolean {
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

export async function checkVersion(): Promise<VersionCheck> {
  const current = await currentVersion();
  const releaseUrl = "https://github.com/236360769/moban-tai/releases";
  try {
    const response = await fetch("https://api.github.com/repos/236360769/moban-tai/releases/latest", {
      headers: { accept: "application/vnd.github+json", "user-agent": "zhaocai-moban-tai" },
    });
    if (!response.ok) {
      return { current, latest: current, newer: false, releaseUrl, note: "暂时查不到新版本。" };
    }
    const data = (await response.json()) as { tag_name?: string; html_url?: string };
    const latest = (data.tag_name ?? "").replace(/^v/i, "") || current;
    const newer = isNewer(latest, current);
    const ahead = isNewer(current, latest);
    return {
      current,
      latest,
      newer,
      releaseUrl: data.html_url || releaseUrl,
      note: newer
        ? `有新版本 ${latest}。当前安装包没有代码签名，也没有自动更新。请到发布页下载后自行安装。`
        : ahead
          ? `当前版本 ${current} 还没有出现在发布页。安装包没有代码签名，也没有自动更新。`
          : "当前已是已发布的版本。安装包没有代码签名，也没有自动更新。",
    };
  } catch {
    return { current, latest: current, newer: false, releaseUrl, note: "暂时查不到新版本。" };
  }
}
