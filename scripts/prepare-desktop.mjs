import { cp, lstat, mkdir, readdir, realpath, rm, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function copyDir(from, to) {
  if (!(await exists(from))) return;
  await mkdir(path.dirname(to), { recursive: true });
  await cp(from, to, { recursive: true, dereference: true });
}

async function materialize(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const info = await lstat(full);
    if (info.isSymbolicLink()) {
      const target = await realpath(full);
      const targetInfo = await stat(target);
      await rm(full, { recursive: true, force: true });
      if (targetInfo.isDirectory()) await cp(target, full, { recursive: true, dereference: true });
      else await cp(target, full);
      continue;
    }
    if (info.isDirectory()) await materialize(full);
  }
}

if (!(await exists(path.join(standalone, "server.js")))) {
  console.error("prepare-desktop: 请先运行 npm run build");
  process.exit(1);
}

await copyDir(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"));
await copyDir(path.join(root, "public"), path.join(standalone, "public"));
await copyDir(path.join(root, "migrations"), path.join(standalone, "migrations"));
await copyDir(path.join(root, "fonts"), path.join(standalone, "fonts"));
await materialize(standalone);
const desktopApp = path.join(root, "desktop-app");
await rm(desktopApp, { recursive: true, force: true });
await cp(standalone, desktopApp, { recursive: true, dereference: true });
console.log("prepare-desktop: ready");
