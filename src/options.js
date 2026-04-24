import { clearToken, getConfig, saveConfig } from "./storage.js";
import { formatRepositoryInput } from "./utils.js";

const form = document.querySelector("#options-form");
const tokenInput = document.querySelector("#github-token");
const repositoryInput = document.querySelector("#repository");
const branchInput = document.querySelector("#base-branch");
const patchDirInput = document.querySelector("#patch-dir");
const autoOpenInput = document.querySelector("#auto-open-branch");
const clearTokenButton = document.querySelector("#clear-token");
const statusEl = document.querySelector("#status");
const tokenStateEl = document.querySelector("#token-state");

init();

async function init() {
  const config = await getConfig();
  tokenInput.value = config.githubToken || "";
  repositoryInput.value = formatRepositoryInput(config);
  branchInput.value = config.baseBranch;
  patchDirInput.value = config.patchDir;
  autoOpenInput.checked = config.autoOpenBranch;
  tokenStateEl.textContent = config.githubToken ? "已配置" : "未配置";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveConfig({
    githubToken: tokenInput.value,
    repository: repositoryInput.value,
    baseBranch: branchInput.value,
    patchDir: patchDirInput.value,
    autoOpenBranch: autoOpenInput.checked
  });
  statusEl.textContent = "设置已保存。";
  tokenStateEl.textContent = tokenInput.value ? "已配置" : "未配置";
});

clearTokenButton.addEventListener("click", async () => {
  await clearToken();
  tokenInput.value = "";
  tokenStateEl.textContent = "未配置";
  statusEl.textContent = "Token 已清除。";
});

