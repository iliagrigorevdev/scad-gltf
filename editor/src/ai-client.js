import {
  isFenceClose,
  parseFenceOpen,
  parseMarkdownFileHeader,
} from "scad-gltf-core/utils";

export function normalizeOpenAiBaseUrl(baseUrl) {
  const trimmed = String(baseUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.replace(/\/(?:chat\/completions|models)$/i, "");
}

function buildAuthHeaders(apiKey, extra = {}) {
  const headers = { ...extra };
  const cleanKey = String(apiKey ?? "").trim();
  if (cleanKey) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }
  return headers;
}

async function extractApiErrorMessage(response) {
  let rawText = "";
  try {
    rawText = await response.text();
  } catch {
    rawText = "";
  }

  let detail = rawText.trim();
  if (detail) {
    try {
      const parsed = JSON.parse(detail);
      detail =
        parsed?.error?.message || parsed?.message || parsed?.detail || detail;
    } catch {
      // keep raw text
    }
  }

  if (detail.length > 500) {
    detail = detail.slice(0, 500) + "...";
  }

  const statusPart = `${response.status} ${response.statusText || ""}`.trim();
  return detail
    ? `AI API Error (${statusPart}): ${detail}`
    : `AI API Error (${statusPart})`;
}

function extractMessageTextContent(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part.text === "string") return part.text;
        return "";
      })
      .join("");
  }
  return "";
}

export function stripThinkBlocks(text) {
  const input = String(text ?? "");
  const thoughtParts = [];
  let cleaned = input.replace(/<think>([\s\S]*?)<\/think>/gi, (_m, inner) => {
    const trimmed = String(inner ?? "").trim();
    if (trimmed) thoughtParts.push(trimmed);
    return "";
  });

  // Handle unclosed trailing <think> block if stream was truncated
  cleaned = cleaned.replace(/<think>([\s\S]*)$/i, (_m, inner) => {
    const trimmed = String(inner ?? "").trim();
    if (trimmed) thoughtParts.push(trimmed);
    return "";
  });

  return {
    content: cleaned.trim(),
    reasoning: thoughtParts.join("\n\n").trim(),
  };
}

function extractFencedCodeBlocks(text) {
  const lines = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const blocks = [];
  let activeFence = null;
  let bodyLines = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (activeFence) {
      if (isFenceClose(line, activeFence.char, activeFence.len)) {
        blocks.push({
          info: activeFence.info,
          content: bodyLines.join("\n"),
        });
        activeFence = null;
        bodyLines = [];
      } else {
        bodyLines.push(line);
      }
      continue;
    }

    const fence = parseFenceOpen(line);
    if (fence) {
      activeFence = fence;
      bodyLines = [];
    }
  }

  return blocks;
}

function stripLeadingMarkdownProse(text) {
  const lines = text.split("\n");
  let activeFence = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (activeFence) {
      if (isFenceClose(line, activeFence.char, activeFence.len)) {
        activeFence = null;
      }
      continue;
    }

    const hdr = parseMarkdownFileHeader(line);
    if (hdr && /[/.]/.test(hdr)) {
      return i > 0 ? lines.slice(i).join("\n").trim() : text;
    }

    const fence = parseFenceOpen(line);
    if (fence) {
      activeFence = fence;
    }
  }

  return text;
}

function unwrapSingleOuterMarkdownFence(text) {
  const lines = text.split("\n");
  if (lines.length < 3) return text;

  const openFence = parseFenceOpen(lines[0]);
  if (!openFence) return text;
  if (openFence.info && !/^(?:markdown|md)$/i.test(openFence.info)) {
    return text;
  }

  if (!isFenceClose(lines[lines.length - 1], openFence.char, openFence.len)) {
    return text;
  }

  const inner = lines.slice(1, -1).join("\n");
  if (/^###\s+\S+/m.test(inner)) {
    return inner.trim();
  }
  return text;
}

