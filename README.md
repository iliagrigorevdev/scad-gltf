# SCAD GLTF

A WebAssembly (WASM) build of a custom OpenSCAD fork that compiles `.scad` scripts directly to **glTF/GLB** in the browser and Node.js.

Unlike standard OpenSCAD, this engine supports **PBR materials**, **hierarchical node animations**, **skeletal skinning**, **texture baking**, and **scene lights**—bridging procedural CAD with modern 3D engines (Three.js, Godot 4, Bevy, and Unreal Engine 5). The C++ fork source lives in `openscad/`.

- **✨ Web Editor (Scadify):** [https://iliagrigorevdev.github.io/scad-gltf/](https://iliagrigorevdev.github.io/scad-gltf/)
- **🎮 AI-Generated Godot Examples:** [https://iliagrigorevdev.github.io/scad-godot/](https://iliagrigorevdev.github.io/scad-godot/)

![Editor Screenshot](https://raw.githubusercontent.com/iliagrigorevdev/scad-gltf/main/screenshot.png)

## Choose Your Workflow

| Workflow                                                                                                    | Best For                                                                                                      | Setup                        |
| :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :--------------------------- |
| **[Scadify Web Editor](#1-scadify-web-editor)**                                                             | Live modeling, AI prompts, GPU path tracing, running/exporting Godot 4 `.md` games, and sharing 3D links      | None (runs in browser)       |
| **[`scad-gltf` CLI](#2-scad-gltf-cli)**                                                                     | Batch conversion, local workspace syncing (`serve`), AI generation loops (`gen`), and MCP agent tools (`mcp`) | `npm install -g scad-gltf`   |
| **[`scad-gltf-core` (Lightweight)](https://github.com/iliagrigorevdev/scad-gltf/blob/main/core/README.md)** | Minimal install without Web Editor, Puppeteer, Express, or MCP (`scad-convert` CLI + JS API)                  | `npm install scad-gltf-core` |
| **[JavaScript / Node.js API](#3-javascript--nodejs-api)**                                                   | Embedding SCAD compilation, prompt builders, or Markdown project tools in apps and scripts                    | `npm install scad-gltf-core` |

## Highlights

- **Direct SCAD → GLB / 3MF / CAD Export:** Compile to `.glb`, `.gltf`, `.3mf`, `.stl`, `.obj`, `.off`, `.wrl`, `.csg`, or `.svg`.
- **Extended PBR & Shading:** Full glTF material attributes via `color()` (`metalness`, `roughness`, `transmission`, `clearcoat`, `sheen`, `emissive`, `iridescence`, `unlit`, `name`, procedural `colormap`, and `$asa` smooth normals).
- **Animation & Skinning:** Rigid bone hierarchies (`armature()`, `bone()`), animated cameras, and vertex-weighted soft-body deformation (`skin()`).
- **Texture Baking & Scene Lights:** Project high-poly detail or procedural colormaps onto low-poly UV atlases (`bake()`), and place glTF lights (`light()`).
- **Multi-Engine AI & CLI Toolkit:** Generate, patch, test, and package full `.md` projects for Godot 4, Rust/Bevy, and Unreal Engine 5.

---

## 1. Scadify Web Editor

### Quick Start

1. Open [Scadify](https://iliagrigorevdev.github.io/scad-gltf/).
2. Write OpenSCAD code (or drag and drop a `.scad` or `.md` file onto the window).
3. Inspect the live 3D viewport, toggle **Path Tracing** (drop custom `.hdr` maps if desired), or scrub animations.
4. Export as **GLTF** (`.glb`), **3MF**, **SCAD**, **MD**, **Project ZIP**, **PNG**, **MP4/WebM**, or a compressed **Share** link.

### Key Capabilities

- **3D Viewport & Media Capture:** Auto-framing camera, wireframe, grid/axes, bloom, custom scene lights/cameras, fullscreen expand mode, GPU path tracing, timeline scrubbing, PNG screenshots, and frame-by-frame animation video recording.
- **AI Prompt Generator & Direct OpenAI-Compatible Generation:** Pick a profile (**OpenSCAD Model**, **Godot 4 Project**, **Rust Bevy Project**, or **Unreal Engine 5 Project**), toggle PBR/animation/baking rules, and either copy ready-to-paste prompts bundled with engine templates (`addons/scad_importer`, `build.rs`, `Plugins/ScadImporter`) or generate directly in the editor via any OpenAI-compatible server (OpenAI, OpenRouter, Ollama, LM Studio, llama.cpp, vLLM). Supports `/models` discovery, SSE streaming with live `<think>` / reasoning preview, optional **Include Editor as Reference**, viewport **📷 Snap Viewport** / **Auto-attach Screenshot** (3D viewer & Godot Web player) or uploaded/pasted reference images with automatic text-only fallback, **✨ Generate with AI**, and **🩹 Refine with AI** (auto-applying clean `SEARCH/REPLACE` or Markdown patches with undo snapshots, or opening the **🩹 Patch** modal on conflicts). Use **🩹 Copy Refinement Prompt** to copy the same patch prompt to your clipboard.
- **Multi-File Markdown & Patching:** Edit single-file `### filepath` bundles with syntax block highlighting, a cursor-synced file selector, and an interactive **🩹 Patch** modal supporting `<<<<<<< SEARCH` / `>>>>>>> REPLACE` hunks, `(DELETE)` markers, path remapping, single-file replacement, live diffs, and one-click **Undo**.
- **Local Version History & Comparison:** Auto-saves your draft in `localStorage` and stores named models + up to 50 snapshots per model in `IndexedDB`. Click **🔍 Compare** to inspect **Side-by-Side / Unified** code diffs and **Side-by-Side / Red-Green Overlay** 3D visual diffs across any saved versions.
- **In-Browser Godot 4 Player & Multi-Engine ZIP Export:** Paste a Godot 4 `.md` project (`project.godot` + `.scad` + `.gd`/`.tscn`) to compile `.scad` assets to `.glb` and run the game directly in WebAssembly (**🎮 Play Godot**) or export a standalone **⬇ Web ZIP**. Any Markdown project (Godot, Bevy, UE5) can also be exported via **⬇ Project ZIP** with precompiled `__scad_glbs/*.glb` fallbacks.
- **Native Builds via Local Backend:** When connected to `scad-gltf serve`, launch native **Godot**, **Rust (Cargo)**, or **Unreal Engine 5** builds directly from the editor with live log streaming.
- **URL Loading, Sharing & Embed Mode:** Load external files via `?file=<url>`, share compressed `#c...` links, or check **Embed Share** (`?embed=1`) to share a chromeless fullscreen viewer that auto-launches Godot games. Installable as a PWA.

### Workflow: Building Godot 4 Games with AI

1. **Configure or Copy a Prompt:** In Scadify's **AI Prompt Generator** tab, select **Godot 4 Project** and describe your game. Either enter your OpenAI-compatible Server Base URL / Model and click **✨ Generate with AI** (streaming directly into the editor), or click **📋 Copy Prompt to Clipboard** to paste into [Google AI Studio](https://aistudio.google.com/).
2. **Import (Clipboard Workflow):** If generating externally, copy the single-file Markdown response (preserving `### filepath` headers and code fences) and paste it into Scadify's **SCAD Editor**.
3. **Run in Browser:** Click **🎮 Play Godot** to compile `.scad` assets and play immediately in WebAssembly.
4. **Iterate with Patches:** Describe the changes you want (including any Godot console errors copied from **📋 Logs**) and click **🩹 Refine with AI** to automatically patch the project with undo history—or use **🩹 Copy Refinement Prompt** + **🩹 Patch** to review diffs and apply `SEARCH/REPLACE` updates manually.
5. **Share:** Check **Embed Share** and click **🔗 Share** to send friends a fullscreen, zero-setup playable link.

### Google AI Studio Chrome Extension

The extension in [`editor/`](https://github.com/iliagrigorevdev/scad-gltf/tree/main/editor) integrates directly into Google AI Studio:

- Adds **Preview 3D** buttons to `openscad`/`scad` code blocks with interactive camera, animation, lighting, and local `scad-gltf serve` save/dependency support.
- Captures preview PNGs directly into the AI Studio chat input for visual feedback.
- Adds a floating **✨ SCAD** prompt generator modal and an **Edit** button to open any snippet in Scadify.

**Install locally (Chrome / Edge / Brave):**

```bash
git clone https://github.com/iliagrigorevdev/scad-gltf.git
cd scad-gltf/editor
npm install && npm run build
```

Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select `scad-gltf/editor/dist`.

---

## 2. `scad-gltf` CLI

```bash
npm install -g scad-gltf
```

### Commands

| Command                                                                   | Description                                                                            |
| :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------- |
| `scad-gltf convert <in> <out> [options_json] [--cache]`                   | Convert a `.scad` file or directory to `.glb`, `.gltf`, `.3mf`, `.stl`, `.svg`, etc.   |
| `scad-gltf serve [--port <port>] [--ue-root <path>] [--godot-bin <path>]` | Start the local REST API, native project runners, and Scadify Web Editor for `cwd`.    |
| `scad-gltf gen <scad\|bevy\|godot\|ue> "<desc>" [options_json]`           | Copy a tailored AI prompt or run an automated LLM + MCP visual feedback loop.          |
| `scad-gltf play <project.md>`                                             | Unpack, build, and launch a `.md` project (`godot`, `bevy`, or `ue`) in a temp folder. |
| `scad-gltf extract <project.md> [out_dir]`                                | Unpack a `### filepath` Markdown project to disk.                                      |
| `scad-gltf pack <in_dir> [output.md]`                                     | Pack a local project directory into a single `### filepath` Markdown file.             |
| `scad-gltf mcp`                                                           | Start the stdio Model Context Protocol (MCP) server for AI assistants.                 |

### `convert`

Supports `.glb`, `.gltf`, `.3mf`, `.stl`, `.obj`, `.off`, `.wrl`, `.csg`, and `.svg`:

```bash
# Single file & batch directory conversion
scad-gltf convert model.scad model.glb
scad-gltf convert ./src_models ./out_stls '{"format": "stl"}'

# Smart caching (.import SHA-256 hashes of source + recursive include/use deps)
scad-gltf convert ./src_models ./out_glbs --cache

# Pass OpenSCAD -D variables (JSON or Base64-encoded JSON)
scad-gltf convert model.scad model.glb '{"variables": {"size": 20}}'
```

### `serve`

Serves the Scadify UI (default `http://localhost:3000`) and exposes REST endpoints scoped to the current working directory:

- `GET /api/scads`, `GET /api/scads/:filename`, `POST /api/scads`, `DELETE /api/scads/:filename` — Manage `.scad` and `.md` files.
- `POST /api/convert` — In-memory SCAD-to-GLB conversion (`{ content, options: { variables, additionalFiles } }`).
- `POST /api/:type/run`, `GET /api/:type/status`, `POST /api/:type/stop` (`ue`, `rust`, `godot`) — Precompile `.scad` assets, build, and launch native projects with incremental log streaming.

### `gen`

Without API env vars, copies the generated prompt to your clipboard. With `OPENAI_BASE_URL` / `OPENAI_API_KEY` (or inline JSON options), runs an interactive AI + MCP loop with multi-angle rendering, automatic text-only fallback if vision is unsupported, live local previews, and incremental Markdown patching:

```bash
# Clipboard mode
scad-gltf gen godot "A third-person 3D robot platformer"

# Automated mode (OpenAI, Gemini OpenAI endpoint, or local llama.cpp/vLLM)
export OPENAI_BASE_URL="https://api.openai.com/v1"
export OPENAI_API_KEY="sk-..."
export OPENAI_MODEL="gpt-4o"
scad-gltf gen bevy "A 3D spaceship shooter game"

# Include existing .scad files as context (also accepts description via STDIN)
scad-gltf gen godot "A game using my character" '{"scadFiles": ["./player.scad"]}'
```

### `play`, `extract` & `pack`

```bash
scad-gltf play generate_godot_project.md       # Unpack & run in temp dir (auto-cleans up)
scad-gltf extract generate_godot_project.md ./my_game
scad-gltf pack ./my_game ./my_game.md           # Skips binaries & build caches (.git, target, node_modules, etc.)
```

### `mcp` (Model Context Protocol Server)

Add to your MCP client configuration:

```json
{
  "mcpServers": {
    "scad-gltf": {
      "command": "scad-gltf",
      "args": ["mcp"]
    }
  }
}
```

**Available Tools:**

- `get_project_prompt` — Returns system/user prompts and syntax rules for `scad`, `bevy`, `godot`, or `ue`.
- `render_scad_model` — Compiles `.scad` (with `dependencies`) to GLB and returns base64 PNG renders from requested `camera_angles` at `animation_time` / `animation_index` (or validates syntax-only when `return_images: false`).
- `generate_scad_preview_link` — Creates a compressed Scadify preview URL (`#c...`).
- `test_godot_project` — Headlessly imports, runs a Godot `.md` project for `run_time` seconds, and returns logs + a screenshot.
- `compile_rust_project` — Extracts a Rust `.md` project and runs `cargo check`.
- `compile_ue_project` — Extracts a UE5 `.md` project and builds it via Unreal Build Tool (requires `UE_ROOT`).

### Environment Variables

| Variable          | Description                                                                                      |
| :---------------- | :----------------------------------------------------------------------------------------------- |
| `OPENAI_BASE_URL` | Base URL of an OpenAI-compatible `/chat/completions` endpoint for `scad-gltf gen`.               |
| `OPENAI_API_KEY`  | Optional Bearer API key for `scad-gltf gen`.                                                     |
| `OPENAI_MODEL`    | Model identifier for `scad-gltf gen`.                                                            |
| `VERBOSE`         | Print full AI reasoning output during `scad-gltf gen` (or pass `--verbose` / `-v`).              |
| `UE_ROOT`         | Unreal Engine installation directory (required for UE5 builds in `play`, `serve`, and `mcp`).    |
| `GODOT_BIN`       | Path to a Godot executable (falls back to `godot` on `PATH` or auto-downloads to `.godot-bin/`). |

---

## 3. JavaScript / Node.js API

Install the lightweight `scad-gltf-core` package (no editor, Puppeteer, Express, or MCP dependencies):

```bash
npm install scad-gltf-core
```

### Compiling OpenSCAD (`scad-gltf-core/convert`)

**Node.js** (polyfill `fetch` for local `file://` `.wasm` loading):

```javascript
import {
  convertScad,
  convertScadToGltf,
  convertScadTo3MF,
  SUPPORTED_EXTENSIONS,
} from "scad-gltf-core/convert";
import fs from "node:fs";
import path from "node:path";

const wasmUrl = `file://${path.resolve("node_modules/scad-gltf-core/ext/openscad.wasm")}`;

// Note: `scad-gltf` also uses an internal fetch polyfill in CLI commands;
// in custom Node scripts, map file:// URLs to fs.readFileSync:
global.fetch = async (url) => {
  const filePath = url.toString().replace(/^file:\/\//, "");
  return new Response(fs.readFileSync(filePath), {
    status: 200,
    headers: { "Content-Type": "application/wasm" },
  });
};

const scadCode = `
  include <parts/handle.scad>
  color("gold", metalness=1.0, roughness=0.2) sphere(r=size);
`;

const opts = {
  wasmUrl,
  variables: { size: 12 },
  additionalFiles: {
    "parts/handle.scad": "module handle() { cylinder(h=10, r=2); }",
  },
};

fs.writeFileSync("out.glb", await convertScadToGltf(scadCode, opts));
fs.writeFileSync(
  "out.3mf",
  await convertScadTo3MF(scadCode, { ...opts, lazyUnion: true }),
);
fs.writeFileSync("out.stl", await convertScad(scadCode, "stl", opts));
console.log("Supported:", [...SUPPORTED_EXTENSIONS]);
```

**Vite / Web Bundlers** (no `fetch` polyfill needed):

```javascript
import wasmUrl from "scad-gltf-core/openscad.wasm?url";
import { convertScadToGltf } from "scad-gltf-core/convert";

const glbData = await convertScadToGltf("cylinder(h=20, r=5);", { wasmUrl });
```

**Options:** `wasmUrl` (`string`), `binary` (`boolean`, default `true`), `variables` (`Object`, `-D` flags), `lazyUnion` (`boolean`, default `false`), `additionalFiles` (`Record<string, string>` for `include`/`use`).

### AI Prompt Builders (`scad-gltf-core/prompt`)

```javascript
import {
  generatePrompt,
  buildProfilePrompt,
  buildProfileMessages,
  buildRefinementPrompt,
} from "scad-gltf-core/prompt";

// 1. Standalone OpenSCAD syntax prompt
const scadPrompt = generatePrompt("a futuristic robot arm", {
  basic: true,
  transmission: true,
  clearcoat: true,
  sheen: true,
  emissive: true,
  specular: true,
  iridescence: true,
  unlit: true,
  autoSmoothAngle: true,
  animation: true,
  lights: false,
  colormap: false,
  bakeColors: false,
  bakeNormals: false,
  bakeOrm: false,
  bakeUvs: false,
  lazyUnion: false,
  modelName: true,
});

// 2. Full target-engine prompt ("scad" | "godot" | "bevy" | "ue")
const godotPrompt = buildProfilePrompt("godot", {
  task: "A third-person 3D robot platformer",
  promptOptions: { animation: true, emissive: true },
});

// 2b. Structured chat messages for OpenAI-compatible /chat/completions APIs
const godotMessages = buildProfileMessages("godot", {
  task: "A third-person 3D robot platformer",
  promptOptions: { animation: true, emissive: true },
});

// 3. Follow-up patch prompt for an existing .scad or .md bundle
const patchPrompt = buildRefinementPrompt({
  projectContent: existingMarkdownBundle,
  refinementRequest: "Increase wheel radius and add headlights",
});
```

### Markdown, Patching, Godot & Unreal Utilities

- **`scad-gltf-core/utils`** (browser & Node.js):
  - Bundles: `extractFilesFromMarkdown`, `packFilesToMarkdown`, `extractRootFolderFromMarkdownFiles`
  - SCAD metadata: `extractModelNameFromScad`, `extractScadDependencies`
  - Patching: `analyzeMarkdownPatch`, `analyzeScadPatch`, `applyMarkdownPatchPlan`, `parseSearchReplaceBlocks`, `applySearchReplaceHunks`, `replaceFileInMarkdown`, `removeFileFromMarkdown`
- **`scad-gltf-core/godot-utils`** (Node.js): `getGodotBin`, `ensureExportTemplates`, `ensureWebLibraries`, `runGodotAsync`
- **`scad-gltf-core/ue-utils`** (Node.js): `getUePaths`, `buildUeProjectAsync`, `runUeAsync`

---

## 4. Extended OpenSCAD Syntax

### PBR Materials, Colormaps & Smooth Shading

```openscad
$asa = 30.0; // Global auto-smooth angle in degrees (normals only; use $fn for geometry detail)

color(
    "white",
    name = "my_material",               // glTF material name (e.g., Godot resource_name)
    roughness = 0.0,                    // 0.0 (glossy) to 1.0 (matte)
    metalness = 1.0,                    // 1.0 for metals
    transmission = 0.9,                 // 0.0 to 1.0 optical transparency (keep alpha=1.0)
    thickness = 2.0,                    // Volume thickness for refraction
    ior = 1.5,                          // Water ~1.33, Glass ~1.5, Diamond ~2.4
    attenuationColor = [1.0, 1.0, 1.0],
    attenuationDistance = 0.0,
    clearcoat = 1.0,
    clearcoatRoughness = 0.1,
    sheen = 1.0,
    sheenColor = [1.0, 0.5, 0.5],
    sheenRoughness = 0.2,
    emissive = [0.0, 0.0, 0.0],
    emissiveIntensity = 1.0,
    specularColor = [1.0, 1.0, 1.0],
    specularIntensity = 1.0,
    iridescence = 0.0,
    iridescenceIOR = 1.3,
    unlit = false,
    colormap = function(x, y, z) [0.5, 0.5, 0.5, 1.0],
    $asa = 45.0
) {
    cylinder(h=10, r=5);
}
```

> **Note on `colormap`:** OpenSCAD separates function and variable namespaces, so always wrap custom functions in a lambda (`colormap=function(x,y,z) my_func(x,y,z)`). Colormaps auto-bake to a 256×256 texture by default; wrap in `bake(resolution=512)` to customize.

### Animations & Skeletal Skinning

```openscad
anim_data = [
  ["Action", [
    ["TopBone", [
      // [time_sec, [rot_x, rot_y, rot_z], optional [trans_x, trans_y, trans_z]]
      [0.0, [0, 0, 0]],
      [1.0, [0, 45, 0]],
      [2.0, [0, 0, 0]]
    ]]
  ]]
];

armature(animations = anim_data) {
  // Soft-body skinning: place directly inside armature(), outside bone() hierarchy
  skin(bones=["BottomBone", "TopBone"], weights=function(x, y, z) [1.0 - (z / 10), z / 10]) {
    color([0.2, 0.6, 1.0]) cylinder(h=10, r=2, $fn=32);
  }

  // Rigid parenting: meshes inside bone() move rigidly with that bone
  bone(name="BottomBone", t=[0, 0, 0], r=[0, 0, 0]) {
    color("gray") cube([8, 8, 2], center=true);
    bone(name="TopBone", t=[0, 0, 10], r=[0, 0, 0]) {
      color("red") cylinder(h=2, r=3);
    }
  }
}
```

- **90° Rotation Limit:** Split rotations >90° (e.g., 360° spins) into `0, 90, 180, 270, 360` keyframes to avoid glTF quaternion shortest-path flipping.
- **Absolute Local Keyframes:** Keyframe `r` and `t` replace the bone's resting `r`/`t` during playback.
- **Animated Cameras:** Name a bone `"Camera"` or `"camera"` (e.g., `"Camera_fov60"`, `"Camera_ortho_mag10"`). Looks along `+Y` with `+Z` up.

### Texture Baking & Scene Lights

```openscad
// Two-child bake: projects Child 1 (high-poly) onto Child 2 (low-poly)
bake(colors=true, normals=true, orm=false, resolution=1024, distance=2.0, bias=1e-4, dilation=2, msaa=2, index=0, rotate_uvs=true) {
    color("white") sphere(r=10, $fn=100);
    color("white", roughness=0.5, $asa=45) sphere(r=10, $fn=20);
}

// Single-child bake: auto-generate UVs/tangents (index > 0 shares atlas across meshes)
bake(resolution=512, index=1) {
    color("gold", metalness=1.0) cube([10, 10, 10]);
}

// Scene light: "directional" (Lux), "point" or "spot" (Candelas; shine along -Z by default)
translate([0, 0, 50]) rotate([0, 30, 0])
  light(type="spot", color=[1, 0.8, 0.8], intensity=5000.0, range=0.0, innerConeAngle=15.0, outerConeAngle=30.0)
    color("gray") cylinder(h=2, r=1, center=true);
```

---

## 5. Development & Credits

### Rebuilding WebAssembly (`openscad/`)

```bash
cd openscad
./scripts/wasm-base-docker-run.sh emcmake cmake -B build-web -DCMAKE_BUILD_TYPE=Release -DEXPERIMENTAL=1
./scripts/wasm-base-docker-run.sh cmake --build build-web -j2
cp build-web/openscad.js build-web/openscad.wasm ../core/ext/
```

### Updating the OpenSCAD Subtree

```bash
git remote add openscad https://github.com/openscad/openscad.git   # if not added
git subtree pull --prefix=openscad openscad master --squash
```

### Godot Web Runtime & Headless Setup

- Scadify's Godot Web runtime (`editor/public/godot/`) is fetched automatically on `predev` / `prebuild`, or manually via `cd editor && npm run setup:godot`.
- `scad-gltf play` and `test_godot_project` auto-download Godot into `.godot-bin/` if `godot` is missing from `PATH`. On headless Linux, install `xvfb` (`sudo apt-get install xvfb`).

### Credits

- **Core Engine:** Built on a custom fork of [OpenSCAD](https://openscad.org/) (source in `openscad/`).
- **glTF Export:** Uses [tinygltf](https://github.com/syoyo/tinygltf).
- **UV Unwrapping:** Texture baking uses [xatlas](https://github.com/jpcy/xatlas).
- **Godot Web Runtime:** In-browser `.md` project playback uses the [Godot Engine](https://godotengine.org/).
- **Path Tracing:** Scadify uses [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer).
- **Environment Map (HDR):** [Aristea Wreck Puresky](https://polyhaven.com/a/aristea_wreck_puresky) by **Jarod Guest** via [Poly Haven](https://polyhaven.com/) ([CC0](https://polyhaven.com/license)).

## License

Licensed under the **GNU General Public License v2.0 or later** (`GPL-2.0-or-later`), inheriting from [OpenSCAD](https://openscad.org/). See [`LICENSE`](https://github.com/iliagrigorevdev/scad-gltf/blob/main/LICENSE) for the full license text.
