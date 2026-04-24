import assert from "node:assert/strict";
import test from "node:test";
import { uploadPatchFile, uploadPatchText } from "../src/uploader.js";

test("uploadPatchText uploads metadata first then patch to target branch", async () => {
  const calls = [];
  const result = await uploadPatchText({
    config: {
      githubToken: "token",
      owner: "afumu",
      repo: "snake-game-test",
      baseBranch: "main",
      patchDir: ".ai-patches"
    },
    fileName: "demo.diff",
    text: "diff --git a/a b/a\n",
    title: "ai: apply demo",
    now: new Date("2026-04-24T11:18:57Z"),
    githubClient: async (payload) => {
      calls.push(payload);
      return { commit: { sha: "abc123" } };
    }
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].path.endsWith(".json"), true);
  assert.equal(calls[1].path.endsWith(".diff"), true);
  assert.equal(calls[1].branch, "main");
  assert.equal(result.branchUrl, "https://github.com/afumu/snake-game-test/tree/main");
});

test("uploadPatchText resolves missing owner from GitHub token user", async () => {
  const calls = [];
  const result = await uploadPatchText({
    config: {
      githubToken: "token",
      owner: "",
      repo: "snake-game-test",
      baseBranch: "main",
      patchDir: ".ai-patches"
    },
    fileName: "demo.diff",
    text: "diff --git a/a b/a\n",
    githubUserClient: async () => ({ login: "afumu" }),
    githubClient: async (payload) => {
      calls.push(payload);
      return { commit: { sha: "abc123" } };
    }
  });

  assert.equal(calls[0].owner, "afumu");
  assert.equal(calls[1].owner, "afumu");
  assert.equal(result.repositoryUrl, "https://github.com/afumu/snake-game-test");
});

test("uploadPatchFile uploads zip as binary content", async () => {
  const calls = [];
  await uploadPatchFile({
    config: {
      githubToken: "token",
      owner: "afumu",
      repo: "snake-game-test",
      baseBranch: "main",
      patchDir: ".ai-patches"
    },
    file: {
      name: "changed-files.zip",
      async arrayBuffer() {
        return new Uint8Array([0, 1, 2, 255]).buffer;
      },
      async text() {
        throw new Error("zip should not be read as text");
      }
    },
    githubClient: async (payload) => {
      calls.push(payload);
      return { commit: { sha: "abc123" } };
    }
  });

  assert.equal(calls[1].path.endsWith(".zip"), true);
  assert.equal(calls[1].content, "AAEC/w==");
});