export function unwrapMarkdownCodeResponse(
  rawText,
  { isRawScad = false } = {},
) {
  const { content } = stripThinkBlocks(rawText);
  let text = content.replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  if (isRawScad) {
    const blocks = extractFencedCodeBlocks(text);
    if (blocks.length > 0) {
      const scadBlock = blocks.find((b) => /^(?:openscad|scad)$/i.test(b.info));
      return (scadBlock || blocks[0]).content.trim();
    }
    return text;
  }

  text = unwrapSingleOuterMarkdownFence(text);
  text = stripLeadingMarkdownProse(text);
  return text;
}

export function hasImageContent(messages) {
  if (!Array.isArray(messages)) return false;
  return messages.some(
    (msg) =>
      Array.isArray(msg?.content) &&
      msg.content.some((part) => part?.type === "image_url"),
  );
}

export function attachImagesToMessages(messages, imageDataUrls = []) {
  if (!Array.isArray(messages)) return [];
  const validImages = (Array.isArray(imageDataUrls) ? imageDataUrls : [])
    .map((u) => String(u ?? "").trim())
    .filter(Boolean);

  if (validImages.length === 0) {
    return messages.map((m) => ({ ...m }));
  }

  const cloned = messages.map((m) => ({
    ...m,
    content: Array.isArray(m.content) ? [...m.content] : m.content,
  }));

  let targetIdx = -1;
  for (let i = cloned.length - 1; i >= 0; i--) {
    if (cloned[i]?.role === "user") {
      targetIdx = i;
      break;
    }
  }

  const imageParts = validImages.map((url) => ({
    type: "image_url",
    image_url: { url },
  }));

  if (targetIdx === -1) {
    cloned.push({ role: "user", content: imageParts });
    return cloned;
  }

  const target = cloned[targetIdx];
  const parts = Array.isArray(target.content)
    ? [...target.content]
    : target.content
      ? [{ type: "text", text: String(target.content) }]
      : [];

  target.content = [...parts, ...imageParts];
  return cloned;
}

export function stripImagesFromMessages(messages) {
  if (!Array.isArray(messages)) return [];
  return messages.map((msg) => {
    if (!Array.isArray(msg?.content)) {
      return { ...msg };
    }
    const remaining = msg.content.filter((part) => part?.type !== "image_url");
    if (remaining.length === 0) {
      return {
        ...msg,
        content:
          "[Images omitted because the server/model rejected image input]",
      };
    }
    if (remaining.every((part) => part?.type === "text")) {
      return {
        ...msg,
        content: remaining.map((part) => part.text || "").join("\n"),
      };
    }
    return {
      ...msg,
      content: remaining,
    };
  });
}

function isVisionUnsupportedError(status, errorMessage) {
  const lower = String(errorMessage ?? "").toLowerCase();
  if (
    /(?:image|vision|multimodal|image_url|expected a string|must be a string|cannot read.*image|does not support.*(?:image|vision)|unknown variant.*image_url)/i.test(
      lower,
    )
  ) {
    return true;
  }
  return status === 415;
}

export async function fetchOpenAiModels({
  baseUrl,
  apiKey = "",
  signal,
  fetchImpl = globalThis.fetch,
} = {}) {
  const normalizedBase = normalizeOpenAiBaseUrl(baseUrl);
  if (!normalizedBase) {
    throw new Error("OpenAI-compatible server URL is required.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("Fetch API is unavailable.");
  }

  const res = await fetchImpl(`${normalizedBase}/models`, {
    method: "GET",
    headers: buildAuthHeaders(apiKey),
    signal,
  });

  if (!res.ok) {
    throw new Error(await extractApiErrorMessage(res));
  }

  const data = await res.json();
  const rawList = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : [];

  const ids = rawList
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") {
        return String(item.id || item.name || item.model || "").trim();
      }
      return "";
    })
    .filter(Boolean);

  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
}

