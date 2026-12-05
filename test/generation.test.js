import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import { writeExtractedFiles } from "../src/cli-utils.js";
import { extractFilesFromMarkdown } from "scad-gltf-core/utils";
import { getProjectPrompts } from "../src/project-prompts.js";
import {
  generatePrompt,
  buildProfileMessages,
  buildRefinementPrompt,
  getRefinementPatchRules,
  getScadRefinementPatchRules,
} from "scad-gltf-core/prompt";

test("Markdown Extraction - Standard Project Files", () => {
  const mdContent = `
Here is your generated project:

### my_project/package.json
\`\`\`json
{
  "name": "my_project",
  "version": "1.0.0"
}
\`\`\`

Some intermediate explanation text.

### my_project/src/main.js
\`\`\`javascript
console.log("Hello, World!");
\`\`\`
  `;

  const files = extractFilesFromMarkdown(mdContent);

  assert.strictEqual(
    Object.keys(files).length,
    2,
    "Should extract exactly 2 files",
  );
  assert.ok(files["my_project/package.json"], "Should find package.json");
  assert.strictEqual(
    files["my_project/package.json"].trim(),
    '{\n  "name": "my_project",\n  "version": "1.0.0"\n}',
  );
  assert.ok(files["my_project/src/main.js"], "Should find main.js");
  assert.strictEqual(
    files["my_project/src/main.js"].trim(),
    'console.log("Hello, World!");',
  );
});

test("Markdown Extraction - Handles empty code blocks and weird spacing", () => {
  const mdContent = `
### empty_file.txt
\`\`\`
\`\`\`

###   weird_spacing.scad
\`\`\`openscad
cube(10);
\`\`\`
  `;

  const files = extractFilesFromMarkdown(mdContent);
  assert.strictEqual(Object.keys(files).length, 2);
  assert.strictEqual(files["empty_file.txt"].trim(), "");
  assert.strictEqual(files["weird_spacing.scad"].trim(), "cube(10);");
});

test("Markdown Extraction - Ignores invalid headers", () => {
  const mdContent = `
### This is just a standard markdown header, not a filepath
Some text goes here.

### my_project/real_file.json
\`\`\`json
{ "key": "value" }
\`\`\`

### Another loose header
\`\`\`
But it belongs to the previous context if not matched properly,
or gets ignored if the header regex doesn't match standard pathing.
\`\`\`
  `;

  const files = extractFilesFromMarkdown(mdContent);

  assert.strictEqual(
    Object.keys(files).length,
    1,
    "Should only extract the properly formatted filepath header",
  );
  assert.ok(
    files["my_project/real_file.json"],
    "Should contain the valid file",
  );
});

test("Markdown Extraction - Multiple code blocks per file handling", () => {
  const mdContent = `
### script.js
\`\`\`javascript
const a = 1;
\`\`\`
Some intervening text.
\`\`\`javascript
const b = 2;
\`\`\`
  `;

  const files = extractFilesFromMarkdown(mdContent);

  assert.strictEqual(Object.keys(files).length, 1, "Should map to one file");
  // By the current CLI parser design, once `inCodeBlock` switches back to false, it writes the file and clears currentFile.
  // Therefore, the second code block will be ignored unless a new `### filepath` is provided.
  assert.strictEqual(
    files["script.js"].trim(),
    "const a = 1;",
    "Should only capture the first code block immediately following the header",
  );
});

