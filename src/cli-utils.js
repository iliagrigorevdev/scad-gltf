import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import os from "node:os";
import readline from "node:readline";
import cp, { spawn } from "node:child_process";
import zlib from "node:zlib";
import { getGodotBin } from "scad-gltf-core/godot-utils";
import {
  extractFilesFromMarkdown,
  extractModelNameFromScad,
  analyzeMarkdownPatch,
  analyzeScadPatch,
  applyMarkdownPatchPlan,
} from "scad-gltf-core/utils";

const __filename = fs.realpathSync(url.fileURLToPath(import.meta.url));
const __dirname = path.dirname(__filename);

export function resolveCargoBin() {
  const exe = process.platform === "win32" ? "cargo.exe" : "cargo";

  if (process.env.CARGO_BIN && fs.existsSync(process.env.CARGO_BIN)) {
    return process.env.CARGO_BIN;
  }

  try {
    cp.execSync(`${exe} --version`, { stdio: "ignore" });
    return exe;
  } catch {
    if (process.env.CARGO_HOME) {
      const cargoHomeBin = path.join(process.env.CARGO_HOME, "bin", exe);
      if (fs.existsSync(cargoHomeBin)) {
        return cargoHomeBin;
      }
    }
    return exe;
  }
}

export function buildCargoEnv(
  cargoBin = resolveCargoBin(),
  baseEnv = process.env,
) {
  const env = { ...baseEnv };
  const pathKey =
    Object.keys(env).find((k) => k.toLowerCase() === "path") || "PATH";
  const sep = path.delimiter;
  const currentEntries = String(env[pathKey] || "")
    .split(sep)
    .filter(Boolean);
  const existingSet = new Set(
    process.platform === "win32"
      ? currentEntries.map((p) => p.toLowerCase())
      : currentEntries,
  );

  const extraDirs = [];
  if (cargoBin && path.isAbsolute(cargoBin)) {
    extraDirs.push(path.dirname(cargoBin));
  }
  if (env.CARGO_HOME) {
    extraDirs.push(path.join(env.CARGO_HOME, "bin"));
  }

  const toPrepend = [];
  for (const dir of extraDirs) {
    if (!dir) continue;
    const norm = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (!existingSet.has(norm) && fs.existsSync(dir)) {
      existingSet.add(norm);
      toPrepend.push(dir);
    }
  }

  if (toPrepend.length > 0) {
    env[pathKey] = [...toPrepend, ...currentEntries].join(sep);
  }
  return env;
}

export function hasStdinData() {
  try {
    const stat = fs.fstatSync(0); // 0 is the file descriptor for STDIN
    return stat.isFIFO() || stat.isFile();
  } catch (e) {
    return false;
  }
}

export function parseTaskAndOptions(startIndex = 2) {
  let task = "";
  let optionsStr = "{}";

  if (hasStdinData()) {
    try {
      task = fs.readFileSync(0, "utf-8").trim();
    } catch (e) {
      console.error("Error reading from STDIN:", e);
    }
    if (process.argv[startIndex]) optionsStr = process.argv[startIndex];
  } else {
    if (process.argv[startIndex]) task = process.argv[startIndex];
    if (process.argv[startIndex + 1]) optionsStr = process.argv[startIndex + 1];
  }
  return { task, optionsStr };
}

export async function writeToClipboard(text) {
  const clipboardy = (await import("clipboardy")).default;
  await clipboardy.write(text);
}

export function waitForEnter(message) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      try {
        const tty = process.platform === "win32" ? "CONIN$" : "/dev/tty";
        const fd = fs.openSync(tty, "rs");
        process.stdout.write(message);
        const buf = Buffer.alloc(1);
        fs.readSync(fd, buf, 0, 1, null);
        fs.closeSync(fd);
        console.log();
        resolve();
        return;
      } catch (e) {
        console.log(
          message +
            " (Auto-continuing due to non-interactive terminal environment)",
        );
        resolve();
        return;
      }
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(message, () => {
      rl.close();
      resolve();
    });
  });
}