export async function generateWithOpenAi({
  baseUrl,
  apiKey = "",
  model = "",
  messages,
  images = [],
  stream = true,
  temperature,
  onDelta = null,
  onReasoning = null,
  onFallbackTextOnly = null,
  signal,
  fetchImpl = globalThis.fetch,
} = {}) {
  const normalizedBase = normalizeOpenAiBaseUrl(baseUrl);
  if (!normalizedBase) {
    throw new Error("OpenAI-compatible server URL is required.");
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("Messages array is required.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("Fetch API is unavailable.");
  }

  const endpoint = `${normalizedBase}/chat/completions`;
  const cleanModel = String(model ?? "").trim();
  let effectiveMessages = attachImagesToMessages(messages, images);
  let fellBackToTextOnly = false;

  const sendRequest = async (msgs) => {
    const payload = {
      messages: msgs,
      stream: Boolean(stream),
    };
    if (cleanModel) {
      payload.model = cleanModel;
    }
    if (typeof temperature === "number" && Number.isFinite(temperature)) {
      payload.temperature = temperature;
    }

    return fetchImpl(endpoint, {
      method: "POST",
      headers: buildAuthHeaders(apiKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify(payload),
      signal,
    });
  };

  let res = await sendRequest(effectiveMessages);
  if (!res.ok) {
    const errMsg = await extractApiErrorMessage(res);
    if (
      hasImageContent(effectiveMessages) &&
      isVisionUnsupportedError(res.status, errMsg)
    ) {
      fellBackToTextOnly = true;
      if (onFallbackTextOnly) onFallbackTextOnly(errMsg);
      effectiveMessages = stripImagesFromMessages(effectiveMessages);
      res = await sendRequest(effectiveMessages);
      if (!res.ok) {
        throw new Error(await extractApiErrorMessage(res));
      }
    } else {
      throw new Error(errMsg);
    }
  }

  const contentType = (res.headers?.get?.("content-type") || "").toLowerCase();
  const shouldStream =
    Boolean(stream) &&
    Boolean(res.body && typeof res.body.getReader === "function") &&
    !contentType.includes("application/json");

  let rawContent = "";
  let rawReasoning = "";
  let usedModel = cleanModel;
  let usage = null;

  const applyCompletionJson = (data) => {
    if (data?.error) {
      throw new Error(data.error.message || JSON.stringify(data.error));
    }
    const choice = data?.choices?.[0];
    const msg = choice?.message || {};
    const c = extractMessageTextContent(msg.content);
    const r = String(msg.reasoning_content ?? msg.reasoning ?? "");
    if (data?.model) usedModel = data.model;
    if (data?.usage) usage = data.usage;
    if (r) {
      rawReasoning += r;
      if (onReasoning) onReasoning(r, rawReasoning);
    }
    if (c) {
      rawContent += c;
      if (onDelta) onDelta(c, rawContent);
    }
  };

  if (shouldStream) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let sseBuffer = "";
    let rawFallbackBuffer = "";
    let sawSseEvent = false;
    let streamDone = false;

    const processLine = (rawLine) => {
      const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
      if (!line || line.startsWith(":")) return;
      if (!line.startsWith("data:")) return;

      sawSseEvent = true;
      const payloadStr = line.slice(5).trim();
      if (!payloadStr) return;
      if (payloadStr === "[DONE]") {
        streamDone = true;
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(payloadStr);
      } catch {
        return;
      }

      if (parsed?.error) {
        throw new Error(parsed.error.message || JSON.stringify(parsed.error));
      }
      if (parsed?.model) usedModel = parsed.model;
      if (parsed?.usage) usage = parsed.usage;

      const choice = parsed?.choices?.[0];
      const delta = choice?.delta || choice?.message || {};
      const reasoningPiece = String(
        delta.reasoning_content ?? delta.reasoning ?? "",
      );
      const contentPiece = extractMessageTextContent(delta.content);

      if (reasoningPiece) {
        rawReasoning += reasoningPiece;
        if (onReasoning) onReasoning(reasoningPiece, rawReasoning);
      }
      if (contentPiece) {
        rawContent += contentPiece;
        if (onDelta) onDelta(contentPiece, rawContent);
      }
    };

    try {
      while (!streamDone) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (!sawSseEvent && rawFallbackBuffer.length < 1_000_000) {
          rawFallbackBuffer += chunk;
        }
        sseBuffer += chunk;

        let nlIdx;
        while ((nlIdx = sseBuffer.indexOf("\n")) !== -1) {
          const line = sseBuffer.slice(0, nlIdx);
          sseBuffer = sseBuffer.slice(nlIdx + 1);
          processLine(line);
          if (streamDone) break;
        }
      }
      const tail = decoder.decode();
      if (tail) {
        if (!sawSseEvent && rawFallbackBuffer.length < 1_000_000) {
          rawFallbackBuffer += tail;
        }
        sseBuffer += tail;
      }
      if (!streamDone && sseBuffer) {
        processLine(sseBuffer);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }

    // Some OpenAI-compatible servers return JSON despite stream: true
    if (!sawSseEvent && rawFallbackBuffer.trim().startsWith("{")) {
      try {
        applyCompletionJson(JSON.parse(rawFallbackBuffer));
      } catch (err) {
        if (err instanceof SyntaxError) {
          // ignore malformed fallback
        } else {
          throw err;
        }
      }
    }
  } else {
    const data = await res.json();
    applyCompletionJson(data);
  }

  const stripped = stripThinkBlocks(rawContent);
  const mergedReasoning = [rawReasoning.trim(), stripped.reasoning]
    .filter(Boolean)
    .join("\n\n")
    .trim();

  return {
    content: stripped.content,
    reasoning: mergedReasoning,
    rawContent,
    model: usedModel,
    usage,
    fellBackToTextOnly,
  };
}
export function stripImagesFromOlderTurns(messages, keepLastUserImages = 1) {
  if (!Array.isArray(messages)) return [];
  const keepCount = Math.max(0, Number(keepLastUserImages) || 0);
  const userImageTurnIndices = [];

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (
      msg?.role === "user" &&
      Array.isArray(msg.content) &&
      msg.content.some((part) => part?.type === "image_url")
    ) {
      userImageTurnIndices.push(i);
    }
  }

  const keepSet = new Set(
    keepCount > 0 ? userImageTurnIndices.slice(-keepCount) : [],
  );

  return messages.map((msg, idx) => {
    if (keepSet.has(idx) || !Array.isArray(msg?.content)) {
      return { ...msg };
    }
    const hadImages = msg.content.some((part) => part?.type === "image_url");
    if (!hadImages) {
      return { ...msg };
    }
    const textParts = msg.content.filter((part) => part?.type !== "image_url");
    if (textParts.length === 0) {
      return {
        ...msg,
        content: "[Earlier viewport screenshot omitted]",
      };
    }
    if (textParts.every((part) => part?.type === "text")) {
      return {
        ...msg,
        content: textParts.map((part) => part.text || "").join("\n"),
      };
    }
    return {
      ...msg,
      content: textParts,
    };
  });
}