test("File Writing & Path Traversal Security", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "scad-test-write-"));

  const maliciousFiles = {
    "safe_file.txt": "safe content",
    "../evil_outside.txt": "evil content",
    "nested/../../../../etc/passwd": "very evil content",
  };

  try {
    writeExtractedFiles(maliciousFiles, tempDir);

    // Verify safe file was written
    const safeContent = fs.readFileSync(
      path.join(tempDir, "safe_file.txt"),
      "utf-8",
    );
    assert.strictEqual(safeContent, "safe content");

    // Verify malicious files were sanitized and written INSIDE the target directory
    // The cli-utils.js strip leading ../, so they should become "evil_outside.txt" and "etc/passwd" locally.
    assert.ok(
      fs.existsSync(path.join(tempDir, "evil_outside.txt")),
      "Path traversal should be stripped, file should end up in root temp dir",
    );
    assert.ok(
      fs.existsSync(path.join(tempDir, "etc/passwd")),
      "Nested path traversal should be stripped, file should end up in temp dir",
    );

    // Verify they did NOT escape the temp directory
    const parentDir = path.dirname(tempDir);
    assert.ok(!fs.existsSync(path.join(parentDir, "evil_outside.txt")));
  } finally {
    // Cleanup
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Project Prompts - Godot Generation", () => {
  const prompts = getProjectPrompts("godot");
  const promptRules = generatePrompt("A bouncy ball", { basic: false });
  const systemPrompt = prompts.buildSystemPrompt(promptRules, {});

  assert.ok(
    systemPrompt.includes("Godot 4 developer"),
    "Should declare Godot persona",
  );
  assert.ok(
    systemPrompt.includes("my_project/project.godot"),
    "Should require project.godot in delivery format",
  );
  assert.ok(
    systemPrompt.includes("OpenSCAD +Z (Up)      -> Godot +Y (Up)"),
    "Should include Godot coordinate conversion rules",
  );
  assert.ok(
    systemPrompt.includes("   === OPENSCAD SYNTAX RULES ==="),
    "Should indent OpenSCAD syntax rules inside item 1 to keep list numbering 1-4 intact",
  );
  assert.ok(
    systemPrompt.includes("mat.resource_name"),
    "Should explain matching named SCAD materials via resource_name in Godot",
  );
});

test("Project Prompts - Rust Bevy Generation", () => {
  const prompts = getProjectPrompts("bevy");
  const promptRules = generatePrompt("A spaceship", { basic: false });
  const systemPrompt = prompts.buildSystemPrompt(promptRules, {});

  assert.ok(
    systemPrompt.includes("Rust Bevy developer"),
    "Should declare Bevy persona",
  );
  assert.ok(systemPrompt.includes("Cargo.toml"), "Should require Cargo.toml");
  assert.ok(
    systemPrompt.includes("build.rs"),
    "Should mention build.rs script",
  );
});

test("Project Prompts - User SCAD Files Appending", () => {
  // Create a temporary SCAD file to test embedding
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "scad-embed-"));
  const tempScadPath = path.join(tempDir, "test_base.scad");
  fs.writeFileSync(
    tempScadPath,
    "module custom_wheel() { cylinder(r=5, h=2); }",
  );

  try {
    const prompts = getProjectPrompts("godot");
    const promptRules = generatePrompt("A car using the wheel", {
      basic: false,
    });

    // Embed the file
    const systemPrompt = prompts.buildSystemPrompt(promptRules, {
      scadFiles: [tempScadPath],
    });

    assert.ok(
      systemPrompt.includes("USER PROVIDED OPENSCAD FILES"),
      "Should include user files header",
    );
    assert.ok(
      systemPrompt.includes("test_base.scad"),
      "Should include the filename",
    );
    assert.ok(
      systemPrompt.includes("module custom_wheel()"),
      "Should embed the file contents",
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Project Prompts - Raw SCAD Generation Specifics", () => {
  const prompts = getProjectPrompts("scad");
  const promptRules = generatePrompt("A modular bracket", { basic: false });
  const systemPrompt = prompts.buildSystemPrompt(promptRules, {});

  assert.ok(
    systemPrompt.includes(
      "Generate an OpenSCAD script to design the following: A modular bracket",
    ),
    "Should pipe the raw prompt directly out without wrapping it in a project delivery format",
  );
  assert.ok(
    !systemPrompt.includes("3. Delivery Format (Single Markdown File)"),
    "Should NOT require Markdown file structures for raw SCAD projects",
  );

  const inputReq = prompts.buildInputRequest("A modular bracket");
  assert.strictEqual(
    inputReq,
    "A modular bracket",
    "Raw SCAD should pass the task directly as the input request",
  );
});