// Helper to ask a question and retrieve a text answer from the user
export function askQuestion(message) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      try {
        const tty = process.platform === "win32" ? "CONIN$" : "/dev/tty";
        const fd = fs.openSync(tty, "rs");
        process.stdout.write(message);
        let answer = "";
        const buf = Buffer.alloc(1);
        while (true) {
          const bytesRead = fs.readSync(fd, buf, 0, 1, null);
          if (bytesRead === 0) break;
          const char = buf.toString("utf-8");
          if (char === "\n" || char === "\r") break;
          answer += char;
        }
        fs.closeSync(fd);
        console.log();
        resolve(answer.trim());
        return;
      } catch (e) {
        console.log(
          message + " y (Auto-accepting due to non-interactive environment)",
        );
        resolve("y");
        return;
      }
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(message, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

export function logAIThinking(reasoning, isVerbose = false) {
  if (!reasoning) return;
  const lines = reasoning.trim().split("\n");
  if (lines.length === 0) return;

  console.log(`\n🤔 AI Thinking:`);
  if (isVerbose || lines.length <= 8) {
    console.log(`   | ${lines.join("\n   | ")}`);
    return;
  }

  // Hybrid view: initial intent + final conclusions
  const head = lines.slice(0, 3);
  const tail = lines.slice(-5);
  const hiddenCount = lines.length - head.length - tail.length;

  console.log(`   | ${head.join("\n   | ")}`);
  console.log(
    `   | ... [${hiddenCount} lines hidden, pass --verbose to view full thought process]`,
  );
  console.log(`   | ${tail.join("\n   | ")}`);
}

export function generateScadPreviewUrl(
  scadCode,
  baseUrl = "http://localhost:3000",
) {
  try {
    const deflated = zlib.deflateRawSync(Buffer.from(scadCode, "utf-8"));
    const base64 = deflated
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    return `${baseUrl}/#c${base64}`;
  } catch (e) {
    return null;
  }
}

export function writeExtractedFiles(files, targetDir) {
  for (const [filepath, content] of Object.entries(files)) {
    // Prevent directory traversal attacks
    const safePath = path.normalize(filepath).replace(/^(\.\.(\/|\\|$))+/, "");
    const absPath = path.resolve(targetDir, safePath);
    if (!absPath.startsWith(path.resolve(targetDir))) continue;

    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, "utf-8");
  }
}

export function detectProjectInDir(baseDir, expectedType = null) {
  let projectDir = null;
  let projectType = null;
  let latestTime = 0;

  const items = fs.readdirSync(baseDir);
  for (const item of items) {
    const itemPath = path.join(baseDir, item);
    if (!fs.statSync(itemPath).isDirectory()) continue;

    const isGodot = fs.existsSync(path.join(itemPath, "project.godot"));
    const isRust = fs.existsSync(path.join(itemPath, "Cargo.toml"));
    const isUe = fs.readdirSync(itemPath).some((f) => f.endsWith(".uproject"));

    let matchedType = null;
    if (expectedType) {
      if (expectedType === "godot" && isGodot) matchedType = "godot";
      else if ((expectedType === "bevy" || expectedType === "rust") && isRust) {
        matchedType = expectedType;
      } else if (expectedType === "ue" && isUe) {
        matchedType = "ue";
      }
    } else if (isGodot || isRust || isUe) {
      matchedType = isGodot ? "godot" : isRust ? "rust" : "ue";
    }

    if (matchedType) {
      const mtime = fs.statSync(itemPath).mtimeMs;
      if (mtime > latestTime) {
        latestTime = mtime;
        projectDir = itemPath;
        projectType = matchedType;
      }
    }
  }

  return projectDir ? { projectDir, projectType } : null;
}

