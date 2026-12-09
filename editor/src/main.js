import wasmUrl from "scad-gltf-core/openscad.wasm?url";
import { convertScadToGltf, convertScadTo3MF } from "scad-gltf-core/convert";
import * as THREE from "three/webgpu";
import { WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import {
  PROMPT_UI_HTML,
  setupPromptToggles,
  buildPromptFromUI,
  buildPromptMessagesFromUI,
  buildRefinementPromptFromUI,
} from "./prompt-ui.js";
import {
  fetchOpenAiModels,
  unwrapMarkdownCodeResponse,
  generateWithOpenAi,
  stripImagesFromOlderTurns,
  parseAgenticFeedbackResponse,
  buildAgenticInspectionPrompt,
} from "./ai-client.js";
import {
  extractFilesFromMarkdown,
  extractModelNameFromScad,
  getMarkdownLangFromPath,
} from "scad-gltf-core/utils";
import {
  extractRootFolderFromMarkdownFiles,
  isMarkdownContent,
  parseMdFileBlocks,
  findMdBlockAtCursor,
  isScadFilePath,
  analyzeMdLines,
  getSafeFenceForContent,
  normalizeRepoPath,
  analyzeMarkdownPatch,
  analyzeScadPatch,
  applyMarkdownPatchPlan,
} from "./md-utils.js";
import { openMdPatchModal } from "./md-patch-modal.js";
import {
  updateCameraAspect,
  computeModelBounds,
  downloadBlob,
  encodeCode,
  decodeCode,
  fetchDependencies,
  getFileParam,
  fetchModelFromUrl,
  fitCameraToBox,
  setupMeshShadowsAndWireframe,
  applyDynamicBoundsToLights,
  extractCamerasAndLights,
  buildEmbeddedHtmlDocument,
  isPostMessageHash,
  hasPostMessageParam,
  hasEmbedParam,
} from "./shared.js";
import {
  createViewerContext,
  createAnimationController,
  bindViewerControls,
  disposeThreeObject,
  parseGlbBuffer,
  populateCameraSelect,
} from "./viewer-core.js";
import { createSceneInspector } from "./scene-inspector.js";
import { startAnimationVideoRecording } from "./video-recorder.js";
import {
  parseGodotMarkdownProject,
  compileGodotProjectToPck,
  exportGodotProjectWebZip,
} from "./godot-project.js";
import { parseMarkdownProject, exportProjectZip } from "./project-zip.js";
import {
  loadActiveWorkspaceSync,
  saveActiveWorkspaceSync,
  loadAutoVersionPref,
  saveAutoVersionPref,
  getLocalModels,
  getLocalModel,
  saveLocalModel,
  deleteLocalModel,
  getModelVersions,
  createVersionSnapshot,
  deleteVersionSnapshot,
  migrateModelVersions,
  upsertOpenedLocalModel,
  formatVersionTimestamp,
  DRAFT_MODEL_ID,
} from "./local-store.js";
import { openVersionCompareModal } from "./version-compare.js";

// --- UI Elements ---
const tabEditorBtn = document.getElementById("tab-editor");
const tabPromptBtn = document.getElementById("tab-prompt");
const editorTabContent = document.getElementById("editor-tab-content");
const promptPanel = document.getElementById("prompt-panel");

const promptDescEl = document.getElementById("prompt-desc");
const copyPromptBtn = document.getElementById("copy-prompt-btn");
const copyRefinementBtn = document.getElementById("copy-refinement-btn");
const aiStatusBadgeEl = document.getElementById("ai-status-badge");
const aiSettingsToggleBtn = document.getElementById("ai-settings-toggle-btn");
const aiSettingsPanelEl = document.getElementById("ai-settings-panel");
const aiBaseUrlEl = document.getElementById("ai-base-url");
const aiApiKeyEl = document.getElementById("ai-api-key");
const aiModelEl = document.getElementById("ai-model");
const aiModelsDatalistEl = document.getElementById("ai-models-datalist");
const aiFetchModelsBtn = document.getElementById("ai-fetch-models-btn");
const aiStreamCb = document.getElementById("ai-stream-cb");
const aiAutoScreenshotCb = document.getElementById("ai-auto-screenshot-cb");
const aiIncludeRefLabel = document.getElementById("ai-include-ref-label");
const aiIncludeRefCb = document.getElementById("ai-include-ref-cb");
const aiAgentCb = document.getElementById("ai-agent-cb");
const aiAgentItersLabel = document.getElementById("ai-agent-iters-label");
const aiAgentMaxItersEl = document.getElementById("ai-agent-max-iters");
const aiSnapScreenshotBtn = document.getElementById("ai-snap-screenshot-btn");
const aiAddImageBtn = document.getElementById("ai-add-image-btn");
const aiImageFileInput = document.getElementById("ai-image-file-input");
const aiScreenshotsStripEl = document.getElementById("ai-screenshots-strip");
const aiGenerateBtn = document.getElementById("ai-generate-btn");
const aiRefineBtn = document.getElementById("ai-refine-btn");
const aiStopBtn = document.getElementById("ai-stop-btn");
const aiOutputBoxEl = document.getElementById("ai-output-box");
const aiStatusTextEl = document.getElementById("ai-status-text");
const aiOutputClearBtn = document.getElementById("ai-output-clear-btn");
const aiStreamPreviewEl = document.getElementById("ai-stream-preview");
const modelNameInputEl = document.getElementById("model-name-input");
const entryFileSelect = document.getElementById("entry-file-select");
const copyMdFileBtn = document.getElementById("copy-md-file-btn");
const pasteMdFileBtn = document.getElementById("paste-md-file-btn");
const patchMdBtn = document.getElementById("patch-md-btn");
const mdPatchToastEl = document.getElementById("md-patch-toast");
const mdPatchToastSummaryEl = document.getElementById("md-patch-toast-summary");
const mdPatchToastFilesEl = document.getElementById("md-patch-toast-files");
const mdPatchUndoBtn = document.getElementById("md-patch-undo-btn");
const mdPatchDiffBtn = document.getElementById("md-patch-diff-btn");
const mdPatchCloseBtn = document.getElementById("md-patch-close-btn");
const editorEl = document.getElementById("editor");
const editorContainerEl = document.getElementById("editor-container");
const editorHighlightsEl = document.getElementById("editor-highlights");
const renderBtn = document.getElementById("render-btn");
const loadScadBtn = document.getElementById("load-scad-btn");
const downloadScadBtn = document.getElementById("download-scad-btn");
const downloadMdBtn = document.getElementById("download-md-btn");
const downloadHtmlBtn = document.getElementById("download-html-btn");
const exportGltfBtn = document.getElementById("export-gltf-btn");
const export3mfBtn = document.getElementById("export-3mf-btn");
const downloadMenuBtn = document.getElementById("download-menu-btn");
const downloadMenuEl = document.getElementById("download-menu");
const downloadGroupSourceEl = document.getElementById("download-group-source");
const downloadGroup3dEl = document.getElementById("download-group-3d");
const downloadGroupProjectEl = document.getElementById(
  "download-group-project",
);
const leftPanelEl = document.getElementById("left-panel");
const captureImageBtn = document.getElementById("capture-image-btn");
const shareBtn = document.getElementById("share-btn");
const autoRenderCb = document.getElementById("auto-render-cb");
const embedShareCb = document.getElementById("embed-share-cb");

const appContainer = document.getElementById("app-container");
const viewerEl = document.getElementById("viewer");
const renderTimeEl = document.getElementById("render-time");

const backendUrlEl = document.getElementById("backend-url");
const backendConnectBtn = document.getElementById("backend-connect-btn");
const backendUiEl = document.getElementById("backend-ui");
const backendSelectEl = document.getElementById("backend-select");
const backendSingleSaveBtn = document.getElementById("backend-single-save-btn");
const backendDeleteBtn = document.getElementById("backend-delete-btn");

const localModelSelectEl = document.getElementById("local-model-select");
const localSaveModelBtn = document.getElementById("local-save-model-btn");
const localNewModelBtn = document.getElementById("local-new-model-btn");
const localDeleteModelBtn = document.getElementById("local-delete-model-btn");
const localVersionSelectEl = document.getElementById("local-version-select");
const localRestoreVersionBtn = document.getElementById(
  "local-restore-version-btn",
);
const localCompareVersionsBtn = document.getElementById(
  "local-compare-versions-btn",
);
const localDeleteVersionBtn = document.getElementById(
  "local-delete-version-btn",
);
const localSaveStatusEl = document.getElementById("local-save-status");
const autoVersionCb = document.getElementById("auto-version-cb");

const animControlsSection = document.getElementById("anim-controls-section");
const animPlayBtn = document.getElementById("anim-play-btn");
const animSelect = document.getElementById("anim-select");
const animSliderRow = document.getElementById("anim-slider-row");
const animSlider = document.getElementById("anim-slider");
const animTimelineLabel = document.getElementById("anim-timeline-label");
const animTimelineCb = document.getElementById("anim-timeline-cb");
const promptUiContainer = document.getElementById("prompt-ui-container");

const showGridCb = document.getElementById("show-grid-cb");
const wireframeCb = document.getElementById("wireframe-cb");
const bloomCb = document.getElementById("bloom-cb");
const lightsCb = document.getElementById("lights-cb");
const expandBtn = document.getElementById("expand-btn");
const exitExpandBtn = document.getElementById("exit-expand-btn");
const screenshotBtn = document.getElementById("screenshot-btn");
const cameraSelect = document.getElementById("camera-select");
const sceneInspectorCb = document.getElementById("scene-inspector-cb");
const sceneInspectorEl = document.getElementById("scene-inspector");

const playGodotBtn = document.getElementById("play-godot-btn");
const downloadGodotZipBtn = document.getElementById("download-godot-zip-btn");
const downloadProjectZipBtn = document.getElementById(
  "download-project-zip-btn",
);
const godotPanel = document.getElementById("godot-panel");
const godotViewport = document.getElementById("godot-viewport");
const godotStatusOverlay = document.getElementById("godot-status-overlay");
const godotRestartBtn = document.getElementById("godot-restart-btn");
const godotStopBtn = document.getElementById("godot-stop-btn");
const godotLogsBtn = document.getElementById("godot-logs-btn");
const godotScreenshotBtn = document.getElementById("godot-screenshot-btn");
const godotExpandBtn = document.getElementById("godot-expand-btn");
const godotLogsDrawer = document.getElementById("godot-logs-drawer");
const godotLogsOutput = document.getElementById("godot-logs-output");
const godotLogsCopyBtn = document.getElementById("godot-logs-copy-btn");
const godotLogsClearBtn = document.getElementById("godot-logs-clear-btn");
const runGodotBtn = document.getElementById("run-godot-btn");
const runRustBtn = document.getElementById("run-rust-btn");
const runUeBtn = document.getElementById("run-ue-btn");
const runnerPanel = document.getElementById("runner-panel");
const runnerPanelTitle = document.getElementById("runner-panel-title");
const runnerStatusBadge = document.getElementById("runner-status-badge");
const runnerRestartBtn = document.getElementById("runner-restart-btn");
const runnerStopBtn = document.getElementById("runner-stop-btn");
const runnerCloseBtn = document.getElementById("runner-close-btn");
const runnerLogsOutput = document.getElementById("runner-logs-output");
const runnerLogsHint = document.getElementById("runner-logs-hint");
const runnerLogsCopyBtn = document.getElementById("runner-logs-copy-btn");
const runnerLogsClearBtn = document.getElementById("runner-logs-clear-btn");
const viewerControlsEl = document.getElementById("viewer-controls");

let currentSelectedModelIdx = "";
let autoDerivedModelName = null;
let pendingForceNameOverride = false;
let currentEntryFile = null;
let currentEntryScadFile = null;
let currentMesh = null;
let currentGltfData = null;
let currentAnimations = [];
let isCompiling = false;
let activeCompilePromise = null;
let pendingCode = null;
let captureNextFrame = false;
let activeVideoRecorder = null;
let lastRenderTimeText = "";
let ptStartTime = 0;
let ptPassCount = 0;
let ptStage = "preparing";
let ptStageProgress = null;
let ptSampleStats = null;
let ptIsComplete = false;
let ptCompletedAt = null;

// Track connection and state
let isServerConnected = false;
let currentModelOriginalState = {
  isNew: true,
  options: {},
  content: "",
};

let gltfCameras = [];
let gltfLights = [];
let activeCamera = null;
let sceneHasLights = false;
let currentOptimalExposure = 1.0;

const GODOT_WEB_PLAY_LABEL = "🌐 Play Godot (Web)";
const GODOT_WEB_STOP_LABEL = "⏹ Stop Godot (Web)";

let isGodotProject = false;
let isGodotPlaying = false;
let godotIframe = null;
let godotRunToken = 0;
let pendingGodotScreenshotResolvers = [];
let pendingGodotStartWaiters = [];
const godotScadCache = new Map();

let isUeProject = false;
let isRustProject = false;
let activeRunnerType = "ue";
const runnerStates = {
  ue: {
    running: false,
    status: "idle",
    logs: "",
    logOffset: 0,
    pollTimer: null,
  },
  rust: {
    running: false,
    status: "idle",
    logs: "",
    logOffset: 0,
    pollTimer: null,
  },
  godot: {
    running: false,
    status: "idle",
    logs: "",
    logOffset: 0,
    pollTimer: null,
  },
};

let activeLocalModelId = DRAFT_MODEL_ID;
let localModelsList = [];
let localVersionsList = [];
let localAutoVersionTimer = null;
let lastAutoVersionAt = 0;
let isRestoringWorkspace = false;
let lastPatchUndoState = null;

// Tab logic
if (tabEditorBtn && tabPromptBtn && editorTabContent && promptPanel) {
  tabEditorBtn.addEventListener("click", () => {
    tabEditorBtn.classList.add("active");
    tabPromptBtn.classList.remove("active");
    editorTabContent.style.display = "flex";
    promptPanel.style.display = "none";
  });
  tabPromptBtn.addEventListener("click", () => {
    tabPromptBtn.classList.add("active");
    tabEditorBtn.classList.remove("active");
    promptPanel.style.display = "flex";
    editorTabContent.style.display = "none";
  });
}

// Helper to determine what to render
function getEditorContent() {
  return editorEl.value;
}

function getDownloadName() {
  return modelNameInputEl.value.trim() || "model";
}

function stripModelExtension(name) {
  return String(name || "").replace(/\.(md|scad)$/i, "");
}

function getActiveScadTarget(code) {
  const ctx = getMdFilesContext(code);
  if (!ctx.isMd || ctx.allFiles.length === 0) {
    return null;
  }

  const scadFiles = ctx.allFiles.filter((f) => isScadFilePath(f));
  if (scadFiles.length === 0) {
    return {
      ctx,
      scadFiles,
      targetFile: null,
      scadContent: "",
      baseName: stripModelExtension(getDownloadName()) || "model",
    };
  }

  const targetFile =
    currentEntryFile && scadFiles.includes(currentEntryFile)
      ? currentEntryFile
      : currentEntryScadFile && scadFiles.includes(currentEntryScadFile)
        ? currentEntryScadFile
        : scadFiles[0];

  const scadContent = ctx.filesMap[targetFile] ?? "";
  const baseTargetFile = targetFile.split(/[/\\]/).pop() || "";
  const targetStem = stripModelExtension(baseTargetFile);

  let baseName;
  if (
    scadFiles.length > 1 ||
    (baseTargetFile && baseTargetFile.toLowerCase() !== "main.scad")
  ) {
    baseName = targetStem || "model";
  } else {
    baseName = stripModelExtension(getDownloadName()) || "model";
  }

  return {
    ctx,
    scadFiles,
    targetFile,
    scadContent,
    baseName,
  };
}

function getScadExportBaseName(code) {
  const active = getActiveScadTarget(code);
  if (active) {
    return active.baseName;
  }
  return stripModelExtension(getDownloadName()) || "model";
}

function updateLocalSaveStatus(message, isSaved = true) {
  if (!localSaveStatusEl) return;
  localSaveStatusEl.textContent = message;
  localSaveStatusEl.classList.toggle("saved", Boolean(isSaved));
}

function saveWorkspaceImmediate() {
  if (isRestoringWorkspace) return;
  const ok = saveActiveWorkspaceSync({
    activeModelId: activeLocalModelId,
    name: modelNameInputEl.value,
    content: editorEl.value,
    entryFile: currentEntryFile,
  });
  if (ok) {
    updateLocalSaveStatus(
      `Saved locally • ${formatVersionTimestamp(Date.now())}`,
      true,
    );
  }
}

async function syncNamedLocalModelContent() {
  if (activeLocalModelId === DRAFT_MODEL_ID) return;
  const existing = await getLocalModel(activeLocalModelId);
  if (!existing) return;
  await saveLocalModel({
    id: activeLocalModelId,
    name: modelNameInputEl.value.trim() || existing.name,
    content: editorEl.value,
    entryFile: currentEntryFile,
  });
}

async function refreshLocalModelsUi() {
  localModelsList = await getLocalModels();
  if (
    activeLocalModelId !== DRAFT_MODEL_ID &&
    !localModelsList.some((m) => m.id === activeLocalModelId)
  ) {
    activeLocalModelId = DRAFT_MODEL_ID;
  }
  if (!localModelSelectEl) return;
  localModelSelectEl.innerHTML =
    '<option value="__draft__">-- Active Draft --</option>';
  for (const m of localModelsList) {
    if (m.id === DRAFT_MODEL_ID) continue;
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.name || "Untitled";
    localModelSelectEl.appendChild(opt);
  }
  localModelSelectEl.value = activeLocalModelId;
  if (localDeleteModelBtn) {
    localDeleteModelBtn.style.display =
      activeLocalModelId === DRAFT_MODEL_ID ? "none" : "flex";
  }
  if (localCompareVersionsBtn) {
    localCompareVersionsBtn.disabled =
      localVersionsList.length === 0 && localModelsList.length === 0;
  }
}

async function refreshVersionsUi(preferredVersionId = null) {
  localVersionsList = await getModelVersions(activeLocalModelId);
  if (!localVersionSelectEl) return;

  localVersionSelectEl.innerHTML = "";
  if (localVersionsList.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "-- No saved versions --";
    localVersionSelectEl.appendChild(opt);
    if (localRestoreVersionBtn) localRestoreVersionBtn.disabled = true;
    if (localDeleteVersionBtn) localDeleteVersionBtn.disabled = true;
    if (localCompareVersionsBtn) {
      localCompareVersionsBtn.disabled = localModelsList.length === 0;
    }
    return;
  }

  for (const v of localVersionsList) {
    const opt = document.createElement("option");
    opt.value = v.id;
    const notePart = v.label ? ` "${v.label}"` : "";
    const timeStr = formatVersionTimestamp(v.createdAt);
    opt.textContent = `v${v.versionNumber}${notePart} • ${timeStr} (${v.lineCount}L)`;
    localVersionSelectEl.appendChild(opt);
  }

  if (
    preferredVersionId &&
    localVersionsList.some((v) => v.id === preferredVersionId)
  ) {
    localVersionSelectEl.value = preferredVersionId;
  } else {
    localVersionSelectEl.value = localVersionsList[0].id;
  }

  if (localRestoreVersionBtn) localRestoreVersionBtn.disabled = false;
  if (localDeleteVersionBtn) localDeleteVersionBtn.disabled = false;
  if (localCompareVersionsBtn) localCompareVersionsBtn.disabled = false;
}

async function maybeCreateAutoVersion(label = "", force = false) {
  if (isRestoringWorkspace) return null;
  if (!force && autoVersionCb && !autoVersionCb.checked) return null;

  const content = editorEl.value;
  if (!content.trim()) return null;

  const now = Date.now();
  if (!force && now - lastAutoVersionAt < 5000) {
    return null;
  }

  const res = await createVersionSnapshot({
    modelId: activeLocalModelId,
    content,
    name: modelNameInputEl.value,
    entryFile: currentEntryFile,
    kind: "auto",
    label,
  });
  await syncNamedLocalModelContent();
  if (res.created) {
    lastAutoVersionAt = now;
    await refreshVersionsUi();
  }
  return res;
}

function scheduleAutoVersion() {
  clearTimeout(localAutoVersionTimer);
  if (autoVersionCb && !autoVersionCb.checked) return;
  localAutoVersionTimer = setTimeout(() => {
    maybeCreateAutoVersion("Auto");
  }, 10000);
}

async function initLocalPersistence() {
  if (autoVersionCb) {
    autoVersionCb.checked = loadAutoVersionPref();
    autoVersionCb.addEventListener("change", () => {
      saveAutoVersionPref(autoVersionCb.checked);
    });
  }

  const saved = loadActiveWorkspaceSync();
  if (saved) {
    isRestoringWorkspace = true;
    try {
      activeLocalModelId = saved.activeModelId || DRAFT_MODEL_ID;
      if (saved.name) modelNameInputEl.value = saved.name;
      if (saved.content) editorEl.value = saved.content;
      if (saved.entryFile) currentEntryFile = saved.entryFile;
    } finally {
      isRestoringWorkspace = false;
    }
    if (saved.content || saved.name) {
      updateLocalSaveStatus(
        `Restored • ${formatVersionTimestamp(saved.updatedAt)}`,
        true,
      );
    }
  }

  await refreshLocalModelsUi();
  await refreshVersionsUi();
}

async function persistCurrentActiveModel(snapshotLabel = "Before switch") {
  if (isRestoringWorkspace) return;
  if (editorEl.value.trim()) {
    await maybeCreateAutoVersion(snapshotLabel, true);
  }
  if (activeLocalModelId === DRAFT_MODEL_ID) {
    await saveLocalModel({
      id: DRAFT_MODEL_ID,
      name: modelNameInputEl.value,
      content: editorEl.value,
      entryFile: currentEntryFile,
    });
  } else {
    await syncNamedLocalModelContent();
  }
}

async function openModelInLocalStore({
  content = "",
  name = null,
  entryFile = null,
  fallbackPrefix = "Shared Model",
  versionLabel = "Opened",
} = {}) {
  const normalizedContent = String(content ?? "");
  if (editorEl.value !== normalizedContent && editorEl.value.trim()) {
    await persistCurrentActiveModel(`Before ${versionLabel}`);
  } else if (activeLocalModelId === DRAFT_MODEL_ID) {
    await saveLocalModel({
      id: DRAFT_MODEL_ID,
      name: modelNameInputEl.value,
      content: editorEl.value,
      entryFile: currentEntryFile,
    });
  } else {
    await syncNamedLocalModelContent();
  }

  const result = await upsertOpenedLocalModel({
    content: normalizedContent,
    name,
    entryFile,
    fallbackPrefix,
    versionLabel,
  });

  clearLastPatchToast();
  isRestoringWorkspace = true;
  try {
    activeLocalModelId = result.model.id;
    autoDerivedModelName = null;
    pendingForceNameOverride = false;
    editorEl.value = result.model.content;
    modelNameInputEl.value = result.model.name;
    currentEntryFile = result.model.entryFile || null;
    currentEntryScadFile = null;
  } finally {
    isRestoringWorkspace = false;
  }

  syncMdFilesUi(editorEl.value);
  if (currentEntryFile !== (result.model.entryFile || null)) {
    await saveLocalModel({
      id: result.model.id,
      name: result.model.name,
      content: result.model.content,
      entryFile: currentEntryFile,
    });
  }

  saveWorkspaceImmediate();
  await refreshLocalModelsUi();
  await refreshVersionsUi(result.version?.id || null);
  updateLocalSaveStatus(
    result.isNew
      ? `Saved to new local model • ${formatVersionTimestamp(Date.now())}`
      : `Loaded local model • ${formatVersionTimestamp(Date.now())}`,
    true,
  );
  return result;
}

if (localModelSelectEl) {
  localModelSelectEl.addEventListener("change", async () => {
    const nextId = localModelSelectEl.value || DRAFT_MODEL_ID;
    if (nextId === activeLocalModelId) return;

    await maybeCreateAutoVersion("Before switch", true);
    if (activeLocalModelId === DRAFT_MODEL_ID) {
      await saveLocalModel({
        id: DRAFT_MODEL_ID,
        name: modelNameInputEl.value,
        content: editorEl.value,
        entryFile: currentEntryFile,
      });
    } else {
      await syncNamedLocalModelContent();
    }

    const target = await getLocalModel(nextId);
    clearLastPatchToast();
    isRestoringWorkspace = true;
    try {
      activeLocalModelId = nextId;
      autoDerivedModelName = null;
      pendingForceNameOverride = false;
      editorEl.value = target?.content || "";
      modelNameInputEl.value = target?.name || "";
      currentEntryFile = target?.entryFile || null;
      currentEntryScadFile = null;
    } finally {
      isRestoringWorkspace = false;
    }

    syncMdFilesUi(editorEl.value);
    checkChanges();
    saveWorkspaceImmediate();
    await refreshLocalModelsUi();
    await refreshVersionsUi();
    if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
    compileAndRender(getEditorContent());
  });
}

if (localSaveModelBtn) {
  localSaveModelBtn.addEventListener("click", async () => {
    let modelName = modelNameInputEl.value.trim();
    if (!modelName) {
      const entered = prompt("Enter a name for this local model:", "my_model");
      if (!entered || !entered.trim()) return;
      modelName = entered.trim();
      modelNameInputEl.value = modelName;
    }

    let targetId = activeLocalModelId;
    if (targetId === DRAFT_MODEL_ID) {
      const existingByName = localModelsList.find(
        (m) => m.name.toLowerCase() === modelName.toLowerCase(),
      );
      if (existingByName) {
        if (
          !confirm(
            `A local model named "${existingByName.name}" already exists. Overwrite it?`,
          )
        ) {
          return;
        }
        targetId = existingByName.id;
      } else {
        targetId = undefined;
      }
    }

    const saved = await saveLocalModel({
      id: targetId,
      name: modelName,
      content: editorEl.value,
      entryFile: currentEntryFile,
    });

    if (activeLocalModelId === DRAFT_MODEL_ID) {
      await migrateModelVersions(DRAFT_MODEL_ID, saved.id);
      await saveLocalModel({
        id: DRAFT_MODEL_ID,
        name: "",
        content: "",
        entryFile: null,
      });
    }

    activeLocalModelId = saved.id;
    const ver = await createVersionSnapshot({
      modelId: activeLocalModelId,
      content: editorEl.value,
      name: modelName,
      entryFile: currentEntryFile,
      kind: "auto",
      label: "Saved local model",
    });

    saveWorkspaceImmediate();
    await refreshLocalModelsUi();
    await refreshVersionsUi(ver.version?.id);
  });
}

if (localNewModelBtn) {
  localNewModelBtn.addEventListener("click", async () => {
    await maybeCreateAutoVersion("Before new draft", true);
    if (activeLocalModelId !== DRAFT_MODEL_ID) {
      await syncNamedLocalModelContent();
    }

    clearLastPatchToast();
    isRestoringWorkspace = true;
    try {
      activeLocalModelId = DRAFT_MODEL_ID;
      autoDerivedModelName = null;
      pendingForceNameOverride = false;
      editorEl.value = "";
      modelNameInputEl.value = "";
      currentEntryFile = null;
      currentEntryScadFile = null;
    } finally {
      isRestoringWorkspace = false;
    }

    await saveLocalModel({
      id: DRAFT_MODEL_ID,
      name: "",
      content: "",
      entryFile: null,
    });
    syncMdFilesUi("");
    checkChanges();
    saveWorkspaceImmediate();
    await refreshLocalModelsUi();
    await refreshVersionsUi();
    if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
    compileAndRender("");
  });
}

if (localDeleteModelBtn) {
  localDeleteModelBtn.addEventListener("click", async () => {
    if (activeLocalModelId === DRAFT_MODEL_ID) return;
    const current = localModelsList.find((m) => m.id === activeLocalModelId);
    const label = current?.name || "this local model";
    if (
      !confirm(
        `Delete local model "${label}" and all of its saved version history?`,
      )
    ) {
      return;
    }

    await deleteLocalModel(activeLocalModelId);
    const draft = await getLocalModel(DRAFT_MODEL_ID);

    clearLastPatchToast();
    isRestoringWorkspace = true;
    try {
      activeLocalModelId = DRAFT_MODEL_ID;
      autoDerivedModelName = null;
      pendingForceNameOverride = false;
      editorEl.value = draft?.content || "";
      modelNameInputEl.value = draft?.name || "";
      currentEntryFile = draft?.entryFile || null;
      currentEntryScadFile = null;
    } finally {
      isRestoringWorkspace = false;
    }

    syncMdFilesUi(editorEl.value);
    checkChanges();
    saveWorkspaceImmediate();
    await refreshLocalModelsUi();
    await refreshVersionsUi();
    if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
    compileAndRender(getEditorContent());
  });
}

if (localRestoreVersionBtn) {
  localRestoreVersionBtn.addEventListener("click", async () => {
    const versionId = localVersionSelectEl ? localVersionSelectEl.value : "";
    const target = localVersionsList.find((v) => v.id === versionId);
    if (!target) return;

    if (
      editorEl.value !== target.content ||
      modelNameInputEl.value !== (target.name || "")
    ) {
      await maybeCreateAutoVersion("Before restore", true);
    }

    clearLastPatchToast();
    isRestoringWorkspace = true;
    try {
      editorEl.value = target.content;
      if (target.name !== undefined) {
        modelNameInputEl.value = target.name;
      }
      currentEntryFile = target.entryFile || null;
      currentEntryScadFile = null;
    } finally {
      isRestoringWorkspace = false;
    }

    await syncNamedLocalModelContent();
    syncMdFilesUi(editorEl.value);
    checkChanges();
    saveWorkspaceImmediate();
    await refreshVersionsUi(target.id);
    if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
    compileAndRender(getEditorContent());
  });
}

if (localCompareVersionsBtn) {
  localCompareVersionsBtn.addEventListener("click", () => {
    openVersionCompareModal({
      activeModelId: activeLocalModelId,
      selectedVersionId: localVersionSelectEl ? localVersionSelectEl.value : "",
      currentName: modelNameInputEl.value,
      currentContent: editorEl.value,
      currentEntryFile,
      fetchDependencies: fetchDependenciesWrapper,
      onRestore: async (snapshot) => {
        if (!snapshot) return;
        if (
          editorEl.value !== snapshot.content ||
          modelNameInputEl.value !== (snapshot.name || "")
        ) {
          await maybeCreateAutoVersion("Before restore", true);
        }

        clearLastPatchToast();
        isRestoringWorkspace = true;
        try {
          editorEl.value = snapshot.content;
          if (snapshot.name !== undefined) {
            modelNameInputEl.value = snapshot.name;
          }
          currentEntryFile = snapshot.entryFile || null;
          currentEntryScadFile = null;
        } finally {
          isRestoringWorkspace = false;
        }

        await syncNamedLocalModelContent();
        syncMdFilesUi(editorEl.value);
        checkChanges();
        saveWorkspaceImmediate();
        await refreshVersionsUi();
        if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
        compileAndRender(getEditorContent());
      },
    });
  });
}

if (localDeleteVersionBtn) {
  localDeleteVersionBtn.addEventListener("click", async () => {
    const versionId = localVersionSelectEl ? localVersionSelectEl.value : "";
    if (!versionId) return;
    await deleteVersionSnapshot(versionId);
    await refreshVersionsUi();
  });
}

window.addEventListener("beforeunload", saveWorkspaceImmediate);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    saveWorkspaceImmediate();
  }
});

