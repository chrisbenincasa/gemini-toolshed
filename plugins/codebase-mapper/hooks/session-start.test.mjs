import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { staleLine } from "./session-start.mjs";

const hookPath = join(dirname(fileURLToPath(import.meta.url)), "session-start.mjs");
const gitEnvironment = {
  ...process.env,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

function runHook(payload) {
  const out = execFileSync("node", [hookPath], {
    input: JSON.stringify(payload),
    encoding: "utf8",
  });
  return JSON.parse(out);
}

describe("staleLine", () => {
  test("returns line when stale > 0 or findings exist", () => {
    assert.equal(staleLine({ stale: 2, line: "Codebase map: 2 of 7 areas out of date." }), "Codebase map: 2 of 7 areas out of date.");
    assert.equal(staleLine({ stale: 0, withEmptyGlobs: 1, line: "Codebase map: 0 of 3 areas out of date, 1 point at files that are gone." }), "Codebase map: 0 of 3 areas out of date, 1 point at files that are gone.");
  });

  test("returns undefined when fresh or malformed", () => {
    assert.equal(staleLine({ stale: 0, withEmptyGlobs: 0, withNeverLoaded: 0, line: "Codebase map: all 3 areas up to date." }), undefined);
    assert.equal(staleLine(null), undefined);
    assert.equal(staleLine({}), undefined);
  });
});

describe("session-start hook CLI", () => {
  let root;

  function git(...args) {
    return execFileSync("git", args, { cwd: root, env: gitEnvironment, encoding: "utf8" }).trim();
  }

  function writeIn(relativePath, text) {
    mkdirSync(dirname(join(root, relativePath)), { recursive: true });
    writeFileSync(join(root, relativePath), text);
  }

  before(() => {
    root = mkdtempSync(join(tmpdir(), "cm-hook-"));
    git("init", "-q");
    writeIn("src/app.ts", "v1\n");
    git("add", "-A");
    git("commit", "-m", "init");
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  test("returns empty object when no .agents/map exists", () => {
    assert.deepEqual(runHook({ cwd: root }), {});
  });

  test("returns empty object when map is fresh", () => {
    const sha = git("rev-parse", "HEAD");
    writeIn(".agents/map/app.md", `---\npaths:\n  - "src/**"\nverified-at: ${sha}\n---\n# App\n`);
    git("add", "-A");
    git("commit", "-m", "add map");
    assert.deepEqual(runHook({ cwd: root }), {});
  });

  test("injects systemMessage with user_markdown when a card goes stale", () => {
    writeIn("src/app.ts", "v2\n");
    git("add", "-A");
    git("commit", "-m", "update app");
    const result = runHook({ workspacePaths: [root] });
    assert.equal(result.injectSteps.length, 1);
    const msg = result.injectSteps[0].systemMessage;
    assert.match(msg.systemMessage, /1 of 1 areas out of date/);
    assert.match(msg.metadata.user_markdown, /^\*\*Codebase map:\*\*/);
  });
});