export function truncateOutputTail(output, maxLen = 4000) {
  if (output.length <= maxLen) return output;
  return `...[truncated]...\n` + output.substring(output.length - maxLen);
}

export function extractMarkdownProjectToTemp(
  markdown,
  tempPrefix = "scad-project-",
  expectedType = null,
) {
  const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), tempPrefix));
  try {
    const files = extractFilesFromMarkdown(markdown);
    if (Object.keys(files).length === 0) {
      throw new Error(
        "No files could be extracted from the Markdown text. Make sure you use '### filepath' headers followed by code blocks.",
      );
    }

    writeExtractedFiles(files, tempBase);
    const detected = detectProjectInDir(tempBase, expectedType);
    if (!detected) {
      const markerHint =
        expectedType === "godot"
          ? "'project.godot'"
          : expectedType === "bevy" || expectedType === "rust"
            ? "'Cargo.toml'"
            : expectedType === "ue"
              ? "a '.uproject'"
              : "'project.godot', 'Cargo.toml', or '.uproject'";
      throw new Error(
        `The extracted Markdown output did not contain a valid project. Requires ${markerHint} inside a root directory block.`,
      );
    }

    return {
      tempBase,
      projectDir: detected.projectDir,
      projectType: detected.projectType,
      files,
    };
  } catch (err) {
    try {
      fs.rmSync(tempBase, { recursive: true, force: true });
    } catch (e) {}
    throw err;
  }
}

const DEFAULT_IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "target",
  ".godot",
  ".import",
  "dist",
  "build",
  "__pycache__",
  ".vs",
  ".vscode",
  "Binaries",
  "Intermediate",
  "Saved",
]);

