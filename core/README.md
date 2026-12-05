# scad-gltf-core

Lightweight, zero-dependency installation of `scad-gltf` without the Web Editor (`editor/dist`), Express server, Puppeteer, or MCP dependencies.

Includes:

- OpenSCAD WASM compiler (`ext/openscad.js`, `ext/openscad.wasm`)
- JS/TS compiler API (`scad-gltf-core/convert`)
- AI prompt builders (`scad-gltf-core/prompt`)
- Markdown & `SEARCH/REPLACE` patch utilities (`scad-gltf-core/utils`)
- Godot & Unreal Engine runner utilities (`scad-gltf-core/godot-utils`, `scad-gltf-core/ue-utils`)
- Standalone conversion CLI (`scad-convert`)

## Installation

```bash
npm install scad-gltf-core
```

For the full suite (Scadify Web Editor, `serve`, `mcp`, `gen`, `play`), install `scad-gltf`.

## CLI Usage

```bash
npx scad-convert model.scad model.glb
npx scad-convert ./src_models ./out_glbs --cache
npx scad-convert model.scad model.stl '{"variables": {"size": 20}}'
```

## JavaScript / Node.js API

```javascript
import { convertScadToGltf, convertScad } from "scad-gltf-core/convert";
import { installWasmFetchPolyfill } from "scad-gltf-core/process-utils";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

installWasmFetchPolyfill();
const require = createRequire(import.meta.url);
const wasmUrl = pathToFileURL(
  require.resolve("scad-gltf-core/openscad.wasm"),
).href;

const glb = await convertScadToGltf("cube([10, 10, 10]);", { wasmUrl });
```

### Vite / Web Bundlers

```javascript
import wasmUrl from "scad-gltf-core/openscad.wasm?url";
import { convertScadToGltf } from "scad-gltf-core/convert";

const glb = await convertScadToGltf("cylinder(h=20, r=5);", { wasmUrl });
```

## Credits

- **Core Engine:** Built on a custom fork of [OpenSCAD](https://openscad.org/) (source in [`openscad/`](https://github.com/iliagrigorevdev/scad-gltf/tree/main/openscad)).
- **glTF Export:** Uses [tinygltf](https://github.com/syoyo/tinygltf).
- **UV Unwrapping:** Texture baking uses [xatlas](https://github.com/jpcy/xatlas).

## License

Licensed under the **GNU General Public License v2.0 or later** (`GPL-2.0-or-later`), inheriting from [OpenSCAD](https://openscad.org/). See [`LICENSE`](https://github.com/iliagrigorevdev/scad-gltf/blob/main/LICENSE) for the full license text.
