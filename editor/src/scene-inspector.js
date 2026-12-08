import * as THREE from "three/webgpu";

const KIND_INFO = {
  scene: { icon: "🌐", label: "Scene", badgeClass: "si-kind-scene" },
  group: { icon: "📦", label: "Group", badgeClass: "si-kind-group" },
  mesh: { icon: "🔷", label: "Mesh", badgeClass: "si-kind-mesh" },
  "skinned-mesh": {
    icon: "🦴",
    label: "SkinnedMesh",
    badgeClass: "si-kind-mesh",
  },
  bone: { icon: "🦴", label: "Bone", badgeClass: "si-kind-bone" },
  camera: { icon: "📷", label: "Camera", badgeClass: "si-kind-camera" },
  "directional-light": {
    icon: "💡",
    label: "DirectionalLight",
    badgeClass: "si-kind-light",
  },
  "point-light": {
    icon: "💡",
    label: "PointLight",
    badgeClass: "si-kind-light",
  },
  "spot-light": {
    icon: "💡",
    label: "SpotLight",
    badgeClass: "si-kind-light",
  },
  light: { icon: "💡", label: "Light", badgeClass: "si-kind-light" },
  object: { icon: "◽", label: "Object3D", badgeClass: "si-kind-object" },
};

export function getNodeKind(obj) {
  if (!obj) return "object";
  if (obj.isSkinnedMesh) return "skinned-mesh";
  if (obj.isMesh) return "mesh";
  if (obj.isBone) return "bone";
  if (obj.isCamera) return "camera";
  if (obj.isDirectionalLight) return "directional-light";
  if (obj.isPointLight) return "point-light";
  if (obj.isSpotLight) return "spot-light";
  if (obj.isLight) return "light";
  if (obj.isScene) return "scene";
  if (obj.isGroup) return "group";
  return "object";
}

export function getNodeKindInfo(kind) {
  return KIND_INFO[kind] || KIND_INFO.object;
}

export function getNodeDisplayName(obj, indexInParent = 0) {
  if (obj && typeof obj.name === "string" && obj.name.trim()) {
    return obj.name.trim();
  }
  const kind = getNodeKind(obj);
  const info = getNodeKindInfo(kind);
  if (kind === "scene") return "Scene";
  return `${info.label}_${indexInParent}`;
}

export function getGeometryStats(geometry) {
  if (!geometry) {
    return { vertices: 0, triangles: 0, attributes: [] };
  }
  const attrs = geometry.attributes || {};
  const posAttr =
    attrs.position ||
    (typeof geometry.getAttribute === "function"
      ? geometry.getAttribute("position")
      : null);
  const vertices = posAttr ? Number(posAttr.count) || 0 : 0;
  const index = geometry.index;
  const triangles = index
    ? Math.floor((Number(index.count) || 0) / 3)
    : Math.floor(vertices / 3);
  return {
    vertices,
    triangles,
    attributes: Object.keys(attrs),
  };
}

function colorToHex(col) {
  if (!col) return null;
  if (typeof col.getHexString === "function") {
    return `#${col.getHexString()}`;
  }
  if (
    typeof col.r === "number" &&
    typeof col.g === "number" &&
    typeof col.b === "number"
  ) {
    const toByte = (v) =>
      Math.max(0, Math.min(255, Math.round(v * 255)))
        .toString(16)
        .padStart(2, "0");
    return `#${toByte(col.r)}${toByte(col.g)}${toByte(col.b)}`;
  }
  return null;
}

export function extractMaterialDetails(material) {
  if (!material) return [];
  const list = Array.isArray(material) ? material : [material];
  const textureSlots = [
    "map",
    "normalMap",
    "roughnessMap",
    "metalnessMap",
    "emissiveMap",
    "aoMap",
    "transmissionMap",
    "clearcoatMap",
  ];

  return list.filter(Boolean).map((mat) => {
    const emissiveHex =
      mat.emissive &&
      ((mat.emissive.r || 0) > 0 ||
        (mat.emissive.g || 0) > 0 ||
        (mat.emissive.b || 0) > 0)
        ? colorToHex(mat.emissive)
        : null;

    const textures = textureSlots.filter((slot) => Boolean(mat[slot]));
    const opacity = typeof mat.opacity === "number" ? mat.opacity : 1;
    const alphaMode =
      (mat.alphaTest || 0) > 0
        ? "MASK"
        : mat.transparent || opacity < 1
          ? "BLEND"
          : "OPAQUE";

    return {
      name:
        typeof mat.name === "string" && mat.name.trim()
          ? mat.name.trim()
          : "(unnamed)",
      type: mat.type || "Material",
      colorHex: colorToHex(mat.color),
      opacity,
      alphaMode,
      metalness: typeof mat.metalness === "number" ? mat.metalness : null,
      roughness: typeof mat.roughness === "number" ? mat.roughness : null,
      transmission:
        typeof mat.transmission === "number" && mat.transmission > 0
          ? mat.transmission
          : null,
      ior:
        typeof mat.ior === "number" && (mat.transmission || 0) > 0
          ? mat.ior
          : null,
      clearcoat:
        typeof mat.clearcoat === "number" && mat.clearcoat > 0
          ? mat.clearcoat
          : null,
      sheen: typeof mat.sheen === "number" && mat.sheen > 0 ? mat.sheen : null,
      iridescence:
        typeof mat.iridescence === "number" && mat.iridescence > 0
          ? mat.iridescence
          : null,
      emissiveHex,
      emissiveIntensity:
        emissiveHex && typeof mat.emissiveIntensity === "number"
          ? mat.emissiveIntensity
          : null,
      unlit: Boolean(
        mat.isMeshBasicMaterial || mat.type === "MeshBasicMaterial",
      ),
      wireframe: Boolean(mat.wireframe),
      textures,
    };
  });
}

