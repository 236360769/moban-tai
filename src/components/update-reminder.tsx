"use client";

import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { pickDownloads, type UpdateDownloads } from "@/lib/update-download";
import { cn } from "cn";

type VersionPayload = {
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

const CHECK_EVERY_MS = 30 * 60 * 1000;

async function readVersion(): Promise<VersionPayload | null> {
  const response = await fetch("/api/version", { cache: "no-store" });
  if (!response.ok) return null;
  return (await response.json()) as VersionPayload;
}

export function UpdateReminder() {
  const [update, setUpdate] = useState<VersionPayload | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [hiddenLatest, setHiddenLatest] = useState("");

  useEffect(() => {
    let cancelled = false;
    let announced = "";

    async function check(announce: boolean) {
      try {
        const result = await readVersion();
        if (cancelled || !result?.newer) {
          if (!cancelled && result && !result.newer) setUpdate(null);
          return;
        }
        setUpdate(result);
        if (announce && announced !== result.latest) {
          announced = result.latest;
          setDialogOpen(true);
        }
      } catch {
        // A failed check should not interrupt template work.
      }
    }

    void check(true);
    const timer = window.setInterval(() => void check(true), CHECK_EVERY_MS);
    const onFocus = () => void check(false);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  if (!update?.newer || hiddenLatest === update.latest) return null;

  const choices = pickDownloads({
    desktop: update.desktop,
    platform: update.platform,
    arch: update.arch,
    userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
    downloads: update.downloads,
    releaseUrl: update.releaseUrl,
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b bg-amber-50 px-4 py-2 text-sm text-amber-950 md:px-6">
        <p className="mr-auto">
          发现新版本 {update.latest}，当前是 {update.current}。请下载后安装。Mac 若提示已损坏，不要移到废纸篓。
        </p>
        {choices.map((choice) => (
          <a
            key={choice.url}
            className={cn(buttonVariants({ size: "sm" }))}
            href={choice.url}
            target="_blank"
            rel="noreferrer"
          >
            {choice.label}
          </a>
        ))}
        <a className="underline" href={update.releaseUrl} target="_blank" rel="noreferrer">
          发布说明
        </a>
        <Button size="sm" variant="outline" onClick={() => setHiddenLatest(update.latest)}>
          稍后提醒
        </Button>
      </div>
      <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>发现新版本 {update.latest}</AlertDialogTitle>
            <AlertDialogDescription>
              当前版本是 {update.current}。下载对应安装包后替换安装即可，本机模板会保留。安装包没有代码签名。Mac 如果提示已损坏，不要移到废纸篓。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDialogOpen(false)}>稍后提醒</AlertDialogCancel>
            {choices.map((choice) => (
              <AlertDialogAction
                key={choice.url}
                onClick={() => {
                  window.open(choice.url, "_blank", "noopener,noreferrer");
                  setDialogOpen(false);
                }}
              >
                {choice.label}
              </AlertDialogAction>
            ))}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
