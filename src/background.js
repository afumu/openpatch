import { getConfig, savePatchDownload } from "./storage.js";
import { uploadOpenPatchFile } from "./uploader.js";
import { buildDefaultCommitTitle, encodeBase64Bytes, isPatchFileName } from "./utils.js";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus?.removeAll?.();
});

chrome.downloads.onChanged.addListener(async (delta) => {
  if (!delta.state || delta.state.current !== "complete") {
    return;
  }

  const items = await chrome.downloads.search({ id: delta.id });
  const item = items[0];
  if (!item?.filename || !isPatchFileName(item.filename)) {
    return;
  }

  await savePatchDownload(item);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function handleMessage(message) {
  if (message?.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    return null;
  }

  if (message?.type === "OPEN_SUBMIT_PAGE") {
    const url = new URL(chrome.runtime.getURL("pages/submit.html"));
    if (message.suggestedName) {
      url.searchParams.set("name", message.suggestedName);
    }
    if (message.title) {
      url.searchParams.set("title", message.title);
    }
    await chrome.tabs.create({ url: url.toString() });
    return null;
  }

  if (message?.type === "UPLOAD_OPENPATCH_CONTENT") {
    let fileName = message.fileName || "";
    if (!isPatchFileName(fileName)) {
      throw new Error("没有读取到可上传的 .zip、.diff 或 .patch 文件。");
    }
    const content = message.content || await fetchUploadContent(message.url);

    const config = await getConfig();
    const result = await uploadOpenPatchFile({
      config,
      fileName,
      content,
      title: message.title || buildDefaultCommitTitle(fileName)
    });

    if (config.autoOpenBranch) {
      await chrome.tabs.create({ url: result.branchUrl });
    }

    return result;
  }

  throw new Error("未知操作。");
}

async function fetchUploadContent(url) {
  if (!url) {
    throw new Error("没有读取到附件内容。");
  }

  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store"
  });
  if (!response.ok) {
    throw new Error(`读取附件失败：HTTP ${response.status}`);
  }

  return encodeBase64Bytes(await response.arrayBuffer());
}