function applyDerivedModelName(derivedName, forceOverride = false) {
  const currentVal = modelNameInputEl.value;
  const isUnsetOrAuto =
    !currentVal.trim() ||
    currentVal === autoDerivedModelName ||
    (forceOverride && Boolean(derivedName));

  if (derivedName) {
    if (isUnsetOrAuto && currentVal !== derivedName) {
      modelNameInputEl.value = derivedName;
      autoDerivedModelName = derivedName;
      checkChanges();
      saveWorkspaceImmediate();
    } else if (currentVal === autoDerivedModelName) {
      autoDerivedModelName = derivedName;
    }
  } else if (currentVal === autoDerivedModelName) {
    modelNameInputEl.value = "";
    autoDerivedModelName = null;
    checkChanges();
    saveWorkspaceImmediate();
  }
}

modelNameInputEl.addEventListener("input", () => {
  if (!modelNameInputEl.value.trim()) {
    autoDerivedModelName = null;
  }
  checkChanges();
  saveWorkspaceImmediate();
});

editorEl.addEventListener("paste", () => {
  if (
    backendSelectEl.value === "" &&
    editorEl.selectionStart === 0 &&
    editorEl.selectionEnd === editorEl.value.length
  ) {
    pendingForceNameOverride = true;
  }
});
let lastHighlightedText = null;
let lastHighlightedActiveFile = null;

function syncEditorBackdropScroll() {
  if (!editorEl || !editorHighlightsEl) return;
  editorHighlightsEl.style.transform = `translate3d(${-editorEl.scrollLeft}px, ${-editorEl.scrollTop}px, 0)`;
}

function updateEditorHighlights() {
  if (!editorEl || !editorContainerEl || !editorHighlightsEl) return;

  const text = editorEl.value;
  const activeFile = currentEntryFile || null;

  if (
    text === lastHighlightedText &&
    activeFile === lastHighlightedActiveFile
  ) {
    return;
  }

  if (!text || !isMarkdownContent(text)) {
    if (editorContainerEl.classList.contains("md-highlighted")) {
      editorContainerEl.classList.remove("md-highlighted");
      editorHighlightsEl.replaceChildren();
    }
    lastHighlightedText = text;
    lastHighlightedActiveFile = activeFile;
    return;
  }

  if (
    text === lastHighlightedText &&
    activeFile !== lastHighlightedActiveFile
  ) {
    for (const node of editorHighlightsEl.children) {
      const nodeFile = node.dataset.file;
      if (nodeFile) {
        node.classList.toggle("md-active", nodeFile === activeFile);
      }
    }
    lastHighlightedActiveFile = activeFile;
    return;
  }

  const { parsed, hasFileBlocks } = analyzeMdLines(text);
  if (!hasFileBlocks) {
    editorContainerEl.classList.remove("md-highlighted");
    editorHighlightsEl.replaceChildren();
    lastHighlightedText = text;
    lastHighlightedActiveFile = activeFile;
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    const div = document.createElement("div");
    let className = `md-line md-${item.role}`;
    if (item.isScad) {
      className += " md-scad";
    }
    if (item.blockIdx >= 0) {
      className += item.blockIdx % 2 === 0 ? " md-block-even" : " md-block-odd";
    }
    if (item.filePath) {
      div.dataset.file = item.filePath;
      if (item.filePath === activeFile) {
        className += " md-active";
      }
    }
    div.className = className;
    div.textContent = item.line;
    frag.appendChild(div);
  }

  editorHighlightsEl.replaceChildren(frag);
  editorContainerEl.classList.add("md-highlighted");
  lastHighlightedText = text;
  lastHighlightedActiveFile = activeFile;
  syncEditorBackdropScroll();
}

function scrollEditorToMdFile(filePath) {
  const content = editorEl.value;
  const blocks = parseMdFileBlocks(content);
  const normTarget = normalizeRepoPath(filePath);
  const block = blocks.find(
    (b) => normalizeRepoPath(b.filePath) === normTarget,
  );
  if (!block) return;

  editorEl.focus();
  editorEl.setSelectionRange(block.headerStart, block.headerStart);

  const textBefore = content.substring(0, block.headerStart);
  const linesBefore = textBefore.split("\n").length;
  const totalLines = content.split("\n").length || 1;
  const targetLine = Math.max(0, linesBefore - 2);
  editorEl.scrollTop = (targetLine / totalLines) * editorEl.scrollHeight;
  syncEditorBackdropScroll();
}

function getMdFilesContext(code) {
  const godotProject = parseGodotMarkdownProject(code);
  if (godotProject) {
    const filesMap = {};
    for (const [relPath, content] of Object.entries(godotProject.files)) {
      filesMap[`${godotProject.rootPrefix}${relPath}`] = content;
    }
    const allFiles = Object.keys(filesMap);
    return {
      isMd: true,
      isGodot: true,
      allFiles,
      filesMap,
      godotProject,
    };
  }

  if (isMarkdownContent(code)) {
    const filesMap = extractFilesFromMarkdown(code);
    const allFiles = Object.keys(filesMap);
    if (allFiles.length > 0) {
      return {
        isMd: true,
        isGodot: false,
        allFiles,
        filesMap,
        godotProject: null,
      };
    }
  }

  return {
    isMd: false,
    isGodot: false,
    allFiles: [],
    filesMap: {},
    godotProject: null,
  };
}

const ALL_MD_FILE_OPTION = "__all__";

function updateEntryFileSelectStyle(filePath) {
  if (!entryFileSelect) return;
  entryFileSelect.classList.toggle("is-scad-file", isScadFilePath(filePath));
}

function updateMdButtonsTitles(hasMd, targetFile) {
  if (hasMd) {
    if (copyMdFileBtn) {
      copyMdFileBtn.title =
        targetFile === ALL_MD_FILE_OPTION
          ? "Copy full markdown document to clipboard"
          : "Copy selected file content to clipboard";
    }
  } else {
    if (copyMdFileBtn) {
      copyMdFileBtn.title = "Copy editor content to clipboard";
    }
    if (pasteMdFileBtn) {
      pasteMdFileBtn.title = "Replace editor content from clipboard";
    }
  }
}

function syncMdFilesUi(code) {
  const ctx = getMdFilesContext(code);
  if (ctx.isMd && ctx.allFiles.length > 0) {
    const allFiles = ctx.allFiles;
    const scadFiles = allFiles.filter((f) => isScadFilePath(f));
    const otherFiles = allFiles.filter((f) => !isScadFilePath(f));

    entryFileSelect.style.display = "flex";
    if (copyMdFileBtn) copyMdFileBtn.style.display = "flex";
    if (pasteMdFileBtn) pasteMdFileBtn.style.display = "none";
    if (patchMdBtn) {
      patchMdBtn.style.display = "flex";
      patchMdBtn.title =
        "Open Markdown Patcher to review, remap, and apply patches";
    }

    const orderedFiles = [ALL_MD_FILE_OPTION, ...scadFiles, ...otherFiles];
    const currentOptions = Array.from(entryFileSelect.options)
      .map((o) => o.value)
      .join(",");
    const newOptions = orderedFiles.join(",");
    if (currentOptions !== newOptions) {
      entryFileSelect.innerHTML = "";

      const allOpt = document.createElement("option");
      allOpt.value = ALL_MD_FILE_OPTION;
      allOpt.className = "file-opt-all";
      allOpt.innerText = "📑 All (.md)";
      entryFileSelect.appendChild(allOpt);

      const createFileOption = (f, isScad) => {
        const opt = document.createElement("option");
        opt.value = f;
        opt.className = isScad ? "file-opt-scad" : "file-opt-other";
        opt.innerText = isScad ? `🧊 ${f}` : `📄 ${f}`;
        return opt;
      };

      if (scadFiles.length > 0 && otherFiles.length > 0) {
        const scadGroup = document.createElement("optgroup");
        scadGroup.label = `SCAD Models (${scadFiles.length})`;
        scadFiles.forEach((f) =>
          scadGroup.appendChild(createFileOption(f, true)),
        );
        entryFileSelect.appendChild(scadGroup);

        const otherGroup = document.createElement("optgroup");
        otherGroup.label = `Other Files (${otherFiles.length})`;
        otherFiles.forEach((f) =>
          otherGroup.appendChild(createFileOption(f, false)),
        );
        entryFileSelect.appendChild(otherGroup);
      } else {
        scadFiles.forEach((f) =>
          entryFileSelect.appendChild(createFileOption(f, true)),
        );
        otherFiles.forEach((f) =>
          entryFileSelect.appendChild(createFileOption(f, false)),
        );
      }
    }

    if (
      currentEntryFile !== ALL_MD_FILE_OPTION &&
      !allFiles.includes(currentEntryFile)
    ) {
      currentEntryFile = scadFiles[0] || allFiles[0];
    }
    if (!scadFiles.includes(currentEntryScadFile)) {
      currentEntryScadFile = scadFiles.includes(currentEntryFile)
        ? currentEntryFile
        : scadFiles[0] || null;
    }
    entryFileSelect.value = currentEntryFile;
    updateEntryFileSelectStyle(currentEntryFile);
    updateMdButtonsTitles(true, currentEntryFile);
  } else {
    const hasContent = typeof code === "string" && code.trim().length > 0;
    entryFileSelect.style.display = "none";
    updateEntryFileSelectStyle(null);
    if (copyMdFileBtn) copyMdFileBtn.style.display = "flex";
    if (pasteMdFileBtn) pasteMdFileBtn.style.display = "flex";
    if (patchMdBtn) {
      patchMdBtn.style.display = hasContent ? "flex" : "none";
      patchMdBtn.title =
        "Open Patcher to review and apply SCAD/Markdown patches";
    }
    updateMdButtonsTitles(false, null);
    currentEntryFile = null;
    currentEntryScadFile = null;
  }
  const hasMd = ctx.isMd && ctx.allFiles.length > 0;
  const hasContent = typeof code === "string" && code.trim().length > 0;
  const hasMdScad = hasMd && ctx.allFiles.some((f) => isScadFilePath(f));
  if (downloadMdBtn) {
    downloadMdBtn.style.display = hasMd ? "flex" : "none";
  }
  if (copyRefinementBtn) {
    copyRefinementBtn.style.display = hasContent ? "flex" : "none";
  }
  if (aiRefineBtn) {
    aiRefineBtn.style.display = hasContent && !aiGenerating ? "flex" : "none";
  }
  if (aiIncludeRefLabel) {
    aiIncludeRefLabel.style.display = hasContent ? "flex" : "none";
  }
  if (downloadScadBtn) {
    downloadScadBtn.style.display = !hasMd || hasMdScad ? "flex" : "none";
    if (!downloadScadBtn.disabled) {
      downloadScadBtn.innerText = hasMd
        ? "⬇ Active SCAD (.scad)"
        : "⬇ OpenSCAD (.scad)";
    }
    downloadScadBtn.title = hasMd
      ? "Download active .scad file"
      : "Download OpenSCAD source file (.scad)";
  }
  const parsedProject = parseMarkdownProject(code);
  isUeProject = parsedProject?.projectType === "ue";
  isRustProject = parsedProject?.projectType === "rust";
  if (playGodotBtn) {
    playGodotBtn.style.display = ctx.isGodot ? "flex" : "none";
  }
  if (runGodotBtn) {
    runGodotBtn.style.display = ctx.isGodot ? "flex" : "none";
  }
  if (downloadGodotZipBtn) {
    downloadGodotZipBtn.style.display = ctx.isGodot ? "flex" : "none";
  }
  if (runRustBtn) {
    runRustBtn.style.display = isRustProject ? "flex" : "none";
  }
  if (runUeBtn) {
    runUeBtn.style.display = isUeProject ? "flex" : "none";
  }
  if (downloadProjectZipBtn) {
    downloadProjectZipBtn.style.display = parsedProject ? "flex" : "none";
    downloadProjectZipBtn.classList.toggle("godot-btn", ctx.isGodot);
    if (!downloadProjectZipBtn.disabled) {
      const projectZipLabels = {
        godot: "⬇ Godot Project (.zip)",
        ue: "⬇ Unreal Project (.zip)",
        rust: "⬇ Rust Project (.zip)",
        web: "⬇ Web Project (.zip)",
        generic: "⬇ Project Source (.zip)",
      };
      downloadProjectZipBtn.innerText =
        (parsedProject && projectZipLabels[parsedProject.projectType]) ||
        "⬇ Project Source (.zip)";
    }
  }
  syncDownloadMenuGroups();
  updateEditorHighlights();
  return ctx;
}

