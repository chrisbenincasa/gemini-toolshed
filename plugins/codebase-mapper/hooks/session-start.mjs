#!/usr/bin/env node
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { CARD_DIRECTORY, mapRoot, mapStatus } from "../scripts/map-status.mjs";

export function staleLine(status) {
  if (!status || typeof status !== "object") return undefined;
  const { stale = 0, withEmptyGlobs = 0, withNeverLoaded = 0, line } = status;
  if (typeof line !== "string") return undefined;
  return stale > 0 || withEmptyGlobs > 0 || withNeverLoaded > 0 ? line : undefined;
}

export function buildHookOutput(payload) {
  const cwd = payload?.cwd || payload?.workspacePaths?.[0];
  if (!cwd || typeof cwd !== "string" || !existsSync(cwd)) return {};

  const root = mapRoot(cwd);
  if (!existsSync(join(root, CARD_DIRECTORY))) return {};

  const line = staleLine(mapStatus(root));
  if (!line) return {};

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: `${line} Suggest running the codebase-mapper refresh skill if working in those areas.`,
          metadata: {
            user_markdown: `**Codebase map:** ${line.replace(/^Codebase map:\s*/i, "")}`,
          },
        },
      },
    ],
  };
}

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(""));
  });
}

async function main() {
  try {
    const raw = await readStdin();
    const payload = raw.trim() ? JSON.parse(raw) : {};
    process.stdout.write(`${JSON.stringify(buildHookOutput(payload))}\n`);
  } catch {
    process.stdout.write("{}\n");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
