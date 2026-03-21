#!/usr/bin/env node

import { logger } from "./logger.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { runSmoke } from "./smoke-api.mjs";

const WATCH_DIRS = [
  "backend/src",
  "backend/migrations",
  "backend/seeds",
  "frontend/src",
];

const FILE_EXTENSIONS = new Set([".js", ".mjs", ".ts", ".tsx", ".sql", ".json"]);
const POLL_MS = Number(process.env.SMOKE_WATCH_INTERVAL_MS || 2000);
const STARTUP_RETRY_MS = Number(process.env.SMOKE_STARTUP_RETRY_MS || 5000);

function normalizeRel(relPath) {
  return relPath.split(path.sep).join("/");
}

async function collectState(rootDir, relDir, acc) {
  const fullDir = path.join(rootDir, relDir);
  let entries = [];
  try {
    entries = await fs.readdir(fullDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name.startsWith(".next")) continue;
    const relPath = path.join(relDir, entry.name);
    const fullPath = path.join(rootDir, relPath);

    if (entry.isDirectory()) {
      await collectState(rootDir, relPath, acc);
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (!FILE_EXTENSIONS.has(ext)) continue;

    const stat = await fs.stat(fullPath);
    acc.set(normalizeRel(relPath), stat.mtimeMs);
  }
}

async function snapshot(rootDir) {
  const state = new Map();
  for (const dir of WATCH_DIRS) {
    await collectState(rootDir, dir, state);
  }
  return state;
}

function hasChanged(prev, next) {
  if (prev.size !== next.size) return true;
  for (const [file, mtime] of next.entries()) {
    if (prev.get(file) !== mtime) return true;
  }
  return false;
}

async function runWithRetry(tag) {
  try {
    await runSmoke();
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ tag, err: msg }, "smoke watcher retry failed");
    return false;
  }
}

async function waitForStartup() {
  // Keep trying until services are ready after compose restart.
  while (true) {
    const ok = await runWithRetry("startup");
    if (ok) return;
    await new Promise((r) => setTimeout(r, STARTUP_RETRY_MS));
  }
}

async function main() {
  const rootDir = process.cwd();
  logger.info({ watched: WATCH_DIRS }, "smoke watcher started");

  await waitForStartup();
  let prev = await snapshot(rootDir);

  while (true) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const next = await snapshot(rootDir);
    if (!hasChanged(prev, next)) continue;

    logger.info("change detected, running smoke test");
    await runWithRetry("change");
    prev = next;
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  logger.error({ err: msg }, "smoke watcher crashed");
  process.exit(1);
});