function handleEditorCursorChange() {
  const ctx = getMdFilesContext(editorEl.value);
  if (!ctx.isMd || ctx.allFiles.length === 0) return;

  const block = findMdBlockAtCursor(editorEl.value, editorEl.selectionStart);
  if (!block) return;

  const hasOption = Array.from(entryFileSelect.options).some(
    (o) => o.value === block.filePath,
  );
  if (!hasOption) return;

  if (currentEntryFile !== block.filePath) {
    currentEntryFile = block.filePath;
    entryFileSelect.value = block.filePath;
    updateEntryFileSelectStyle(block.filePath);
    updateMdButtonsTitles(true, block.filePath);
    updateEditorHighlights();
  }

  if (
    isScadFilePath(block.filePath) &&
    block.filePath !== currentEntryScadFile
  ) {
    currentEntryScadFile = block.filePath;
    if (!isGodotPlaying) {
      compileAndRender(getEditorContent());
    }
  }
}

entryFileSelect.addEventListener("change", (e) => {
  const selectedFile = e.target.value;
  currentEntryFile = selectedFile;
  updateEntryFileSelectStyle(selectedFile);
  updateMdButtonsTitles(true, selectedFile);
  if (selectedFile !== ALL_MD_FILE_OPTION) {
    scrollEditorToMdFile(selectedFile);
  }
  updateEditorHighlights();
  saveWorkspaceImmediate();

  if (isScadFilePath(selectedFile)) {
    currentEntryScadFile = selectedFile;
    if (!isGodotPlaying) {
      compileAndRender(getEditorContent());
    }
  }
});

editorEl.addEventListener("scroll", syncEditorBackdropScroll);
editorEl.addEventListener("mouseup", handleEditorCursorChange);
editorEl.addEventListener("keyup", handleEditorCursorChange);

let copyMdFileTimer = null;
if (copyMdFileBtn) {
  copyMdFileBtn.addEventListener("click", async () => {
    const ctx = getMdFilesContext(editorEl.value);
    const isMdWithFiles = ctx.isMd && ctx.allFiles.length > 0;
    const targetFile = isMdWithFiles
      ? entryFileSelect.value || currentEntryFile
      : null;

    let contentToCopy;
    if (!isMdWithFiles || targetFile === ALL_MD_FILE_OPTION) {
      contentToCopy = editorEl.value;
    } else {
      if (!targetFile) return;
      contentToCopy = ctx.filesMap[targetFile];
      if (contentToCopy === undefined) return;
    }

    try {
      await navigator.clipboard.writeText(contentToCopy);
      if (!copyMdFileBtn.dataset.originalText) {
        copyMdFileBtn.dataset.originalText = copyMdFileBtn.innerText;
      }
      copyMdFileBtn.innerText = "✅ Copied!";
      clearTimeout(copyMdFileTimer);
      copyMdFileTimer = setTimeout(() => {
        copyMdFileBtn.innerText =
          copyMdFileBtn.dataset.originalText || "📋 Copy";
      }, 1500);
    } catch (err) {
      alert("Failed to copy to clipboard: " + err);
    }
  });
}

function hideMdPatchToast() {
  if (mdPatchToastEl) mdPatchToastEl.style.display = "none";
}

function clearLastPatchToast() {
  lastPatchUndoState = null;
  hideMdPatchToast();
  if (mdPatchToastSummaryEl) mdPatchToastSummaryEl.textContent = "";
  if (mdPatchToastFilesEl) mdPatchToastFilesEl.replaceChildren();
}

function showMdPatchToast(
  summaryText,
  appliedItems = [],
  { isInfo = false } = {},
) {
  if (!mdPatchToastEl || !mdPatchToastSummaryEl || !mdPatchToastFilesEl) return;
  mdPatchToastEl.classList.toggle("is-info", Boolean(isInfo));
  mdPatchToastSummaryEl.textContent = summaryText;
  mdPatchToastFilesEl.replaceChildren();

  for (const item of appliedItems) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `md-patch-pill md-patch-pill-${item.action}`;
    const prefix =
      item.action === "add" ? "+ " : item.action === "delete" ? "- " : "~ ";
    pill.textContent = `${prefix}${item.targetPath}`;
    if (item.remappedFrom && item.remappedFrom !== item.targetPath) {
      pill.title = `Mapped from ${item.remappedFrom} (click to jump)`;
    } else if (item.action !== "delete") {
      pill.title = "Click to jump to file";
    }
    if (item.action === "delete") {
      pill.disabled = true;
    } else {
      pill.addEventListener("click", () => {
        const hasOpt = Array.from(entryFileSelect.options).some(
          (o) => o.value === item.targetPath,
        );
        if (hasOpt) {
          currentEntryFile = item.targetPath;
          entryFileSelect.value = item.targetPath;
          updateEntryFileSelectStyle(item.targetPath);
          updateMdButtonsTitles(true, item.targetPath);
        }
        scrollEditorToMdFile(item.targetPath);
        updateEditorHighlights();
        if (isScadFilePath(item.targetPath)) {
          currentEntryScadFile = item.targetPath;
          if (!isGodotPlaying) compileAndRender(getEditorContent());
        }
      });
    }
    mdPatchToastFilesEl.appendChild(pill);
  }

  if (mdPatchUndoBtn) {
    mdPatchUndoBtn.style.display = lastPatchUndoState ? "flex" : "none";
  }
  if (mdPatchDiffBtn) {
    mdPatchDiffBtn.style.display = lastPatchUndoState?.preVersionId
      ? "flex"
      : "none";
  }
  mdPatchToastEl.style.display = "flex";
}

const mdActionButtonTimers = new WeakMap();
function flashMdActionButton(btn, label) {
  if (!btn) return;
  if (!btn.dataset.originalText) {
    btn.dataset.originalText = btn.innerText;
  }
  btn.innerText = label;
  const prevTimer = mdActionButtonTimers.get(btn);
  if (prevTimer) clearTimeout(prevTimer);
  const timer = setTimeout(() => {
    btn.innerText = btn.dataset.originalText;
    mdActionButtonTimers.delete(btn);
  }, 1500);
  mdActionButtonTimers.set(btn, timer);
}

async function applyMdEditWithHistory({
  nextContent,
  appliedItems = [],
  snapshotLabel = "Before paste",
  preserveName = true,
  fullReplace = false,
  toastSummary = null,
  skipAutoRender = false,
} = {}) {
  const prevState = {
    content: editorEl.value,
    name: modelNameInputEl.value,
    entryFile: currentEntryFile,
    entryScadFile: currentEntryScadFile,
  };

  const snapRes = await maybeCreateAutoVersion(snapshotLabel, true);
  lastPatchUndoState = {
    ...prevState,
    preVersionId: snapRes?.version?.id || null,
  };

  if (!preserveName && backendSelectEl.value === "") {
    pendingForceNameOverride = true;
  }

  editorEl.value = nextContent;
  syncMdFilesUi(nextContent);
  checkChanges();
  saveWorkspaceImmediate();

  if (fullReplace || appliedItems.length === 0) {
    editorEl.setSelectionRange(0, 0);
    editorEl.scrollTop = 0;
    syncEditorBackdropScroll();
    if (!skipAutoRender && autoRenderCb.checked && !isGodotPlaying) {
      compileAndRender(getEditorContent());
    }
    if (fullReplace) {
      showMdPatchToast(toastSummary || "Replaced document", []);
    }
    return;
  }

  const preferredFocus =
    appliedItems.find(
      (i) => i.action !== "delete" && i.targetPath === currentEntryFile,
    ) || appliedItems.find((i) => i.action !== "delete");

  if (preferredFocus) {
    const normPreferred = normalizeRepoPath(preferredFocus.targetPath);
    const updatedBlock = parseMdFileBlocks(nextContent).find(
      (b) => normalizeRepoPath(b.filePath) === normPreferred,
    );
    if (updatedBlock) {
      editorEl.setSelectionRange(
        updatedBlock.contentStart,
        updatedBlock.contentStart,
      );
    }
  }

  const counts = { update: 0, add: 0, delete: 0 };
  for (const item of appliedItems) {
    if (counts[item.action] !== undefined) counts[item.action]++;
  }
  const summaryParts = [];
  if (counts.update) summaryParts.push(`${counts.update} updated`);
  if (counts.add) summaryParts.push(`${counts.add} added`);
  if (counts.delete) summaryParts.push(`${counts.delete} deleted`);
  const summary =
    toastSummary ||
    `Patched ${appliedItems.length} file${appliedItems.length > 1 ? "s" : ""} (${summaryParts.join(", ")})`;
  showMdPatchToast(summary, appliedItems);

  const hasScadChange = appliedItems.some((i) => isScadFilePath(i.targetPath));
  if (
    !skipAutoRender &&
    hasScadChange &&
    autoRenderCb.checked &&
    !isGodotPlaying
  ) {
    compileAndRender(getEditorContent());
  }
}

function openPatchModal({ initialPatchText = "", clipboardNotice = "" } = {}) {
  const content = editorEl.value;
  const ctx = getMdFilesContext(content);
  const isRawScad = !ctx.isMd || ctx.allFiles.length === 0;
  const baseScadName = stripModelExtension(getDownloadName()) || "main";
  const targetScadName = `${baseScadName}.scad`;

  openMdPatchModal({
    currentMd: content,
    currentFilesMap: ctx.filesMap,
    preferredTargetFile: entryFileSelect.value || currentEntryFile,
    initialPatchText,
    clipboardNotice,
    isRawScad,
    targetScadName,
    onApply: async ({ mode, updatedMd, appliedItems }) => {
      if (mode === "replace") {
        await applyMdEditWithHistory({
          nextContent: updatedMd,
          snapshotLabel: "Before replace",
          preserveName: backendSelectEl.value !== "",
          fullReplace: true,
        });
      } else {
        await applyMdEditWithHistory({
          nextContent: updatedMd,
          appliedItems,
          snapshotLabel: "Before patch",
          preserveName: true,
        });
      }
      const visibleActionBtn =
        patchMdBtn && patchMdBtn.style.display !== "none"
          ? patchMdBtn
          : pasteMdFileBtn;
      flashMdActionButton(
        visibleActionBtn,
        mode === "replace" ? "✅ Replaced!" : "✅ Patched!",
      );
    },
  });
}

if (patchMdBtn) {
  patchMdBtn.addEventListener("click", () => {
    openPatchModal();
  });
}

if (mdPatchCloseBtn) {
  mdPatchCloseBtn.addEventListener("click", hideMdPatchToast);
}

if (mdPatchUndoBtn) {
  mdPatchUndoBtn.addEventListener("click", async () => {
    if (!lastPatchUndoState) return;
    const undo = lastPatchUndoState;
    lastPatchUndoState = null;

    isRestoringWorkspace = true;
    try {
      editorEl.value = undo.content;
      modelNameInputEl.value = undo.name;
      currentEntryFile = undo.entryFile;
      currentEntryScadFile = undo.entryScadFile;
    } finally {
      isRestoringWorkspace = false;
    }

    await syncNamedLocalModelContent();
    syncMdFilesUi(editorEl.value);
    checkChanges();
    saveWorkspaceImmediate();
    hideMdPatchToast();
    if (autoRenderCb.checked && !isGodotPlaying) {
      compileAndRender(getEditorContent());
    }
  });
}

if (mdPatchDiffBtn) {
  mdPatchDiffBtn.addEventListener("click", () => {
    openVersionCompareModal({
      activeModelId: activeLocalModelId,
      selectedVersionId: lastPatchUndoState?.preVersionId || "",
      currentName: modelNameInputEl.value,
      currentContent: editorEl.value,
      currentEntryFile,
      fetchDependencies: fetchDependenciesWrapper,
      onRestore: async (snapshot) => {
        if (!snapshot) return;
        await applyMdEditWithHistory({
          nextContent: snapshot.content,
          snapshotLabel: "Before restore",
          preserveName: true,
          fullReplace: true,
        });
      },
    });
  });
}

if (pasteMdFileBtn) {
  pasteMdFileBtn.addEventListener("click", async () => {
    let text = null;
    try {
      text = await navigator.clipboard.readText();
    } catch (err) {
      alert(
        "Failed to read clipboard: " +
          (err?.message ||
            "Permission denied. Use Ctrl+V / Cmd+V directly in the editor."),
      );
      return;
    }

    await applyMdEditWithHistory({
      nextContent: text,
      snapshotLabel: "Before paste",
      preserveName: false,
      fullReplace: true,
    });
    const visibleActionBtn =
      patchMdBtn && patchMdBtn.style.display !== "none"
        ? patchMdBtn
        : pasteMdFileBtn;
    flashMdActionButton(visibleActionBtn, "✅ Pasted!");
  });
}

// --- Prompt Logic ---
const promptHelpTextEl = promptPanel?.querySelector(".help-text");
if (promptUiContainer) {
  promptUiContainer.innerHTML = PROMPT_UI_HTML;
  setupPromptToggles(promptUiContainer, "scad_editor_prompt_settings", {
    helpTextEl: promptHelpTextEl,
    descEl: promptDescEl,
  });
}

copyPromptBtn.onclick = async () => {
  const desc = promptDescEl.value.trim();
  const promptText = buildPromptFromUI(promptUiContainer, desc);

  try {
    await navigator.clipboard.writeText(promptText);
    const originalText = copyPromptBtn.innerText;
    copyPromptBtn.innerText = "✅ Copied!";
    setTimeout(() => {
      copyPromptBtn.innerText = originalText;
    }, 2000);
  } catch (err) {
    alert("Failed to copy clipboard: " + err);
  }
};

let copyRefinementTimer = null;
if (copyRefinementBtn) {
  copyRefinementBtn.onclick = async () => {
    const projectContent = getEditorContent();
    if (!projectContent.trim()) return;

    const desc = promptDescEl ? promptDescEl.value.trim() : "";
    const refinementPrompt = buildRefinementPromptFromUI(
      promptUiContainer,
      projectContent,
      {
        refinementRequest: desc,
      },
    );

    try {
      await navigator.clipboard.writeText(refinementPrompt);
      if (!copyRefinementBtn.dataset.originalText) {
        copyRefinementBtn.dataset.originalText = copyRefinementBtn.innerText;
      }
      copyRefinementBtn.innerText = "✅ Copied!";
      clearTimeout(copyRefinementTimer);
      copyRefinementTimer = setTimeout(() => {
        copyRefinementBtn.innerText =
          copyRefinementBtn.dataset.originalText || "🩹 Copy Refinement Prompt";
      }, 2000);
    } catch (err) {
      alert("Failed to copy clipboard: " + err);
    }
  };
}

// --- OpenAI-Compatible Direct Generation ---
const AI_SETTINGS_STORAGE_KEY = "scad_editor_ai_settings_v1";
let aiAbortController = null;
let aiGenerating = false;
let aiAttachedScreenshots = [];

function loadAiSettings() {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function getAgentMaxItersValue() {
  const parsed = parseInt(
    aiAgentMaxItersEl ? aiAgentMaxItersEl.value : "3",
    10,
  );
  if (!Number.isFinite(parsed)) return 3;
  return Math.max(1, Math.min(8, parsed));
}

function syncAgentModeUi() {
  if (aiAgentItersLabel && aiAgentCb) {
    aiAgentItersLabel.style.display = aiAgentCb.checked ? "flex" : "none";
  }
}

function saveAiSettings() {
  try {
    const isSettingsOpen =
      aiSettingsPanelEl && aiSettingsPanelEl.style.display !== "none";
    localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        baseUrl: aiBaseUrlEl ? aiBaseUrlEl.value.trim() : "",
        apiKey: aiApiKeyEl ? aiApiKeyEl.value : "",
        model: aiModelEl ? aiModelEl.value.trim() : "",
        stream: aiStreamCb ? aiStreamCb.checked : true,
        autoScreenshot: aiAutoScreenshotCb ? aiAutoScreenshotCb.checked : false,
        includeRef: aiIncludeRefCb ? aiIncludeRefCb.checked : false,
        agentMode: aiAgentCb ? aiAgentCb.checked : false,
        agentMaxIters: getAgentMaxItersValue(),
        settingsOpen: isSettingsOpen,
      }),
    );
  } catch {}
}

function setAiSettingsVisible(visible) {
  if (!aiSettingsPanelEl || !aiSettingsToggleBtn) return;
  aiSettingsPanelEl.style.display = visible ? "flex" : "none";
  aiSettingsToggleBtn.setAttribute("aria-expanded", String(visible));
  aiSettingsToggleBtn.classList.toggle("is-open", Boolean(visible));
}

function setAiStatus(
  badgeText,
  badgeKind = "",
  detailText = "",
  isError = false,
) {
  if (aiStatusBadgeEl) {
    aiStatusBadgeEl.textContent = badgeText;
    aiStatusBadgeEl.className = "ai-status-badge";
    if (badgeKind) {
      aiStatusBadgeEl.classList.add(`is-${badgeKind}`);
    }
  }
  if (aiStatusTextEl) {
    aiStatusTextEl.textContent = detailText;
    aiStatusTextEl.classList.toggle("is-error", Boolean(isError));
  }
  if (aiOutputBoxEl && (detailText || isError)) {
    aiOutputBoxEl.style.display = "flex";
  }
}

function setAiGeneratingState(running) {
  aiGenerating = Boolean(running);
  if (aiGenerateBtn) aiGenerateBtn.disabled = aiGenerating;
  if (aiRefineBtn) {
    aiRefineBtn.disabled = aiGenerating;
    const hasContent = editorEl.value.trim().length > 0;
    aiRefineBtn.style.display = hasContent && !aiGenerating ? "flex" : "none";
  }
  if (aiFetchModelsBtn) aiFetchModelsBtn.disabled = aiGenerating;
  if (aiSnapScreenshotBtn) aiSnapScreenshotBtn.disabled = aiGenerating;
  if (aiAddImageBtn) aiAddImageBtn.disabled = aiGenerating;
  if (aiAgentCb) aiAgentCb.disabled = aiGenerating;
  if (aiAgentMaxItersEl) aiAgentMaxItersEl.disabled = aiGenerating;
  if (aiStopBtn) aiStopBtn.style.display = aiGenerating ? "flex" : "none";
}

function updateAiStreamPreview(reasoning, content) {
  if (!aiOutputBoxEl || !aiStreamPreviewEl) return;
  const parts = [];
  if (reasoning) parts.push(`[Thinking]\n${reasoning}`);
  if (content) parts.push(content);
  aiStreamPreviewEl.textContent = parts.join("\n\n");
  aiStreamPreviewEl.scrollTop = aiStreamPreviewEl.scrollHeight;
}

function getAiReferenceFilesFromEditor() {
  const code = getEditorContent();
  if (!code || !code.trim()) return [];
  const ctx = getMdFilesContext(code);
  if (ctx.isMd && ctx.allFiles.length > 0) {
    const scadFiles = ctx.allFiles.filter((f) => isScadFilePath(f));
    if (scadFiles.length > 0) {
      return scadFiles.map((f) => ({ path: f, content: ctx.filesMap[f] }));
    }
    return ctx.allFiles.map((f) => ({ path: f, content: ctx.filesMap[f] }));
  }
  const baseName = stripModelExtension(getDownloadName()) || "reference";
  return [{ path: `${baseName}.scad`, content: code }];
}

(function initAiSettingsUi() {
  const saved = loadAiSettings();
  if (saved) {
    if (aiBaseUrlEl && typeof saved.baseUrl === "string") {
      aiBaseUrlEl.value = saved.baseUrl;
    }
    if (aiApiKeyEl && typeof saved.apiKey === "string") {
      aiApiKeyEl.value = saved.apiKey;
    }
    if (aiModelEl && typeof saved.model === "string") {
      aiModelEl.value = saved.model;
    }
    if (aiStreamCb && typeof saved.stream === "boolean") {
      aiStreamCb.checked = saved.stream;
    }
    if (aiAutoScreenshotCb && typeof saved.autoScreenshot === "boolean") {
      aiAutoScreenshotCb.checked = saved.autoScreenshot;
    }
    if (aiIncludeRefCb && typeof saved.includeRef === "boolean") {
      aiIncludeRefCb.checked = saved.includeRef;
    }
    if (aiAgentCb && typeof saved.agentMode === "boolean") {
      aiAgentCb.checked = saved.agentMode;
    }
    if (aiAgentMaxItersEl && saved.agentMaxIters !== undefined) {
      aiAgentMaxItersEl.value = String(
        Math.max(1, Math.min(8, parseInt(saved.agentMaxIters, 10) || 3)),
      );
    }
    const defaultOpen = !saved.baseUrl;
    setAiSettingsVisible(
      typeof saved.settingsOpen === "boolean"
        ? saved.settingsOpen
        : defaultOpen,
    );
  } else {
    if (aiBaseUrlEl) aiBaseUrlEl.value = "http://localhost:11434/v1";
    setAiSettingsVisible(true);
  }
  syncAgentModeUi();

  if (aiAgentCb) {
    aiAgentCb.addEventListener("change", syncAgentModeUi);
  }

  for (const el of [
    aiBaseUrlEl,
    aiApiKeyEl,
    aiModelEl,
    aiStreamCb,
    aiAutoScreenshotCb,
    aiIncludeRefCb,
    aiAgentCb,
    aiAgentMaxItersEl,
  ]) {
    if (el) {
      el.addEventListener("change", saveAiSettings);
      if (el.tagName === "INPUT" && el.type !== "checkbox") {
        el.addEventListener("input", saveAiSettings);
      }
    }
  }
})();

if (aiSettingsToggleBtn) {
  aiSettingsToggleBtn.addEventListener("click", () => {
    const isOpen =
      aiSettingsPanelEl && aiSettingsPanelEl.style.display !== "none";
    setAiSettingsVisible(!isOpen);
    saveAiSettings();
  });
}

if (aiOutputClearBtn && aiOutputBoxEl) {
  aiOutputClearBtn.addEventListener("click", () => {
    aiOutputBoxEl.style.display = "none";
  });
}

