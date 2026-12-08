import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import child_process from "node:child_process";
import {
  generateScadPreviewUrl,
  resolveCargoBin,
  buildCargoEnv,
} from "../src/cli-utils.js";

test("generateScadPreviewUrl - Compresses and encodes correctly", () => {
  const code = "cube([10,10,10]);";
  const baseUrl = "http://localhost:3000";

  const url = generateScadPreviewUrl(code, baseUrl);

  assert.ok(
    url.startsWith("http://localhost:3000/#c"),
    "URL should format correctly",
  );

  // Extract the base64 part
  const base64Part = url.replace("http://localhost:3000/#c", "");

  // Reverse the URL-safe replacements
  let standardBase64 = base64Part.replace(/-/g, "+").replace(/_/g, "/");
  // Pad if necessary
  while (standardBase64.length % 4) {
    standardBase64 += "=";
  }

  // Decode base64 -> Deflated Buffer
  const deflatedBuffer = Buffer.from(standardBase64, "base64");

  // Inflate -> Original String
  const inflatedString = zlib.inflateRawSync(deflatedBuffer).toString("utf-8");

  assert.strictEqual(
    inflatedString,
    code,
    "Inflated code should match original input",
  );
});

test("generateScadPreviewUrl - Handles empty input", () => {
  const url = generateScadPreviewUrl("");
  assert.ok(
    url.includes("#c"),
    "Should still generate a valid empty payload link",
  );
});

test("resolveCargoBin - Prefers CARGO_BIN, then PATH, then CARGO_HOME", (t) => {
  const origCargoBin = process.env.CARGO_BIN;
  const origCargoHome = process.env.CARGO_HOME;
  const exe = process.platform === "win32" ? "cargo.exe" : "cargo";

  try {
    process.env.CARGO_BIN = "/custom/bin/cargo";
    t.mock.method(fs, "existsSync", (p) => p === "/custom/bin/cargo");
    assert.strictEqual(resolveCargoBin(), "/custom/bin/cargo");

    delete process.env.CARGO_BIN;
    t.mock.method(child_process, "execSync", (cmd) => {
      if (cmd === `${exe} --version`) return Buffer.from("cargo 1.80.0");
      throw new Error("unexpected");
    });
    assert.strictEqual(resolveCargoBin(), exe);

    t.mock.method(child_process, "execSync", () => {
      throw new Error("ENOENT");
    });
    process.env.CARGO_HOME = "/opt/rust/cargo";
    const expectedHomeBin = path.join("/opt/rust/cargo", "bin", exe);
    t.mock.method(fs, "existsSync", (p) => p === expectedHomeBin);
    assert.strictEqual(resolveCargoBin(), expectedHomeBin);
  } finally {
    if (origCargoBin === undefined) delete process.env.CARGO_BIN;
    else process.env.CARGO_BIN = origCargoBin;
    if (origCargoHome === undefined) delete process.env.CARGO_HOME;
    else process.env.CARGO_HOME = origCargoHome;
  }
});

test("buildCargoEnv - Prepends CARGO_BIN/CARGO_HOME dir to PATH without duplicates", (t) => {
  const sep = path.delimiter;
  const cargoBin = path.resolve("/custom/rust/bin/cargo");
  const cargoDir = path.dirname(cargoBin);

  t.mock.method(fs, "existsSync", (p) => p === cargoDir);

  const env = buildCargoEnv(cargoBin, { PATH: "/usr/bin" });
  assert.strictEqual(env.PATH, `${cargoDir}${sep}/usr/bin`);

  const deduped = buildCargoEnv(cargoBin, {
    PATH: `${cargoDir}${sep}/usr/bin`,
  });
  assert.strictEqual(deduped.PATH, `${cargoDir}${sep}/usr/bin`);
});