function isBinaryBuffer(buffer) {
  const checkLen = Math.min(buffer.length, 8192);
  for (let i = 0; i < checkLen; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

export function collectFilesFromDirectory(inputDir, options = {}) {
  const absInputDir = path.resolve(inputDir);
  const rootName = path.basename(absInputDir);
  const ignoredDirs = options.ignoredDirs || DEFAULT_IGNORED_DIRS;
  const excludePath = options.excludePath
    ? path.resolve(options.excludePath)
    : null;

  const files = {};
  const skippedBinary = [];
  const skippedInvalidPath = [];

  function walk(currentDir) {
    const entries = fs
      .readdirSync(currentDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        if (excludePath && path.resolve(fullPath) === excludePath) {
          continue;
        }

        const relPath = path
          .relative(absInputDir, fullPath)
          .replace(/\\/g, "/");
        const displayPath = `${rootName}/${relPath}`;

        if (/\s/.test(displayPath)) {
          skippedInvalidPath.push(displayPath);
          continue;
        }

        const buffer = fs.readFileSync(fullPath);
        if (isBinaryBuffer(buffer)) {
          skippedBinary.push(displayPath);
          continue;
        }

        files[displayPath] = buffer.toString("utf-8").replace(/\r\n/g, "\n");
      }
    }
  }

  walk(absInputDir);
  return { files, skippedBinary, skippedInvalidPath };
}

export async function runAutomatedAIFlow(
  apiKey,
  baseUrl,
  modelName,
  systemPrompt,
  inputRequest,
  allowedTools = ["render_scad_model", "test_godot_project"],
  projectType = "godot",
  flowOptions = {},
) {
  if (!baseUrl) {
    throw new Error("Base URL is required to run the automated AI flow.");
  }

  const isVerbose = Boolean(
    flowOptions.verbose ||
    process.argv.includes("--verbose") ||
    process.argv.includes("-v") ||
    process.env.VERBOSE,
  );

  // Output a Markdown file for non-raw scad projects instead of a JS script
  const isRawScad = projectType === "scad";
  const outputFilename = `generate_${projectType}_project.${isRawScad ? "scad" : "md"}`;
  const modelTag = modelName ? ` (${modelName})` : "";

  console.log(`\n🚀 Starting automated AI generation${modelTag}...`);

  let mcpClient = null;
  let mcpTransport = null;
  let openaiTools = [];
  let serveProc = null;

  if (isRawScad) {
    console.log("🌐 Starting local viewer background server...");
    const scadServePath = path.resolve(__dirname, "../bin/serve.js");
    serveProc = spawn(process.execPath, [scadServePath], {
      cwd: process.cwd(),
      stdio: "ignore", // Hide Express logs from the terminal
      detached: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  try {
    const mcpClientIndex =
      await import("@modelcontextprotocol/sdk/client/index.js");
    const mcpClientStdio =
      await import("@modelcontextprotocol/sdk/client/stdio.js");

    console.log("🔌 Starting local SCAD MCP server...");
    mcpTransport = new mcpClientStdio.StdioClientTransport({
      command: process.execPath,
      args: [path.resolve(__dirname, "../bin/mcp.js")],
    });

    mcpClient = new mcpClientIndex.Client(
      { name: "scad-client", version: "1.0.0" },
      { capabilities: {} },
    );
    await mcpClient.connect(mcpTransport);

    const { tools } = await mcpClient.listTools();

    // Map MCP Tools to OpenAI expected standard function format
    openaiTools = tools
      .filter((t) => allowedTools.includes(t.name))
      .map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      }));

    console.log(
      `✔️  MCP tools linked: ${openaiTools.map((t) => t.function.name).join(", ")}`,
    );
  } catch (err) {
    console.warn(
      "⚠️  Could not initialize MCP client. Proceeding without visual tool support.",
      err.message,
    );
  }

  let messages = isRawScad
    ? [{ role: "user", content: systemPrompt }]
    : [
        { role: "system", content: systemPrompt },
        { role: "user", content: inputRequest },
      ];

  let iterations = 0;
  const maxIterations = 30;
  let disableImageSupport = false;
  let previousProjectMd = null;
  let previousScadCode = null;

  // Ensure the baseUrl points to the chat completions path
  const endpoint = baseUrl.replace(/\/+$/, "") + "/chat/completions";

  try {
    while (iterations < maxIterations) {
      iterations++;
      const waitingFrom = modelName ? ` from ${modelName}` : "";
      console.log(`\n🧠 Waiting for response${waitingFrom}...`);

      const body = {
        messages: messages,
      };

      if (modelName) {
        body.model = modelName;
      }

      if (openaiTools.length > 0) {
        body.tools = openaiTools;
      }

      let response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey || "sk-no-key-required"}`,
          },
          body: JSON.stringify(body),
        });
      } catch (error) {
        throw new Error(`AI API Network Error: ${error.message}`);
      }

      if (!response.ok) {
        const errorText = await response.text();

        // Auto-fallback if the model complains about image/vision input
        const errLower = errorText.toLowerCase();
        if (
          !disableImageSupport &&
          (errLower.includes("image") ||
            errLower.includes("vision") ||
            errLower.includes("invalid_request"))
        ) {
          console.log(
            "\n⚠️  API rejected image input. Falling back to text-only mode and retrying...",
          );
          disableImageSupport = true;

          // Strip any existing images from previous messages
          for (const msg of messages) {
            if (Array.isArray(msg.content)) {
              msg.content = msg.content.filter((c) => c.type !== "image_url");
              // If only text parts remain, just keep them. If empty, add placeholder.
              if (msg.content.length === 0) {
                msg.content =
                  "[Images removed by system fallback due to lack of model vision support]";
              }
            }
          }

          iterations--;
          continue;
        }

        throw new Error(
          `AI API Error: ${response.status} ${response.statusText}\n${errorText}`,
        );
      }

      const data = await response.json();
      const choice = data.choices[0];
      const message = choice.message;

      const reasoning = message.reasoning_content || message.reasoning || "";
      if (reasoning) {
        logAIThinking(reasoning, isVerbose);
      }

      // Append the assistant message exactly as provided (including tool_calls)
      messages.push(message);

      if (message.tool_calls && message.tool_calls.length > 0) {
        const toolImagesUserContent = [];

        for (const toolCall of message.tool_calls) {
          console.log(`\n⚙️  AI is using tool: ${toolCall.function.name}`);

          let argsToLog = {};
          try {
            argsToLog = JSON.parse(toolCall.function.arguments);
          } catch (e) {
            console.error(
              "   ❌ Failed to parse tool arguments:",
              toolCall.function.arguments,
            );
          }

          // Log truncated arguments to avoid flooding the terminal
          for (const key in argsToLog) {
            if (
              typeof argsToLog[key] === "string" &&
              argsToLog[key].length > 300
            ) {
              argsToLog[key] =
                argsToLog[key].substring(0, 300) +
                "\n... [truncated for logging]";
            }
          }
          console.log(
            `   Args:`,
            JSON.stringify(argsToLog, null, 2).replace(/\n/g, "\n   "),
          );

          if (!mcpClient) {
            console.error("   ❌ MCP client not available.");
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: "MCP client not available.",
            });
            continue;
          }

          try {
            const callArgs = JSON.parse(toolCall.function.arguments);

            if (disableImageSupport) {
              callArgs.return_images = false;
            }

            if (
              toolCall.function.name === "render_scad_model" &&
              callArgs.scad_code
            ) {
              const link = generateScadPreviewUrl(callArgs.scad_code);
              if (link) {
                console.log(
                  `   🔗 Intermediate Web Preview Link:\n      ${link}`,
                );
              }
            }

            const result = await mcpClient.callTool({
              name: toolCall.function.name,
              arguments: callArgs,
            });

            let responseText = "";
            let imageContents = [];
            for (const item of result.content) {
              if (item.type === "text") responseText += item.text + "\n";
              if (item.type === "image") {
                imageContents.push({
                  type: "image_url",
                  image_url: {
                    url: `data:${item.mimeType};base64,${item.data}`,
                  },
                });
              }
            }

            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: responseText || "Success",
            });

            if (imageContents.length > 0) {
              toolImagesUserContent.push({
                type: "text",
                text: `Visual result of ${toolCall.function.name}:`,
              });
              toolImagesUserContent.push(...imageContents);
            }

            console.log(`✔️  Tool ${toolCall.function.name} completed.`);

            if (responseText) {
              const lines = responseText.trim().split("\n");
              const previewLines = lines.slice(0, 15);
              console.log(`   Response:\n   | ${previewLines.join("\n   | ")}`);
              if (lines.length > 15)
                console.log(`   | ... [${lines.length - 15} more lines]`);
            }
          } catch (err) {
            console.error(`⚠️  Tool error: ${err.message}`);
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: `Error: ${err.message}`,
            });
          }
        }

        // Append accumulated tool images as a follow-up user message so the AI can "see" the visual outputs
        if (toolImagesUserContent.length > 0) {
          messages.push({
            role: "user",
            content: toolImagesUserContent,
          });
          const numImages = toolImagesUserContent.filter(
            (c) => c.type === "image_url",
          ).length;
          console.log(`   🖼️  Appended ${numImages} image(s) to AI context.`);
        }
      } else {
        const finalText = message.content || "";
        console.log("\n✅ AI proposed a final code version.");

        let finalCode = finalText.trim();
        let extractedFilename = outputFilename;

        if (isRawScad) {
          if (previousScadCode) {
            const analysis = analyzeScadPatch(previousScadCode, finalCode, {
              targetPath: extractedFilename,
            });
            const errorItems = analysis.items.filter(
              (item) => item.action === "error",
            );
            if (errorItems.length > 0) {
              const errorSummary = errorItems
                .map((item) => `- ${item.error}`)
                .join("\n");
              console.log(
                `   ⚠️  SCAD patch application failed; requesting fix from AI...`,
              );
              messages.push({
                role: "user",
                content: `Your OpenSCAD patch failed to apply cleanly:\n${errorSummary}\n\nPlease fix the SEARCH/REPLACE blocks (ensure SEARCH matches the current file verbatim) or output the complete updated OpenSCAD script inside a \`\`\`openscad block.`,
              });
              continue;
            }
            const appliedItem = analysis.items.find(
              (item) => item.action === "update" || item.action === "add",
            );
            if (appliedItem) {
              if (appliedItem.isSearchReplace) {
                console.log(`   🩹 Applied OpenSCAD SEARCH/REPLACE patch.`);
              }
              finalCode = appliedItem.newContent;
            } else {
              const match = finalText.match(
                /```(?:openscad|scad)?\r?\n([\s\S]*?)```/i,
              );
              finalCode = match ? match[1].trim() : finalText.trim();
            }
          } else {
            const match = finalText.match(
              /```(?:openscad|scad)?\r?\n([\s\S]*?)```/i,
            );
            finalCode = match ? match[1].trim() : finalText.trim();
          }

          extractedFilename = "generated_model.scad";
          let safeName = extractModelNameFromScad(finalCode);
          if (safeName) {
            safeName = safeName.toLowerCase();
            if (!safeName.endsWith(".scad")) safeName += ".scad";
            extractedFilename = safeName;
          }
        } else if (previousProjectMd) {
          const analysis = analyzeMarkdownPatch(previousProjectMd, finalCode);
          const errorItems = analysis.items.filter(
            (item) => item.action === "error",
          );
          if (errorItems.length > 0) {
            const errorSummary = errorItems
              .map((item) => `- ${item.targetPath}: ${item.error}`)
              .join("\n");
            console.log(
              `   ⚠️  Patch application failed for ${errorItems.length} file(s); requesting fix from AI...`,
            );
            messages.push({
              role: "user",
              content: `Your Markdown patch failed to apply cleanly:\n${errorSummary}\n\nPlease fix the SEARCH/REPLACE blocks (ensure SEARCH matches the current file verbatim) or output the full updated file(s).`,
            });
            continue;
          }

          if (
            !analysis.isLikelyFullProjectReplacement &&
            analysis.items.length > 0
          ) {
            const { updatedMd, appliedItems } = applyMarkdownPatchPlan(
              previousProjectMd,
              analysis.items,
            );
            if (appliedItems.length > 0) {
              console.log(
                `   🩹 Applied Markdown patch to ${appliedItems.length} file(s).`,
              );
              finalCode = updatedMd;
            }
          }
        }

        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "scad-preview-"));
        const tempFilePath = path.join(tempDir, extractedFilename);
        let runProc = null;

        try {
          fs.writeFileSync(tempFilePath, finalCode, "utf-8");
          if (isRawScad) {
            previousScadCode = finalCode;
            console.log(
              `   Generating OpenSCAD file to preview in a temporary folder...`,
            );
            console.log(`   Temp file: ${tempFilePath}`);

            const link = generateScadPreviewUrl(finalCode);
            if (link) {
              console.log(`\n🔗 Direct Web Preview Link:\n   ${link}\n`);
            }
          } else {
            console.log(
              `   Extracting Markdown project files to temporary folder...`,
            );
            const files = extractFilesFromMarkdown(finalCode);

            if (Object.keys(files).length === 0) {
              throw new Error(
                "No files could be extracted from the AI's Markdown output. Ensure it uses the '### filepath' format.",
              );
            }
            previousProjectMd = finalCode;
            writeExtractedFiles(files, tempDir);

            const detected = detectProjectInDir(tempDir, projectType);
            const projectDir = detected ? detected.projectDir : null;

            if (!projectDir) {
              console.log(`   ❌ Could not find the generated project folder.`);
              const expectedFile =
                projectType === "godot"
                  ? "project.godot"
                  : projectType === "bevy"
                    ? "Cargo.toml"
                    : ".uproject";
              messages.push({
                role: "user",
                content: `Your generated output successfully parsed, but no valid project directory was found. Make sure you place the required files (like ${expectedFile}) inside a root project folder block.`,
              });
              continue;
            }

            console.log(`   Project folder: ${projectDir}`);

            if (projectType === "godot") {
              console.log(
                `\n🎮 Launching project visually: ${path.basename(projectDir)}`,
              );
              const godotBin = getGodotBin();
              runProc = spawn(godotBin, ["--path", projectDir], {
                stdio: "ignore",
                detached: true,
              });
              runProc.unref();
            } else if (projectType === "bevy") {
              const fwName = "Bevy";
              console.log(
                `\n🦀 Building and running ${fwName} project: ${path.basename(projectDir)}...`,
              );
              const cargoCmd = resolveCargoBin();
              runProc = spawn(cargoCmd, ["run"], {
                cwd: projectDir,
                env: buildCargoEnv(cargoCmd),
                stdio: "inherit",
                detached: false,
              });
              runProc.on("error", (err) => {
                console.error(
                  `   ❌ Failed to launch ${cargoCmd}: ${err.message}`,
                );
              });
              await new Promise((resolve) => setTimeout(resolve, 2000));
            } else if (projectType === "ue") {
              console.log(
                `\n⚙️  Unreal Engine project generated: ${path.basename(projectDir)}`,
              );
              console.log(
                `   (Auto-launch is skipped for UE projects due to heavy compilation requirements.)`,
              );
              await new Promise((resolve) => setTimeout(resolve, 2000));
            }
          }

          const feedback = await askQuestion(
            "\nAre you happy with this result? (Type 'y' to accept, or type feedback for the AI to fix): ",
          );

          if (
            feedback.toLowerCase() === "y" ||
            feedback.toLowerCase() === "yes" ||
            feedback === ""
          ) {
            fs.copyFileSync(
              tempFilePath,
              path.resolve(process.cwd(), extractedFilename),
            );

            console.log(
              `\n🎉 Success! Final file finalized and written to: ${extractedFilename}`,
            );

            if (!isRawScad) {
              console.log(
                `▶️  Run it again later to unpack and play the final project with: scad-gltf play ${extractedFilename}`,
              );
            }

            break;
          } else {
            console.log("\n🔄 Sending your feedback back to the LLM...");
            messages.push({
              role: "user",
              content: isRawScad
                ? `I reviewed the current version. Here is my feedback to improve it:\n\n${feedback}\n\nPlease implement these fixes using \`SEARCH/REPLACE\` hunks inside a single \`\`\`openscad block (or output the complete updated OpenSCAD script if most of the file changes).`
                : `I reviewed the current version. Here is my feedback to improve it:\n\n${feedback}\n\nPlease implement these fixes using the Markdown Patch format (\`### filepath\` with \`SEARCH/REPLACE\` hunks or full updated files for modified, added, or deleted files only).`,
            });
          }
        } catch (err) {
          const stderr = err.stderr ? err.stderr.toString() : err.message;
          console.error(
            `   ❌ Failed to execute/preview generated code:\n${stderr}`,
          );
          messages.push({
            role: "user",
            content: `Your generated code threw an error when I tried to run/preview it locally:\n${stderr}\n\nPlease fix the ${isRawScad ? "OpenSCAD code" : "Markdown output format"}.`,
          });
        } finally {
          if (runProc) {
            try {
              runProc.kill();
            } catch (e) {}
          }
          try {
            fs.rmSync(tempDir, { recursive: true, force: true });
          } catch (e) {}
        }
      }
    }

    if (iterations >= maxIterations) {
      console.log(
        `\n⚠️ Reached maximum iterations (${maxIterations}). Terminating.`,
      );
    }
  } finally {
    if (mcpTransport) {
      try {
        await mcpTransport.close();
      } catch (e) {}
    }
    if (serveProc) {
      try {
        serveProc.kill();
      } catch (e) {}
    }
  }
}

