import test from "node:test";
import assert from "node:assert";
import { register } from "node:module";

const mockThreeCode = `
export const MathUtils = {
  radToDeg: (r) => (r * 180) / Math.PI,
};
export class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
}
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
}
export class Box3 {
  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) {
    this.min = min; this.max = max;
  }
  copy(b) { this.min.copy(b.min); this.max.copy(b.max); return this; }
  isEmpty() { return this.max.x < this.min.x; }
  setFromCenterAndSize(center, size) {
    const hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
    this.min.set(center.x - hx, center.y - hy, center.z - hz);
    this.max.set(center.x + hx, center.y + hy, center.z + hz);
    return this;
  }
  setFromObject(obj) {
    this.min.set(Infinity, Infinity, Infinity);
    this.max.set(-Infinity, -Infinity, -Infinity);
    const visit = (o) => {
      if (o.isMesh && o._bounds) {
        this.min.x = Math.min(this.min.x, o._bounds.min.x);
        this.min.y = Math.min(this.min.y, o._bounds.min.y);
        this.min.z = Math.min(this.min.z, o._bounds.min.z);
        this.max.x = Math.max(this.max.x, o._bounds.max.x);
        this.max.y = Math.max(this.max.y, o._bounds.max.y);
        this.max.z = Math.max(this.max.z, o._bounds.max.z);
      }
      for (const c of o.children || []) visit(c);
    };
    visit(obj);
    return this;
  }
  getSize(target) {
    return target.set(
      this.max.x - this.min.x,
      this.max.y - this.min.y,
      this.max.z - this.min.z,
    );
  }
}
export class Box3Helper {
  constructor(box, color) {
    this.box = box;
    this.color = color;
    this.visible = true;
    this.geometry = { dispose: () => {} };
    this.material = { dispose: () => {} };
  }
}
export class Raycaster {
  setFromCamera() {}
  intersectObject(root) { return root._raycastHits || []; }
}
`;

const loaderSrc = `
const threeUrl = ${JSON.stringify("data:text/javascript," + encodeURIComponent(mockThreeCode))};
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "three/webgpu" || specifier === "three") {
    return { shortCircuit: true, url: threeUrl };
  }
  return nextResolve(specifier, context);
}
`;

register(
  "data:text/javascript," + encodeURIComponent(loaderSrc),
  import.meta.url,
);

const {
  getNodeKind,
  getNodeDisplayName,
  getGeometryStats,
  extractMaterialDetails,
  buildSceneTree,
  filterSceneTree,
  computeIsolationKeepIds,
  createSceneInspector,
} = await import("../editor/src/scene-inspector.js");

class FakeEl {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.id = "";
    this.className = "";
    this.type = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.textContent = "";
    this.title = "";
    this.style = {};
    this.dataset = {};
    this.attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this._listeners = new Map();
    this.classList = {
      contains: (c) => this.className.split(/\s+/).filter(Boolean).includes(c),
      add: (...cs) => {
        const s = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const c of cs) s.add(c);
        this.className = Array.from(s).join(" ");
      },
      remove: (...cs) => {
        const rem = new Set(cs);
        this.className = this.className
          .split(/\s+/)
          .filter((c) => c && !rem.has(c))
          .join(" ");
      },
      toggle: (c, force) => {
        const on =
          force !== undefined ? Boolean(force) : !this.classList.contains(c);
        if (on) this.classList.add(c);
        else this.classList.remove(c);
        return on;
      },
    };
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (k === "id") this.id = String(v);
    if (k === "class") this.className = String(v);
    if (k === "type") this.type = String(v);
  }
  appendChild(c) {
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  append(...nodes) {
    for (const n of nodes) this.appendChild(n);
  }
  replaceChildren(...nodes) {
    for (const c of this.children) c.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }
  focus() {}
  scrollIntoView() {}
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this._listeners.get(type) || [];
    this._listeners.set(
      type,
      list.filter((f) => f !== fn),
    );
  }
  dispatchEvent(ev) {
    ev.target = ev.target || this;
    ev.stopPropagation = ev.stopPropagation || (() => {});
    ev.preventDefault = ev.preventDefault || (() => {});
    for (const fn of [...(this._listeners.get(ev.type) || [])]) fn(ev);
  }
  set innerHTML(html) {
    this.children = [];
    if (!html) return;
    const tagRegex = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
    const stack = [this];
    const voidTags = new Set(["input", "br", "hr"]);
    let m;
    while ((m = tagRegex.exec(html)) !== null) {
      const full = m[0];
      const tag = m[1].toLowerCase();
      const attrsStr = m[2];
      if (full.startsWith("</")) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const node = new FakeEl(tag);
      const idM = attrsStr.match(/\bid="([^"]*)"/);
      if (idM) node.id = idM[1];
      const clsM = attrsStr.match(/\bclass="([^"]*)"/);
      if (clsM) node.className = clsM[1];
      stack[stack.length - 1].appendChild(node);
      if (!full.endsWith("/>") && !voidTags.has(tag)) {
        stack.push(node);
      }
    }
  }
  _walk(fn) {
    for (const c of this.children) {
      fn(c);
      c._walk(fn);
    }
  }
  querySelector(sel) {
    let found = null;
    this._walk((n) => {
      if (found) return;
      if (sel.startsWith("#") && n.id === sel.slice(1)) found = n;
      else if (sel.startsWith(".") && n.classList.contains(sel.slice(1)))
        found = n;
    });
    return found;
  }
  querySelectorAll(sel) {
    const out = [];
    this._walk((n) => {
      if (sel.startsWith("#") && n.id === sel.slice(1)) out.push(n);
      else if (sel.startsWith(".") && n.classList.contains(sel.slice(1)))
        out.push(n);
    });
    return out;
  }
}