export function buildSceneTree(root) {
  if (!root) return null;

  const nodesById = new Map();
  const nodeByObject = new Map();
  const visited = new Set();
  let counter = 0;

  const stats = {
    totalNodes: 0,
    totalMeshes: 0,
    totalTriangles: 0,
    totalBones: 0,
    totalLights: 0,
    totalCameras: 0,
  };

  function walk(obj, depth, indexInParent, parentId) {
    if (!obj || visited.has(obj)) return null;
    visited.add(obj);

    const id =
      typeof obj.uuid === "string" && obj.uuid
        ? obj.uuid
        : `si_node_${counter++}`;
    const kind = getNodeKind(obj);
    const name = getNodeDisplayName(obj, indexInParent);
    const geomStats = obj.isMesh
      ? getGeometryStats(obj.geometry)
      : { vertices: 0, triangles: 0, attributes: [] };
    const materials = obj.isMesh ? extractMaterialDetails(obj.material) : [];

    stats.totalNodes++;
    if (obj.isMesh) {
      stats.totalMeshes++;
      stats.totalTriangles += geomStats.triangles;
    } else if (obj.isBone) {
      stats.totalBones++;
    } else if (obj.isLight) {
      stats.totalLights++;
    } else if (obj.isCamera) {
      stats.totalCameras++;
    }

    const node = {
      id,
      parentId,
      object: obj,
      name,
      kind,
      depth,
      geometryStats: geomStats,
      materials,
      subtreeMeshes: obj.isMesh ? 1 : 0,
      subtreeTriangles: geomStats.triangles,
      children: [],
    };

    nodesById.set(id, node);
    nodeByObject.set(obj, node);

    const rawChildren = Array.isArray(obj.children) ? obj.children : [];
    for (let i = 0; i < rawChildren.length; i++) {
      const childNode = walk(rawChildren[i], depth + 1, i, id);
      if (childNode) {
        node.children.push(childNode);
        node.subtreeMeshes += childNode.subtreeMeshes;
        node.subtreeTriangles += childNode.subtreeTriangles;
      }
    }

    return node;
  }

  const rootNode = walk(root, 0, 0, null);
  return { rootNode, nodesById, nodeByObject, stats };
}

export function filterSceneTree(rootNode, query) {
  const cleanQuery = String(query ?? "")
    .trim()
    .toLowerCase();
  const visibleIds = new Set();
  const matchedIds = new Set();
  const expandIds = new Set();

  if (!rootNode) {
    return { visibleIds, matchedIds, expandIds };
  }

  function visit(node) {
    let selfMatch = !cleanQuery;
    if (cleanQuery) {
      if (
        node.name.toLowerCase().includes(cleanQuery) ||
        node.kind.toLowerCase().includes(cleanQuery) ||
        getNodeKindInfo(node.kind).label.toLowerCase().includes(cleanQuery)
      ) {
        selfMatch = true;
      } else if (
        node.materials.some((m) => m.name.toLowerCase().includes(cleanQuery))
      ) {
        selfMatch = true;
      }
    }

    let childVisible = false;
    for (const child of node.children) {
      if (visit(child)) {
        childVisible = true;
      }
    }

    if (selfMatch && cleanQuery) {
      matchedIds.add(node.id);
    }
    if (childVisible && cleanQuery) {
      expandIds.add(node.id);
    }

    const isVisible = selfMatch || childVisible;
    if (isVisible) {
      visibleIds.add(node.id);
    }
    return isVisible;
  }

  visit(rootNode);
  return { visibleIds, matchedIds, expandIds };
}

export function computeIsolationKeepIds(treeData, targetId) {
  const keepIds = new Set();
  if (!treeData || !targetId || !treeData.nodesById.has(targetId)) {
    return keepIds;
  }

  const target = treeData.nodesById.get(targetId);

  let cur = target;
  while (cur) {
    keepIds.add(cur.id);
    cur = cur.parentId ? treeData.nodesById.get(cur.parentId) : null;
  }

  function addDescendants(node) {
    keepIds.add(node.id);
    for (const child of node.children) {
      addDescendants(child);
    }
  }
  addDescendants(target);

  return keepIds;
}

