import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

function appRoot(): string {
  return process.env.MOBAN_APP_ROOT?.trim() || process.cwd();
}

function localDataDir(): string {
  const configured = process.env.MOBAN_DATA_DIR?.trim();
  if (configured) return configured;
  return path.join(appRoot(), ".pglite");
}

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbReady?: Promise<void>;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ready();
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  return (await (await localDb()).query<T>(text, params)).rows;
}

async function ready(): Promise<void> {
  cache.dbReady ??= init().catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
}

async function init(): Promise<void> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    await cache.dbPool.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await cache.dbPool.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const migrationDir = path.join(appRoot(), "migrations");
    const files = (await readdir(migrationDir).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(path.join(migrationDir, file), "utf8");
      const client = await cache.dbPool.connect();
      try {
        await client.query("begin");
        await client.query(migration);
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    }
    return;
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  await localDb();
}

async function localDb(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const dataDir = localDataDir();
  await mkdir(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const migrationDir = path.join(appRoot(), "migrations");
    const files = (await readdir(migrationDir).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(path.join(migrationDir, file), "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