function makeMockSceneGraph() {
  const hullMesh = {
    uuid: "u-hull",
    name: "Hull",
    isMesh: true,
    visible: true,
    position: { x: 0, y: 1, z: 0 },
    rotation: { x: 0, y: Math.PI / 2, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    geometry: {
      attributes: { position: { count: 24 }, normal: { count: 24 } },
      index: { count: 36 },
    },
    material: {
      name: "gold_paint",
      type: "MeshStandardMaterial",
      color: { r: 1, g: 0.8, b: 0.2, getHexString: () => "ffcc33" },
      metalness: 0.9,
      roughness: 0.2,
      clearcoat: 0.8,
      emissive: { r: 0, g: 0, b: 0 },
      opacity: 1,
    },
    _bounds: { min: { x: -2, y: 0, z: -2 }, max: { x: 2, y: 2, z: 2 } },
    children: [],
    updateMatrixWorld() {},
    traverse(cb) {
      cb(this);
    },
  };

  const glassMesh = {
    uuid: "u-glass",
    name: "CockpitGlass",
    isMesh: true,
    visible: true,
    position: { x: 0, y: 2, z: 1 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    geometry: {
      attributes: { position: { count: 12 } },
    },
    material: {
      name: "canopy",
      type: "MeshPhysicalMaterial",
      color: { r: 0.5, g: 0.9, b: 1, getHexString: () => "80e5ff" },
      metalness: 0,
      roughness: 0.05,
      transmission: 0.9,
      ior: 1.5,
      opacity: 1,
    },
    _bounds: { min: { x: -1, y: 1.5, z: 0.5 }, max: { x: 1, y: 2.5, z: 1.5 } },
    children: [],
    updateMatrixWorld() {},
    traverse(cb) {
      cb(this);
    },
  };

  const boneNode = {
    uuid: "u-bone",
    name: "TurretBone",
    isBone: true,
    visible: true,
    position: { x: 0, y: 3, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    children: [],
    updateMatrixWorld() {},
    getWorldPosition(target) {
      target.set(0, 3, 0);
    },
    traverse(cb) {
      cb(this);
    },
  };

  const sunLight = {
    uuid: "u-light",
    name: "KeyLight",
    isLight: true,
    isDirectionalLight: true,
    visible: true,
    intensity: 3.5,
    color: { r: 1, g: 1, b: 1, getHexString: () => "ffffff" },
    position: { x: 5, y: 10, z: -5 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    children: [],
    updateMatrixWorld() {},
    getWorldPosition(target) {
      target.set(5, 10, -5);
    },
    traverse(cb) {
      cb(this);
    },
  };

  const shipGroup = {
    uuid: "u-ship",
    name: "Spaceship",
    isGroup: true,
    visible: true,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    children: [hullMesh, glassMesh, boneNode],
    updateMatrixWorld() {},
    traverse(cb) {
      cb(this);
      for (const c of this.children) c.traverse(cb);
    },
  };

  const root = {
    uuid: "u-root",
    name: "",
    isScene: true,
    visible: true,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    children: [shipGroup, sunLight],
    updateMatrixWorld() {},
    traverse(cb) {
      cb(this);
      for (const c of this.children) c.traverse(cb);
    },
  };

  return { root, shipGroup, hullMesh, glassMesh, boneNode, sunLight };
}

test("scene-inspector - node kinds, geometry stats, and material details", () => {
  assert.strictEqual(
    getNodeKind({ isSkinnedMesh: true, isMesh: true }),
    "skinned-mesh",
  );
  assert.strictEqual(getNodeKind({ isMesh: true }), "mesh");
  assert.strictEqual(getNodeKind({ isBone: true }), "bone");
  assert.strictEqual(
    getNodeKind({ isSpotLight: true, isLight: true }),
    "spot-light",
  );
  assert.strictEqual(getNodeKind({ isCamera: true }), "camera");

  assert.strictEqual(getNodeDisplayName({ isScene: true, name: "" }), "Scene");
  assert.strictEqual(
    getNodeDisplayName({ isMesh: true, name: "" }, 3),
    "Mesh_3",
  );
  assert.strictEqual(
    getNodeDisplayName({ isMesh: true, name: " Gear " }, 0),
    "Gear",
  );

  const stats = getGeometryStats({
    attributes: { position: { count: 12 }, normal: { count: 12 } },
    index: { count: 18 },
  });
  assert.deepStrictEqual(stats, {
    vertices: 12,
    triangles: 6,
    attributes: ["position", "normal"],
  });

  const mats = extractMaterialDetails({
    name: "ruby_glass",
    type: "MeshPhysicalMaterial",
    color: { r: 1, g: 0, b: 0, getHexString: () => "ff0000" },
    metalness: 0.1,
    roughness: 0.05,
    transmission: 0.85,
    ior: 1.5,
    emissive: { r: 0.5, g: 0, b: 0, getHexString: () => "800000" },
    emissiveIntensity: 2,
    normalMap: {},
    opacity: 1,
  });
  assert.strictEqual(mats.length, 1);
  assert.strictEqual(mats[0].name, "ruby_glass");
  assert.strictEqual(mats[0].colorHex, "#ff0000");
  assert.strictEqual(mats[0].transmission, 0.85);
  assert.strictEqual(mats[0].ior, 1.5);
  assert.strictEqual(mats[0].emissiveHex, "#800000");
  assert.deepStrictEqual(mats[0].textures, ["normalMap"]);
});

test("scene-inspector - buildSceneTree, filterSceneTree, and computeIsolationKeepIds", () => {
  const { root } = makeMockSceneGraph();
  const tree = buildSceneTree(root);

  assert.strictEqual(tree.stats.totalNodes, 6);
  assert.strictEqual(tree.stats.totalMeshes, 2);
  assert.strictEqual(tree.stats.totalTriangles, 16); // 36/3 + 12/3
  assert.strictEqual(tree.stats.totalBones, 1);
  assert.strictEqual(tree.stats.totalLights, 1);

  // Filter by material name ("canopy" on CockpitGlass)
  const filtered = filterSceneTree(tree.rootNode, "canopy");
  assert.ok(filtered.matchedIds.has("u-glass"));
  assert.ok(filtered.visibleIds.has("u-root"));
  assert.ok(filtered.visibleIds.has("u-ship"));
  assert.ok(filtered.visibleIds.has("u-glass"));
  assert.ok(!filtered.visibleIds.has("u-hull"));
  assert.ok(filtered.expandIds.has("u-root"));
  assert.ok(filtered.expandIds.has("u-ship"));

  // Isolation keeps target, ancestors, and descendants, excluding siblings
  const keepHull = computeIsolationKeepIds(tree, "u-hull");
  assert.deepStrictEqual(
    Array.from(keepHull).sort(),
    ["u-hull", "u-root", "u-ship"].sort(),
  );

  const keepShip = computeIsolationKeepIds(tree, "u-ship");
  assert.ok(keepShip.has("u-root"));
  assert.ok(keepShip.has("u-ship"));
  assert.ok(keepShip.has("u-hull"));
  assert.ok(keepShip.has("u-glass"));
  assert.ok(keepShip.has("u-bone"));
  assert.ok(!keepShip.has("u-light"));
});

test("scene-inspector - UI lifecycle, selection, visibility, isolation, focus, and highlight toggling", () => {
  globalThis.document = {
    createElement: (t) => new FakeEl(t),
  };

  try {
    const containerEl = new FakeEl("div");
    containerEl.style.display = "none";
    const toggleCb = new FakeEl("input");
    toggleCb.type = "checkbox";

    const sceneAdded = [];
    const mockScene = {
      add: (o) => sceneAdded.push(o),
      remove: () => {},
    };

    const focusedBoxes = [];
    let visibilityChanges = 0;

    const inspector = createSceneInspector({
      containerEl,
      toggleCb,
      scene: mockScene,
      onFocusBox: (box) => focusedBoxes.push(box),
      onVisibilityChange: () => {
        visibilityChanges++;
      },
    });

    const { root, hullMesh, glassMesh, sunLight } = makeMockSceneGraph();
    inspector.setRoot(root);

    // Open via toggle checkbox
    toggleCb.checked = true;
    toggleCb.dispatchEvent({ type: "change" });
    assert.strictEqual(containerEl.style.display, "flex");
    assert.strictEqual(
      containerEl.querySelector("#si-stats-badge").textContent,
      "6 nodes • 16Δ",
    );

    const rows = containerEl.querySelectorAll(".si-tree-row");
    assert.strictEqual(rows.length, 6);

    // Select Hull mesh -> creates Box3Helper and shows material details
    const hullRow = rows.find((r) => r.dataset.nodeId === "u-hull");
    hullRow.dispatchEvent({ type: "click" });
    assert.strictEqual(inspector.getSelectedNode().id, "u-hull");
    assert.strictEqual(sceneAdded.length, 1);
    assert.strictEqual(sceneAdded[0].visible, true);
    assert.strictEqual(
      containerEl.querySelector(".si-material-name").textContent,
      "gold_paint",
    );

    // Hide highlight during path tracing / screenshot capture
    inspector.setHighlightVisible(false);
    assert.strictEqual(sceneAdded[0].visible, false);
    inspector.setHighlightVisible(true);
    assert.strictEqual(sceneAdded[0].visible, true);

    // Isolate Hull -> hides CockpitGlass, keeps Hull & KeyLight visible
    const isolateBtn = hullRow.querySelector(".si-isolate-btn");
    isolateBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(hullMesh.visible, true);
    assert.strictEqual(glassMesh.visible, false);
    assert.strictEqual(sunLight.visible, true);
    assert.strictEqual(
      containerEl.querySelector("#si-show-all-btn").style.display,
      "flex",
    );

    // Reset visibility restores CockpitGlass
    containerEl
      .querySelector("#si-show-all-btn")
      .dispatchEvent({ type: "click" });
    assert.strictEqual(glassMesh.visible, true);
    assert.strictEqual(
      containerEl.querySelector("#si-show-all-btn").style.display,
      "none",
    );

    // Toggle Hull visibility off then back on
    const visBtn = containerEl
      .querySelectorAll(".si-tree-row")
      .find((r) => r.dataset.nodeId === "u-hull")
      .querySelector(".si-vis-btn");
    visBtn.dispatchEvent({ type: "click" });
    assert.strictEqual(hullMesh.visible, false);
    assert.ok(visibilityChanges >= 3);

    // Focus Hull triggers onFocusBox with Hull bounds
    hullRow.querySelector(".si-focus-btn").dispatchEvent({ type: "click" });
    assert.strictEqual(focusedBoxes.length, 1);
    assert.strictEqual(focusedBoxes[0].min.x, -2);
    assert.strictEqual(focusedBoxes[0].max.x, 2);

    // Search filter narrows visible tree rows
    const searchInput = containerEl.querySelector("#si-search-input");
    searchInput.value = "cockpit";
    searchInput.dispatchEvent({ type: "input" });
    const filteredRows = containerEl.querySelectorAll(".si-tree-row");
    assert.deepStrictEqual(
      filteredRows.map((r) => r.dataset.nodeId),
      ["u-root", "u-ship", "u-glass"],
    );

    // Hiding viewer (e.g. Godot Web Player) hides inspector and selection box
    inspector.setViewerVisible(false);
    assert.strictEqual(containerEl.style.display, "none");
    assert.strictEqual(sceneAdded[0].visible, false);

    inspector.setViewerVisible(true);
    assert.strictEqual(containerEl.style.display, "flex");
    assert.strictEqual(sceneAdded[0].visible, true);

    // Close button unchecks toggleCb and hides panel
    containerEl.querySelector("#si-close-btn").dispatchEvent({ type: "click" });
    assert.strictEqual(toggleCb.checked, false);
    assert.strictEqual(containerEl.style.display, "none");
  } finally {
    delete globalThis.document;
  }
});
