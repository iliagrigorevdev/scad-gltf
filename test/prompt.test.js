import test from "node:test";
import assert from "node:assert";
import { generatePrompt } from "scad-gltf-core/prompt";

test("Prompt Generator - Requires Description", () => {
  assert.throws(
    () => generatePrompt(),
    /A description is required/,
    "Should throw if description is missing",
  );
});

test("Prompt Generator - Defaults", () => {
  const prompt = generatePrompt("A spaceship");

  // Default features
  assert.ok(prompt.includes("'name'"));
  assert.ok(prompt.includes("Material Name:"));
  assert.ok(prompt.includes("metalness"));
  assert.ok(prompt.includes("transmission"));
  assert.ok(prompt.includes("sheen"));
  assert.ok(prompt.includes("$asa="));
  assert.ok(prompt.includes("armature(animations="));

  // Features off by default
  assert.ok(!prompt.includes("Camera Animation:"));
  assert.ok(!prompt.includes("lazy-union"));
  assert.ok(!prompt.includes("bake("));
  assert.ok(!prompt.includes("light("));
});

test("Prompt Generator - Texture Baking Flags", () => {
  const prompt = generatePrompt("A textured rock", {
    bakeColors: true,
    bakeNormals: true,
  });

  assert.ok(
    prompt.includes("bake(colors=true, normals=true"),
    "Should build bake signature correctly",
  );
  assert.ok(
    prompt.includes("project and bake the high-poly's solid colors"),
    "Should include color explanation",
  );
  assert.ok(
    prompt.includes("tangent-space normal map"),
    "Should include normal explanation",
  );
});

test("Prompt Generator - Geometry & Output Toggles", () => {
  const prompt = generatePrompt("A gear", {
    lazyUnion: true,
    modelName: true,
    lights: true,
    camera: true,
  });

  assert.ok(prompt.includes("lazy-union"), "Should mention lazy-union");
  assert.ok(prompt.includes("Model Name:"), "Should include model naming rule");
  assert.ok(prompt.includes("light(type="), "Should include light syntax");
  assert.ok(
    prompt.includes("Camera Animation:"),
    "Should include camera rule when camera and animation are enabled",
  );

  const noAnimCameraPrompt = generatePrompt("A gear", {
    animation: false,
    camera: true,
  });
  assert.ok(
    !noAnimCameraPrompt.includes("Camera Animation:"),
    "Should omit camera rule when animation is disabled",
  );

  const noMatNamePrompt = generatePrompt("A gear", { materialName: false });
  assert.ok(
    !noMatNamePrompt.includes("Material Name:"),
    "Should omit Material Name rule when materialName is false",
  );
});