if (aiFetchModelsBtn) {
  aiFetchModelsBtn.addEventListener("click", async () => {
    const baseUrl = aiBaseUrlEl ? aiBaseUrlEl.value.trim() : "";
    const apiKey = aiApiKeyEl ? aiApiKeyEl.value : "";
    if (!baseUrl) {
      setAiSettingsVisible(true);
      setAiStatus("Error", "error", "Enter a Server Base URL first.", true);
      if (aiBaseUrlEl) aiBaseUrlEl.focus();
      return;
    }

    const origText = aiFetchModelsBtn.innerText;
    aiFetchModelsBtn.disabled = true;
    aiFetchModelsBtn.innerText = "⏳";
    setAiStatus("Fetching...", "running", `Querying ${baseUrl}/models...`);

    try {
      const models = await fetchOpenAiModels({ baseUrl, apiKey });
      if (aiModelsDatalistEl) {
        aiModelsDatalistEl.innerHTML = "";
        for (const id of models) {
          const opt = document.createElement("option");
          opt.value = id;
          aiModelsDatalistEl.appendChild(opt);
        }
      }
      if (models.length > 0 && aiModelEl && !aiModelEl.value.trim()) {
        aiModelEl.value = models[0];
        saveAiSettings();
      }
      setAiStatus(
        `${models.length} model${models.length === 1 ? "" : "s"}`,
        "success",
        models.length > 0
          ? `Loaded ${models.length} model(s): ${models.slice(0, 6).join(", ")}${models.length > 6 ? "..." : ""}`
          : "Connected, but server returned 0 models.",
      );
    } catch (err) {
      setAiStatus("Error", "error", err?.message || String(err), true);
    } finally {
      aiFetchModelsBtn.disabled = false;
      aiFetchModelsBtn.innerText = origText;
    }
  });
}

if (aiStopBtn) {
  aiStopBtn.addEventListener("click", () => {
    if (aiAbortController) {
      aiAbortController.abort();
    }
  });
}

function resizeCanvasToPngDataUrl(sourceCanvas, maxDim = 1024) {
  const srcW = sourceCanvas.width || 1;
  const srcH = sourceCanvas.height || 1;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));
  if (scale === 1) {
    return sourceCanvas.toDataURL("image/png");
  }
  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext("2d");
  ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
  return out.toDataURL("image/png");
}

function resizeImageDataUrl(dataUrl, maxDim = 1024) {
  return new Promise((resolve) => {
    if (!dataUrl || typeof Image === "undefined") {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width || 1;
      const h = img.naturalHeight || img.height || 1;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const out = document.createElement("canvas");
      out.width = targetW;
      out.height = targetH;
      const ctx = out.getContext("2d");
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(out.toDataURL("image/png"));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function captureGodotScreenshotDataUrl(timeoutMs = 2500) {
  if (!isGodotPlaying || !godotIframe || !godotIframe.contentWindow) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pendingGodotScreenshotResolvers = pendingGodotScreenshotResolvers.filter(
        (fn) => fn !== finish,
      );
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    pendingGodotScreenshotResolvers.push(finish);
    godotIframe.contentWindow.postMessage({ type: "CAPTURE_SCREENSHOT" }, "*");
  });
}

async function captureActiveViewportDataUrl() {
  if (isGodotPlaying) {
    const rawGodotUrl = await captureGodotScreenshotDataUrl();
    if (!rawGodotUrl) return null;
    return resizeImageDataUrl(rawGodotUrl, 1024);
  }
  if (!currentMesh || !renderer || !renderer.domElement) {
    return null;
  }
  const isPT = Boolean(
    pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer,
  );
  if (isPT) {
    viewerCtx.renderPathTracerSample();
  } else {
    syncMainEnvironmentVisibility(false);
    viewerCtx.render();
  }
  return resizeCanvasToPngDataUrl(renderer.domElement, 1024);
}

function renderAttachedScreenshots() {
  if (!aiScreenshotsStripEl) return;
  aiScreenshotsStripEl.replaceChildren();
  if (aiAttachedScreenshots.length === 0) {
    aiScreenshotsStripEl.style.display = "none";
    return;
  }

  aiScreenshotsStripEl.style.display = "flex";
  for (const item of aiAttachedScreenshots) {
    const card = document.createElement("div");
    card.className = "ai-screenshot-card";

    const img = document.createElement("img");
    img.src = item.dataUrl;
    img.alt = item.label;
    img.title = item.label;

    const label = document.createElement("span");
    label.className = "ai-screenshot-label";
    label.textContent = item.label;
    label.title = item.label;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "ai-screenshot-remove";
    removeBtn.textContent = "✕";
    removeBtn.title = "Remove screenshot";
    removeBtn.addEventListener("click", () => {
      aiAttachedScreenshots = aiAttachedScreenshots.filter(
        (s) => s.id !== item.id,
      );
      renderAttachedScreenshots();
    });

    card.append(img, label, removeBtn);
    aiScreenshotsStripEl.appendChild(card);
  }
}

function addAttachedScreenshot(dataUrl, label = "Viewport") {
  if (!dataUrl) return;
  aiAttachedScreenshots.push({
    id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    dataUrl,
    label,
  });
  renderAttachedScreenshots();
}

function readImageBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () =>
      reject(reader.error || new Error("Failed reading image"));
    reader.readAsDataURL(blob);
  });
}

if (aiSnapScreenshotBtn) {
  aiSnapScreenshotBtn.addEventListener("click", async () => {
    const origText = aiSnapScreenshotBtn.innerText;
    aiSnapScreenshotBtn.disabled = true;
    aiSnapScreenshotBtn.innerText = "⏳";
    try {
      const dataUrl = await captureActiveViewportDataUrl();
      if (!dataUrl) {
        setAiStatus(
          "No Viewport",
          "error",
          "Nothing is rendered in the 3D/Godot viewport to capture.",
          true,
        );
        return;
      }
      const label = isGodotPlaying ? "Godot" : "Viewport";
      addAttachedScreenshot(dataUrl, label);
      setAiStatus(
        `${aiAttachedScreenshots.length} image${aiAttachedScreenshots.length === 1 ? "" : "s"}`,
        "success",
        `Attached ${label} screenshot (${aiAttachedScreenshots.length} total).`,
      );
    } finally {
      aiSnapScreenshotBtn.disabled = false;
      aiSnapScreenshotBtn.innerText = origText;
    }
  });
}

if (aiAddImageBtn && aiImageFileInput) {
  aiAddImageBtn.addEventListener("click", () => {
    aiImageFileInput.value = "";
    aiImageFileInput.click();
  });

  aiImageFileInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      try {
        const rawUrl = await readImageBlobAsDataUrl(file);
        const scaled = await resizeImageDataUrl(rawUrl, 1024);
        addAttachedScreenshot(scaled, file.name || "Image");
      } catch (err) {
        setAiStatus("Error", "error", err?.message || String(err), true);
      }
    }
  });
}

if (promptDescEl) {
  promptDescEl.addEventListener("paste", async (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItems = items.filter((item) => item.type.startsWith("image/"));
    if (imageItems.length === 0) return;

    for (const item of imageItems) {
      const file = item.getAsFile();
      if (!file) continue;
      try {
        const rawUrl = await readImageBlobAsDataUrl(file);
        const scaled = await resizeImageDataUrl(rawUrl, 1024);
        addAttachedScreenshot(scaled, "Pasted");
      } catch {}
    }
  });
}

function buildAgenticSceneSummary() {
  if (!currentMesh) return "";
  const box = computeModelBounds(currentMesh, currentAnimations);
  const parts = [];
  if (box && !box.isEmpty()) {
    const size = new THREE.Vector3();
    box.getSize(size);
    parts.push(
      `Bounding Box (glTF Y-up: W x H x D): ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} (min=[${box.min.x.toFixed(2)}, ${box.min.y.toFixed(2)}, ${box.min.z.toFixed(2)}], max=[${box.max.x.toFixed(2)}, ${box.max.y.toFixed(2)}, ${box.max.z.toFixed(2)}])`,
    );
  }
  const tree = sceneInspector.getTreeData?.();
  if (tree?.stats) {
    parts.push(
      `Scene Stats: ${tree.stats.totalMeshes} mesh(es), ${tree.stats.totalTriangles} triangles, ${tree.stats.totalLights} light(s), ${tree.stats.totalCameras} camera(s)`,
    );
  }
  if (currentAnimations.length > 0) {
    parts.push(
      `Animations (${currentAnimations.length}): ${currentAnimations.map((a) => `${a.name || "Clip"} (${(a.duration || 0).toFixed(2)}s)`).join(", ")}`,
    );
  }
  return parts.join("\n");
}

function captureAgenticViewportSnapshots() {
  if (isGodotPlaying) {
    return captureGodotScreenshotDataUrl().then(async (rawUrl) => {
      if (!rawUrl) return [];
      const dataUrl = await resizeImageDataUrl(rawUrl, 1024);
      return dataUrl ? [{ label: "Godot Runtime Viewport", dataUrl }] : [];
    });
  }

  if (!currentMesh || !renderer || !renderer.domElement) {
    return Promise.resolve([]);
  }

  const worldBox = computeModelBounds(currentMesh, currentAnimations);
  if (!worldBox || worldBox.isEmpty()) {
    return Promise.resolve([]);
  }

  const savedPos = camera.position.clone();
  const savedQuat = camera.quaternion.clone();
  const savedNear = camera.near;
  const savedFar = camera.far;
  const savedTarget = controls.target.clone();
  const savedControlsEnabled = controls.enabled;
  const savedActiveCamera = activeCamera;
  const savedRenderPassCam = renderPass.camera;
  const savedFog = scene.fog;
  const savedDirPos = dirLight.position.clone();
  const wasPathTracing = Boolean(
    pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer,
  );

  const center = worldBox.getCenter(new THREE.Vector3());
  const size = worldBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 10;
  const fov = camera.fov * (Math.PI / 180);
  let distance = maxDim / (2 * Math.tan(fov / 2));
  if (camera.aspect < 1) distance /= camera.aspect;
  distance *= 1.55;

  const viewSpecs = [
    { label: "Front-Right 3/4 view", dir: [0.8, 0.7, -0.8] },
    { label: "Back-Left 3/4 view", dir: [-0.85, 0.55, 0.85] },
    { label: "Top-Front view", dir: [0.0, 1.15, -0.45] },
  ];

  const snapshots = [];

  try {
    activeCamera = camera;
    renderPass.camera = camera;
    controls.enabled = false;
    camera.near = Math.max(0.01, maxDim * 0.01);
    camera.far = Math.max(2000, distance * 10);
    camera.updateProjectionMatrix();
    sceneInspector.setHighlightVisible(false);
    if (wasPathTracing) {
      viewerCtx.applyPathTracingBackground(false);
    }
    viewerCtx.syncEnvironmentVisibility({
      isPathTracing: false,
      showGrid: true,
      sceneHasLights,
      useCustomLights: lightsCb ? lightsCb.checked : true,
    });

    for (const spec of viewSpecs) {
      const offset = new THREE.Vector3(
        spec.dir[0],
        spec.dir[1],
        spec.dir[2],
      ).multiplyScalar(distance);
      camera.position.copy(center).add(offset);
      camera.lookAt(center);
      controls.target.copy(center);
      camera.updateMatrixWorld(true);
      viewerCtx.render();
      snapshots.push({
        label: spec.label,
        dataUrl: resizeCanvasToPngDataUrl(renderer.domElement, 768),
      });
    }
  } finally {
    camera.position.copy(savedPos);
    camera.quaternion.copy(savedQuat);
    camera.near = savedNear;
    camera.far = savedFar;
    camera.updateProjectionMatrix();
    controls.target.copy(savedTarget);
    controls.enabled = savedControlsEnabled;
    activeCamera = savedActiveCamera;
    renderPass.camera = savedRenderPassCam;
    scene.fog = savedFog;
    dirLight.position.copy(savedDirPos);
    controls.update();
    if (wasPathTracing) {
      viewerCtx.applyPathTracingBackground(true);
    }
    syncMainEnvironmentVisibility();
    sceneInspector.setHighlightVisible(!wasPathTracing);
    viewerCtx.render();
  }

  return Promise.resolve(snapshots);
}

async function applyAiRefinementOutput({
  rawOutput,
  currentContent,
  snapshotLabel,
  toastPrefix = "🩹 Refined",
  modelUsed = "",
  fallbackSuffix = "",
  openModalOnFailure = true,
  skipAutoRender = false,
} = {}) {
  const ctx = getMdFilesContext(currentContent);
  const currentIsRawScad = !ctx.isMd || ctx.allFiles.length === 0;

  if (currentIsRawScad) {
    const baseScadName = stripModelExtension(getDownloadName()) || "main";
    const targetScadName = `${baseScadName}.scad`;
    const analysis = analyzeScadPatch(currentContent, rawOutput, {
      targetPath: targetScadName,
    });
    const item = analysis.items[0];

    if (!item || item.action === "error") {
      const errDetail = item?.error || "Patch requires manual review.";
      if (openModalOnFailure) {
        if (tabEditorBtn) tabEditorBtn.click();
        openPatchModal({
          initialPatchText: rawOutput,
          clipboardNotice:
            "AI refinement could not be applied automatically. Review or edit the patch below.",
        });
        setAiStatus("Review Patch", "error", errDetail, true);
      }
      return { ok: false, unchanged: false, patchError: errDetail };
    }

    if (item.action === "unchanged") {
      return {
        ok: true,
        unchanged: true,
        summary: "AI output matches current SCAD.",
      };
    }

    await applyMdEditWithHistory({
      nextContent: item.newContent,
      appliedItems: [item],
      snapshotLabel,
      preserveName: true,
      skipAutoRender,
      toastSummary: `${toastPrefix} ${item.targetPath}${modelUsed ? ` (${modelUsed})` : ""}`,
    });
    return {
      ok: true,
      unchanged: false,
      summary: `Updated ${item.targetPath}${fallbackSuffix}.`,
    };
  }

  const analysis = analyzeMarkdownPatch(currentContent, rawOutput, {
    existingFilesMap: ctx.filesMap,
  });
  const hasErrors = analysis.items.some((i) => i.action === "error");

  if (analysis.items.length === 0 || hasErrors) {
    const errSummary = hasErrors
      ? analysis.items
          .filter((i) => i.action === "error")
          .map((i) => `${i.targetPath}: ${i.error}`)
          .join("\n")
      : "No ### filepath blocks detected in AI response.";
    if (openModalOnFailure) {
      if (tabEditorBtn) tabEditorBtn.click();
      openPatchModal({
        initialPatchText: rawOutput,
        clipboardNotice: hasErrors
          ? "Some AI patch hunks failed to match cleanly. Review or edit below."
          : "No ### filepath blocks detected in AI response. Choose a mode or edit below.",
      });
      setAiStatus(
        "Review Patch",
        "error",
        hasErrors
          ? "Patch had unmatched hunks — opened Patcher."
          : "No ### filepath blocks detected — opened Patcher.",
        true,
      );
    }
    return { ok: false, unchanged: false, patchError: errSummary };
  }

  if (analysis.isLikelyFullProjectReplacement) {
    const unwrapped = unwrapMarkdownCodeResponse(rawOutput, {
      isRawScad: false,
    });
    await applyMdEditWithHistory({
      nextContent: unwrapped,
      snapshotLabel,
      preserveName: true,
      fullReplace: true,
      skipAutoRender,
      toastSummary: `${toastPrefix} project${modelUsed ? ` (${modelUsed})` : ""}`,
    });
    return {
      ok: true,
      unchanged: false,
      summary: `Replaced project with AI output${fallbackSuffix}.`,
    };
  }

  const { updatedMd, appliedItems } = applyMarkdownPatchPlan(
    currentContent,
    analysis.items,
  );

  if (appliedItems.length === 0) {
    return {
      ok: true,
      unchanged: true,
      summary: "AI patch resulted in no changes.",
    };
  }

  await applyMdEditWithHistory({
    nextContent: updatedMd,
    appliedItems,
    snapshotLabel,
    preserveName: true,
    skipAutoRender,
  });
  return {
    ok: true,
    unchanged: false,
    summary: `Applied AI patch to ${appliedItems.length} file(s)${fallbackSuffix}.`,
  };
}

async function evaluateCurrentEditorForAgent(signal) {
  const code = getEditorContent();
  const godotProject = parseGodotMarkdownProject(code);
  if (godotProject && isGodotPlaying) {
    const runRes = await launchGodotProjectAndWait(godotProject, signal);
    const shots = runRes.ok ? await captureAgenticViewportSnapshots() : [];
    const logsText = runRes.logsText || "";
    const hasLogErrors = /\[ERR\]|SCRIPT ERROR|ERROR:/i.test(logsText);
    return {
      isRawScad: false,
      isGodotRuntime: true,
      compileError: runRes.ok
        ? hasLogErrors
          ? "Godot runtime reported errors in logs."
          : ""
        : runRes.error || "Godot failed to start.",
      logsText: logsText.slice(-2000),
      sceneSummary: "",
      snapshots: shots,
    };
  }

  const compileRes = await compileAndRenderForAgent(code);
  const ctx = getMdFilesContext(code);
  const currentIsRawScad = !ctx.isMd || ctx.allFiles.length === 0;

  if (!compileRes.ok) {
    return {
      isRawScad: currentIsRawScad,
      isGodotRuntime: false,
      compileError: compileRes.error || "OpenSCAD compilation failed.",
      logsText: "",
      sceneSummary: "",
      snapshots: [],
    };
  }

  const snapshots = await captureAgenticViewportSnapshots();
  const sceneSummary = buildAgenticSceneSummary();
  return {
    isRawScad: currentIsRawScad,
    isGodotRuntime: false,
    compileError: "",
    logsText: "",
    sceneSummary,
    snapshots,
  };
}