export async function runCliApp({
  projectType,
  buildSystemPrompt,
  buildInputRequest,
  allowedTools = ["render_scad_model"],
  argStartIndex = 2,
}) {
  if (!projectType) {
    throw new Error("projectType is required.");
  }

  const isRawScad = projectType === "scad";
  const { task, optionsStr } = parseTaskAndOptions(argStartIndex);

  if (!task) {
    console.error("Error: Task parameter is required.");
    console.error(
      `Usage: scad-gltf gen ${projectType} "<description>" [options_json]`,
    );
    console.error(
      `   or: echo "<description>" | scad-gltf gen ${projectType} [options_json]`,
    );
    console.error("");
    console.error("Examples with JSON options (Automated AI flow):");
    if (isRawScad) {
      console.error(
        `  scad-gltf gen ${projectType} "A modular sci-fi corridor piece" '{"openaiApiKey": "sk-...", "openaiModel": "gpt-4o", "scadFiles": ["./base.scad"]}'`,
      );
    } else {
      console.error(
        `  scad-gltf gen ${projectType} "A simple 3D simulation" '{"openaiApiKey": "sk-...", "openaiModel": "gpt-4o", "scadFiles": ["./character.scad"]}'`,
      );
    }
    process.exit(1);
  }

  // Parse Options JSON
  // Disable heavy PBR features by default
  let options = {
    transmission: false,
    clearcoat: false,
    sheen: false,
    iridescence: false,
    colormap: false,
  };

  if (optionsStr) {
    try {
      const parsed = JSON.parse(optionsStr);
      options = { ...options, ...parsed }; // User provided options override defaults
    } catch (e) {
      console.error(`Invalid JSON options: ${optionsStr}`);
      process.exit(1);
    }
  }

  if (!isRawScad) {
    // Disable the modelName instructions specifically for these wrapper contexts
    options.modelName = false;
  }

  let promptRules = "";
  try {
    const { generatePrompt } = await import("scad-gltf-core/prompt");
    promptRules = generatePrompt(
      isRawScad ? task : "the 3D assets for the project",
      options,
    );
  } catch (e) {
    console.error("Error generating prompt rules from prompt.js:");
    console.error(e);
    process.exit(1);
  }

  const systemClipboardOutput = buildSystemPrompt(promptRules, options);
  const inputRequestOutput = buildInputRequest
    ? buildInputRequest(task, promptRules)
    : promptRules;

  // Check if API Key flows should be initialized instead of manual clipboard
  const openaiApiKey = options.openaiApiKey || process.env.OPENAI_API_KEY;
  const openaiBaseUrl = options.openaiBaseUrl || process.env.OPENAI_BASE_URL;
  const openaiModel = options.openaiModel || process.env.OPENAI_MODEL;

  if (openaiApiKey || openaiBaseUrl) {
    await runAutomatedAIFlow(
      openaiApiKey,
      openaiBaseUrl,
      openaiModel,
      systemClipboardOutput,
      inputRequestOutput,
      allowedTools,
      projectType,
      options,
    );
    return;
  }

  if (isRawScad) {
    try {
      await writeToClipboard(systemClipboardOutput);
      console.log(
        "✔️  Input request and syntax rules have been copied to the clipboard. You can now paste it into your LLM.",
      );
    } catch (err) {
      console.error("Error: Failed to copy input request to the clipboard.");
      console.error(err.message);
      process.exit(1);
    }
    return;
  }

  const combinedOutput = `=== SYSTEM PROMPT ===
${systemClipboardOutput}

=== USER REQUEST ===
${inputRequestOutput}`;

  try {
    await writeToClipboard(combinedOutput);
    console.log(
      "✔️  The system prompt and input request have been combined and copied to the clipboard. You can now paste them into your LLM.",
    );
  } catch (err) {
    console.error("Error: Failed to copy to the clipboard.");
    console.error(err.message);
    process.exit(1);
  }
}