test("Project Prompts - Error on Unknown Project Type", () => {
  assert.throws(
    () => getProjectPrompts("unreal_engine"),
    /Unknown project type \/ prompt profile: unreal_engine/,
    "Should throw a clear error when an unsupported project type is requested",
  );
  assert.throws(
    () => getProjectPrompts("web"),
    /Unknown project type \/ prompt profile: web/,
    "Should reject removed web prompt profile",
  );
  assert.throws(
    () => getProjectPrompts("wgpu"),
    /Unknown project type \/ prompt profile: wgpu/,
    "Should reject removed wgpu prompt profile",
  );
});

test("Prompt Generator - Modular Flags", () => {
  // Test completely disabled
  const minimalRules = generatePrompt("Minimal cube", {
    basic: false,
    transmission: false,
    clearcoat: false,
    sheen: false,
    emissive: false,
    specular: false,
    iridescence: false,
    bakeColors: false,
    animation: false,
    lights: false,
    autoSmoothAngle: false,
  });

  assert.ok(
    !minimalRules.includes("Transmission:"),
    "Should omit transmission",
  );
  assert.ok(!minimalRules.includes("bone(name="), "Should omit animations");

  // Test with Animations and Lights
  const featuresRules = generatePrompt("Animated lamp", {
    basic: false,
    transmission: false,
    clearcoat: false,
    sheen: false,
    emissive: false,
    specular: false,
    iridescence: false,
    animation: true,
    lights: true,
  });

  assert.ok(
    featuresRules.includes("armature(animations="),
    "Should include animation rules",
  );
  assert.ok(
    featuresRules.includes("light(type="),
    "Should include lighting rules",
  );
  assert.ok(
    !featuresRules.includes("Camera Animation:"),
    "Should omit camera rule by default",
  );

  const cameraWithoutAnim = generatePrompt("Flythrough camera", {
    basic: false,
    transmission: false,
    clearcoat: false,
    sheen: false,
    emissive: false,
    specular: false,
    iridescence: false,
    animation: false,
    camera: true,
  });
  assert.ok(
    !cameraWithoutAnim.includes("Camera Animation:"),
    "Should not add camera rule when animation is disabled",
  );
});

test("Project Prompts - Camera Disabled by Default for All Project Types", () => {
  for (const projectType of ["scad", "godot", "bevy", "ue"]) {
    const msgs = buildProfileMessages(projectType, { task: "A test scene" });
    const combined = msgs.map((m) => m.content).join("\n");
    assert.ok(
      !combined.includes("Camera Animation:"),
      `${projectType} should disable camera by default`,
    );

    const enabledMsgs = buildProfileMessages(projectType, {
      task: "A test scene",
      promptOptions: { camera: true },
    });
    const enabledCombined = enabledMsgs.map((m) => m.content).join("\n");
    assert.ok(
      enabledCombined.includes("Camera Animation:"),
      `${projectType} should include camera rule when enabled`,
    );

    const disabledAnimMsgs = buildProfileMessages(projectType, {
      task: "A test scene",
      promptOptions: { animation: false, camera: true },
    });
    const disabledAnimCombined = disabledAnimMsgs
      .map((m) => m.content)
      .join("\n");
    assert.ok(
      !disabledAnimCombined.includes("Camera Animation:"),
      `${projectType} should omit camera rule when animation is disabled`,
    );
  }
});

test("Project Prompts - Follow-up Refinements Patch Format Rules", () => {
  const promptRules = generatePrompt("A rover", { basic: false });

  for (const projectType of ["godot", "bevy", "ue"]) {
    const prompts = getProjectPrompts(projectType);
    const systemPrompt = prompts.buildSystemPrompt(promptRules, {});

    assert.ok(
      systemPrompt.includes(
        "4. Follow-up Refinements (Markdown Patch Format):",
      ),
      `${projectType} should include follow-up refinement section`,
    );
    assert.ok(
      systemPrompt.includes("### my_project/main.scad"),
      `${projectType} should include scad patch example`,
    );
    assert.ok(
      systemPrompt.includes("<<<<<<< SEARCH") &&
        systemPrompt.includes("=======") &&
        systemPrompt.includes(">>>>>>> REPLACE"),
      `${projectType} should include SEARCH/REPLACE hunk format`,
    );
    assert.ok(
      systemPrompt.includes("(DELETE)"),
      `${projectType} should document file deletion syntax`,
    );
  }

  const scadPrompt = getProjectPrompts("scad").buildSystemPrompt(
    promptRules,
    {},
  );
  assert.ok(
    !scadPrompt.includes("4. Follow-up Refinements (Markdown Patch Format):"),
    "Raw SCAD profile should not include multi-file Markdown patch rules",
  );
});