async function runEditorAiRequest(mode) {
  if (aiGenerating) return;

  const baseUrl = aiBaseUrlEl ? aiBaseUrlEl.value.trim() : "";
  const apiKey = aiApiKeyEl ? aiApiKeyEl.value : "";
  const model = aiModelEl ? aiModelEl.value.trim() : "";
  const stream = aiStreamCb ? aiStreamCb.checked : true;
  const agentMode = Boolean(aiAgentCb && aiAgentCb.checked);
  const maxAgentRounds = getAgentMaxItersValue();
  const desc = promptDescEl ? promptDescEl.value.trim() : "";
  const projectContent = getEditorContent();

  if (!baseUrl) {
    setAiSettingsVisible(true);
    setAiStatus("Error", "error", "Server Base URL is required.", true);
    if (aiBaseUrlEl) aiBaseUrlEl.focus();
    return;
  }

  if (mode === "generate" && !desc) {
    setAiStatus(
      "Missing Prompt",
      "error",
      "Enter a description above before generating.",
      true,
    );
    if (promptDescEl) promptDescEl.focus();
    return;
  }

  if (mode === "refine") {
    if (!projectContent.trim()) {
      setAiStatus(
        "Empty Editor",
        "error",
        "Nothing in the editor to refine.",
        true,
      );
      return;
    }
    if (!desc) {
      setAiStatus(
        "Missing Request",
        "error",
        "Enter a refinement request describing what to change.",
        true,
      );
      if (promptDescEl) promptDescEl.focus();
      return;
    }
  }

  saveAiSettings();

  let messages;
  let isRawScad = false;
  if (mode === "generate") {
    const useRef = Boolean(aiIncludeRefCb && aiIncludeRefCb.checked);
    const referenceFiles = useRef ? getAiReferenceFilesFromEditor() : [];
    const built = buildPromptMessagesFromUI(promptUiContainer, desc, {
      referenceFiles,
    });
    messages = built.messages;
    isRawScad = built.isRawScad;
  } else {
    const refinementPrompt = buildRefinementPromptFromUI(
      promptUiContainer,
      projectContent,
      { refinementRequest: desc },
    );
    messages = [{ role: "user", content: refinementPrompt }];
  }

  const imagesToSend = aiAttachedScreenshots.map((s) => s.dataUrl);
  const hadManualScreenshots = imagesToSend.length > 0;
  const shouldAutoCapture =
    Boolean(aiAutoScreenshotCb && aiAutoScreenshotCb.checked) &&
    imagesToSend.length === 0 &&
    (mode === "refine" || Boolean(aiIncludeRefCb && aiIncludeRefCb.checked));

  aiAbortController = new AbortController();
  setAiGeneratingState(true);
  updateAiStreamPreview("", "");

  if (shouldAutoCapture) {
    setAiStatus("Capturing...", "running", "Capturing viewport screenshot...");
    const autoShot = await captureActiveViewportDataUrl();
    if (autoShot) {
      imagesToSend.push(autoShot);
    }
  }

  const imageNote =
    imagesToSend.length > 0
      ? ` with ${imagesToSend.length} image${imagesToSend.length === 1 ? "" : "s"}`
      : "";

  const runStreamingTurn = async (turnMessages, turnImages, badgeLabel) => {
    let latestReasoning = "";
    let latestContent = "";
    return generateWithOpenAi({
      baseUrl,
      apiKey,
      model,
      messages: turnMessages,
      images: turnImages,
      stream,
      signal: aiAbortController.signal,
      onFallbackTextOnly: () => {
        setAiStatus(
          "Retrying...",
          "running",
          "Server rejected image input; retrying in text-only mode...",
        );
      },
      onReasoning: (_chunk, fullReasoning) => {
        latestReasoning = fullReasoning;
        setAiStatus(
          badgeLabel,
          "running",
          `Reasoning (${fullReasoning.length} chars)...`,
        );
        updateAiStreamPreview(latestReasoning, latestContent);
      },
      onDelta: (_chunk, fullContent) => {
        latestContent = fullContent;
        setAiStatus(
          badgeLabel,
          "running",
          `Receiving response (${fullContent.length} chars)...`,
        );
        updateAiStreamPreview(latestReasoning, latestContent);
      },
    });
  };

  setAiStatus(
    agentMode
      ? `Agent 0/${maxAgentRounds}`
      : mode === "refine"
        ? "Refining..."
        : "Generating...",
    "running",
    `Sending request${imageNote} to ${model || "server"}...`,
  );

  try {
    const initialResult = await runStreamingTurn(
      messages,
      imagesToSend,
      agentMode
        ? `Agent 0/${maxAgentRounds}`
        : mode === "refine"
          ? "Refining..."
          : "Generating...",
    );

    updateAiStreamPreview(initialResult.reasoning, initialResult.content);

    if (hadManualScreenshots) {
      aiAttachedScreenshots = [];
      renderAttachedScreenshots();
    }

    if (!initialResult.content || !initialResult.content.trim()) {
      setAiStatus("Empty", "error", "AI returned an empty response.", true);
      return;
    }

    let visionDisabled = Boolean(initialResult.fellBackToTextOnly);
    const fallbackSuffix = visionDisabled ? " (text-only fallback)" : "";

    let lastPatchError = "";
    let needsFinalCompile = false;
    let initialSummary = "";

    if (mode === "generate") {
      const nextContent = unwrapMarkdownCodeResponse(initialResult.content, {
        isRawScad,
      });
      if (!nextContent.trim()) {
        setAiStatus(
          "Empty",
          "error",
          "Could not extract code from AI response.",
          true,
        );
        return;
      }

      if (isGodotPlaying && !agentMode) stopGodotPlayer({ skipCompile: true });
      await applyMdEditWithHistory({
        nextContent,
        snapshotLabel: "Before AI generate",
        preserveName: false,
        fullReplace: true,
        skipAutoRender: agentMode,
        toastSummary: `✨ Generated${initialResult.model ? ` (${initialResult.model})` : ""}`,
      });
      initialSummary = `Applied generated ${isRawScad ? "OpenSCAD model" : "project"} (${nextContent.split("\n").length} lines)${fallbackSuffix}.`;
      needsFinalCompile = true;
    } else {
      const applyRes = await applyAiRefinementOutput({
        rawOutput: initialResult.content,
        currentContent: projectContent,
        snapshotLabel: "Before AI refine",
        toastPrefix: "🩹 Refined",
        modelUsed: initialResult.model,
        fallbackSuffix,
        openModalOnFailure: !agentMode,
        skipAutoRender: agentMode,
      });

      if (!applyRes.ok) {
        if (!agentMode) return;
        lastPatchError = applyRes.patchError;
      } else if (applyRes.unchanged && !agentMode) {
        setAiStatus("No Changes", "success", applyRes.summary);
        return;
      } else {
        initialSummary = applyRes.summary;
        needsFinalCompile = !applyRes.unchanged;
      }
    }

    if (!agentMode) {
      if (tabEditorBtn) tabEditorBtn.click();
      setAiStatus(
        mode === "refine" ? "Refined" : "Done",
        "success",
        initialSummary,
      );
      return;
    }

    // --- Agentic Visual Inspection & Improvement Loop ---
    const conversationMessages = [
      ...stripImagesFromOlderTurns(messages, 0),
      { role: "assistant", content: initialResult.content },
    ];

    let completedRounds = 0;
    let finalMessage = initialSummary;
    let stoppedReason = "max_rounds";

    for (let round = 1; round <= maxAgentRounds; round++) {
      if (aiAbortController.signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      let evalResult = null;
      if (!lastPatchError) {
        setAiStatus(
          `Agent ${round}/${maxAgentRounds}`,
          "running",
          "Compiling & capturing multi-angle viewport feedback...",
        );
        evalResult = await evaluateCurrentEditorForAgent(
          aiAbortController.signal,
        );
        needsFinalCompile = false;

        if (visionDisabled && !evalResult.compileError) {
          stoppedReason = "no_vision";
          finalMessage =
            "Compiled cleanly (text-only model; visual inspection skipped).";
          break;
        }
      }

      const ctx = getMdFilesContext(getEditorContent());
      const currentIsRawScad = !ctx.isMd || ctx.allFiles.length === 0;

      const inspectionPrompt = buildAgenticInspectionPrompt({
        originalTask: desc,
        round,
        maxRounds: maxAgentRounds,
        isRawScad: evalResult ? evalResult.isRawScad : currentIsRawScad,
        isGodotRuntime: Boolean(evalResult?.isGodotRuntime),
        sceneSummary: evalResult?.sceneSummary || "",
        compileError: evalResult?.compileError || "",
        patchError: lastPatchError,
        logsText: evalResult?.logsText || "",
        imageLabels: (evalResult?.snapshots || []).map((s) => s.label),
        visionDisabled,
      });

      const prunedHistory = stripImagesFromOlderTurns(conversationMessages, 0);
      prunedHistory.push({ role: "user", content: inspectionPrompt });

      const roundImages =
        !visionDisabled && !lastPatchError && !evalResult?.compileError
          ? (evalResult?.snapshots || []).map((s) => s.dataUrl)
          : [];

      const imgNote =
        roundImages.length > 0
          ? ` with ${roundImages.length} view(s)`
          : lastPatchError || evalResult?.compileError
            ? " with error feedback"
            : "";

      setAiStatus(
        `Agent ${round}/${maxAgentRounds}`,
        "running",
        `Inspecting & improving${imgNote}...`,
      );

      const roundResult = await runStreamingTurn(
        prunedHistory,
        roundImages,
        `Agent ${round}/${maxAgentRounds}`,
      );

      if (roundResult.fellBackToTextOnly) {
        visionDisabled = true;
      }

      updateAiStreamPreview(roundResult.reasoning, roundResult.content);
      conversationMessages.length = 0;
      conversationMessages.push(
        ...stripImagesFromOlderTurns(prunedHistory, 0),
        { role: "assistant", content: roundResult.content },
      );

      if (!roundResult.content || !roundResult.content.trim()) {
        stoppedReason = "empty";
        finalMessage = `Stopped at step ${round}/${maxAgentRounds}: AI returned empty response.`;
        break;
      }

      const parsed = parseAgenticFeedbackResponse(roundResult.content);
      if (parsed.done) {
        completedRounds = round;
        stoppedReason = "approved";
        finalMessage =
          parsed.summary ||
          `AI approved the model after ${round} inspection step(s).`;
        break;
      }

      const applyRes = await applyAiRefinementOutput({
        rawOutput: roundResult.content,
        currentContent: getEditorContent(),
        snapshotLabel: `Before AI agent step ${round}`,
        toastPrefix: `🤖 Agent ${round}`,
        modelUsed: roundResult.model,
        fallbackSuffix: visionDisabled ? " (text-only)" : "",
        openModalOnFailure: false,
        skipAutoRender: true,
      });

      completedRounds = round;

      if (!applyRes.ok) {
        lastPatchError = applyRes.patchError;
        finalMessage = `Step ${round} patch failed; retrying...`;
        continue;
      }

      lastPatchError = "";
      if (applyRes.unchanged) {
        stoppedReason = "unchanged";
        finalMessage = `No further changes proposed at step ${round}/${maxAgentRounds}.`;
        break;
      }

      needsFinalCompile = true;
      finalMessage = applyRes.summary;
    }

    if (needsFinalCompile) {
      setAiStatus(
        "Compiling...",
        "running",
        "Rendering final agentic update...",
      );
      await evaluateCurrentEditorForAgent(aiAbortController.signal);
    }

    if (tabEditorBtn) tabEditorBtn.click();
    const badgeText =
      stoppedReason === "approved"
        ? `Done (${completedRounds}/${maxAgentRounds})`
        : stoppedReason === "no_vision"
          ? "Compiled"
          : `Done (${completedRounds || maxAgentRounds} steps)`;
    setAiStatus(badgeText, "success", finalMessage);
  } catch (err) {
    if (err?.name === "AbortError") {
      setAiStatus("Stopped", "", "Generation stopped by user.");
    } else {
      setAiStatus("Error", "error", err?.message || String(err), true);
    }
  } finally {
    aiAbortController = null;
    setAiGeneratingState(false);
  }
}

if (aiGenerateBtn) {
  aiGenerateBtn.addEventListener("click", () => runEditorAiRequest("generate"));
}

if (aiRefineBtn) {
  aiRefineBtn.addEventListener("click", () => runEditorAiRequest("refine"));
}

// --- SCAD Compilation ---
async function fetchDependenciesWrapper(code) {
  if (!isServerConnected) return {};
  return fetchDependencies(code, currentBackendUrl, null);
}

async function compileAndRenderForAgent(scadCode) {
  while (isCompiling && activeCompilePromise) {
    try {
      await activeCompilePromise;
    } catch {}
  }
  pendingCode = null;
  return compileAndRender(scadCode);
}

async function compileAndRender(scadCode) {
  if (typeof scadCode !== "string") return { ok: true, skipped: true };

  const mdCtx = syncMdFilesUi(scadCode);
  const godotProject = mdCtx.godotProject;
  if (godotProject) {
    isGodotProject = true;
    if (playGodotBtn) {
      playGodotBtn.style.display = "flex";
      playGodotBtn.innerText = isGodotPlaying
        ? GODOT_WEB_STOP_LABEL
        : GODOT_WEB_PLAY_LABEL;
    }
    if (downloadGodotZipBtn) {
      downloadGodotZipBtn.style.display = "flex";
    }
    syncDownloadMenuGroups();

    applyDerivedModelName(
      `${godotProject.projectName}.md`,
      pendingForceNameOverride,
    );
    pendingForceNameOverride = false;

    if (isEmbedMode && !isGodotPlaying) {
      launchGodotProject(godotProject);
      return { ok: true, skipped: true };
    }

    if (isGodotPlaying) {
      return { ok: true, skipped: true };
    }
  } else {
    isGodotProject = false;
    if (playGodotBtn) playGodotBtn.style.display = "none";
    if (downloadGodotZipBtn) downloadGodotZipBtn.style.display = "none";
    syncDownloadMenuGroups();
    if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
  }

  if (isGodotPlaying) {
    return { ok: true, skipped: true };
  }

  if (isCompiling) {
    pendingCode = scadCode;
    return { ok: true, pending: true };
  }

  const forceNameOverride = pendingForceNameOverride;
  pendingForceNameOverride = false;

  if (scadCode.trim() === "") {
    if (!isGodotProject) {
      applyDerivedModelName(null);
    }
    clearCurrentMesh();
    lastRenderTimeText = "";
    if (renderTimeEl) renderTimeEl.style.display = "none";
    return { ok: true, skipped: true };
  }

  let entryCode = scadCode;
  let extractedAdditionalFiles = {};
  let extractedFiles = null;

  const isMd = isMarkdownContent(scadCode);

  if (isMd) {
    const files = extractFilesFromMarkdown(scadCode);
    extractedFiles = files;
    const scadFiles = Object.keys(files).filter((f) => isScadFilePath(f));

    if (scadFiles.length > 0) {
      const targetFile =
        currentEntryFile && scadFiles.includes(currentEntryFile)
          ? currentEntryFile
          : currentEntryScadFile && scadFiles.includes(currentEntryScadFile)
            ? currentEntryScadFile
            : scadFiles[0];
      currentEntryScadFile = targetFile;
      entryCode = files[targetFile];
      for (const [fName, fContent] of Object.entries(files)) {
        if (fName !== targetFile) {
          extractedAdditionalFiles[fName] = fContent;
        }
      }
    } else if (files["main.scad"]) {
      entryCode = files["main.scad"];
    } else {
      clearCurrentMesh();
      lastRenderTimeText = "";
      if (renderTimeEl) renderTimeEl.style.display = "none";
      if (!isGodotProject) {
        const rootFolder = extractRootFolderFromMarkdownFiles(files);
        applyDerivedModelName(
          rootFolder ? `${rootFolder}.md` : null,
          forceNameOverride,
        );
      }
      return { ok: true, skipped: true };
    }
  }

  if (!isGodotProject) {
    const extractedName = extractModelNameFromScad(entryCode);
    let derivedName = null;
    if (extractedName) {
      derivedName =
        isMd && !extractedName.toLowerCase().endsWith(".md")
          ? extractedName + ".md"
          : extractedName;
    } else if (isMd && extractedFiles) {
      const rootFolder = extractRootFolderFromMarkdownFiles(extractedFiles);
      if (rootFolder) {
        derivedName = `${rootFolder}.md`;
      }
    }
    applyDerivedModelName(derivedName, forceNameOverride);
  }

  isCompiling = true;

  if (renderTimeEl) {
    renderTimeEl.style.display = "block";
    renderTimeEl.innerText = "Compiling...";
  }

  const startTime = performance.now();

  const runPromise = (async () => {
    try {
      const additionalFiles = await fetchDependenciesWrapper(entryCode);
      if (isGodotPlaying) return { ok: true, skipped: true };
      Object.assign(additionalFiles, extractedAdditionalFiles);

      const opts = {
        wasmUrl: wasmUrl,
        additionalFiles: additionalFiles,
      };

      const gltfData = await convertScadToGltf(entryCode, opts);
      if (isGodotPlaying) return { ok: true, skipped: true };
      currentGltfData = gltfData;
      await rebuildSceneFromGLTF(currentGltfData);
      if (isGodotPlaying) return { ok: true, skipped: true };

      const endTime = performance.now();
      lastRenderTimeText = `Rendered in ${((endTime - startTime) / 1000).toFixed(2)}s`;
      if (renderTimeEl) {
        renderTimeEl.innerText = lastRenderTimeText;
      }
      maybeCreateAutoVersion("Rendered");
      return { ok: true, error: null };
    } catch (e) {
      console.error(e);
      lastRenderTimeText = "Compilation failed";
      if (renderTimeEl && !isGodotPlaying) {
        renderTimeEl.innerText = lastRenderTimeText;
      }
      return { ok: false, error: e?.message || String(e) };
    } finally {
      isCompiling = false;
      activeCompilePromise = null;
      if (pendingCode !== null) {
        const codeToCompile = pendingCode;
        pendingCode = null;
        if (!isGodotPlaying) {
          compileAndRender(codeToCompile);
        }
      }
    }
  })();

  activeCompilePromise = runPromise;
  return runPromise;
}

function updateRenderButtonVisibility(scadViewerVisible = !isGodotPlaying) {
  if (!renderBtn) return;
  const autoRenderEnabled = Boolean(autoRenderCb && autoRenderCb.checked);
  renderBtn.style.display =
    scadViewerVisible && !autoRenderEnabled ? "" : "none";
}

renderBtn.onclick = () => compileAndRender(getEditorContent());

let renderTimeout;
editorEl.addEventListener("input", () => {
  syncMdFilesUi(editorEl.value);
  checkChanges();
  saveWorkspaceImmediate();
  scheduleAutoVersion();
  clearTimeout(renderTimeout);
  if (!autoRenderCb.checked || isGodotPlaying) {
    return;
  }
  renderTimeout = setTimeout(() => {
    if (!isGodotPlaying) {
      compileAndRender(getEditorContent());
    }
  }, 800);
});

autoRenderCb.addEventListener("change", () => {
  updateRenderButtonVisibility();
  if (autoRenderCb.checked && !isGodotPlaying) {
    compileAndRender(getEditorContent());
  }
});
updateRenderButtonVisibility();

loadScadBtn.onclick = () => {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".scad,.md";
  input.onchange = async (e) => {
    if (e.target.files && e.target.files.length > 0) {
      try {
        const file = e.target.files[0];
        const text = await file.text();
        await openModelInLocalStore({
          content: text,
          name: file.name,
          fallbackPrefix: "Local Model",
          versionLabel: "Loaded file",
        });
        checkChanges();
        if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
        compileAndRender(getEditorContent());
      } catch (err) {
        alert("Failed to read file: " + err.message);
      }
    }
  };
  input.click();
};

const DOWNLOAD_MENU_DEFAULT_LABEL = "⬇ Export ▾";

function isDownloadMenuOpen() {
  return Boolean(downloadMenuEl && downloadMenuEl.style.display !== "none");
}

function positionDownloadMenu() {
  if (!downloadMenuBtn || !downloadMenuEl) return;
  const rect = downloadMenuBtn.getBoundingClientRect();
  const menuRect = downloadMenuEl.getBoundingClientRect();
  const pad = 8;

  let left = rect.left;
  if (left + menuRect.width > window.innerWidth - pad) {
    left = Math.max(pad, rect.right - menuRect.width);
  }
  if (left < pad) left = pad;

  const spaceBelow = window.innerHeight - rect.bottom - pad;
  const spaceAbove = rect.top - pad;
  let top;
  if (spaceBelow >= menuRect.height || spaceBelow >= spaceAbove) {
    top = Math.min(rect.bottom + 4, window.innerHeight - menuRect.height - pad);
  } else {
    top = Math.max(pad, rect.top - menuRect.height - 4);
  }

  downloadMenuEl.style.left = `${Math.round(left)}px`;
  downloadMenuEl.style.top = `${Math.round(top)}px`;
}

function syncDownloadMenuGroups() {
  const isBtnVisible = (el) => Boolean(el && el.style.display !== "none");
  if (downloadGroupSourceEl) {
    const anySource =
      isBtnVisible(downloadScadBtn) ||
      isBtnVisible(downloadMdBtn) ||
      isBtnVisible(downloadHtmlBtn);
    downloadGroupSourceEl.style.display = anySource ? "flex" : "none";
  }
  if (downloadGroup3dEl) {
    const anyModel = isBtnVisible(exportGltfBtn) || isBtnVisible(export3mfBtn);
    downloadGroup3dEl.style.display = anyModel ? "flex" : "none";
  }
  if (downloadGroupProjectEl) {
    const anyProject =
      isBtnVisible(downloadProjectZipBtn) || isBtnVisible(downloadGodotZipBtn);
    downloadGroupProjectEl.style.display = anyProject ? "flex" : "none";
  }
}

function setDownloadMenuOpen(open) {
  if (!downloadMenuEl || !downloadMenuBtn) return;
  const shouldOpen = Boolean(open);
  if (shouldOpen) {
    syncDownloadMenuGroups();
    downloadMenuEl.style.display = "flex";
    positionDownloadMenu();
  } else {
    downloadMenuEl.style.display = "none";
  }
  downloadMenuBtn.setAttribute("aria-expanded", String(shouldOpen));
  downloadMenuBtn.classList.toggle("is-open", shouldOpen);
  if (!downloadMenuBtn.disabled) {
    downloadMenuBtn.innerText = shouldOpen
      ? "⬇ Export ▴"
      : DOWNLOAD_MENU_DEFAULT_LABEL;
  }
}

function setDownloadMenuBusy(label) {
  if (!downloadMenuBtn) return;
  downloadMenuBtn.disabled = true;
  downloadMenuBtn.innerText = label;
}

function clearDownloadMenuBusy() {
  if (!downloadMenuBtn) return;
  downloadMenuBtn.disabled = false;
  downloadMenuBtn.innerText = isDownloadMenuOpen()
    ? "⬇ Export ▴"
    : DOWNLOAD_MENU_DEFAULT_LABEL;
}

if (downloadMenuBtn && downloadMenuEl) {
  downloadMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setDownloadMenuOpen(!isDownloadMenuOpen());
  });
  downloadMenuEl.addEventListener("click", (e) => {
    const item = e.target.closest('button[role="menuitem"]');
    if (item && !item.disabled) {
      setDownloadMenuOpen(false);
    }
  });
  document.addEventListener("click", (e) => {
    if (
      isDownloadMenuOpen() &&
      !downloadMenuEl.contains(e.target) &&
      !downloadMenuBtn.contains(e.target)
    ) {
      setDownloadMenuOpen(false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isDownloadMenuOpen()) {
      setDownloadMenuOpen(false);
    }
  });
  window.addEventListener("resize", () => {
    if (isDownloadMenuOpen()) {
      positionDownloadMenu();
    }
  });
  if (leftPanelEl) {
    leftPanelEl.addEventListener("scroll", () => {
      if (isDownloadMenuOpen()) {
        setDownloadMenuOpen(false);
      }
    });
  }
}

downloadScadBtn.onclick = () => {
  const codeToSave = getEditorContent();
  const active = getActiveScadTarget(codeToSave);

  if (active) {
    if (!active.targetFile) return;
    downloadBlob(
      new Blob([active.scadContent], { type: "text/plain" }),
      `${active.baseName}.scad`,
    );
    return;
  }

  const baseName = stripModelExtension(getDownloadName()) || "model";
  downloadBlob(
    new Blob([codeToSave], { type: "text/plain" }),
    `${baseName}.scad`,
  );
};

if (downloadMdBtn) {
  downloadMdBtn.onclick = () => {
    const codeToSave = getEditorContent();
    const baseName = stripModelExtension(getDownloadName()) || "model";
    downloadBlob(
      new Blob([codeToSave], { type: "text/plain" }),
      `${baseName}.md`,
    );
  };
}

exportGltfBtn.onclick = () => {
  if (!currentGltfData) return;
  const dlName = getScadExportBaseName(getEditorContent());
  downloadBlob(
    new Blob([currentGltfData], { type: "application/octet-stream" }),
    `${dlName}.glb`,
  );
};

export3mfBtn.onclick = async () => {
  let scadCode = getEditorContent();
  if (!scadCode || scadCode.trim() === "") return;

  const originalText = export3mfBtn.innerText;
  export3mfBtn.innerText = "⏳ Exporting...";
  export3mfBtn.disabled = true;
  setDownloadMenuBusy("⏳ 3MF...");

  let entryCode = scadCode;
  let extractedAdditionalFiles = {};

  const isMd = isMarkdownContent(scadCode);

  if (isMd) {
    const files = extractFilesFromMarkdown(scadCode);
    const scadFiles = Object.keys(files).filter((f) => isScadFilePath(f));
    const targetFile =
      (currentEntryFile && scadFiles.includes(currentEntryFile)
        ? currentEntryFile
        : currentEntryScadFile && scadFiles.includes(currentEntryScadFile)
          ? currentEntryScadFile
          : scadFiles[0]) || "main.scad";

    if (files[targetFile]) {
      entryCode = files[targetFile];
    }
    for (const [fName, fContent] of Object.entries(files)) {
      if (fName !== targetFile) {
        extractedAdditionalFiles[fName] = fContent;
      }
    }
  }

  try {
    const additionalFiles = await fetchDependenciesWrapper(entryCode);
    Object.assign(additionalFiles, extractedAdditionalFiles);

    const opts = {
      wasmUrl: wasmUrl,
      additionalFiles: additionalFiles,
      lazyUnion: true,
    };

    const threeMfData = await convertScadTo3MF(entryCode, opts);
    const dlName = getScadExportBaseName(scadCode);

    downloadBlob(
      new Blob([threeMfData], { type: "application/octet-stream" }),
      `${dlName}.3mf`,
    );
  } catch (e) {
    console.error(e);
    alert("Failed to export 3MF: " + e.message);
  } finally {
    export3mfBtn.innerText = originalText;
    export3mfBtn.disabled = false;
    clearDownloadMenuBusy();
  }
};