function formatCompactCount(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatNumber(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "0";
  const rounded = Math.abs(n) < 0.0005 ? 0 : n;
  return Number(rounded.toFixed(2)).toString();
}

function formatVec3(vec) {
  if (!vec) return "0, 0, 0";
  return `${formatNumber(vec.x)}, ${formatNumber(vec.y)}, ${formatNumber(vec.z)}`;
}

function radToDeg(rad) {
  if (typeof THREE.MathUtils?.radToDeg === "function") {
    return THREE.MathUtils.radToDeg(rad);
  }
  return (rad * 180) / Math.PI;
}

function formatEulerDeg(rot) {
  if (!rot) return "0°, 0°, 0°";
  return `${formatNumber(radToDeg(rot.x || 0))}°, ${formatNumber(radToDeg(rot.y || 0))}°, ${formatNumber(radToDeg(rot.z || 0))}°`;
}

function isObjectChainVisible(obj) {
  let cur = obj;
  while (cur) {
    if (cur.visible === false) return false;
    cur = cur.parent || null;
  }
  return true;
}

function computeObjectBox(obj, fallbackDim = 10) {
  const box = new THREE.Box3();
  if (!obj) return box;
  obj.updateMatrixWorld?.(true);

  let hasMesh = false;
  if (typeof obj.traverse === "function") {
    obj.traverse((child) => {
      if (child.isMesh) hasMesh = true;
    });
  } else if (obj.isMesh) {
    hasMesh = true;
  }

  if (hasMesh) {
    box.setFromObject(obj);
  }

  if (box.isEmpty()) {
    const pos = new THREE.Vector3();
    if (typeof obj.getWorldPosition === "function") {
      obj.getWorldPosition(pos);
    } else if (obj.position) {
      pos.copy(obj.position);
    }
    const markerSize = Math.max(0.4, fallbackDim * 0.05);
    box.setFromCenterAndSize(
      pos,
      new THREE.Vector3(markerSize, markerSize, markerSize),
    );
  }
  return box;
}

export function createSceneInspector({
  containerEl,
  toggleCb = null,
  scene = null,
  getActiveCamera = null,
  getRendererDom = null,
  onFocusBox = null,
  onVisibilityChange = null,
  onSelectNode = null,
} = {}) {
  let currentRoot = null;
  let treeData = null;
  let rootMaxDim = 10;
  let isOpen = Boolean(toggleCb && toggleCb.checked);
  let isViewerVisible = true;
  let highlightAllowed = true;
  let selectedId = null;
  let isolatedId = null;
  const hiddenIds = new Set();
  const expandedIds = new Set();
  let baseVisibility = new WeakMap();
  let searchQuery = "";
  let selectionHelper = null;
  let lastTransformText = null;

  let treeEl = null;
  let detailsEl = null;
  let statsBadgeEl = null;
  let showAllBtn = null;
  let searchInputEl = null;
  let searchClearBtn = null;
  let posValueEl = null;
  let rotValueEl = null;
  let scaleValueEl = null;

  const raycaster =
    typeof THREE.Raycaster === "function" ? new THREE.Raycaster() : null;
  let pointerDownPos = null;
  let boundDomEl = null;

  function ensureShell() {
    if (!containerEl || treeEl) return;

    containerEl.innerHTML = `
      <div class="si-header">
        <div class="si-title-wrap">
          <span class="si-title">Scene Hierarchy</span>
          <span id="si-stats-badge" class="si-stats-badge">Empty</span>
        </div>
        <div class="si-header-actions">
          <button type="button" id="si-expand-all-btn" class="si-icon-btn" title="Expand All">⊞</button>
          <button type="button" id="si-collapse-all-btn" class="si-icon-btn" title="Collapse All">⊟</button>
          <button type="button" id="si-show-all-btn" class="si-icon-btn si-show-all-btn" title="Reset Visibility &amp; Isolation" style="display: none">👁</button>
          <button type="button" id="si-close-btn" class="si-icon-btn" title="Close Inspector">✕</button>
        </div>
      </div>
      <div class="si-search-row">
        <input type="text" id="si-search-input" placeholder="Filter nodes or materials..." spellcheck="false" />
        <button type="button" id="si-search-clear-btn" class="si-icon-btn" title="Clear filter" style="display: none">✕</button>
      </div>
      <div id="si-tree" class="si-tree" role="tree"></div>
      <div id="si-details" class="si-details"></div>
    `;

    statsBadgeEl = containerEl.querySelector("#si-stats-badge");
    showAllBtn = containerEl.querySelector("#si-show-all-btn");
    searchInputEl = containerEl.querySelector("#si-search-input");
    searchClearBtn = containerEl.querySelector("#si-search-clear-btn");
    treeEl = containerEl.querySelector("#si-tree");
    detailsEl = containerEl.querySelector("#si-details");

    containerEl
      .querySelector("#si-expand-all-btn")
      ?.addEventListener("click", () => {
        if (!treeData) return;
        for (const node of treeData.nodesById.values()) {
          if (node.children.length > 0) expandedIds.add(node.id);
        }
        renderTree();
      });

    containerEl
      .querySelector("#si-collapse-all-btn")
      ?.addEventListener("click", () => {
        expandedIds.clear();
        if (treeData?.rootNode) expandedIds.add(treeData.rootNode.id);
        renderTree();
      });

    showAllBtn?.addEventListener("click", () => {
      resetVisibility();
    });

    containerEl
      .querySelector("#si-close-btn")
      ?.addEventListener("click", () => {
        setOpen(false);
      });

    searchInputEl?.addEventListener("input", () => {
      searchQuery = searchInputEl.value;
      if (searchClearBtn) {
        searchClearBtn.style.display = searchQuery ? "flex" : "none";
      }
      renderTree();
    });

    searchClearBtn?.addEventListener("click", () => {
      searchQuery = "";
      if (searchInputEl) {
        searchInputEl.value = "";
        searchInputEl.focus();
      }
      if (searchClearBtn) searchClearBtn.style.display = "none";
      renderTree();
    });
  }

  function syncPanelDisplay() {
    if (!containerEl) return;
    const shouldShow = isOpen && isViewerVisible;
    containerEl.style.display = shouldShow ? "flex" : "none";
    if (shouldShow) {
      ensureShell();
      renderAll();
    }
    syncSelectionHelper();
  }

  function syncSelectionHelper() {
    if (!scene || typeof THREE.Box3Helper !== "function") return;

    const shouldShow =
      isOpen &&
      isViewerVisible &&
      highlightAllowed &&
      selectedId !== null &&
      Boolean(treeData?.nodesById.has(selectedId));

    if (!shouldShow) {
      if (selectionHelper) selectionHelper.visible = false;
      return;
    }

    if (!selectionHelper) {
      selectionHelper = new THREE.Box3Helper(new THREE.Box3(), 0x38bdf8);
      selectionHelper.visible = false;
      scene.add(selectionHelper);
    }

    const node = treeData.nodesById.get(selectedId);
    const box = computeObjectBox(node.object, rootMaxDim);
    if (!box.isEmpty()) {
      selectionHelper.box.copy(box);
      selectionHelper.visible = true;
    } else {
      selectionHelper.visible = false;
    }
  }

  function applyVisibilityState({ notify = true } = {}) {
    if (!treeData) return;

    const keepIds = isolatedId
      ? computeIsolationKeepIds(treeData, isolatedId)
      : null;

    for (const node of treeData.nodesById.values()) {
      const baseVis = baseVisibility.has(node.object)
        ? baseVisibility.get(node.object)
        : true;

      if (hiddenIds.has(node.id)) {
        node.object.visible = false;
      } else if (keepIds !== null) {
        if (node.object.isLight) {
          // Keep scene lights intact during mesh isolation unless explicitly hidden
          continue;
        }
        node.object.visible = keepIds.has(node.id) ? baseVis : false;
      } else if (!node.object.isLight) {
        node.object.visible = baseVis;
      } else {
        node.object.visible = baseVis;
      }
    }

    if (showAllBtn) {
      const hasOverrides = isolatedId !== null || hiddenIds.size > 0;
      showAllBtn.style.display = hasOverrides ? "flex" : "none";
    }

    if (notify && onVisibilityChange) {
      onVisibilityChange();
    }
  }

  function resetVisibility() {
    isolatedId = null;
    hiddenIds.clear();
    applyVisibilityState({ notify: true });
    renderAll();
  }

  function toggleNodeVisibility(nodeId) {
    const node = treeData?.nodesById.get(nodeId);
    if (!node) return;

    if (hiddenIds.has(nodeId)) {
      hiddenIds.delete(nodeId);
      if (node.object.isLight) {
        node.object.visible = baseVisibility.has(node.object)
          ? baseVisibility.get(node.object)
          : true;
      }
    } else {
      hiddenIds.add(nodeId);
    }
    applyVisibilityState({ notify: true });
    renderAll();
  }

  function toggleIsolateNode(nodeId) {
    if (!treeData?.nodesById.has(nodeId)) return;
    isolatedId = isolatedId === nodeId ? null : nodeId;
    if (isolatedId !== null) {
      hiddenIds.delete(isolatedId);
    }
    applyVisibilityState({ notify: true });
    renderAll();
  }

  function focusNode(nodeId) {
    const node = treeData?.nodesById.get(nodeId);
    if (!node || !onFocusBox) return;
    const box = computeObjectBox(node.object, rootMaxDim);
    onFocusBox(box, node.object);
  }

  function expandAncestors(nodeId) {
    let cur = treeData?.nodesById.get(nodeId);
    while (cur && cur.parentId) {
      expandedIds.add(cur.parentId);
      cur = treeData.nodesById.get(cur.parentId);
    }
  }

  function selectNode(nodeId, { scrollIntoView = false } = {}) {
    if (nodeId !== null && !treeData?.nodesById.has(nodeId)) {
      nodeId = null;
    }
    selectedId = nodeId;
    if (selectedId) {
      expandAncestors(selectedId);
    }
    lastTransformText = null;
    syncSelectionHelper();
    renderAll();

    if (scrollIntoView && selectedId && treeEl) {
      const targetRow = Array.from(treeEl.children || []).find(
        (el) => el.dataset?.nodeId === selectedId,
      );
      targetRow?.scrollIntoView?.({ block: "nearest" });
    }

    if (onSelectNode) {
      onSelectNode(selectedId ? treeData.nodesById.get(selectedId) : null);
    }
  }

  function renderHeaderStats() {
    if (!statsBadgeEl) return;
    if (!treeData) {
      statsBadgeEl.textContent = "Empty";
      return;
    }
    const { totalNodes, totalTriangles } = treeData.stats;
    const triStr =
      totalTriangles > 0 ? ` • ${formatCompactCount(totalTriangles)}Δ` : "";
    statsBadgeEl.textContent = `${totalNodes} node${totalNodes === 1 ? "" : "s"}${triStr}`;
  }

  function renderTree() {
    if (!treeEl) return;
    treeEl.replaceChildren();

    if (!treeData || !treeData.rootNode) {
      const empty = document.createElement("div");
      empty.className = "si-empty";
      empty.textContent = "No 3D scene loaded.";
      treeEl.appendChild(empty);
      return;
    }

    const { visibleIds, matchedIds, expandIds } = filterSceneTree(
      treeData.rootNode,
      searchQuery,
    );

    if (visibleIds.size === 0) {
      const empty = document.createElement("div");
      empty.className = "si-empty";
      empty.textContent = `No nodes matching "${searchQuery.trim()}".`;
      treeEl.appendChild(empty);
      return;
    }

    const hasQuery = Boolean(searchQuery.trim());
    const keepIds = isolatedId
      ? computeIsolationKeepIds(treeData, isolatedId)
      : null;

    function appendNodeRow(node) {
      if (!visibleIds.has(node.id)) return;

      const row = document.createElement("div");
      row.className = "si-tree-row";
      row.dataset.nodeId = node.id;
      row.setAttribute("role", "treeitem");
      row.style.paddingLeft = `${8 + node.depth * 14}px`;

      const isHidden =
        hiddenIds.has(node.id) ||
        node.object.visible === false ||
        (keepIds !== null && !node.object.isLight && !keepIds.has(node.id));
      if (node.id === selectedId) row.classList.add("selected");
      if (isHidden) row.classList.add("is-hidden");
      if (node.id === isolatedId) row.classList.add("is-isolated");
      if (hasQuery && matchedIds.has(node.id)) row.classList.add("is-match");

      const hasChildren = node.children.some((c) => visibleIds.has(c.id));
      const isExpanded =
        expandedIds.has(node.id) || (hasQuery && expandIds.has(node.id));

      const caret = document.createElement("button");
      caret.type = "button";
      caret.className = "si-caret";
      if (hasChildren) {
        caret.textContent = isExpanded ? "▾" : "▸";
        caret.title = isExpanded ? "Collapse" : "Expand";
        caret.setAttribute("aria-expanded", String(isExpanded));
        caret.addEventListener("click", (e) => {
          e.stopPropagation();
          if (expandedIds.has(node.id)) expandedIds.delete(node.id);
          else expandedIds.add(node.id);
          renderTree();
        });
      } else {
        caret.classList.add("is-leaf");
        caret.disabled = true;
        caret.textContent = "";
      }

      const kindInfo = getNodeKindInfo(node.kind);
      const iconSpan = document.createElement("span");
      iconSpan.className = "si-node-icon";
      iconSpan.textContent = kindInfo.icon;

      const nameSpan = document.createElement("span");
      nameSpan.className = "si-node-name";
      nameSpan.textContent = node.name;
      nameSpan.title = `${node.name} (${kindInfo.label})`;

      row.append(caret, iconSpan);

      if (node.materials.length > 0 && node.materials[0].colorHex) {
        const swatch = document.createElement("span");
        swatch.className = "si-color-dot";
        swatch.style.backgroundColor = node.materials[0].colorHex;
        swatch.title = `${node.materials[0].name} (${node.materials[0].colorHex})`;
        row.appendChild(swatch);
      }

      row.appendChild(nameSpan);

      if (node.geometryStats.triangles > 0) {
        const triBadge = document.createElement("span");
        triBadge.className = "si-node-meta";
        triBadge.textContent = `${formatCompactCount(node.geometryStats.triangles)}Δ`;
        row.appendChild(triBadge);
      }

      const actions = document.createElement("div");
      actions.className = "si-row-actions";

      const focusBtn = document.createElement("button");
      focusBtn.type = "button";
      focusBtn.className = "si-row-btn si-focus-btn";
      focusBtn.textContent = "🎯";
      focusBtn.title = "Focus camera on node";
      focusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectNode(node.id);
        focusNode(node.id);
      });

      const isolateBtn = document.createElement("button");
      isolateBtn.type = "button";
      isolateBtn.className = "si-row-btn si-isolate-btn";
      if (node.id === isolatedId) isolateBtn.classList.add("active");
      isolateBtn.textContent = "◎";
      isolateBtn.title =
        node.id === isolatedId ? "Exit isolation" : "Isolate node";
      isolateBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleIsolateNode(node.id);
      });

      const visBtn = document.createElement("button");
      visBtn.type = "button";
      visBtn.className = "si-row-btn si-vis-btn";
      if (hiddenIds.has(node.id)) visBtn.classList.add("is-off");
      visBtn.textContent = hiddenIds.has(node.id) ? "🚫" : "👁";
      visBtn.title = hiddenIds.has(node.id) ? "Show node" : "Hide node";
      visBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleNodeVisibility(node.id);
      });

      actions.append(focusBtn, isolateBtn, visBtn);
      row.appendChild(actions);

      row.addEventListener("click", () => {
        selectNode(node.id);
      });
      row.addEventListener("dblclick", () => {
        selectNode(node.id);
        focusNode(node.id);
      });

      treeEl.appendChild(row);

      if (hasChildren && isExpanded) {
        for (const child of node.children) {
          appendNodeRow(child);
        }
      }
    }

    appendNodeRow(treeData.rootNode);
  }

  function addDetailRow(container, label, value) {
    const row = document.createElement("div");
    row.className = "si-detail-row";
    const keySpan = document.createElement("span");
    keySpan.className = "si-detail-key";
    keySpan.textContent = label;
    const valSpan = document.createElement("span");
    valSpan.className = "si-detail-val";
    valSpan.textContent = value;
    row.append(keySpan, valSpan);
    container.appendChild(row);
    return valSpan;
  }

  function renderDetails() {
    if (!detailsEl) return;
    detailsEl.replaceChildren();
    posValueEl = null;
    rotValueEl = null;
    scaleValueEl = null;

    if (!treeData) {
      const hint = document.createElement("div");
      hint.className = "si-details-empty";
      hint.textContent = "Compile or load a 3D model to inspect its hierarchy.";
      detailsEl.appendChild(hint);
      return;
    }

    const node = selectedId ? treeData.nodesById.get(selectedId) : null;
    if (!node) {
      const summaryTitle = document.createElement("div");
      summaryTitle.className = "si-details-title";
      summaryTitle.textContent = "Scene Summary";
      detailsEl.appendChild(summaryTitle);

      const grid = document.createElement("div");
      grid.className = "si-detail-grid";
      const s = treeData.stats;
      addDetailRow(grid, "Nodes", String(s.totalNodes));
      addDetailRow(grid, "Meshes", String(s.totalMeshes));
      addDetailRow(
        grid,
        "Triangles",
        s.totalTriangles.toLocaleString?.() || String(s.totalTriangles),
      );
      if (s.totalBones > 0) addDetailRow(grid, "Bones", String(s.totalBones));
      if (s.totalLights > 0)
        addDetailRow(grid, "Lights", String(s.totalLights));
      if (s.totalCameras > 0)
        addDetailRow(grid, "Cameras", String(s.totalCameras));
      detailsEl.appendChild(grid);

      const tip = document.createElement("div");
      tip.className = "si-details-tip";
      tip.textContent =
        "Click a node in the tree or a mesh in the 3D viewport to inspect it.";
      detailsEl.appendChild(tip);
      return;
    }

    const obj = node.object;
    const kindInfo = getNodeKindInfo(node.kind);

    const header = document.createElement("div");
    header.className = "si-details-header";

    const nameBlock = document.createElement("div");
    nameBlock.className = "si-details-name-wrap";

    const title = document.createElement("div");
    title.className = "si-details-title";
    title.textContent = node.name;
    title.title = node.name;

    const badge = document.createElement("span");
    badge.className = `si-kind-badge ${kindInfo.badgeClass}`;
    badge.textContent = kindInfo.label;

    nameBlock.append(title, badge);

    const btnBar = document.createElement("div");
    btnBar.className = "si-details-actions";

    const focusBtn = document.createElement("button");
    focusBtn.type = "button";
    focusBtn.textContent = "🎯 Focus";
    focusBtn.title = "Frame this node in viewport";
    focusBtn.addEventListener("click", () => focusNode(node.id));

    const isolateBtn = document.createElement("button");
    isolateBtn.type = "button";
    if (node.id === isolatedId) isolateBtn.classList.add("active");
    isolateBtn.textContent =
      node.id === isolatedId ? "◎ Un-isolate" : "◎ Isolate";
    isolateBtn.addEventListener("click", () => toggleIsolateNode(node.id));

    btnBar.append(focusBtn, isolateBtn);
    header.append(nameBlock, btnBar);
    detailsEl.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "si-detail-grid";

    posValueEl = addDetailRow(grid, "Position", formatVec3(obj.position));
    rotValueEl = addDetailRow(grid, "Rotation", formatEulerDeg(obj.rotation));
    scaleValueEl = addDetailRow(grid, "Scale", formatVec3(obj.scale));

    const box = computeObjectBox(obj, rootMaxDim);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      addDetailRow(
        grid,
        "Size",
        `${formatNumber(size.x)} × ${formatNumber(size.y)} × ${formatNumber(size.z)}`,
      );
    }

    if (obj.isMesh) {
      const gs = node.geometryStats;
      addDetailRow(
        grid,
        "Geometry",
        `${gs.vertices.toLocaleString?.() || gs.vertices} verts • ${gs.triangles.toLocaleString?.() || gs.triangles} tris`,
      );
      if (gs.attributes.length > 0) {
        addDetailRow(grid, "Attributes", gs.attributes.join(", "));
      }
    } else if (node.children.length > 0) {
      addDetailRow(
        grid,
        "Subtree",
        `${node.subtreeMeshes} mesh${node.subtreeMeshes === 1 ? "" : "es"} • ${formatCompactCount(node.subtreeTriangles)} tris`,
      );
    }

    if (obj.isCamera) {
      if (obj.isPerspectiveCamera) {
        addDetailRow(
          grid,
          "Camera",
          `FOV ${formatNumber(obj.fov)}° • Near ${formatNumber(obj.near)} / Far ${formatNumber(obj.far)}`,
        );
      } else if (obj.isOrthographicCamera) {
        addDetailRow(grid, "Camera", `Ortho • Top ${formatNumber(obj.top)}`);
      }
    }

    if (obj.isLight) {
      const lColor = colorToHex(obj.color) || "#ffffff";
      addDetailRow(
        grid,
        "Light",
        `${lColor} • Intensity ${formatNumber(obj.intensity)}`,
      );
      if (typeof obj.distance === "number" && obj.distance > 0) {
        addDetailRow(grid, "Range", formatNumber(obj.distance));
      }
      if (obj.isSpotLight && typeof obj.angle === "number") {
        addDetailRow(grid, "Cone", `${formatNumber(radToDeg(obj.angle))}°`);
      }
    }

    detailsEl.appendChild(grid);

    if (node.materials.length > 0) {
      const matSection = document.createElement("div");
      matSection.className = "si-materials-section";

      for (const mat of node.materials) {
        const card = document.createElement("div");
        card.className = "si-material-card";

        const matHead = document.createElement("div");
        matHead.className = "si-material-head";

        if (mat.colorHex) {
          const swatch = document.createElement("span");
          swatch.className = "si-color-dot";
          swatch.style.backgroundColor = mat.colorHex;
          matHead.appendChild(swatch);
        }

        const matTitle = document.createElement("span");
        matTitle.className = "si-material-name";
        matTitle.textContent = mat.name;

        const matType = document.createElement("span");
        matType.className = "si-material-type";
        matType.textContent = mat.unlit
          ? "Unlit"
          : mat.type.replace(/^Mesh/, "").replace(/Material$/, "");

        matHead.append(matTitle, matType);
        card.appendChild(matHead);

        const props = [];
        if (mat.colorHex) props.push(`Color ${mat.colorHex}`);
        if (mat.metalness !== null)
          props.push(`Metal ${formatNumber(mat.metalness)}`);
        if (mat.roughness !== null)
          props.push(`Rough ${formatNumber(mat.roughness)}`);
        if (mat.alphaMode !== "OPAQUE") {
          props.push(`${mat.alphaMode} (${formatNumber(mat.opacity)})`);
        }
        if (mat.transmission !== null) {
          props.push(`Trans ${formatNumber(mat.transmission)}`);
        }
        if (mat.ior !== null) props.push(`IOR ${formatNumber(mat.ior)}`);
        if (mat.clearcoat !== null)
          props.push(`Coat ${formatNumber(mat.clearcoat)}`);
        if (mat.sheen !== null) props.push(`Sheen ${formatNumber(mat.sheen)}`);
        if (mat.iridescence !== null)
          props.push(`Irid ${formatNumber(mat.iridescence)}`);
        if (mat.emissiveHex) {
          props.push(
            `Emit ${mat.emissiveHex}×${formatNumber(mat.emissiveIntensity ?? 1)}`,
          );
        }
        if (mat.textures.length > 0) {
          props.push(`Maps: ${mat.textures.join(", ")}`);
        }

        if (props.length > 0) {
          const propsEl = document.createElement("div");
          propsEl.className = "si-material-props";
          propsEl.textContent = props.join(" • ");
          card.appendChild(propsEl);
        }

        matSection.appendChild(card);
      }

      detailsEl.appendChild(matSection);
    }
  }

  function renderAll() {
    if (!isOpen || !isViewerVisible) return;
    ensureShell();
    renderHeaderStats();
    renderTree();
    renderDetails();
  }

  function setOpen(open) {
    isOpen = Boolean(open);
    if (toggleCb) toggleCb.checked = isOpen;
    syncPanelDisplay();
  }

  function onPointerDown(e) {
    if (!isOpen || !isViewerVisible || !currentRoot || e.button !== 0) {
      pointerDownPos = null;
      return;
    }
    pointerDownPos = { x: e.clientX, y: e.clientY };
  }

  function onPointerUp(e) {
    if (
      !pointerDownPos ||
      !isOpen ||
      !isViewerVisible ||
      !currentRoot ||
      !raycaster ||
      !getActiveCamera
    ) {
      pointerDownPos = null;
      return;
    }

    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    pointerDownPos = null;
    if (Math.hypot(dx, dy) > 4) return;

    const cam = getActiveCamera();
    const dom = boundDomEl;
    if (!cam || !dom || typeof dom.getBoundingClientRect !== "function") return;

    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, cam);
    const hits = raycaster.intersectObject(currentRoot, true);
    const visibleHit = hits.find(
      (h) =>
        h.object &&
        isObjectChainVisible(h.object) &&
        treeData?.nodeByObject.has(h.object),
    );

    if (visibleHit) {
      const node = treeData.nodeByObject.get(visibleHit.object);
      selectNode(node.id, { scrollIntoView: true });
    }
  }

  if (toggleCb) {
    toggleCb.addEventListener("change", () => {
      setOpen(toggleCb.checked);
    });
  }

  const domEl = typeof getRendererDom === "function" ? getRendererDom() : null;
  if (domEl && typeof domEl.addEventListener === "function") {
    boundDomEl = domEl;
    domEl.addEventListener("pointerdown", onPointerDown);
    domEl.addEventListener("pointerup", onPointerUp);
  }

  if (isOpen) {
    syncPanelDisplay();
  }

  return {
    setRoot(root) {
      currentRoot = root || null;
      selectedId = null;
      isolatedId = null;
      hiddenIds.clear();
      expandedIds.clear();
      baseVisibility = new WeakMap();
      lastTransformText = null;

      if (showAllBtn) showAllBtn.style.display = "none";

      if (currentRoot) {
        if (typeof currentRoot.traverse === "function") {
          currentRoot.traverse((obj) => {
            baseVisibility.set(obj, obj.visible !== false);
          });
        }
        treeData = buildSceneTree(currentRoot);
        if (treeData) {
          for (const node of treeData.nodesById.values()) {
            if (node.depth < 2 && node.children.length > 0) {
              expandedIds.add(node.id);
            }
          }
        }
        const rootBox = new THREE.Box3();
        currentRoot.updateMatrixWorld?.(true);
        rootBox.setFromObject?.(currentRoot);
        if (!rootBox.isEmpty()) {
          const size = rootBox.getSize(new THREE.Vector3());
          rootMaxDim = Math.max(size.x, size.y, size.z) || 10;
        } else {
          rootMaxDim = 10;
        }
      } else {
        treeData = null;
        rootMaxDim = 10;
      }

      syncSelectionHelper();
      if (isOpen && isViewerVisible) {
        renderAll();
      }
    },
    setOpen,
    isOpen: () => isOpen,
    setViewerVisible(visible) {
      isViewerVisible = Boolean(visible);
      syncPanelDisplay();
    },
    setHighlightVisible(visible) {
      highlightAllowed = Boolean(visible);
      syncSelectionHelper();
    },
    selectNode,
    getSelectedNode() {
      return selectedId ? treeData?.nodesById.get(selectedId) || null : null;
    },
    getTreeData: () => treeData,
    refresh: () => renderAll(),
    update() {
      if (!isOpen || !isViewerVisible || !selectedId || !treeData) return;
      const node = treeData.nodesById.get(selectedId);
      if (!node) return;
      if (highlightAllowed) {
        syncSelectionHelper();
      }
      if (posValueEl && rotValueEl && scaleValueEl) {
        const obj = node.object;
        const p = formatVec3(obj.position);
        const r = formatEulerDeg(obj.rotation);
        const s = formatVec3(obj.scale);
        const combined = `${p}|${r}|${s}`;
        if (combined !== lastTransformText) {
          lastTransformText = combined;
          posValueEl.textContent = p;
          rotValueEl.textContent = r;
          scaleValueEl.textContent = s;
        }
      }
    },
    dispose() {
      if (boundDomEl && typeof boundDomEl.removeEventListener === "function") {
        boundDomEl.removeEventListener("pointerdown", onPointerDown);
        boundDomEl.removeEventListener("pointerup", onPointerUp);
        boundDomEl = null;
      }
      if (selectionHelper) {
        scene?.remove?.(selectionHelper);
        selectionHelper.geometry?.dispose?.();
        selectionHelper.material?.dispose?.();
        selectionHelper = null;
      }
    },
  };
}