export function isAgenticApprovalResponse(rawText) {
  const { content } = stripThinkBlocks(rawText);
  const trimmed = content.replace(/\r\n/g, "\n").trim();
  if (!trimmed) return false;
  if (/^(`{3,}|~{3,})/m.test(trimmed)) return false;
  if (/^<{5,9}(?:\s+SEARCH)?\s*$/im.test(trimmed)) return false;
  if (/^###\s+\S+/m.test(trimmed)) return false;
  return /^(?:DONE|APPROVED|NO_CHANGES|LGTM|LOOKS_GOOD)\b/i.test(trimmed);
}

export function parseAgenticFeedbackResponse(rawText) {
  const { content, reasoning } = stripThinkBlocks(rawText);
  const trimmed = content.replace(/\r\n/g, "\n").trim();
  const done = isAgenticApprovalResponse(trimmed);
  const summary = done
    ? trimmed
        .replace(
          /^(?:DONE|APPROVED|NO_CHANGES|LGTM|LOOKS_GOOD)\s*[:\-–—]?\s*/i,
          "",
        )
        .trim()
    : "";
  return {
    done,
    summary,
    content: trimmed,
    reasoning,
  };
}

export function buildAgenticInspectionPrompt({
  originalTask = "",
  round = 1,
  maxRounds = 3,
  isRawScad = true,
  isGodotRuntime = false,
  sceneSummary = "",
  compileError = "",
  patchError = "",
  logsText = "",
  imageLabels = [],
  visionDisabled = false,
} = {}) {
  const formatInstruction = isRawScad
    ? "Output ONLY ONE ```openscad fenced code block using `<<<<<<< SEARCH` / `=======` / `>>>>>>> REPLACE` hunks (or the full updated OpenSCAD script if most of it changes)."
    : "Output ONLY modified, added, or deleted files using the Markdown Patch format (`### exact/relative/filepath` with `<<<<<<< SEARCH` / `=======` / `>>>>>>> REPLACE` hunks or full updated files inside a single fenced code block per header).";

  const cleanPatchErr = String(patchError || "").trim();
  if (cleanPatchErr) {
    return [
      `=== PATCH APPLICATION ERROR (Agent Step ${round}/${maxRounds}) ===`,
      `Your previous patch failed to apply cleanly:`,
      cleanPatchErr,
      ``,
      `Please fix the SEARCH/REPLACE blocks (ensure each SEARCH block matches the current file verbatim) or output the full updated file(s).`,
      formatInstruction,
    ].join("\n");
  }

  const cleanCompileErr = String(compileError || "").trim();
  if (cleanCompileErr) {
    const runtimeName = isGodotRuntime
      ? "Godot Web player"
      : "OpenSCAD compiler";
    return [
      `=== BUILD / RUNTIME ERROR (Agent Step ${round}/${maxRounds}) ===`,
      `The current version failed in ${runtimeName}:`,
      cleanCompileErr,
      logsText ? `\nRecent Logs:\n${logsText}` : "",
      ``,
      `Please diagnose and fix the error.`,
      formatInstruction,
    ]
      .filter(Boolean)
      .join("\n");
  }

  const sections = [
    `=== VISUAL INSPECTION (Agent Step ${round}/${maxRounds}) ===`,
  ];

  if (originalTask) {
    sections.push(`Goal: ${originalTask}`);
  }

  if (Array.isArray(imageLabels) && imageLabels.length > 0 && !visionDisabled) {
    sections.push(
      `Attached Rendered Viewport Views (${imageLabels.length}):\n` +
        imageLabels.map((lbl, idx) => `${idx + 1}. ${lbl}`).join("\n"),
    );
  } else if (visionDisabled) {
    sections.push(
      "Note: Image attachments are disabled because the server/model rejected vision input. Rely on the code and scene metrics below.",
    );
  }

  if (sceneSummary) {
    sections.push(`Scene Metrics:\n${sceneSummary}`);
  }

  if (logsText) {
    sections.push(`Runtime Logs:\n${logsText}`);
  }

  sections.push(
    [
      "Inspect the rendered result carefully against the goal:",
      "- Check geometry, proportions, part alignment/connectivity (no floating, detached, or unintentionally intersecting parts), orientation, surface detail, and PBR material/color contrast.",
      "- If the model already satisfies the goal well and needs no meaningful improvements, reply ONLY with: DONE: <brief 1-sentence summary> (with NO code blocks).",
      `- Otherwise, briefly explain what visual or structural issues to fix, then apply improvements. ${formatInstruction}`,
    ].join("\n"),
  );

  return sections.join("\n\n");
}