function updateCaptureButtonState() {
  const { currentAction, isPlaying } = animController.getState();
  if (activeVideoRecorder) {
    captureImageBtn.innerText = "🔴 Rec...";
  } else if (currentAction && isPlaying) {
    captureImageBtn.innerText = "🎥 Video";
  } else {
    captureImageBtn.innerText = "📷 Image";
  }
}

captureImageBtn.onclick = () => {
  if (activeVideoRecorder) {
    activeVideoRecorder.stop();
    return;
  }

  const { mixer, currentAction, isPlaying } = animController.getState();
  if (currentAction && isPlaying) {
    const recorder = startAnimationVideoRecording({
      activeCamera,
      viewerCtx,
      viewerEl,
      mixer,
      currentAction,
      isPathTracing: Boolean(
        pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer,
      ),
      showGrid: !isEmbedMode && (showGridCb ? showGridCb.checked : true),
      sceneHasLights,
      useCustomLights: lightsCb ? lightsCb.checked : true,
      getBaseFilename: () => getScadExportBaseName(getEditorContent()),
      onFinished: () => {
        activeVideoRecorder = null;
        updateCaptureButtonState();
        if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
          resetPathTracerProgress();
        }
      },
    });
    if (recorder) {
      activeVideoRecorder = recorder;
      updateCaptureButtonState();
    } else {
      alert("Video recording is not supported in this browser.");
    }
  } else {
    captureNextFrame = true;
  }
};

// --- Share & HTML Export Logic ---
async function buildShareableContent() {
  const rawCode = editorEl.value;
  if (!rawCode.trim()) return "";

  // 1. Parse current editor content to see if it's already a bundle
  let filesToShare = {};
  const isMd = isMarkdownContent(rawCode);

  if (isMd) {
    filesToShare = extractFilesFromMarkdown(rawCode);
  } else {
    let mainName = modelNameInputEl.value.trim() || "main.scad";
    if (
      !mainName.toLowerCase().endsWith(".scad") &&
      !mainName.toLowerCase().endsWith(".md")
    ) {
      mainName += ".scad";
    }
    filesToShare[mainName] = rawCode;
  }

  // 2. Auto-fetch all dependencies automatically (if connected to local backend)
  const allCode = Object.values(filesToShare).join("\n");
  const additionalFiles = await fetchDependenciesWrapper(allCode);
  const addedDeps = Object.entries(additionalFiles).filter(
    ([depPath]) => !filesToShare[depPath],
  );

  // 3. Build the final string to encode
  if (addedDeps.length === 0) {
    return rawCode;
  }

  if (isMd) {
    let extraBlocks = "";
    for (const [depPath, depContent] of addedDeps) {
      const lang = getMarkdownLangFromPath(depPath);
      const fence = getSafeFenceForContent(depContent);
      extraBlocks += `### ${depPath}\n${fence}${lang}\n${depContent}\n${fence}\n\n`;
    }
    const sep = rawCode.endsWith("\n\n")
      ? ""
      : rawCode.endsWith("\n")
        ? "\n"
        : "\n\n";
    return rawCode + sep + extraBlocks;
  }

  const mainName = Object.keys(filesToShare)[0];
  const mainLang = getMarkdownLangFromPath(mainName);
  const mainFence = getSafeFenceForContent(rawCode);
  let finalCodeToEncode = `### ${mainName}\n${mainFence}${mainLang}\n${rawCode}\n${mainFence}\n\n`;
  for (const [depPath, depContent] of addedDeps) {
    const lang = getMarkdownLangFromPath(depPath);
    const fence = getSafeFenceForContent(depContent);
    finalCodeToEncode += `### ${depPath}\n${fence}${lang}\n${depContent}\n${fence}\n\n`;
  }
  return finalCodeToEncode;
}

if (downloadHtmlBtn) {
  downloadHtmlBtn.onclick = async () => {
    const rawCode = editorEl.value;
    if (!rawCode.trim()) return;

    const originalText = downloadHtmlBtn.innerText;
    downloadHtmlBtn.innerText = "⏳ Preparing...";
    downloadHtmlBtn.disabled = true;
    setDownloadMenuBusy("⏳ HTML...");

    try {
      const finalCodeToEncode = await buildShareableContent();
      const encoded = await encodeCode(finalCodeToEncode);
      const shouldEmbed = Boolean(embedShareCb && embedShareCb.checked);

      const frameUrlObj = new URL(window.location.href);
      frameUrlObj.search = "";
      if (shouldEmbed) {
        frameUrlObj.searchParams.set("embed", "1");
      }
      frameUrlObj.hash = shouldEmbed ? "embed-pm" : "pm";

      const rawModelName = modelNameInputEl.value.trim();
      const baseName = stripModelExtension(getDownloadName()) || "model";
      let displayTitle = stripModelExtension(rawModelName);
      displayTitle = displayTitle
        ? displayTitle
            .replace(/[-_]/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : "Scadify";

      const fallbackExt = isMarkdownContent(finalCodeToEncode)
        ? ".md"
        : ".scad";
      const html = buildEmbeddedHtmlDocument({
        encoded,
        name: rawModelName || `${baseName}${fallbackExt}`,
        title: displayTitle,
        frameUrl: frameUrlObj.toString(),
      });

      downloadBlob(new Blob([html], { type: "text/html" }), `${baseName}.html`);
    } catch (err) {
      console.error("Failed to export HTML:", err);
      alert("Failed to export HTML: " + (err?.message || err));
    } finally {
      downloadHtmlBtn.innerText = originalText;
      downloadHtmlBtn.disabled = false;
      clearDownloadMenuBusy();
    }
  };
}

shareBtn.onclick = async () => {
  const originalText = shareBtn.innerText;
  shareBtn.innerText = "⏳ Preparing...";
  shareBtn.disabled = true;

  let finalUrl = "";

  try {
    const rawCode = editorEl.value;
    const shouldEmbed = Boolean(embedShareCb && embedShareCb.checked);
    const url = new URL(window.location.href);

    if (shouldEmbed) {
      url.searchParams.set("embed", "1");
    } else {
      url.searchParams.delete("embed");
    }
    url.searchParams.delete("file");
    url.searchParams.delete("pm");

    if (!rawCode.trim()) {
      finalUrl = url.origin + url.pathname + url.search;
    } else {
      const finalCodeToEncode = await buildShareableContent();

      // 4. Compress and apply hash to URL
      const hash = await encodeCode(finalCodeToEncode);
      url.hash = hash;
      finalUrl = url.toString();
    }

    // 6. Trigger native Share or Clipboard
    if (navigator.share) {
      let rawName = modelNameInputEl.value.trim();
      if (rawName.toLowerCase().endsWith(".md")) {
        rawName = rawName.substring(0, rawName.length - 3);
      }
      const displayTitle = rawName
        ? rawName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
        : "Scadify";

      await navigator.share({
        title: displayTitle,
        url: finalUrl,
      });
      shareBtn.innerText = "✅ Shared!";
    } else {
      await navigator.clipboard.writeText(finalUrl);
      shareBtn.innerText = "✅ Copied Link!";
    }
  } catch (err) {
    if (err.name !== "AbortError") {
      try {
        await navigator.clipboard.writeText(finalUrl || window.location.href);
        shareBtn.innerText = "✅ Copied Link!";
      } catch (fallbackErr) {
        alert("Failed to share or copy link.");
      }
    }
  } finally {
    // Reset button after 2 seconds
    setTimeout(() => {
      shareBtn.innerText = originalText;
      shareBtn.disabled = false;
    }, 2000);
  }
};

function appendGodotLog(text, level = "info") {
  if (!godotLogsOutput || !text) return;
  const prefix = level === "error" ? "[ERR] " : "";
  godotLogsOutput.textContent += `${prefix}${text}\n`;
  godotLogsOutput.scrollTop = godotLogsOutput.scrollHeight;
  if (level === "error" && godotLogsDrawer) {
    godotLogsDrawer.style.display = "flex";
  }
}

function setScadViewerUiVisible(visible) {
  if (viewerEl) viewerEl.style.display = visible ? "" : "none";
  if (viewerControlsEl) viewerControlsEl.style.display = visible ? "" : "none";
  if (sceneInspector) sceneInspector.setViewerVisible(visible);
  if (renderTimeEl) {
    if (!visible) {
      renderTimeEl.style.display = "none";
    } else if (currentMesh && lastRenderTimeText) {
      renderTimeEl.style.display = "block";
      renderTimeEl.innerText = lastRenderTimeText;
    }
  }
  if (animControlsSection) {
    animControlsSection.style.display =
      visible &&
      currentMesh &&
      (currentAnimations.length > 0 || gltfCameras.length > 0)
        ? "flex"
        : "none";
  }
  updateRenderButtonVisibility(visible);
  if (exportGltfBtn) exportGltfBtn.style.display = visible ? "" : "none";
  if (export3mfBtn) export3mfBtn.style.display = visible ? "" : "none";
  syncDownloadMenuGroups();
  if (captureImageBtn) captureImageBtn.style.display = visible ? "" : "none";
  if (autoRenderCb?.parentElement) {
    autoRenderCb.parentElement.style.display = visible ? "" : "none";
  }
  if (pathTracingCb?.parentElement) {
    pathTracingCb.parentElement.style.display = visible ? "" : "none";
  }
}

function suspendScadViewer() {
  clearTimeout(renderTimeout);
  pendingCode = null;
  captureNextFrame = false;
  stopScadViewerLoop();
  clearCurrentMesh({ refreshPathTracer: false });
  currentAnimations = [];
  currentGltfData = null;
  gltfCameras = [];
  gltfLights = [];
  sceneHasLights = false;
  activeCamera = camera;
  controls.enabled = true;
  const lightsCbLabel = document.getElementById("lights-cb-label");
  if (lightsCbLabel) lightsCbLabel.style.display = "none";
  if (renderer.renderLists) renderer.renderLists.dispose();
}

function flushPendingGodotScreenshots(dataUrl = null) {
  if (pendingGodotScreenshotResolvers.length === 0) return;
  const resolvers = pendingGodotScreenshotResolvers;
  pendingGodotScreenshotResolvers = [];
  for (const resolve of resolvers) {
    resolve(dataUrl);
  }
}

function flushPendingGodotStartWaiters(result) {
  if (pendingGodotStartWaiters.length === 0) return;
  const waiters = pendingGodotStartWaiters;
  pendingGodotStartWaiters = [];
  for (const resolve of waiters) {
    resolve(result);
  }
}

function stopGodotPlayer(options = {}) {
  const { skipCompile = false } = options;
  godotRunToken++;
  isGodotPlaying = false;
  flushPendingGodotScreenshots(null);
  flushPendingGodotStartWaiters({ ok: false, error: "Godot player stopped." });
  if (godotIframe) {
    godotIframe.remove();
    godotIframe = null;
  }
  if (godotStatusOverlay) godotStatusOverlay.style.display = "none";
  if (godotLogsDrawer) godotLogsDrawer.style.display = "none";
  if (godotPanel) godotPanel.style.display = "none";
  setScadViewerUiVisible(true);
  if (playGodotBtn) playGodotBtn.innerText = GODOT_WEB_PLAY_LABEL;
  startScadViewerLoop();
  window.dispatchEvent(new Event("resize"));
  if (!skipCompile && !currentMesh) {
    const content = getEditorContent();
    const project = parseGodotMarkdownProject(content);
    const hasScad =
      !project || Object.keys(project.files).some((f) => isScadFilePath(f));
    if (content.trim() && hasScad) {
      compileAndRender(content);
    }
  }
}

async function launchGodotProject(project) {
  if (!project) return;
  const token = ++godotRunToken;

  if (godotIframe) {
    godotIframe.remove();
    godotIframe = null;
  }

  isGodotPlaying = true;
  suspendScadViewer();
  setScadViewerUiVisible(false);
  if (playGodotBtn) playGodotBtn.innerText = GODOT_WEB_STOP_LABEL;
  if (runnerPanel) runnerPanel.style.display = "none";
  if (godotPanel) godotPanel.style.display = "flex";
  if (godotLogsOutput) godotLogsOutput.textContent = "";
  if (godotStatusOverlay) {
    godotStatusOverlay.style.display = "block";
    godotStatusOverlay.innerText = "Preparing Godot project...";
  }

  try {
    const { pckBuffer, logs, compiledCount } = await compileGodotProjectToPck(
      project,
      {
        wasmUrl,
        scadCache: godotScadCache,
        onProgress: (msg) => {
          if (token === godotRunToken && godotStatusOverlay) {
            godotStatusOverlay.innerText = msg;
          }
        },
      },
    );

    if (token !== godotRunToken) return;

    logs.forEach((l) => appendGodotLog(l));
    appendGodotLog(
      `[Web] Packed ${project.projectName} (${compiledCount} SCAD model(s), ${(pckBuffer.byteLength / 1024).toFixed(1)} KB .pck)`,
    );

    if (godotStatusOverlay) {
      godotStatusOverlay.innerText = "Starting Godot Web Runtime...";
    }

    const iframe = document.createElement("iframe");
    iframe.src = "./godot-player.html";
    iframe.allow = "fullscreen; autoplay";
    iframe.allowFullscreen = true;
    godotIframe = iframe;
    godotViewport.innerHTML = "";
    godotViewport.appendChild(iframe);

    const pckArrayBuffer = pckBuffer.buffer.slice(
      pckBuffer.byteOffset,
      pckBuffer.byteOffset + pckBuffer.byteLength,
    );

    const onMessage = (event) => {
      if (event.source !== iframe.contentWindow) return;
      if (token !== godotRunToken) {
        window.removeEventListener("message", onMessage);
        return;
      }

      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "GODOT_PLAYER_READY") {
        iframe.contentWindow.postMessage(
          {
            type: "START_GODOT",
            pckBuffer: pckArrayBuffer,
            godotBaseUrl: "./godot/godot",
          },
          "*",
          [pckArrayBuffer],
        );
      } else if (data.type === "GODOT_STARTED") {
        if (godotStatusOverlay) godotStatusOverlay.style.display = "none";
        flushPendingGodotStartWaiters({ ok: true, error: "" });
      } else if (data.type === "GODOT_LOG") {
        appendGodotLog(data.text, data.level);
      } else if (data.type === "GODOT_ERROR") {
        if (godotStatusOverlay) {
          godotStatusOverlay.style.display = "block";
          godotStatusOverlay.innerText = `Godot Error:\n${data.message}`;
        }
        appendGodotLog(data.message, "error");
        flushPendingGodotStartWaiters({
          ok: false,
          error: data.message || "Godot runtime error",
        });
      } else if (data.type === "GODOT_EXIT") {
        appendGodotLog(`[Godot] Process exited with code ${data.code}`);
      } else if (data.type === "GODOT_SCREENSHOT" && data.dataUrl) {
        if (pendingGodotScreenshotResolvers.length > 0) {
          flushPendingGodotScreenshots(data.dataUrl);
        } else {
          fetch(data.dataUrl)
            .then((r) => r.blob())
            .then((blob) => {
              let dlName = getDownloadName().replace(/\.(md|scad)$/i, "");
              downloadBlob(blob, `${dlName}.png`);
            });
        }
      }
    };

    window.addEventListener("message", onMessage);
  } catch (err) {
    if (token !== godotRunToken) return;
    const msg = err?.message || String(err);
    if (godotStatusOverlay) {
      godotStatusOverlay.style.display = "block";
      godotStatusOverlay.innerText = `Build Failed:\n${msg}`;
    }
    appendGodotLog(msg, "error");
    flushPendingGodotStartWaiters({ ok: false, error: msg });
  }
}

async function launchGodotProjectAndWait(project, signal, timeoutMs = 20000) {
  let settled = false;
  let timer = null;
  let abortHandler = null;

  const startPromise = new Promise((resolve) => {
    const finish = (res) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (signal && abortHandler) {
        signal.removeEventListener("abort", abortHandler);
      }
      pendingGodotStartWaiters = pendingGodotStartWaiters.filter(
        (fn) => fn !== finish,
      );
      resolve(res);
    };

    pendingGodotStartWaiters.push(finish);
    timer = setTimeout(() => {
      finish({ ok: false, error: "Timed out waiting for Godot Web runtime." });
    }, timeoutMs);

    if (signal) {
      abortHandler = () => finish({ ok: false, error: "Aborted" });
      if (signal.aborted) {
        abortHandler();
        return;
      }
      signal.addEventListener("abort", abortHandler, { once: true });
    }
  });

  await launchGodotProject(project);
  const startRes = await startPromise;
  if (startRes.ok && !signal?.aborted) {
    await new Promise((r) => setTimeout(r, 350));
  }
  return {
    ...startRes,
    logsText: godotLogsOutput ? godotLogsOutput.textContent || "" : "",
  };
}

if (playGodotBtn) {
  playGodotBtn.onclick = () => {
    if (isGodotPlaying) {
      stopGodotPlayer();
      return;
    }
    const project = parseGodotMarkdownProject(getEditorContent());
    if (project) launchGodotProject(project);
  };
}
if (downloadGodotZipBtn) {
  downloadGodotZipBtn.onclick = async () => {
    const project = parseGodotMarkdownProject(getEditorContent());
    if (!project) return;

    const originalText = downloadGodotZipBtn.innerText;
    downloadGodotZipBtn.disabled = true;
    downloadGodotZipBtn.innerText = "⏳ Building...";
    setDownloadMenuBusy("⏳ Building...");

    try {
      let dlName = getDownloadName().replace(/\.(md|scad)$/i, "");
      if (!dlName || dlName === "model") {
        dlName = project.projectName || "godot_project";
      }

      const { zipBlob } = await exportGodotProjectWebZip(project, {
        wasmUrl,
        godotBaseUrl: "./godot/godot",
        folderName: dlName,
        scadCache: godotScadCache,
        onProgress: (msg) => {
          let label = "⏳ Building...";
          if (/SCAD/i.test(msg)) {
            label = "⏳ Compiling...";
          } else if (/Packing/i.test(msg)) {
            label = "⏳ Packing...";
          } else if (/runtime/i.test(msg)) {
            label = "⏳ Runtime...";
          } else if (/ZIP/i.test(msg)) {
            const pct = msg.match(/(\d+%)/);
            label = pct ? `⏳ Zip ${pct[1]}` : "⏳ Zipping...";
          }
          downloadGodotZipBtn.innerText = label;
          setDownloadMenuBusy(label);
        },
      });

      downloadBlob(zipBlob, `${dlName}_web.zip`);
    } catch (err) {
      console.error(err);
      alert("Failed to export Godot Web ZIP: " + (err?.message || err));
    } finally {
      downloadGodotZipBtn.innerText = originalText;
      downloadGodotZipBtn.disabled = false;
      clearDownloadMenuBusy();
    }
  };
}
if (downloadProjectZipBtn) {
  downloadProjectZipBtn.onclick = async () => {
    const project = parseMarkdownProject(getEditorContent());
    if (!project) return;

    const originalText = downloadProjectZipBtn.innerText;
    downloadProjectZipBtn.disabled = true;
    downloadProjectZipBtn.innerText = "⏳ Zipping...";
    setDownloadMenuBusy("⏳ Zipping...");

    try {
      let dlName = getDownloadName().replace(/\.(md|scad)$/i, "");
      if (!dlName || dlName === "model") {
        dlName = project.projectName || "project";
      }

      const { zipBlob, rootFolderName } = await exportProjectZip(project, {
        wasmUrl,
        folderName: dlName,
        scadCache: godotScadCache,
        onProgress: (msg) => {
          let label = "⏳ Zipping...";
          if (/SCAD/i.test(msg)) {
            label = "⏳ Compiling...";
          } else {
            const pct = msg.match(/(\d+%)/);
            if (pct) label = `⏳ Zip ${pct[1]}`;
          }
          downloadProjectZipBtn.innerText = label;
          setDownloadMenuBusy(label);
        },
      });

      downloadBlob(zipBlob, `${rootFolderName}.zip`);
    } catch (err) {
      console.error(err);
      alert("Failed to export project ZIP: " + (err?.message || err));
    } finally {
      downloadProjectZipBtn.innerText = originalText;
      downloadProjectZipBtn.disabled = false;
      clearDownloadMenuBusy();
    }
  };
}
if (godotRestartBtn) {
  godotRestartBtn.onclick = () => {
    const project = parseGodotMarkdownProject(getEditorContent());
    if (project) launchGodotProject(project);
  };
}
if (godotStopBtn) {
  godotStopBtn.onclick = () => stopGodotPlayer();
}
if (godotLogsBtn && godotLogsDrawer) {
  godotLogsBtn.onclick = () => {
    godotLogsDrawer.style.display =
      godotLogsDrawer.style.display === "none" ? "flex" : "none";
  };
}
if (godotLogsCopyBtn && godotLogsOutput) {
  let copyLogsTimer = null;
  godotLogsCopyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(godotLogsOutput.textContent || "");
      if (!godotLogsCopyBtn.dataset.originalText) {
        godotLogsCopyBtn.dataset.originalText = godotLogsCopyBtn.innerText;
      }
      godotLogsCopyBtn.innerText = "✅ Copied!";
      clearTimeout(copyLogsTimer);
      copyLogsTimer = setTimeout(() => {
        godotLogsCopyBtn.innerText =
          godotLogsCopyBtn.dataset.originalText || "Copy";
      }, 1500);
    } catch (err) {
      alert("Failed to copy logs to clipboard: " + err);
    }
  };
}
if (godotLogsClearBtn && godotLogsOutput) {
  godotLogsClearBtn.onclick = () => {
    godotLogsOutput.textContent = "";
  };
}
if (godotScreenshotBtn) {
  godotScreenshotBtn.onclick = () => {
    if (godotIframe && godotIframe.contentWindow) {
      godotIframe.contentWindow.postMessage(
        { type: "CAPTURE_SCREENSHOT" },
        "*",
      );
    }
  };
}

