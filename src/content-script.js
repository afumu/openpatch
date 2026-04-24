(function () {
  const BUTTON_CLASS = "openpatch-inline-button";
  const TOOLBAR_ID = "openpatch-floating-toolbar";
  const TOAST_ID = "openpatch-toast";
  const CAPTURE_EVENT = "openpatch:capture-next-download";
  const CAPTURE_RESPONSE_SOURCE = "openpatch-page-bridge";
  const ZIP_PACKAGE_PROMPT = `请为本次代码修改生成一个可下载的 changed-files.zip 文件，并严格遵守以下规则：

1. 请创建并提供一个 changed-files.zip 作为下载附件，不要把文件内容直接粘贴在聊天正文里。
2. 正文只需要简短说明“已生成 changed-files.zip，请下载”，并提供文件下载入口。
3. zip 内只放本次新增或修改后的完整文件，文件内容必须是修改后的最终版本。
4. zip 内路径必须是相对于仓库根目录的真实路径，例如：
   index.html
   style.css
   src/app.js
5. 不要在 zip 里额外包一层项目目录，例如不要使用 snake-game-test/index.html。
6. 不要包含绝对路径、../、.git/、.ai-patches/ 或 .github/workflows/。
7. 如果需要删除文件，在 zip 根目录放一个 .openpatch-delete.txt，每行写一个要删除的仓库相对路径。
8. 不要生成 diff、patch、代码片段、Markdown 代码块或拆分包，只生成一个 changed-files.zip。
9. 必须基于用户当前提供的最新项目文件内容生成 changed-files.zip，不要基于历史对话里的旧版本代码生成。
10. 如果用户已经连续做过多轮修改，必须基于上一轮修改后的完整文件继续生成新的 changed-files.zip。
11. 如果你没有看到某个文件的当前完整内容，请先要求用户提供该文件，或者明确说明无法可靠生成 changed-files.zip。`;

  const GIT_DIFF_PROMPT = `请为本次代码修改生成一个可下载的 openpatch.diff 文件，并严格遵守以下规则：

1. 你必须先在项目容器里完成实际代码修改，不能手写 diff，不能在聊天正文里直接编造 diff 内容。
2. 修改完成后，必须使用 Git 命令生成标准 diff 文件：

   git status --short
   git add -A
   git diff --cached --binary --full-index --find-renames > openpatch.diff
   git reset
   git apply --check openpatch.diff

3. 如果 git apply --check openpatch.diff 失败，请先修正问题，再重新生成 openpatch.diff。
4. 请把 openpatch.diff 作为下载附件提供，不要把 diff 内容粘贴在聊天正文里。
5. 正文只需要简短说明“已生成 openpatch.diff，请下载”，并提供文件下载入口。
6. diff 必须基于用户当前提供的最新项目文件内容生成，不要基于历史对话里的旧版本代码生成。
7. 如果用户已经连续做过多轮修改，必须基于上一轮修改后的完整代码继续生成新的 openpatch.diff。
8. 如果当前环境不是 Git 仓库，或缺少生成 diff 所需的完整文件，请明确说明原因，并要求用户提供仓库文件或改用 changed-files.zip 方案。
9. 不要生成 zip、代码片段、Markdown 代码块或拆分包，只生成一个 openpatch.diff。`;

  function looksLikePatchDownloadText(text) {
    const value = String(text || "").trim().toLowerCase();
    if (!value) return false;
    if (/\.(tar|gz|rar|7z)\b/i.test(value)) return false;
    return /\.(diff|patch|zip)\b/i.test(value)
      || /\b(diff|patch)\s*(文件|file)?\b/i.test(value)
      || /changed-files\.zip|代码包|文件包|压缩包/i.test(value);
  }

  function inferPatchName(text) {
    const fileMatch = String(text || "").match(/([\w.-]+\.(?:diff|patch|zip))/i);
    if (fileMatch) return fileMatch[1];

    const cleaned = String(text || "")
      .replace(/上传|下载|整体|补丁|文件|文件包|代码包|轻量|样式|优化|diff|patch|zip/gi, " ")
      .trim()
      .replace(/\s+/g, "-");

    return `${cleaned || "changed-files"}.zip`;
  }

  function createInlineButton(sourceButton) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.textContent = "Upload to GitHub";
    button.title = "Read this attachment and upload it to GitHub";

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const label = sourceButton.textContent || "";
      const suggestedName = inferPatchName(label);
      const title = suggestedName.toLowerCase().endsWith(".zip")
        ? `ai: apply changed files package ${suggestedName}`
        : `ai: apply ${suggestedName}`;

      button.disabled = true;
      button.textContent = "Uploading...";
      showToast("正在读取附件...");

      try {
        const captured = await captureDownloadFromSource({
          sourceButton,
          suggestedName
        });
        showToast("Uploading to GitHub...");

        const response = await chrome.runtime.sendMessage({
          type: "UPLOAD_OPENPATCH_CONTENT",
          fileName: captured.fileName || suggestedName,
          content: captured.content,
          url: captured.url,
          title
        });

        if (!response?.ok) {
          throw new Error(response?.error || "上传失败。");
        }

        showToast("Upload complete. The workflow will apply it.");
      } catch (error) {
        showToast(error?.message || "上传失败。");
      } finally {
        button.disabled = false;
        button.textContent = "Upload to GitHub";
      }
    });

    return button;
  }

  function captureDownloadFromSource({ sourceButton, suggestedName }) {
    return new Promise((resolve, reject) => {
      const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("没有直接读取到附件内容，请确认这个按钮是 .zip、.diff 或 .patch 下载入口。"));
      }, 10000);

      function cleanup() {
        window.clearTimeout(timer);
        window.removeEventListener("message", onMessage);
      }

      function onMessage(event) {
        if (event.source !== window) return;

        const data = event.data || {};
        if (data.source !== CAPTURE_RESPONSE_SOURCE || data.id !== id) return;

        cleanup();
        if (!data.ok) {
          reject(new Error(data.error || "读取附件失败。"));
          return;
        }

        resolve({
          fileName: data.fileName,
          content: data.content,
          url: data.url
        });
      }

      window.addEventListener("message", onMessage);
      window.dispatchEvent(new CustomEvent(CAPTURE_EVENT, {
        detail: {
          id,
          suggestedName
        }
      }));

      window.setTimeout(() => {
        sourceButton.click();
      }, 0);
    });
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.documentElement.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }

  function showToast(message) {
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement("div");
      toast.id = TOAST_ID;
      document.documentElement.append(toast);
    }

    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 1800);
  }

  function isInsideNavigation(candidate) {
    return Boolean(candidate.closest([
      "nav",
      "aside",
      "[role='navigation']",
      "[aria-label*='历史']",
      "[aria-label*='History']",
      "[data-testid*='sidebar']"
    ].join(",")));
  }

  function isInsideAssistantContent(candidate) {
    return Boolean(candidate.closest([
      "[data-message-author-role='assistant']",
      ".markdown-new-styling",
      ".markdown.prose",
      ".markdown",
      ".prose",
      "article"
    ].join(",")));
  }

  function attachButtons() {
    const candidates = document.querySelectorAll("button, a");

    for (const candidate of candidates) {
      if (candidate.classList?.contains(BUTTON_CLASS)) continue;
      if (isInsideNavigation(candidate)) continue;
      if (!isInsideAssistantContent(candidate)) continue;
      if (candidate.nextElementSibling?.classList?.contains(BUTTON_CLASS)) continue;

      const text = candidate.textContent || candidate.getAttribute("aria-label") || "";
      if (!looksLikePatchDownloadText(text)) continue;

      const uploadButton = createInlineButton(candidate);
      candidate.insertAdjacentElement("afterend", uploadButton);
    }
  }

  function installToolbar() {
    if (document.getElementById(TOOLBAR_ID)) return;

    const toolbar = document.createElement("div");
    toolbar.id = TOOLBAR_ID;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "openpatch-toolbar-toggle";
    toggle.textContent = "OpenPatch";
    toggle.title = "展开或收起 OpenPatch 工具";
    toggle.setAttribute("aria-expanded", "false");

    const actions = document.createElement("div");
    actions.className = "openpatch-toolbar-actions";

    const openSubmit = document.createElement("button");
    openSubmit.type = "button";
    openSubmit.textContent = "Upload";
    openSubmit.title = "Open the manual upload page";
    openSubmit.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_SUBMIT_PAGE" });
    });

    const settings = document.createElement("button");
    settings.type = "button";
    settings.textContent = "设置";
    settings.title = "配置 GitHub Token 和仓库";
    settings.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
    });

    const copyZipPrompt = document.createElement("button");
    copyZipPrompt.type = "button";
    copyZipPrompt.textContent = "复制 ZIP 提示词";
    copyZipPrompt.title = "复制 changed-files.zip 生成提示词";
    copyZipPrompt.addEventListener("click", async () => {
      try {
        await copyText(ZIP_PACKAGE_PROMPT);
        showToast("ZIP 提示词已复制");
      } catch (error) {
        showToast("复制失败，请手动重试");
      }
    });

    const copyDiffPrompt = document.createElement("button");
    copyDiffPrompt.type = "button";
    copyDiffPrompt.textContent = "复制 Diff 提示词";
    copyDiffPrompt.title = "复制 Git 生成 diff 的提示词";
    copyDiffPrompt.addEventListener("click", async () => {
      try {
        await copyText(GIT_DIFF_PROMPT);
        showToast("Diff 提示词已复制");
      } catch (error) {
        showToast("复制失败，请手动重试");
      }
    });

    toggle.addEventListener("click", () => {
      const isOpen = toolbar.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(isOpen));
    });

    actions.append(openSubmit, copyZipPrompt, copyDiffPrompt, settings);
    toolbar.append(toggle, actions);
    document.documentElement.append(toolbar);
  }

  attachButtons();
  installToolbar();
  const retryTimer = window.setInterval(attachButtons, 1000);
  window.setTimeout(() => window.clearInterval(retryTimer), 15000);

  const observer = new MutationObserver(() => {
    attachButtons();
    installToolbar();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
})();
