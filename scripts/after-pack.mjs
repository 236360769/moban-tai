import { cp } from "node:fs/promises";
import path from "node:path";

export default async function afterPack(context) {
  const resources =
    context.electronPlatformName === "darwin"
      ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, "Contents", "Resources")
      : path.join(context.appOutDir, "resources");
  const from = path.join(context.packager.projectDir, "desktop-app", "node_modules");
  const to = path.join(resources, "app", "node_modules");
  await cp(from, to, { recursive: true, dereference: true });
}