const RUNNER_CONFIG = {
  ue: {
    title: "Unreal Engine 5 (Native)",
    runBtn: runUeBtn,
    runLabel: "🖥 Run UE (Native)",
    stopLabel: "⏹ Stop UE (Native)",
    buildingLabel: "Building C++...",
    runningLabel: "Running UE",
    hintHtml:
      "Uses local <code>scad-gltf serve</code> backend (<code>UE_ROOT</code> / <code>--ue-root</code>).",
    offlineMsg:
      "Cannot launch Unreal Editor directly from the browser.\n" +
      "Start the local backend (`scad-gltf serve --ue-root <path>`) and click Connect under 'SCAD Serve Backend', then click Run UE (Native) again.\n",
  },
  rust: {
    title: "Rust / Cargo (Native)",
    runBtn: runRustBtn,
    runLabel: "🦀 Run Rust (Native)",
    stopLabel: "⏹ Stop Rust (Native)",
    buildingLabel: "Building Rust...",
    runningLabel: "Running Rust",
    hintHtml:
      "Uses local <code>scad-gltf serve</code> backend (<code>cargo build</code> + <code>cargo run</code>).",
    offlineMsg:
      "Cannot compile and run Rust projects directly from the browser.\n" +
      "Start the local backend (`scad-gltf serve`) and click Connect under 'SCAD Serve Backend', then click Run Rust (Native) again.\n",
  },
  godot: {
    title: "Godot Engine (Native)",
    runBtn: runGodotBtn,
    runLabel: "🖥 Run Godot (Native)",
    stopLabel: "⏹ Stop Godot (Native)",
    buildingLabel: "Importing Assets...",
    runningLabel: "Running Godot",
    hintHtml:
      "Uses local <code>scad-gltf serve</code> backend (<code>godot</code> / <code>--godot-bin</code> / auto-download).",
    offlineMsg:
      "Cannot launch native Godot Engine directly from the browser.\n" +
      "Start the local backend (`scad-gltf serve`) and click Connect under 'SCAD Serve Backend', then click Run Godot (Native) again (or use '🌐 Play Godot (Web)' for WebAssembly).\n",
  },
};

function appendRunnerPanelLog(runnerType, text) {
  const st = runnerStates[runnerType];
  if (!st || !text) return;
  st.logs += text;
  if (runnerLogsOutput && activeRunnerType === runnerType) {
    runnerLogsOutput.textContent = st.logs;
    runnerLogsOutput.scrollTop = runnerLogsOutput.scrollHeight;
  }
}

function updateRunnerStatusUi(runnerType, data) {
  const st = runnerStates[runnerType];
  const cfg = RUNNER_CONFIG[runnerType];
  if (!st || !cfg || !data) return;

  st.running = Boolean(data.running);
  st.status = data.status || "idle";

  if (cfg.runBtn) {
    cfg.runBtn.innerText = st.running ? cfg.stopLabel : cfg.runLabel;
  }

  if (activeRunnerType !== runnerType) return;

  if (runnerStopBtn) {
    runnerStopBtn.disabled = !st.running;
  }
  if (runnerStatusBadge) {
    runnerStatusBadge.className = "runner-status-badge";
    if (st.status === "building") {
      runnerStatusBadge.textContent = cfg.buildingLabel;
      runnerStatusBadge.classList.add("is-building");
    } else if (st.status === "running") {
      runnerStatusBadge.textContent = cfg.runningLabel;
      runnerStatusBadge.classList.add("is-running");
    } else if (st.status === "error") {
      runnerStatusBadge.textContent = "Error";
      runnerStatusBadge.classList.add("is-error");
    } else if (st.status === "stopped") {
      runnerStatusBadge.textContent = "Stopped";
      runnerStatusBadge.classList.add("is-stopped");
    } else {
      runnerStatusBadge.textContent = "Idle";
    }
  }
}

function openRunnerPanel(runnerType) {
  const cfg = RUNNER_CONFIG[runnerType];
  const st = runnerStates[runnerType];
  if (!cfg || !st) return;

  activeRunnerType = runnerType;
  if (runnerPanelTitle) runnerPanelTitle.textContent = cfg.title;
  if (runnerLogsHint) runnerLogsHint.innerHTML = cfg.hintHtml;
  if (runnerLogsOutput) {
    runnerLogsOutput.textContent = st.logs;
    runnerLogsOutput.scrollTop = runnerLogsOutput.scrollHeight;
  }
  if (runnerPanel) runnerPanel.style.display = "flex";
  updateRunnerStatusUi(runnerType, st);
}

async function refreshRunnerBackendStatus(runnerType) {
  const st = runnerStates[runnerType];
  if (!st || !isServerConnected || !currentBackendUrl) return null;
  try {
    const res = await fetch(
      `${currentBackendUrl}/api/${runnerType}/status?since=${st.logOffset}`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.logs) {
      appendRunnerPanelLog(runnerType, data.logs);
    }
    if (typeof data.nextOffset === "number") {
      st.logOffset = data.nextOffset;
    }
    updateRunnerStatusUi(runnerType, data);
    return data;
  } catch {
    return null;
  }
}

function startRunnerStatusPolling(runnerType) {
  const st = runnerStates[runnerType];
  if (!st) return;
  clearTimeout(st.pollTimer);
  const tick = async () => {
    const data = await refreshRunnerBackendStatus(runnerType);
    if (data && data.running) {
      st.pollTimer = setTimeout(tick, 500);
    }
  };
  st.pollTimer = setTimeout(tick, 300);
}

async function runBackendProject(runnerType) {
  const project = parseMarkdownProject(getEditorContent());
  if (!project || project.projectType !== runnerType) return;

  const cfg = RUNNER_CONFIG[runnerType];
  const st = runnerStates[runnerType];
  if (!cfg || !st) return;

  if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
  st.logs = "";
  st.logOffset = 0;
  openRunnerPanel(runnerType);

  if (!isServerConnected && backendUrlEl) {
    await connectToServer(backendUrlEl.value.trim(), true);
  }

  if (!isServerConnected) {
    updateRunnerStatusUi(runnerType, { status: "error", running: false });
    if (runnerStatusBadge) runnerStatusBadge.textContent = "Backend Offline";
    appendRunnerPanelLog(runnerType, cfg.offlineMsg);
    return;
  }

  updateRunnerStatusUi(runnerType, { status: "building", running: true });
  if (runnerStatusBadge) runnerStatusBadge.textContent = "Starting...";

  try {
    const res = await fetch(`${currentBackendUrl}/api/${runnerType}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        markdown: getEditorContent(),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      updateRunnerStatusUi(runnerType, { status: "error", running: false });
      appendRunnerPanelLog(
        runnerType,
        `❌ ${data.error || `Failed to start ${cfg.title}.`}\n`,
      );
      return;
    }

    startRunnerStatusPolling(runnerType);
  } catch (err) {
    updateRunnerStatusUi(runnerType, { status: "error", running: false });
    appendRunnerPanelLog(
      runnerType,
      `❌ Request failed: ${err?.message || err}\n`,
    );
  }
}

async function stopBackendProject(runnerType) {
  const st = runnerStates[runnerType];
  if (!st) return;
  clearTimeout(st.pollTimer);
  if (!isServerConnected || !currentBackendUrl) {
    updateRunnerStatusUi(runnerType, { status: "stopped", running: false });
    return;
  }
  try {
    await fetch(`${currentBackendUrl}/api/${runnerType}/stop`, {
      method: "POST",
    });
  } catch {}
  await refreshRunnerBackendStatus(runnerType);
}

if (runUeBtn) {
  runUeBtn.onclick = () => {
    if (runnerStates.ue.running) {
      stopBackendProject("ue");
    } else {
      runBackendProject("ue");
    }
  };
}
if (runRustBtn) {
  runRustBtn.onclick = () => {
    if (runnerStates.rust.running) {
      stopBackendProject("rust");
    } else {
      runBackendProject("rust");
    }
  };
}
if (runGodotBtn) {
  runGodotBtn.onclick = () => {
    if (runnerStates.godot.running) {
      stopBackendProject("godot");
    } else {
      runBackendProject("godot");
    }
  };
}
if (runnerRestartBtn) {
  runnerRestartBtn.onclick = () => runBackendProject(activeRunnerType);
}
if (runnerStopBtn) {
  runnerStopBtn.onclick = () => stopBackendProject(activeRunnerType);
}
if (runnerCloseBtn && runnerPanel) {
  runnerCloseBtn.onclick = () => {
    runnerPanel.style.display = "none";
  };
}
if (runnerLogsCopyBtn && runnerLogsOutput) {
  let copyRunnerLogsTimer = null;
  runnerLogsCopyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(runnerLogsOutput.textContent || "");
      if (!runnerLogsCopyBtn.dataset.originalText) {
        runnerLogsCopyBtn.dataset.originalText = runnerLogsCopyBtn.innerText;
      }
      runnerLogsCopyBtn.innerText = "✅ Copied!";
      clearTimeout(copyRunnerLogsTimer);
      copyRunnerLogsTimer = setTimeout(() => {
        runnerLogsCopyBtn.innerText =
          runnerLogsCopyBtn.dataset.originalText || "Copy Logs";
      }, 1500);
    } catch (err) {
      alert("Failed to copy logs to clipboard: " + err);
    }
  };
}
if (runnerLogsClearBtn && runnerLogsOutput) {
  runnerLogsClearBtn.onclick = () => {
    if (runnerStates[activeRunnerType]) {
      runnerStates[activeRunnerType].logs = "";
    }
    runnerLogsOutput.textContent = "";
  };
}

let isExpandedMode = false;
let isEmbedMode = false;

function isCurrentEmbedRequest() {
  return hasEmbedParam(window.location.search, window.location.hash);
}

function isCurrentPostMessageRequest() {
  return hasPostMessageParam(window.location.search, window.location.hash);
}

function setExpandedMode(expanded) {
  isExpandedMode = Boolean(expanded);
  if (appContainer) {
    appContainer.classList.toggle("expanded", isExpandedMode);
  }
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

function setEmbedMode(enabled) {
  isEmbedMode = Boolean(enabled);
  document.documentElement.classList.toggle("embed-mode", isEmbedMode);
  if (appContainer) {
    appContainer.classList.toggle("embed-mode", isEmbedMode);
  }
  if (isEmbedMode && showGridCb) {
    showGridCb.checked = false;
  }
  if (typeof viewerCtx !== "undefined" && viewerCtx) {
    syncMainEnvironmentVisibility();
  }
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

if (expandBtn) {
  expandBtn.addEventListener("click", () => setExpandedMode(true));
}
if (godotExpandBtn) {
  godotExpandBtn.addEventListener("click", () => setExpandedMode(true));
}
if (exitExpandBtn) {
  exitExpandBtn.addEventListener("click", () => setExpandedMode(false));
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && isExpandedMode && !isEmbedMode) {
    setExpandedMode(false);
  }
});

// --- Drag and Drop SCAD / HDR ---
const dragOverlay = document.getElementById("drag-overlay");
window.addEventListener("dragenter", (e) => {
  e.preventDefault();
  dragOverlay.classList.add("active");
});
window.addEventListener("dragover", (e) => {
  e.preventDefault();
  dragOverlay.classList.add("active");
});
dragOverlay.addEventListener("dragleave", (e) => {
  e.preventDefault();
  dragOverlay.classList.remove("active");
});

window.addEventListener("drop", async (e) => {
  e.preventDefault();
  dragOverlay.classList.remove("active");

  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    const file = e.dataTransfer.files[0];
    const fileName = file.name.toLowerCase();

    if (fileName.endsWith(".hdr")) {
      const url = URL.createObjectURL(file);
      viewerCtx.loadHdrFromUrl(
        url,
        () => {
          const isPT = Boolean(
            pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer,
          );
          viewerCtx.applyPathTracingBackground(isPT);
          if (isPT) {
            resetPathTracerProgress();
            viewerCtx.setPathTracerScene(activeCamera);
          }
          URL.revokeObjectURL(url);
        },
        () => {
          URL.revokeObjectURL(url);
          alert("Failed to load HDR file.");
        },
      );
    } else if (
      fileName.endsWith(".scad") ||
      fileName.endsWith(".md") ||
      !file.type ||
      file.type.includes("text")
    ) {
      try {
        const text = await file.text();
        await openModelInLocalStore({
          content: text,
          name: file.name,
          fallbackPrefix: "Local Model",
          versionLabel: "Dropped file",
        });
        checkChanges();
        if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
        compileAndRender(getEditorContent());
      } catch (err) {
        alert("Failed to read file: " + err.message);
      }
    } else {
      alert("Please drop a valid .scad, .md, or .hdr file.");
    }
  }
});

// --- Backend Integration ---
let serverFiles = null;
let currentBackendUrl = "";

async function fetchBackendFiles(url) {
  const res = await fetch(`${url}/api/scads`);
  if (!res.ok) throw new Error("Failed to fetch files");
  const data = await res.json();
  return data.files;
}

function renderBackendSelect() {
  backendSelectEl.innerHTML =
    '<option value="">-- Create New Model --</option>';
  if (Array.isArray(serverFiles)) {
    serverFiles.forEach((filename, index) => {
      const opt = document.createElement("option");
      opt.value = index;
      opt.innerText = filename;
      backendSelectEl.appendChild(opt);
    });
  }
  backendSelectEl.value = currentSelectedModelIdx;

  if (backendDeleteBtn) {
    backendDeleteBtn.style.display =
      currentSelectedModelIdx === "" ? "none" : "flex";
  }
}

function getSanitizedNames() {
  let filename = modelNameInputEl.value.trim();

  if (filename) {
    filename = filename.split(/[/\\]/).pop();
    if (!filename.endsWith(".scad") && !filename.endsWith(".md")) {
      filename += ".scad";
    }
  }

  return { filename };
}

function checkChanges() {
  if (serverFiles === null) return;

  const isNew = backendSelectEl.value === "";
  const { filename } = getSanitizedNames();
  const currentContent = editorEl.value;

  let scadChanged = false;

  if (isNew) {
    if (
      (filename && filename !== ".scad" && filename !== ".md") ||
      currentContent.trim() !== ""
    ) {
      scadChanged = true;
    }
  } else {
    if (currentContent !== currentModelOriginalState.content) {
      scadChanged = true;
    }
  }

  if (scadChanged) {
    backendSingleSaveBtn.style.display = "flex";
    backendSingleSaveBtn.innerText = "Save";
  } else {
    backendSingleSaveBtn.style.display = "none";
  }
}

async function connectToServer(url, isAutoConnect = false) {
  if (!url) return false;
  try {
    backendConnectBtn.innerText = "Connecting...";
    serverFiles = await fetchBackendFiles(url);
    currentBackendUrl = url;
    isServerConnected = true;

    backendConnectBtn.innerText = "Connected";
    backendUiEl.classList.add("active");
    Promise.all(
      ["ue", "rust", "godot"].map(async (rType) => {
        const data = await refreshRunnerBackendStatus(rType);
        if (data && data.running) {
          startRunnerStatusPolling(rType);
        }
      }),
    );

    editorEl.placeholder = "Enter OpenSCAD code here...";

    currentSelectedModelIdx = "";
    renderBackendSelect();

    currentModelOriginalState = {
      isNew: true,
      content: "",
    };
    checkChanges();

    return true;
  } catch (err) {
    if (!isAutoConnect) {
      alert("Connection failed: " + err.message);
    } else {
      console.warn("Auto-connect failed:", err.message);
    }
    backendConnectBtn.innerText = "Connect";
    backendUiEl.classList.remove("active");
    isServerConnected = false;
    editorEl.placeholder = "Enter OpenSCAD code here...";

    return false;
  }
}

backendConnectBtn.onclick = async () => {
  const url = backendUrlEl.value.trim();
  const success = await connectToServer(url, false);
  if (success) {
    compileAndRender(getEditorContent());
  }
};

backendSelectEl.addEventListener("change", async () => {
  const hasUnsavedChanges = backendSingleSaveBtn.style.display !== "none";
  if (hasUnsavedChanges) {
    const confirmDiscard = confirm(
      "You have unsaved changes. Are you sure you want to discard them and load another model?",
    );
    if (!confirmDiscard) {
      backendSelectEl.value = currentSelectedModelIdx;
      return;
    }
  }

  const idx = backendSelectEl.value;
  currentSelectedModelIdx = idx;

  if (backendDeleteBtn) {
    backendDeleteBtn.style.display = idx === "" ? "none" : "flex";
  }

  autoDerivedModelName = null;
  pendingForceNameOverride = false;

  if (idx === "") {
    await persistCurrentActiveModel("Before new model");
    clearLastPatchToast();
    isRestoringWorkspace = true;
    try {
      activeLocalModelId = DRAFT_MODEL_ID;
      modelNameInputEl.value = "";
      editorEl.value = "";
      currentEntryFile = null;
      currentEntryScadFile = null;
    } finally {
      isRestoringWorkspace = false;
    }
    await saveLocalModel({
      id: DRAFT_MODEL_ID,
      name: "",
      content: "",
      entryFile: null,
    });
    syncMdFilesUi("");
    saveWorkspaceImmediate();
    await refreshLocalModelsUi();
    await refreshVersionsUi();
    if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
    compileAndRender(getEditorContent());

    currentModelOriginalState = {
      isNew: true,
      content: "",
    };
    checkChanges();
  } else {
    const filename = serverFiles[idx];

    try {
      const res = await fetch(
        `${currentBackendUrl}/api/scads/${encodeURIComponent(filename)}`,
      );
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to load model");
      }
      const data = await res.json();
      await openModelInLocalStore({
        content: data.content,
        name: filename,
        fallbackPrefix: "Local Model",
        versionLabel: "Backend model",
      });
      if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
      compileAndRender(getEditorContent());

      currentModelOriginalState = {
        isNew: false,
        content: data.content,
      };
      checkChanges();
    } catch (err) {
      alert("Error loading model: " + err.message);
    }
  }
});

backendSingleSaveBtn.onclick = async () => {
  const { filename } = getSanitizedNames();

  if (!filename || filename === ".scad" || filename === ".md") {
    const originalText = backendSingleSaveBtn.innerText;
    backendSingleSaveBtn.innerText = "⚠️ Name Required!";
    backendSingleSaveBtn.style.borderColor = "#ff4444";
    modelNameInputEl.focus();
    setTimeout(() => {
      backendSingleSaveBtn.innerText = originalText;
      backendSingleSaveBtn.style.borderColor = "";
    }, 2000);
    return;
  }

  const isNew = backendSelectEl.value === "";
  if (isNew && serverFiles && serverFiles.includes(filename)) {
    if (
      !confirm(
        `A file named "${filename}" already exists. Are you sure you want to overwrite it?`,
      )
    ) {
      return;
    }
  }

  const payload = {
    filename,
    content: editorEl.value,
  };

  try {
    backendSingleSaveBtn.innerText = "Saving...";
    const res = await fetch(`${currentBackendUrl}/api/scads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || "Save failed");
    }

    serverFiles = await fetchBackendFiles(currentBackendUrl);

    const newIdx = serverFiles.findIndex((f) => f === filename);
    if (newIdx >= 0) {
      currentSelectedModelIdx = newIdx.toString();
    } else {
      currentSelectedModelIdx = "";
    }

    renderBackendSelect();

    currentModelOriginalState = {
      isNew: false,
      content: editorEl.value,
    };
    checkChanges();
  } catch (err) {
    checkChanges();
    alert("Error: " + err.message);
  }
};

backendDeleteBtn.onclick = async () => {
  const idx = backendSelectEl.value;
  if (idx === "") return;

  const filename = serverFiles[idx];
  if (!confirm(`Are you sure you want to delete "${filename}"?`)) {
    return;
  }

  try {
    backendDeleteBtn.innerText = "Deleting...";

    const res = await fetch(
      `${currentBackendUrl}/api/scads/${encodeURIComponent(filename)}`,
      {
        method: "DELETE",
      },
    );

    if (!res.ok) {
      let errorMsg = "Delete failed";
      try {
        const errData = await res.json();
        if (errData.error) errorMsg = errData.error;
      } catch (e) {}
      throw new Error(errorMsg);
    }

    serverFiles = await fetchBackendFiles(currentBackendUrl);

    currentSelectedModelIdx = "";
    renderBackendSelect();

    clearLastPatchToast();
    autoDerivedModelName = null;
    pendingForceNameOverride = false;
    modelNameInputEl.value = "";
    editorEl.value = "";
    compileAndRender(getEditorContent());

    currentModelOriginalState = {
      isNew: true,
      content: "",
    };
    checkChanges();
    backendDeleteBtn.innerText = "Delete";
  } catch (err) {
    alert("Error: " + err.message);
    backendDeleteBtn.innerText = "Delete";
  }
};

// --- Three.js Setup ---
const pathTracingCb = document.getElementById("path-tracing-cb");

function resetPathTracerProgress() {
  ptStartTime = performance.now();
  ptPassCount = 0;
  ptStage = "preparing";
  ptStageProgress = null;
  ptSampleStats = null;
  ptIsComplete = false;
  ptCompletedAt = null;
}

