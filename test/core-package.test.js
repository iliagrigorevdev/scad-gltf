import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const coreDir = path.resolve(rootDir, "core");
const require = createRequire(import.meta.url);

test("scad-gltf-core - package has zero dependencies and no wrapper files in root", () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(coreDir, "package.json"), "utf-8"),
  );
  assert.strictEqual(pkg.name, "scad-gltf-core");
  assert.strictEqual(pkg.dependencies, undefined);
  assert.ok(!pkg.files.includes("editor/dist"));
  assert.ok(!pkg.files.includes("godot"));
  assert.ok(!pkg.files.includes("rust"));
  assert.ok(!pkg.files.includes("ue"));
  assert.ok(fs.existsSync(path.join(coreDir, "ext/openscad.wasm")));
  assert.ok(fs.existsSync(path.join(coreDir, "ext/openscad.js")));
  assert.ok(fs.existsSync(path.join(coreDir, "bin/convert.js")));

  for (const removed of [
    "src/index.js",
    "src/convert.js",
    "src/process-utils.js",
    "src/utils.js",
    "src/md-patch.js",
    "src/prompt.js",
    "src/prompt-profiles.js",
    "src/godot-utils.js",
    "src/ue-utils.js",
    "bin/convert.js",
  ]) {
    assert.strictEqual(
      fs.existsSync(path.join(rootDir, removed)),
      false,
      `${removed} should be removed`,
    );
  }
});

test("scad-gltf-core - exports resolve directly and compile SCAD", async () => {
  const coreConvert = await import("scad-gltf-core/convert");
  const { installWasmFetchPolyfill } =
    await import("scad-gltf-core/process-utils");
  installWasmFetchPolyfill();

  const wasmUrl = pathToFileURL(
    require.resolve("scad-gltf-core/openscad.wasm"),
  ).href;
  const glb = await coreConvert.convertScadToGltf("cube([4, 4, 4]);", {
    wasmUrl,
  });
  assert.ok(glb instanceof Uint8Array && glb.length > 100);

  const godotUtils = await import("scad-gltf-core/godot-utils");
  assert.strictEqual(typeof godotUtils.getGodotBin, "function");
  assert.strictEqual(typeof godotUtils.runGodotAsync, "function");

  const ueUtils = await import("scad-gltf-core/ue-utils");
  assert.strictEqual(typeof ueUtils.getUePaths, "function");
  assert.strictEqual(typeof ueUtils.buildUeProjectAsync, "function");
});
