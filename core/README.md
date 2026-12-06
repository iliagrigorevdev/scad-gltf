# scad-gltf-core

Lightweight, zero-dependency core package of [`scad-gltf`](https://github.com/iliagrigorevdev/scad-gltf) without the Web Editor (`editor/dist`), Express server, Puppeteer, or MCP dependencies.

Includes:

- OpenSCAD WASM compiler (`ext/openscad.js`, `ext/openscad.wasm`)
- JS/TS compiler API (`scad-gltf-core/convert`)
- AI prompt builders (`scad-gltf-core/prompt`)
- Markdown & `SEARCH/REPLACE` patch utilities (`scad-gltf-core/utils`)
- Process & WASM `fetch` polyfill utilities (`scad-gltf-core/process-utils`)
- Godot & Unreal Engine runner utilities (`scad-gltf-core/godot-utils`, `scad-gltf-core/ue-utils`)
- Standalone conversion CLI (`scad-convert`)

## Installation

```bash
npm install scad-gltf-core
```

For the full suite (Scadify Web Editor, `serve`, `mcp`, `gen`, `play`, `extract`, `pack`), see the [`scad-gltf`](https://github.com/iliagrigorevdev/scad-gltf) repository or install `scad-gltf`.

## CLI Usage

Supports `.glb`, `.gltf`, `.3mf`, `.stl`, `.obj`, `.off`, `.wrl`, `.csg`, and `.svg`:

```bash
npx scad-convert model.scad model.glb
npx scad-convert ./src_models ./out_glbs --cache
npx scad-convert model.scad model.stl '{"variables": {"size": 20}}'
```

## JavaScript / Node.js API

### Compiling OpenSCAD (`scad-gltf-core/convert`)

**Node.js** (call `installWasmFetchPolyfill()` to handle local `file://` `.wasm` loading):

```javascript
import {
  convertScad,
  convertScadToGltf,
  convertScadTo3MF,
  SUPPORTED_EXTENSIONS,
} from "scad-gltf-core/convert";
import { installWasmFetchPolyfill } from "scad-gltf-core/process-utils";
import fs from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

installWasmFetchPolyfill();
const require = createRequire(import.meta.url);
const wasmUrl = pathToFileURL(
  require.resolve("scad-gltf-core/openscad.wasm"),
).href;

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

const glb = await convertScadToGltf("cylinder(h=20, r=5);", { wasmUrl });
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
- **`scad-gltf-core/process-utils`** (Node.js): `installWasmFetchPolyfill`, `spawnWithTimeout`
- **`scad-gltf-core/godot-utils`** (Node.js): `getGodotBin`, `ensureExportTemplates`, `ensureWebLibraries`, `runGodotAsync`
- **`scad-gltf-core/ue-utils`** (Node.js): `getUePaths`, `buildUeProjectAsync`, `runUeAsync`

## Extended OpenSCAD Syntax

See the [Extended OpenSCAD Syntax](https://github.com/iliagrigorevdev/scad-gltf#3-extended-openscad-syntax) documentation in the main [`scad-gltf`](https://github.com/iliagrigorevdev/scad-gltf) repository for details on PBR materials, `colormap`, `armature()`/`skin()`, `bake()`, and `light()`.

## Credits

- **Core Engine:** Built on a custom fork of [OpenSCAD](https://openscad.org/) (source in [`openscad/`](https://github.com/iliagrigorevdev/scad-gltf/tree/main/openscad)).
- **glTF Export:** Uses [tinygltf](https://github.com/syoyo/tinygltf).
- **UV Unwrapping:** Texture baking uses [xatlas](https://github.com/jpcy/xatlas).

## License

Licensed under the **GNU General Public License v2.0 or later** (`GPL-2.0-or-later`), inheriting from [OpenSCAD](https://openscad.org/). See [`LICENSE`](https://github.com/iliagrigorevdev/scad-gltf/blob/main/LICENSE) for the full license text.