function updatePathTracerProgressLabel() {
  if (!renderTimeEl || !viewerCtx.pathTracer || !currentMesh || isCompiling) {
    return;
  }

  const pt = viewerCtx.pathTracer;
  const maxSamples = pt.maxSamples;
  const hasFiniteMax =
    typeof maxSamples === "number" &&
    Number.isFinite(maxSamples) &&
    maxSamples > 0;

  const rawScalarSamples =
    typeof pt.samples === "number" && Number.isFinite(pt.samples)
      ? pt.samples
      : null;

  const avgSamples =
    ptSampleStats && typeof ptSampleStats.avg === "number"
      ? Math.max(0, Math.floor(ptSampleStats.avg))
      : rawScalarSamples !== null
        ? Math.max(0, Math.floor(rawScalarSamples))
        : null;

  const isComplete =
    ptIsComplete ||
    Boolean(pt.complete) ||
    (hasFiniteMax && avgSamples !== null && avgSamples >= maxSamples);

  if (isComplete && ptCompletedAt === null) {
    ptCompletedAt = performance.now();
    if (typeof pt.getRenderTime === "function") {
      const rt = pt.getRenderTime();
      if (Number.isFinite(rt) && rt > 0) {
        ptStartTime = ptCompletedAt - rt;
      }
    }
  } else if (!isComplete) {
    ptCompletedAt = null;
  }

  const ptRenderTimeMs =
    !isComplete && typeof pt.getRenderTime === "function"
      ? pt.getRenderTime()
      : null;
  const elapsedMs =
    ptRenderTimeMs !== null &&
    Number.isFinite(ptRenderTimeMs) &&
    ptRenderTimeMs > 0
      ? ptRenderTimeMs
      : (ptCompletedAt ?? performance.now()) - ptStartTime;
  const elapsedSec = Math.max(0, elapsedMs / 1000).toFixed(1);

  let text;
  if (ptStage === "building" && !isComplete) {
    const pct =
      ptStageProgress !== null
        ? ` (${Math.round(ptStageProgress * 100)}%)`
        : "";
    text = `Path tracing: building BVH${pct}...`;
  } else if (ptStage === "compiling" && !isComplete) {
    const pct =
      ptStageProgress !== null
        ? ` (${Math.round(ptStageProgress * 100)}%)`
        : "";
    text = `Path tracing: compiling shaders${pct}...`;
  } else if (ptStage === "denoising" && !isComplete) {
    const pct =
      ptStageProgress !== null
        ? ` (${Math.round(ptStageProgress * 100)}%)`
        : "";
    text = `Path tracing: denoising${pct}...`;
  } else if (avgSamples !== null && (avgSamples > 0 || isComplete)) {
    if (hasFiniteMax) {
      const pct =
        ptStageProgress !== null
          ? Math.min(100, Math.round(ptStageProgress * 100))
          : Math.min(100, Math.round((avgSamples / maxSamples) * 100));
      text = isComplete
        ? `Path traced: ${avgSamples}/${maxSamples} samples (100%, ${elapsedSec}s)`
        : `Path tracing: ${avgSamples}/${maxSamples} samples (${pct}%, ${elapsedSec}s)`;
    } else {
      const unit = avgSamples === 1 ? "sample" : "samples";
      const sps =
        ptSampleStats &&
        typeof ptSampleStats.samplesPerSecond === "number" &&
        ptSampleStats.samplesPerSecond > 0
          ? `${ptSampleStats.samplesPerSecond.toFixed(1)} sps, `
          : "";
      text = `Path tracing: ${avgSamples} ${unit} (${sps}${elapsedSec}s)`;
    }
  } else if (ptPassCount > 0) {
    const unit = ptPassCount === 1 ? "pass" : "passes";
    text = `Path tracing: ${ptPassCount} ${unit} (${elapsedSec}s)`;
  } else {
    text = hasFiniteMax
      ? `Path tracing: 0/${maxSamples} samples (0%)`
      : "Path tracing: preparing...";
  }

  renderTimeEl.style.display = "block";
  if (renderTimeEl.innerText !== text) {
    renderTimeEl.innerText = text;
  }
}

function syncMainEnvironmentVisibility(forcePathTracing = null) {
  const isPT =
    forcePathTracing !== null
      ? forcePathTracing
      : Boolean(pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer);
  viewerCtx.syncEnvironmentVisibility({
    isPathTracing: isPT,
    showGrid: !isEmbedMode && (showGridCb ? showGridCb.checked : true),
    sceneHasLights,
    useCustomLights: lightsCb ? lightsCb.checked : true,
  });
}

const viewerCtx = createViewerContext({
  containerEl: viewerEl,
  preserveDrawingBuffer: true,
  PathTracerClass: WebGPUPathTracer,
  onControlsChange: () => {
    if (pathTracingCb && pathTracingCb.checked) {
      resetPathTracerProgress();
      viewerCtx.updatePathTracerCamera();
    }
  },
  onHdrLoaded: (_texture, ctx) => {
    if (isGodotPlaying) return;
    const isPT = Boolean(
      pathTracingCb && pathTracingCb.checked && ctx.pathTracer,
    );
    syncMainEnvironmentVisibility(isPT);
    ctx.applyPathTracingBackground(isPT);
    if (isPT) {
      resetPathTracerProgress();
      ctx.setPathTracerScene(activeCamera);
    }
  },
  onPathTracerProgress: (e) => {
    if (e?.stage && e.stage !== ptStage) {
      if (e.stage === "rendering") {
        ptPassCount = 0;
      }
      ptStage = e.stage;
    }
    ptStageProgress =
      typeof e?.progress === "number" && Number.isFinite(e.progress)
        ? e.progress
        : null;
    if (e?.samples != null) {
      if (typeof e.samples === "number") {
        ptSampleStats = {
          min: e.samples,
          max: e.samples,
          avg: e.samples,
          samplesPerSecond: 0,
        };
      } else if (typeof e.samples === "object") {
        ptSampleStats = e.samples;
      }
    }
    if (ptStage !== "rendering") {
      ptIsComplete = false;
      ptCompletedAt = null;
    }
    if (
      pathTracingCb &&
      pathTracingCb.checked &&
      !activeVideoRecorder &&
      !isGodotPlaying
    ) {
      updatePathTracerProgressLabel();
    }
  },
  onPathTracerComplete: () => {
    ptIsComplete = true;
    if (ptCompletedAt === null) {
      ptCompletedAt = performance.now();
    }
    if (
      pathTracingCb &&
      pathTracingCb.checked &&
      !activeVideoRecorder &&
      !isGodotPlaying
    ) {
      updatePathTracerProgressLabel();
    }
  },
});

const {
  scene,
  camera,
  renderer,
  renderPass,
  controls,
  dirLight,
  floor,
  gridHelper,
  axesHelper,
} = viewerCtx;

activeCamera = camera;

const sceneInspector = createSceneInspector({
  containerEl: sceneInspectorEl,
  toggleCb: sceneInspectorCb,
  scene,
  getActiveCamera: () => activeCamera,
  getRendererDom: () => renderer.domElement,
  onFocusBox: (box) => {
    if (!box || box.isEmpty()) return;
    if (activeCamera !== camera) {
      activeCamera = camera;
      controls.enabled = true;
      if (cameraSelect) cameraSelect.value = "";
      updateCameraAspect(
        activeCamera,
        viewerEl.clientWidth,
        viewerEl.clientHeight,
      );
      renderPass.camera = activeCamera;
    }
    fitCameraToBox(camera, controls, null, null, box);
    if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
      resetPathTracerProgress();
      viewerCtx.setPathTracerScene(activeCamera);
    }
  },
  onVisibilityChange: () => {
    if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
      resetPathTracerProgress();
      syncMainEnvironmentVisibility(true);
      viewerCtx.setPathTracerScene(activeCamera);
    }
  },
});

const animController = createAnimationController({
  animControlsEl: animControlsSection,
  animPlayBtn,
  animSelect,
  animSlider,
  animSliderRow,
  animTimelineLabel,
  animTimelineCb,
  onPlayStateChange: () => updateCaptureButtonState(),
  onScrub: () => {
    if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
      resetPathTracerProgress();
      syncMainEnvironmentVisibility(true);
      viewerCtx.setPathTracerScene(activeCamera);
    }
  },
});

if (pathTracingCb) {
  pathTracingCb.addEventListener("change", async () => {
    await viewerCtx.ready;
    if (pathTracingCb.checked && !viewerCtx.pathTracer) {
      pathTracingCb.checked = false;
      alert(
        "WebGPU is not supported in this browser. Path Tracing requires WebGPU.",
      );
      return;
    }
    const isPT = pathTracingCb.checked;
    syncMainEnvironmentVisibility(isPT);
    viewerCtx.applyPathTracingBackground(isPT);
    if (isPT) {
      resetPathTracerProgress();
      viewerCtx.setPathTracerScene(activeCamera);
      updatePathTracerProgressLabel();
    } else if (renderTimeEl) {
      if (currentMesh && lastRenderTimeText) {
        renderTimeEl.style.display = "block";
        renderTimeEl.innerText = lastRenderTimeText;
      } else {
        renderTimeEl.style.display = "none";
      }
    }
  });
}

bindViewerControls({
  wireframeCb,
  bloomCb,
  lightsCb,
  screenshotBtn,
  cameraSelect,
  onWireframeChange: (isWireframe, isBloom) => {
    viewerCtx.applyBloom(isBloom, isWireframe);
    if (currentMesh) {
      setupMeshShadowsAndWireframe(currentMesh, isWireframe);
    }
  },
  onBloomChange: (isBloom, isWireframe) => {
    viewerCtx.applyBloom(isBloom, isWireframe);
  },
  onLightsChange: (useLights) => {
    const isPT = Boolean(
      pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer,
    );
    gltfLights.forEach((l) => (l.visible = useLights));
    scene.environmentIntensity = sceneHasLights && useLights ? 0.0 : 0.8;
    renderer.toneMappingExposure =
      sceneHasLights && useLights ? currentOptimalExposure : 1.0;

    syncMainEnvironmentVisibility(isPT);
    sceneInspector.refresh();

    if (isPT) {
      resetPathTracerProgress();
      viewerCtx.setPathTracerScene(activeCamera);
    }
  },
  onCameraChange: (val) => {
    if (val === "") {
      activeCamera = camera;
      controls.enabled = true;
    } else {
      activeCamera = gltfCameras[parseInt(val, 10)];
      controls.enabled = false;
    }
    updateCameraAspect(
      activeCamera,
      viewerEl.clientWidth,
      viewerEl.clientHeight,
    );
    renderPass.camera = activeCamera;

    if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
      resetPathTracerProgress();
      viewerCtx.setPathTracerScene(activeCamera);
    }
  },
  onScreenshot: () => {
    captureNextFrame = true;
  },
});

// --- GLTF Parsing & Rendering Logic ---
function clearCurrentMesh({ refreshPathTracer = true } = {}) {
  if (activeVideoRecorder) {
    activeVideoRecorder.stop();
    activeVideoRecorder = null;
  }
  sceneInspector.setRoot(null);
  animController.clear();
  if (currentMesh) {
    scene.remove(currentMesh);
    disposeThreeObject(currentMesh);
    currentMesh = null;
  }
  currentAnimations = [];
  currentGltfData = null;
  gltfCameras = [];
  gltfLights = [];
  sceneHasLights = false;
  currentOptimalExposure = 1.0;

  const lightsCbLabel = document.getElementById("lights-cb-label");
  if (lightsCbLabel) lightsCbLabel.style.display = "none";

  scene.environmentIntensity = 0.8;
  renderer.toneMappingExposure = 1.0;

  const camResult = populateCameraSelect(cameraSelect, [], camera, controls);
  activeCamera = camResult.activeCamera;
  if (viewerEl) {
    updateCameraAspect(
      activeCamera,
      viewerEl.clientWidth || window.innerWidth,
      viewerEl.clientHeight || window.innerHeight,
    );
  }
  renderPass.camera = activeCamera;

  if (
    refreshPathTracer &&
    pathTracingCb &&
    pathTracingCb.checked &&
    viewerCtx.pathTracer
  ) {
    resetPathTracerProgress();
    syncMainEnvironmentVisibility(true);
    viewerCtx.setPathTracerScene(activeCamera);
  }

  updateCaptureButtonState();
}

async function rebuildSceneFromGLTF(gltfData) {
  let oldBox = null;
  if (currentMesh) {
    animController.resetToZero();
    if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
      resetPathTracerProgress();
      syncMainEnvironmentVisibility(true);
      viewerCtx.setPathTracerScene(activeCamera);
    }
    currentMesh.updateMatrixWorld(true);
    oldBox = computeModelBounds(currentMesh, currentAnimations);
  }

  clearCurrentMesh({ refreshPathTracer: false });

  const gltf = await parseGlbBuffer(gltfData);
  if (isGodotPlaying) return;

  currentMesh = gltf.scene;
  currentAnimations = gltf.animations || [];
  const isWireframe = wireframeCb ? wireframeCb.checked : false;
  const isBloom = bloomCb ? bloomCb.checked : false;
  viewerCtx.applyBloom(isBloom, isWireframe);

  const extracted = extractCamerasAndLights(currentMesh);
  gltfCameras = extracted.gltfCameras;
  gltfLights = extracted.gltfLights;
  sceneHasLights = extracted.sceneHasLights;
  currentOptimalExposure = extracted.optimalExposure || 1.0;

  const lightsCbLabel = document.getElementById("lights-cb-label");
  if (lightsCbLabel) {
    lightsCbLabel.style.display = sceneHasLights ? "flex" : "none";
  }

  const useLights = lightsCb ? lightsCb.checked : true;
  gltfLights.forEach((l) => (l.visible = useLights));
  scene.environmentIntensity = sceneHasLights && useLights ? 0.0 : 0.8;
  renderer.toneMappingExposure =
    sceneHasLights && useLights ? currentOptimalExposure : 1.0;

  const camResult = populateCameraSelect(
    cameraSelect,
    gltfCameras,
    camera,
    controls,
  );
  activeCamera = camResult.activeCamera;

  const w = viewerEl ? viewerEl.clientWidth : window.innerWidth;
  const h = viewerEl ? viewerEl.clientHeight : window.innerHeight;
  updateCameraAspect(activeCamera, w, h);
  renderPass.camera = activeCamera;

  animController.setup(currentMesh, currentAnimations, camResult.hasCameras);
  setupMeshShadowsAndWireframe(currentMesh, isWireframe);

  scene.add(currentMesh);
  currentMesh.updateMatrixWorld(true);
  sceneInspector.setRoot(currentMesh);

  let geometryChanged = true;
  let newBox = null;
  if (oldBox && !oldBox.isEmpty()) {
    newBox = computeModelBounds(currentMesh, currentAnimations);
    if (!newBox.isEmpty()) {
      const epsilon = 0.001;
      if (
        oldBox.min.distanceTo(newBox.min) < epsilon &&
        oldBox.max.distanceTo(newBox.max) < epsilon
      ) {
        geometryChanged = false;
      }
    }
  }

  if (geometryChanged) {
    fitCamera();
  } else {
    if (newBox) {
      const size = newBox.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 10;
      applyDynamicBoundsToLights(currentMesh, maxDim * 1.5);
    }

    syncMainEnvironmentVisibility();
    if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
      resetPathTracerProgress();
      viewerCtx.setPathTracerScene(activeCamera);
    }
  }
}

function fitCamera() {
  if (!currentMesh) return;
  const worldBox = computeModelBounds(currentMesh, currentAnimations);
  if (worldBox.isEmpty()) return;

  floor.position.y = worldBox.min.y - 0.01;
  gridHelper.position.y = floor.position.y + 0.001;
  axesHelper.position.y = floor.position.y + 0.002;

  const { maxDim } = fitCameraToBox(
    camera,
    controls,
    dirLight,
    scene,
    worldBox,
  );

  applyDynamicBoundsToLights(currentMesh, maxDim * 1.5);
  syncMainEnvironmentVisibility();

  if (pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer) {
    resetPathTracerProgress();
    viewerCtx.setPathTracerScene(activeCamera);
  }
}

// Animation loop
let lastTime = performance.now();
let animateFrameId = null;

function startScadViewerLoop() {
  if (isGodotPlaying || animateFrameId !== null) return;
  lastTime = performance.now();
  animateFrameId = requestAnimationFrame(animate);
}

function stopScadViewerLoop() {
  if (animateFrameId !== null) {
    cancelAnimationFrame(animateFrameId);
    animateFrameId = null;
  }
}

function animate() {
  if (isGodotPlaying) {
    animateFrameId = null;
    return;
  }
  animateFrameId = requestAnimationFrame(animate);
  const now = performance.now();
  const delta = (now - lastTime) / 1000;
  lastTime = now;

  const isPT = Boolean(
    pathTracingCb && pathTracingCb.checked && viewerCtx.pathTracer,
  );
  const isRecording = Boolean(activeVideoRecorder);
  animController.update(delta, { pausePlayback: isPT || isRecording });

  controls.update();
  syncMainEnvironmentVisibility(isPT);
  sceneInspector.setHighlightVisible(
    !isPT && !captureNextFrame && !isRecording,
  );
  sceneInspector.update();

  if (isPT) {
    if (!isRecording) {
      viewerCtx.renderPathTracerSample();
      if (
        (ptStage === "preparing" || ptStage === "rendering") &&
        !ptIsComplete &&
        !viewerCtx.pathTracer.complete
      ) {
        ptPassCount++;
      }
      updatePathTracerProgressLabel();
    }
  } else if (!isRecording) {
    viewerCtx.render();
  }

  if (captureNextFrame) {
    captureNextFrame = false;
    const dlName = getScadExportBaseName(getEditorContent());
    renderer.domElement.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${dlName}.png`);
    }, "image/png");
  }
}

window.addEventListener("resize", () => {
  if (!viewerEl || activeVideoRecorder || isGodotPlaying) return;
  viewerCtx.resize(viewerEl.clientWidth, viewerEl.clientHeight, activeCamera);
});
setTimeout(() => window.dispatchEvent(new Event("resize")), 100);

const isLocal = ["localhost", "127.0.0.1", ""].includes(
  window.location.hostname,
);
editorEl.placeholder = "Enter OpenSCAD code here...";

let postMessageInitialized = false;
let pendingPostMessageData = null;

async function handleIncomingPostMessageContent(data) {
  let code = null;
  if (typeof data.encoded === "string" && data.encoded.length > 0) {
    code = await decodeCode(data.encoded);
  } else if (typeof data.content === "string") {
    code = data.content;
  }
  if (code === null) return;

  const explicitName =
    typeof data.name === "string" && data.name.trim() ? data.name.trim() : null;

  if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });

  if (isEmbedMode) {
    clearLastPatchToast();
    isRestoringWorkspace = true;
    try {
      autoDerivedModelName = null;
      pendingForceNameOverride = false;
      editorEl.value = code;
      modelNameInputEl.value = explicitName || "";
      currentEntryFile = null;
      currentEntryScadFile = null;
    } finally {
      isRestoringWorkspace = false;
    }
    syncMdFilesUi(editorEl.value);
    checkChanges();

    const godotProject = parseGodotMarkdownProject(getEditorContent());
    if (godotProject) {
      launchGodotProject(godotProject);
    } else {
      startScadViewerLoop();
      compileAndRender(getEditorContent());
    }
  } else {
    await openModelInLocalStore({
      content: code,
      name: explicitName,
      fallbackPrefix: "HTML Model",
      versionLabel: "Embedded HTML",
    });
    checkChanges();
    startScadViewerLoop();
    compileAndRender(getEditorContent());
  }

  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: "SCADIFY_LOADED" }, "*");
  }
}

window.addEventListener("message", async (event) => {
  if (event.source !== window.parent && event.source !== window) return;
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type !== "SCADIFY_LOAD_CONTENT") return;

  if (!postMessageInitialized) {
    pendingPostMessageData = data;
    return;
  }
  await handleIncomingPostMessageContent(data);
});

window.addEventListener("hashchange", async () => {
  if (isPostMessageHash(window.location.hash)) {
    return;
  }
  if (window.location.hash && window.location.hash.length > 1) {
    try {
      const hash = window.location.hash.substring(1);
      const code = await decodeCode(hash);
      if (code !== null) {
        if (isCurrentEmbedRequest()) {
          setEmbedMode(true);
        }
        await openModelInLocalStore({
          content: code,
          fallbackPrefix: "Shared Model",
          versionLabel: "Shared link",
        });
        checkChanges();
        if (isGodotPlaying) stopGodotPlayer({ skipCompile: true });
        compileAndRender(getEditorContent());
      }
    } catch (e) {
      console.error("Failed to decode hash on change", e);
    }
  } else {
    if (editorEl.value !== "") {
      await persistCurrentActiveModel("Before clear");
      clearLastPatchToast();
      isRestoringWorkspace = true;
      try {
        activeLocalModelId = DRAFT_MODEL_ID;
        modelNameInputEl.value = "";
        editorEl.value = "";
        currentEntryFile = null;
        currentEntryScadFile = null;
      } finally {
        isRestoringWorkspace = false;
      }
      await saveLocalModel({
        id: DRAFT_MODEL_ID,
        name: "",
        content: "",
        entryFile: null,
      });
      syncMdFilesUi("");
      checkChanges();
      saveWorkspaceImmediate();
      await refreshLocalModelsUi();
      await refreshVersionsUi();
      compileAndRender(getEditorContent());
    }
  }
});

(async function init() {
  if (isCurrentEmbedRequest()) {
    setEmbedMode(true);
  }

  const waitForPostMessage =
    isCurrentPostMessageRequest() && window.parent && window.parent !== window;

  if (isLocal) {
    const url = backendUrlEl.value.trim();
    await connectToServer(url, true);
  }

  if (!waitForPostMessage || !isEmbedMode) {
    await initLocalPersistence();
  } else {
    await refreshLocalModelsUi();
    await refreshVersionsUi();
  }

  if (
    !waitForPostMessage &&
    window.location.hash &&
    window.location.hash.length > 1 &&
    !isPostMessageHash(window.location.hash)
  ) {
    try {
      const hash = window.location.hash.substring(1);
      const code = await decodeCode(hash);
      if (code) {
        await openModelInLocalStore({
          content: code,
          fallbackPrefix: "Shared Model",
          versionLabel: "Shared link",
        });
      }
    } catch (e) {
      console.error("Failed to decode hash", e);
    }
  } else if (!waitForPostMessage) {
    const fileUrl = getFileParam(window.location.search);
    if (fileUrl) {
      try {
        const loaded = await fetchModelFromUrl(fileUrl, window.location.href);
        if (loaded) {
          await openModelInLocalStore({
            content: loaded.content,
            name: loaded.name,
            fallbackPrefix: "URL Model",
            versionLabel: "URL model",
          });
        }
      } catch (e) {
        console.error("Failed to load model from URL", e);
        updateLocalSaveStatus("Failed to load URL model", false);
      }
    }
  }

  postMessageInitialized = true;

  if (waitForPostMessage) {
    if (pendingPostMessageData) {
      const dataToLoad = pendingPostMessageData;
      pendingPostMessageData = null;
      await handleIncomingPostMessageContent(dataToLoad);
      return;
    }
    window.parent.postMessage({ type: "SCADIFY_READY" }, "*");
    return;
  }

  checkChanges();
  syncMdFilesUi(editorEl.value);

  if (isEmbedMode) {
    const godotProject = parseGodotMarkdownProject(getEditorContent());
    if (godotProject) {
      launchGodotProject(godotProject);
      return;
    }
  }

  startScadViewerLoop();
  setTimeout(() => compileAndRender(getEditorContent()), 500);
})();
