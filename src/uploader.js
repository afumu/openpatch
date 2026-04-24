import { createRepositoryFile, getAuthenticatedUser } from "./github.js";
import {
  buildBranchUrl,
  buildPatchMetadata,
  buildPatchMetadataPath,
  buildPatchUploadPath,
  buildRepositoryUrl,
  encodeBase64Bytes,
  encodeBase64Utf8,
  getUploadFileExtension,
  isPatchFileName,
  validateConfig
} from "./utils.js";

export async function uploadOpenPatchFile({
  config,
  fileName,
  content,
  title = "",
  githubClient = createRepositoryFile,
  githubUserClient = getAuthenticatedUser,
  now = new Date()
}) {
  const validation = validateConfig(config);
  if (!validation.ok) {
    throw new Error(`请先配置：${validation.missing.join("、")}`);
  }

  const uploadConfig = { ...config };
  if (!uploadConfig.owner) {
    const user = await githubUserClient(uploadConfig.githubToken);
    uploadConfig.owner = user.login;
  }

  if (!isPatchFileName(fileName)) {
    throw new Error("请选择 .zip、.diff 或 .patch 文件。");
  }

  const extension = getUploadFileExtension(fileName);
  const patchPath = buildPatchUploadPath({
    patchDir: uploadConfig.patchDir,
    originalName: fileName,
    extension,
    now
  });
  const metaPath = buildPatchMetadataPath(patchPath);
  const commitTitle = title?.trim() || `ai: apply ${fileName}`;

  const shared = {
    token: uploadConfig.githubToken,
    owner: uploadConfig.owner,
    repo: uploadConfig.repo,
    branch: uploadConfig.baseBranch
  };

  await githubClient({
    ...shared,
    path: metaPath,
    message: `chore(openpatch): upload metadata for ${fileName}`,
    content: encodeBase64Utf8(JSON.stringify(buildPatchMetadata({
      title: commitTitle,
      originalName: fileName,
      patchPath,
      createdAt: now
    }), null, 2))
  });

  const result = await githubClient({
    ...shared,
    path: patchPath,
    message: `chore(openpatch): upload ${fileName}`,
    content
  });

  return {
    owner: uploadConfig.owner,
    repo: uploadConfig.repo,
    branch: uploadConfig.baseBranch,
    path: patchPath,
    commitSha: result?.commit?.sha || "",
    repositoryUrl: buildRepositoryUrl(uploadConfig),
    branchUrl: buildBranchUrl({
      owner: uploadConfig.owner,
      repo: uploadConfig.repo,
      branch: uploadConfig.baseBranch
    })
  };
}

export async function uploadPatchText(options) {
  return uploadOpenPatchFile({
    ...options,
    content: encodeBase64Utf8(options.text)
  });
}

export async function uploadPatchFile({ file, ...options }) {
  const isZip = file.name.toLowerCase().endsWith(".zip");
  const content = isZip
    ? encodeBase64Bytes(await file.arrayBuffer())
    : encodeBase64Utf8(await file.text());

  return uploadOpenPatchFile({
    ...options,
    fileName: file.name,
    content
  });
}
