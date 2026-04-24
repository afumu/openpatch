export const DEFAULT_CONFIG = {
  githubToken: "",
  owner: "",
  repo: "",
  baseBranch: "main",
  patchDir: ".ai-patches",
  autoOpenBranch: true
};

export function parseRepositoryInput(input) {
  const value = String(input || "").trim();
  if (!value) {
    return { owner: "", repo: "" };
  }

  let path = value
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^git@github\.com:/i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");

  const parts = path.split("/").filter(Boolean);
  if (parts.length === 1) {
    return { owner: "", repo: parts[0] };
  }

  if (parts.length < 2) {
    return { owner: "", repo: "" };
  }

  return {
    owner: parts[0],
    repo: parts[1]
  };
}

export function formatRepositoryInput(config) {
  if (config?.owner && config?.repo) {
    return `${config.owner}/${config.repo}`;
  }

  if (config?.repo) {
    return config.repo;
  }

  if (!config?.owner) {
    return "";
  }

  return config.owner;
}

export function validateConfig(config) {
  const missing = [];
  if (!config?.githubToken) missing.push("GitHub Token");
  if (!config?.repo) missing.push("仓库地址");
  if (!config?.baseBranch) missing.push("目标分支");
  if (!config?.patchDir) missing.push("Patch 目录");

  return {
    ok: missing.length === 0,
    missing
  };
}

export function isPatchFileName(name) {
  return /\.(diff|patch|zip)$/i.test(String(name || ""));
}

export function getUploadFileExtension(name) {
  const match = String(name || "").match(/\.([a-z0-9]+)$/i);
  const extension = match?.[1]?.toLowerCase() || "";
  if (["diff", "patch", "zip"].includes(extension)) {
    return extension;
  }
  return "";
}

export function buildDefaultCommitTitle(fileName) {
  const name = String(fileName || "upload").trim() || "upload";
  if (name.toLowerCase().endsWith(".zip")) {
    return `ai: apply changed files package ${name}`;
  }
  return `ai: apply ${name}`;
}

export function looksLikePatchDownloadText(text) {
  const value = String(text || "").trim().toLowerCase();
  if (!value) return false;
  if (/\.(tar|gz|rar|7z)\b/i.test(value)) return false;

  return /\.(diff|patch|zip)\b/i.test(value)
    || /\b(diff|patch)\s*(文件|file)?\b/i.test(value)
    || /changed-files\.zip|代码包|文件包|压缩包/i.test(value);
}

export function sanitizePatchName(name) {
  const base = String(name || "ai-patch")
    .replace(/\.(diff|patch|zip)$/i, "")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .toLowerCase();

  return base || "ai-patch";
}

export function formatTimestamp(date = new Date()) {
  const pad = (number) => String(number).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join("") + "-" + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join("");
}

export function randomShortId(length = 4) {
  const bytes = new Uint8Array(Math.max(2, Math.ceil(length / 2)));
  globalThis.crypto?.getRandomValues?.(bytes);

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex.replace(/0/g, "").length > 0) {
    return hex.slice(0, length);
  }

  return Math.random().toString(16).slice(2, 2 + length).padEnd(length, "0");
}

export function normalizePatchDirectory(dir) {
  const value = String(dir || ".ai-patches").trim().replace(/^\/+|\/+$/g, "");
  return value || ".ai-patches";
}

export function buildPatchUploadPath({ patchDir, originalName, extension = "diff", now = new Date(), randomId }) {
  const safeName = sanitizePatchName(originalName);
  const safeExt = String(extension || "diff").replace(/^\./, "").toLowerCase();
  const id = randomId || randomShortId(4);
  return `${normalizePatchDirectory(patchDir)}/${safeName}-${formatTimestamp(now)}-${id}.${safeExt}`;
}

export function buildPatchMetadataPath(patchPath) {
  return String(patchPath).replace(/\.(diff|patch|zip)$/i, ".json");
}

export function buildPatchMetadata({ title, originalName, patchPath, createdAt = new Date() }) {
  return {
    title: String(title || "").trim(),
    originalName: String(originalName || ""),
    patchPath,
    createdAt: createdAt.toISOString(),
    tool: "openpatch"
  };
}

export function encodeBase64Utf8(text) {
  const value = String(text ?? "");
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function encodeBase64Bytes(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function buildRepositoryUrl({ owner, repo }) {
  return `https://github.com/${owner}/${repo}`;
}

export function buildBranchUrl({ owner, repo, branch }) {
  return `${buildRepositoryUrl({ owner, repo })}/tree/${encodeURIComponent(branch)}`;
}