test("Project Prompts - Refinement Prompt Builder", () => {
  const mdContent = [
    "### game/project.godot",
    "```ini",
    "config_version=5",
    "```",
    "",
    "### game/main.gd",
    "```gdscript",
    "extends Node3D",
    "```",
  ].join("\n");

  const withoutRequest = buildRefinementPrompt({
    projectContent: mdContent,
  });

  assert.ok(withoutRequest.startsWith(mdContent));
  assert.ok(withoutRequest.includes("=== REFINEMENT RULES ==="));
  assert.ok(withoutRequest.includes("- Markdown Patch Format:"));
  assert.ok(withoutRequest.includes("### my_project/main.scad"));
  assert.ok(withoutRequest.includes("<<<<<<< SEARCH"));
  assert.ok(!withoutRequest.includes("=== REFINEMENT REQUEST ==="));

  const withRequest = buildRefinementPrompt({
    projectContent: mdContent,
    refinementRequest: "Add jump sound effect",
  });
  assert.ok(
    withRequest.endsWith("=== REFINEMENT REQUEST ===\nAdd jump sound effect"),
  );

  const rules = getRefinementPatchRules();
  assert.ok(rules.includes("- Markdown Patch Format:"));
  assert.ok(rules.includes("### my_project/main.scad"));
});

test("Project Prompts - SCAD Refinement Prompt Builder", () => {
  const scadContent = "/* Model Name: ring */\ncylinder(r=5, h=2);";

  const withoutRequest = buildRefinementPrompt({
    projectContent: scadContent,
  });
  assert.ok(
    withoutRequest.startsWith(`\`\`\`openscad\n${scadContent}\n\`\`\``),
    "Should wrap raw SCAD content in an openscad fence",
  );
  assert.ok(withoutRequest.includes("=== REFINEMENT RULES ==="));
  assert.ok(withoutRequest.includes("OpenSCAD (.scad) model"));
  assert.ok(withoutRequest.includes("<<<<<<< SEARCH"));
  assert.ok(!withoutRequest.includes("- Markdown Patch Format:"));
  assert.ok(!withoutRequest.includes("=== REFINEMENT REQUEST ==="));

  const withRequest = buildRefinementPrompt({
    projectContent: scadContent,
    refinementRequest: "Increase radius to 8",
  });
  assert.ok(
    withRequest.endsWith("=== REFINEMENT REQUEST ===\nIncrease radius to 8"),
  );

  const alreadyFenced = `\`\`\`openscad\n${scadContent}\n\`\`\``;
  const fencedPrompt = buildRefinementPrompt({
    projectContent: alreadyFenced,
  });
  assert.ok(fencedPrompt.startsWith(alreadyFenced));
  assert.ok(!fencedPrompt.includes("```openscad\n```openscad"));

  const scadRules = getScadRefinementPatchRules();
  assert.ok(scadRules.includes("OpenSCAD (.scad) model"));
  assert.ok(scadRules.includes("<<<<<<< SEARCH"));
});

test("Project Prompts - buildProfileMessages builds role-separated OpenAI messages", () => {
  const scadMsgs = buildProfileMessages("scad", { task: "A brass lamp" });
  assert.strictEqual(scadMsgs.length, 1);
  assert.strictEqual(scadMsgs[0].role, "user");
  assert.ok(scadMsgs[0].content.includes("A brass lamp"));

  const ueMsgs = buildProfileMessages("ue", { task: "A drone simulator" });
  assert.strictEqual(ueMsgs.length, 2);
  assert.strictEqual(ueMsgs[0].role, "system");
  assert.ok(ueMsgs[0].content.includes("Unreal Engine 5"));
  assert.strictEqual(ueMsgs[1].role, "user");
  assert.ok(ueMsgs[1].content.includes("A drone simulator"));
});
