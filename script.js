const EXAMPLE_PROJECT_URL = "examples/sample-project.json";
const UNDO_LIMIT = 50;
const DEFAULT_PROJECT = {
  version: 1,
  projectName: "Sprite Cropper Sample",
  spritesheet: {
    name: "sample-spritesheet.png",
    url: "examples/sample-spritesheet.png",
    width: 768,
    height: 512,
  },
  items: [
    { id: "sun", name: "Sun" },
    { id: "moon", name: "Moon" },
    { id: "star", name: "Star" },
    { id: "gem", name: "Gem" },
    { id: "leaf", name: "Leaf" },
    { id: "bolt", name: "Bolt" },
    { id: "drop", name: "Drop" },
    { id: "ring", name: "Ring" },
  ],
  crops: {
    sun: { x: 40, y: 40, w: 128, h: 128 },
    moon: { x: 224, y: 40, w: 128, h: 128 },
    star: { x: 408, y: 40, w: 128, h: 128 },
    gem: { x: 592, y: 40, w: 128, h: 128 },
    leaf: { x: 40, y: 296, w: 128, h: 128 },
    bolt: { x: 224, y: 296, w: 128, h: 128 },
    drop: { x: 408, y: 296, w: 128, h: 128 },
    ring: { x: 592, y: 296, w: 128, h: 128 },
  },
};

const app = {
  project: cloneProject(DEFAULT_PROJECT),
  defaultCrops: cloneCrops(DEFAULT_PROJECT.crops),
  selectedId: "sun",
  image: new Image(),
  imageObjectUrl: null,
  imageWidth: 1024,
  imageHeight: 1024,
  zoom: 1,
  panX: 0,
  panY: 0,
  interaction: null,
  previewMode: "fit",
  spaceDown: false,
  undoStack: [],
  cropInputEditing: false,
  initialized: false,
};

const els = {
  sheetFileInput: document.querySelector("#sheetFileInput"),
  projectFileInput: document.querySelector("#projectFileInput"),
  fitViewButton: document.querySelector("#fitView"),
  zoomOneButton: document.querySelector("#zoomOne"),
  undoCropButton: document.querySelector("#undoCrop"),
  addItemButton: document.querySelector("#addItem"),
  itemList: document.querySelector("#itemList"),
  sheetViewport: document.querySelector("#sheetViewport"),
  sheetCanvas: document.querySelector("#sheetCanvas"),
  zoomRange: document.querySelector("#zoomRange"),
  zoomLabel: document.querySelector("#zoomLabel"),
  imageStatus: document.querySelector("#imageStatus"),
  selectedStatus: document.querySelector("#selectedStatus"),
  cropStatus: document.querySelector("#cropStatus"),
  zoomStatus: document.querySelector("#zoomStatus"),
  statusMessage: document.querySelector("#statusMessage"),
  selectedCropName: document.querySelector("#selectedCropName"),
  smoothPreview: document.querySelector("#smoothPreview"),
  previewCanvas: document.querySelector("#previewCanvas"),
  previewScaleNote: document.querySelector("#previewScaleNote"),
  itemIdInput: document.querySelector("#itemIdInput"),
  itemNameInput: document.querySelector("#itemNameInput"),
  itemError: document.querySelector("#itemError"),
  cropInputs: document.querySelector("#cropInputs"),
  resetSelectedButton: document.querySelector("#resetSelected"),
  autoTrimButton: document.querySelector("#autoTrimSelected"),
  padPlusButton: document.querySelector("#padPlus"),
  padMinusButton: document.querySelector("#padMinus"),
  resetAllButton: document.querySelector("#resetAll"),
  exportProjectButton: document.querySelector("#exportProject"),
  exportCropsButton: document.querySelector("#exportCrops"),
  exportManifestButton: document.querySelector("#exportManifest"),
  copyProjectButton: document.querySelector("#copyProject"),
  exportSelectedPngButton: document.querySelector("#exportSelectedPng"),
  exportAllPngsButton: document.querySelector("#exportAllPngs"),
  jsonText: document.querySelector("#jsonText"),
};

function cloneCrops(source) {
  return Object.fromEntries(Object.entries(source ?? {}).map(([id, crop]) => [id, { ...crop }]));
}

function cloneProject(project) {
  return {
    version: Number(project?.version) || 1,
    projectName: String(project?.projectName || "Sprite Cropper Project"),
    spritesheet: { ...(project?.spritesheet ?? {}) },
    items: (project?.items ?? []).map((item) => ({ id: String(item.id), name: String(item.name || item.id) })),
    crops: cloneCrops(project?.crops),
  };
}

function captureCropState() {
  return {
    selectedId: app.selectedId,
    crops: cloneCrops(app.project.crops),
  };
}

function cropStatesEqual(a, b) {
  return JSON.stringify(a?.crops ?? {}) === JSON.stringify(b?.crops ?? {});
}

function pushUndoState(state = captureCropState()) {
  if (app.undoStack.length > 0 && cropStatesEqual(app.undoStack[app.undoStack.length - 1], state)) return;
  app.undoStack.push(state);
  if (app.undoStack.length > UNDO_LIMIT) app.undoStack.shift();
  updateUndoButton();
}

function pushUndoIfChanged(beforeState) {
  if (beforeState && !cropStatesEqual(beforeState, captureCropState())) pushUndoState(beforeState);
}

function clearUndoStack() {
  app.undoStack = [];
  updateUndoButton();
}

function updateUndoButton() {
  if (els.undoCropButton) els.undoCropButton.disabled = app.undoStack.length === 0;
}

function undoCropEdit() {
  const state = app.undoStack.pop();
  if (!state) return;
  app.project.crops = cloneCrops(state.crops);
  app.selectedId = app.project.items.some((item) => item.id === state.selectedId)
    ? state.selectedId
    : app.project.items[0]?.id ?? "";
  sanitizeAllCrops();
  setStatus("Undid crop edit.");
  updateUndoButton();
  renderAll();
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function isValidCrop(crop) {
  return ["x", "y", "w", "h"].every((key) => Number.isFinite(Number(crop?.[key])));
}

function sanitizeId(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function ensureUniqueId(baseId, existingIds, currentId = "") {
  const fallback = sanitizeId(baseId) || "sprite";
  let candidate = fallback;
  let index = 2;
  while (existingIds.includes(candidate) && candidate !== currentId) {
    candidate = `${fallback}-${index}`;
    index += 1;
  }
  return candidate;
}

function sanitizeCrop(crop, imageWidth = app.imageWidth, imageHeight = app.imageHeight) {
  const x = clamp(Math.round(Number(crop?.x) || 0), 0, Math.max(0, imageWidth - 1));
  const y = clamp(Math.round(Number(crop?.y) || 0), 0, Math.max(0, imageHeight - 1));
  const w = clamp(Math.round(Number(crop?.w) || 1), 1, Math.max(1, imageWidth - x));
  const h = clamp(Math.round(Number(crop?.h) || 1), 1, Math.max(1, imageHeight - y));
  return { x, y, w, h };
}

function getSelectedItem() {
  return app.project.items.find((item) => item.id === app.selectedId) ?? app.project.items[0] ?? null;
}

function getSelectedCrop() {
  if (!app.project.crops[app.selectedId]) {
    app.project.crops[app.selectedId] = createDefaultCrop();
  }
  return app.project.crops[app.selectedId];
}

function createDefaultCrop() {
  const size = Math.max(1, Math.round(Math.min(app.imageWidth, app.imageHeight, 96)));
  return {
    x: Math.max(0, Math.floor((app.imageWidth - size) / 2)),
    y: Math.max(0, Math.floor((app.imageHeight - size) / 2)),
    w: size,
    h: size,
  };
}

async function loadInitialProject() {
  try {
    const response = await fetch(EXAMPLE_PROJECT_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await applyProject(await response.json(), "Loaded example project.");
  } catch {
    await applyProject(DEFAULT_PROJECT, "Loaded built-in example data. Local JSON fetch may be blocked for file:// pages.");
  }
}

async function applyProject(project, message) {
  const normalized = normalizeProject(project);
  app.project = normalized;
  app.defaultCrops = cloneCrops(normalized.crops);
  app.selectedId = normalized.items[0]?.id ?? "";
  clearUndoStack();
  await loadImageFromProject(normalized);
  setStatus(message || "Project loaded.");
  renderAll();
}

function normalizeProject(project) {
  const source = cloneProject(project);
  const existing = [];
  const items = [];
  const crops = {};

  for (const rawItem of source.items) {
    const id = ensureUniqueId(rawItem.id || rawItem.name, existing);
    existing.push(id);
    items.push({ id, name: rawItem.name || id });
    const rawCrop = source.crops[rawItem.id] ?? source.crops[id];
    crops[id] = isValidCrop(rawCrop) ? sanitizeCrop(rawCrop) : createDefaultCrop();
  }

  for (const [rawId, rawCrop] of Object.entries(source.crops)) {
    if (!isValidCrop(rawCrop) || items.some((item) => item.id === rawId)) continue;
    const id = ensureUniqueId(rawId, existing);
    existing.push(id);
    items.push({ id, name: titleFromId(id) });
    crops[id] = sanitizeCrop(rawCrop);
  }

  if (items.length === 0) {
    items.push({ id: "sprite", name: "Sprite" });
    crops.sprite = createDefaultCrop();
  }

  return {
    version: 1,
    projectName: source.projectName || "Sprite Cropper Project",
    spritesheet: {
      name: source.spritesheet.name || "spritesheet.png",
      url: source.spritesheet.url || "",
      width: Number(source.spritesheet.width) || app.imageWidth,
      height: Number(source.spritesheet.height) || app.imageHeight,
    },
    items,
    crops,
  };
}

function titleFromId(id) {
  return id
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function loadImageFromProject(project) {
  const url = project.spritesheet.url || DEFAULT_PROJECT.spritesheet.url;
  return loadImage(url, project.spritesheet.name || "spritesheet.png", false);
}

function loadImage(url, name, isObjectUrl) {
  return new Promise((resolve, reject) => {
    const nextImage = new Image();
    nextImage.addEventListener("load", () => {
      if (app.imageObjectUrl && app.imageObjectUrl !== url) URL.revokeObjectURL(app.imageObjectUrl);
      app.imageObjectUrl = isObjectUrl ? url : null;
      app.image = nextImage;
      app.imageWidth = nextImage.naturalWidth;
      app.imageHeight = nextImage.naturalHeight;
      app.project.spritesheet = {
        ...app.project.spritesheet,
        name,
        url: isObjectUrl ? "" : url,
        width: app.imageWidth,
        height: app.imageHeight,
      };
      sanitizeAllCrops();
      resizeCanvases();
      fitToView();
      resolve();
    });
    nextImage.addEventListener("error", () => {
      reject(new Error(`Could not load ${name}`));
    });
    nextImage.src = url;
  });
}

function sanitizeAllCrops() {
  for (const item of app.project.items) {
    app.project.crops[item.id] = sanitizeCrop(app.project.crops[item.id] ?? createDefaultCrop());
  }
}

function setStatus(message) {
  els.statusMessage.textContent = message;
}

function initControls() {
  els.cropInputs.innerHTML = ["x", "y", "w", "h"]
    .map(
      (key) => `
        <label>
          <span>${key.toUpperCase()}</span>
          <input id="crop-${key}-range" data-crop-key="${key}" type="range" min="0" max="1024" step="1" />
          <input id="crop-${key}-number" data-crop-key="${key}" type="number" min="0" max="1024" step="1" />
        </label>
      `,
    )
    .join("");

  els.itemList.addEventListener("click", handleItemListClick);
  els.addItemButton.addEventListener("click", addItem);
  els.itemIdInput.addEventListener("change", renameSelectedId);
  els.itemNameInput.addEventListener("input", renameSelectedName);
  els.itemNameInput.addEventListener("keydown", stopArrowPropagation);
  els.itemIdInput.addEventListener("keydown", stopArrowPropagation);
  els.jsonText.addEventListener("keydown", stopCropperShortcutPropagation);
  els.cropInputs.addEventListener("input", handleCropInput);
  els.cropInputs.addEventListener("focusout", handleCropInputEnd);
  els.cropInputs.addEventListener("keydown", stopArrowPropagation);
  els.sheetCanvas.addEventListener("pointerdown", handleCanvasPointerDown);
  els.sheetCanvas.addEventListener("pointermove", handleCanvasPointerMove);
  els.sheetCanvas.addEventListener("pointerup", endCanvasInteraction);
  els.sheetCanvas.addEventListener("pointercancel", endCanvasInteraction);
  els.sheetCanvas.addEventListener("wheel", handleCanvasWheel, { passive: false });
  els.sheetCanvas.addEventListener("contextmenu", (event) => event.preventDefault());
  els.sheetViewport.addEventListener("keydown", handleCropperKeydown);
  els.sheetViewport.addEventListener("keyup", handleCropperKeyup);
  els.zoomRange.addEventListener("input", handleZoomRange);
  els.fitViewButton.addEventListener("click", fitToView);
  els.zoomOneButton.addEventListener("click", setZoomOne);
  els.undoCropButton.addEventListener("click", undoCropEdit);
  els.sheetFileInput.addEventListener("change", importSpritesheet);
  els.projectFileInput.addEventListener("change", importProject);
  els.resetSelectedButton.addEventListener("click", resetSelectedCrop);
  els.resetAllButton.addEventListener("click", resetAllCrops);
  els.autoTrimButton.addEventListener("click", autoTrimSelected);
  els.padPlusButton.addEventListener("click", () => padSelected(1));
  els.padMinusButton.addEventListener("click", () => padSelected(-1));
  els.exportProjectButton.addEventListener("click", exportProjectJson);
  els.exportCropsButton.addEventListener("click", exportCropsJson);
  els.exportManifestButton.addEventListener("click", exportManifestJson);
  els.copyProjectButton.addEventListener("click", copyProjectJson);
  els.exportSelectedPngButton.addEventListener("click", exportSelectedPng);
  els.exportAllPngsButton.addEventListener("click", exportAllPngs);
  els.smoothPreview.addEventListener("change", renderPreview);
  document.querySelectorAll('input[name="previewMode"]').forEach((input) => {
    input.addEventListener("change", (event) => {
      app.previewMode = event.currentTarget.value;
      renderPreview();
    });
  });
  window.addEventListener("resize", resizeCanvases);
  document.addEventListener("keydown", handleGlobalKeydown);
}

function handleItemListClick(event) {
  const deleteButton = event.target.closest("[data-delete-item-id]");
  if (deleteButton) {
    removeItem(deleteButton.dataset.deleteItemId);
    return;
  }

  const button = event.target.closest("[data-item-id]");
  if (!button) return;
  app.selectedId = button.dataset.itemId;
  renderAll();
  els.sheetViewport.focus();
}

function addItem() {
  const existing = app.project.items.map((item) => item.id);
  const id = ensureUniqueId("sprite", existing);
  app.project.items.push({ id, name: titleFromId(id) });
  app.project.crops[id] = createDefaultCrop();
  app.defaultCrops[id] = { ...app.project.crops[id] };
  app.selectedId = id;
  setStatus(`Added ${id}.`);
  renderAll();
}

function removeItem(id) {
  const index = app.project.items.findIndex((item) => item.id === id);
  if (index === -1) return;
  const item = app.project.items[index];

  if (app.project.items.length === 1) {
    setStatus("At least one item is required.");
    return;
  }

  if (!window.confirm(`Remove "${item.name}" and its crop?`)) return;

  app.project.items.splice(index, 1);
  delete app.project.crops[id];
  delete app.defaultCrops[id];
  app.undoStack = app.undoStack
    .map((state) => ({
      selectedId: state.selectedId === id ? app.project.items[0]?.id ?? "" : state.selectedId,
      crops: Object.fromEntries(Object.entries(state.crops).filter(([cropId]) => cropId !== id)),
    }))
    .filter((state) => Object.keys(state.crops).length > 0);

  if (app.selectedId === id) {
    app.selectedId = app.project.items[Math.min(index, app.project.items.length - 1)]?.id ?? "";
  }

  hideItemError();
  setStatus(`Removed ${id}.`);
  renderAll();
  els.sheetViewport.focus();
}

function renameSelectedId() {
  const item = getSelectedItem();
  if (!item) return;
  const nextId = sanitizeId(els.itemIdInput.value);
  const ids = app.project.items.map((entry) => entry.id);

  if (!nextId) {
    showItemError("ID must contain at least one letter, number, underscore, or hyphen.");
    els.itemIdInput.value = item.id;
    return;
  }

  if (ids.includes(nextId) && nextId !== item.id) {
    showItemError(`ID "${nextId}" already exists.`);
    els.itemIdInput.value = item.id;
    return;
  }

  if (nextId === item.id) {
    hideItemError();
    els.itemIdInput.value = item.id;
    return;
  }

  const oldId = item.id;
  item.id = nextId;
  app.project.crops[nextId] = app.project.crops[oldId];
  delete app.project.crops[oldId];
  if (app.defaultCrops[oldId]) {
    app.defaultCrops[nextId] = app.defaultCrops[oldId];
    delete app.defaultCrops[oldId];
  }
  app.selectedId = nextId;
  hideItemError();
  setStatus(`Renamed ${oldId} to ${nextId}.`);
  renderAll();
}

function renameSelectedName() {
  const item = getSelectedItem();
  if (!item) return;
  item.name = els.itemNameInput.value.trim() || item.id;
  renderItemList();
  renderStatus();
  renderJson();
}

function showItemError(message) {
  els.itemError.hidden = false;
  els.itemError.textContent = message;
}

function hideItemError() {
  els.itemError.hidden = true;
  els.itemError.textContent = "";
}

function resizeCanvases() {
  const viewportRect = els.sheetViewport.getBoundingClientRect();
  const previewRect = els.previewCanvas.getBoundingClientRect();
  setCanvasSize(els.sheetCanvas, Math.max(1, viewportRect.width), Math.max(1, viewportRect.height));
  setCanvasSize(els.previewCanvas, Math.max(1, previewRect.width), Math.max(1, previewRect.height));
  if (app.initialized) renderAll();
}

function setCanvasSize(canvas, width, height) {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function fitToView() {
  const width = els.sheetCanvas.clientWidth;
  const height = els.sheetCanvas.clientHeight;
  const zoom = Math.min(width / app.imageWidth, height / app.imageHeight) * 0.92;
  app.zoom = clamp(zoom, 0.15, 4);
  app.panX = (width - app.imageWidth * app.zoom) / 2;
  app.panY = (height - app.imageHeight * app.zoom) / 2;
  renderAll();
}

function setZoomOne() {
  app.zoom = 1;
  app.panX = (els.sheetCanvas.clientWidth - app.imageWidth) / 2;
  app.panY = (els.sheetCanvas.clientHeight - app.imageHeight) / 2;
  renderAll();
}

function handleZoomRange(event) {
  const oldZoom = app.zoom;
  const nextZoom = Number(event.currentTarget.value);
  zoomAt(els.sheetCanvas.clientWidth / 2, els.sheetCanvas.clientHeight / 2, nextZoom, oldZoom);
}

function handleCanvasWheel(event) {
  if (!event.shiftKey) return;
  event.preventDefault();
  const rect = els.sheetCanvas.getBoundingClientRect();
  const oldZoom = app.zoom;
  const nextZoom = clamp(app.zoom * (event.deltaY > 0 ? 0.9 : 1.1), 0.15, 4);
  zoomAt(event.clientX - rect.left, event.clientY - rect.top, nextZoom, oldZoom);
}

function zoomAt(canvasX, canvasY, nextZoom, oldZoom) {
  const source = canvasToSource(canvasX, canvasY, oldZoom);
  app.zoom = nextZoom;
  app.panX = canvasX - source.x * app.zoom;
  app.panY = canvasY - source.y * app.zoom;
  renderAll();
}

function canvasToSource(canvasX, canvasY, zoom = app.zoom) {
  return {
    x: (canvasX - app.panX) / zoom,
    y: (canvasY - app.panY) / zoom,
  };
}

function sourceToCanvas(crop) {
  return {
    x: app.panX + crop.x * app.zoom,
    y: app.panY + crop.y * app.zoom,
    w: crop.w * app.zoom,
    h: crop.h * app.zoom,
  };
}

function handleCanvasPointerDown(event) {
  els.sheetCanvas.setPointerCapture(event.pointerId);
  els.sheetViewport.focus();
  const point = getCanvasPoint(event);
  const source = canvasToSource(point.x, point.y);
  const hit = getHandleHit(point.x, point.y);
  const crop = { ...getSelectedCrop() };

  if (event.button === 1 || event.button === 2 || app.spaceDown) {
    event.preventDefault();
    app.interaction = { type: "pan", startX: point.x, startY: point.y, panX: app.panX, panY: app.panY };
    return;
  }

  if (hit) {
    app.interaction = { type: "resize", handle: hit, start: source, crop, before: captureCropState() };
    return;
  }

  const itemHit = getCropHit(point.x, point.y);
  if (itemHit) {
    app.selectedId = itemHit;
    app.interaction = { type: "drag", start: source, crop: { ...app.project.crops[itemHit] }, before: captureCropState() };
    renderAll();
    return;
  }

  if (!isSourcePointInsideImage(source)) return;

  const start = {
    x: clamp(Math.round(source.x), 0, app.imageWidth - 1),
    y: clamp(Math.round(source.y), 0, app.imageHeight - 1),
  };
  app.interaction = { type: "draw", start, startCanvas: point, before: captureCropState(), changed: false };
}

function isSourcePointInsideImage(source) {
  return source.x >= 0 && source.x < app.imageWidth && source.y >= 0 && source.y < app.imageHeight;
}

function handleCanvasPointerMove(event) {
  const point = getCanvasPoint(event);

  if (!app.interaction) {
    els.sheetCanvas.style.cursor = getCursor(point.x, point.y);
    return;
  }

  if (app.interaction.type === "pan") {
    app.panX = app.interaction.panX + point.x - app.interaction.startX;
    app.panY = app.interaction.panY + point.y - app.interaction.startY;
    renderAll();
    return;
  }

  const source = canvasToSource(point.x, point.y);
  if (app.interaction.type === "draw") {
    if (
      !app.interaction.changed &&
      Math.hypot(point.x - app.interaction.startCanvas.x, point.y - app.interaction.startCanvas.y) < 3
    ) {
      return;
    }
    setCropFromCorners(app.interaction.start, source);
    app.interaction.changed = true;
  } else if (app.interaction.type === "drag") {
    const dx = Math.round(source.x - app.interaction.start.x);
    const dy = Math.round(source.y - app.interaction.start.y);
    setSelectedCrop({
      ...app.interaction.crop,
      x: app.interaction.crop.x + dx,
      y: app.interaction.crop.y + dy,
    });
  } else if (app.interaction.type === "resize") {
    resizeSelectedCrop(source);
  }
}

function endCanvasInteraction(event) {
  const interaction = app.interaction;
  app.interaction = null;
  if (interaction?.type !== "draw" || interaction.changed) pushUndoIfChanged(interaction?.before);
  try {
    els.sheetCanvas.releasePointerCapture(event.pointerId);
  } catch {
    // Pointer capture can already be released after cancellation.
  }
  renderAll();
}

function getCanvasPoint(event) {
  const rect = els.sheetCanvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function setCropFromCorners(start, end) {
  const x1 = clamp(Math.round(Math.min(start.x, end.x)), 0, app.imageWidth - 1);
  const y1 = clamp(Math.round(Math.min(start.y, end.y)), 0, app.imageHeight - 1);
  const x2 = clamp(Math.round(Math.max(start.x, end.x)), x1, app.imageWidth - 1);
  const y2 = clamp(Math.round(Math.max(start.y, end.y)), y1, app.imageHeight - 1);
  setSelectedCrop({ x: x1, y: y1, w: Math.max(1, x2 - x1 + 1), h: Math.max(1, y2 - y1 + 1) });
}

function resizeSelectedCrop(source) {
  const startCrop = app.interaction.crop;
  let left = startCrop.x;
  let top = startCrop.y;
  let right = startCrop.x + startCrop.w;
  let bottom = startCrop.y + startCrop.h;
  const targetX = clamp(Math.round(source.x), 0, app.imageWidth);
  const targetY = clamp(Math.round(source.y), 0, app.imageHeight);

  if (app.interaction.handle.includes("w")) left = targetX;
  if (app.interaction.handle.includes("e")) right = targetX;
  if (app.interaction.handle.includes("n")) top = targetY;
  if (app.interaction.handle.includes("s")) bottom = targetY;

  if (right <= left) {
    if (app.interaction.handle.includes("w")) left = right - 1;
    else right = left + 1;
  }

  if (bottom <= top) {
    if (app.interaction.handle.includes("n")) top = bottom - 1;
    else bottom = top + 1;
  }

  setSelectedCrop({ x: left, y: top, w: right - left, h: bottom - top });
}

function setSelectedCrop(crop) {
  if (!app.selectedId) return;
  app.project.crops[app.selectedId] = sanitizeCrop(crop);
  renderAll();
}

function getHandleHit(canvasX, canvasY) {
  if (!app.selectedId) return null;
  const crop = sourceToCanvas(getSelectedCrop());
  const handles = getHandles(crop);
  for (const handle of handles) {
    if (Math.abs(canvasX - handle.x) <= 7 && Math.abs(canvasY - handle.y) <= 7) return handle.key;
  }
  return null;
}

function getCropHit(canvasX, canvasY) {
  for (const item of [...app.project.items].reverse()) {
    const crop = sourceToCanvas(app.project.crops[item.id]);
    if (canvasX >= crop.x && canvasX <= crop.x + crop.w && canvasY >= crop.y && canvasY <= crop.y + crop.h) {
      return item.id;
    }
  }
  return null;
}

function getHandles(crop) {
  const midX = crop.x + crop.w / 2;
  const midY = crop.y + crop.h / 2;
  const right = crop.x + crop.w;
  const bottom = crop.y + crop.h;
  return [
    { key: "nw", x: crop.x, y: crop.y },
    { key: "n", x: midX, y: crop.y },
    { key: "ne", x: right, y: crop.y },
    { key: "e", x: right, y: midY },
    { key: "se", x: right, y: bottom },
    { key: "s", x: midX, y: bottom },
    { key: "sw", x: crop.x, y: bottom },
    { key: "w", x: crop.x, y: midY },
  ];
}

function getCursor(canvasX, canvasY) {
  const handle = getHandleHit(canvasX, canvasY);
  const cursors = {
    n: "ns-resize",
    s: "ns-resize",
    e: "ew-resize",
    w: "ew-resize",
    nw: "nwse-resize",
    se: "nwse-resize",
    ne: "nesw-resize",
    sw: "nesw-resize",
  };
  if (handle) return cursors[handle];
  if (getCropHit(canvasX, canvasY)) return "move";
  return "crosshair";
}

function handleCropperKeydown(event) {
  if (event.code === "Space") {
    app.spaceDown = true;
    event.preventDefault();
    els.sheetCanvas.style.cursor = "grab";
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    undoCropEdit();
    return;
  }

  if (!event.key.startsWith("Arrow")) return;
  event.preventDefault();
  pushUndoState();
  const step = event.shiftKey ? 10 : 1;
  const crop = { ...getSelectedCrop() };
  const dx = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
  const dy = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;

  if (event.ctrlKey || event.metaKey) {
    setSelectedCrop({ ...crop, w: crop.w + dx || crop.w, h: crop.h + dy || crop.h });
  } else {
    setSelectedCrop({ ...crop, x: crop.x + dx, y: crop.y + dy });
  }
}

function handleCropperKeyup(event) {
  if (event.code === "Space") {
    app.spaceDown = false;
    els.sheetCanvas.style.cursor = "crosshair";
  }
}

function stopArrowPropagation(event) {
  if (event.key.startsWith("Arrow")) event.stopPropagation();
}

function stopCropperShortcutPropagation(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") event.stopPropagation();
}

function isTextEditingTarget(target) {
  return target.closest("input, textarea, [contenteditable='true']");
}

function handleGlobalKeydown(event) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z" || isTextEditingTarget(event.target)) return;
  event.preventDefault();
  undoCropEdit();
}

function handleCropInput(event) {
  const key = event.target.dataset.cropKey;
  if (!key) return;
  if (!app.cropInputEditing) {
    pushUndoState();
    app.cropInputEditing = true;
  }
  setSelectedCrop({ ...getSelectedCrop(), [key]: Number(event.target.value) });
}

function handleCropInputEnd(event) {
  if (event.target.dataset.cropKey) app.cropInputEditing = false;
}

function resetSelectedCrop() {
  if (!app.selectedId) return;
  const before = captureCropState();
  app.project.crops[app.selectedId] = sanitizeCrop(app.defaultCrops[app.selectedId] ?? createDefaultCrop());
  pushUndoIfChanged(before);
  setStatus(`Reset ${app.selectedId}.`);
  renderAll();
}

function resetAllCrops() {
  const before = captureCropState();
  for (const item of app.project.items) {
    app.project.crops[item.id] = sanitizeCrop(app.defaultCrops[item.id] ?? createDefaultCrop());
  }
  pushUndoIfChanged(before);
  setStatus("Reset all crops.");
  renderAll();
}

function padSelected(amount) {
  pushUndoState();
  const crop = getSelectedCrop();
  setSelectedCrop({
    x: crop.x - amount,
    y: crop.y - amount,
    w: crop.w + amount * 2,
    h: crop.h + amount * 2,
  });
  setStatus(`${amount > 0 ? "Added" : "Removed"} 1px padding on ${app.selectedId}.`);
}

function autoTrimSelected() {
  const crop = getSelectedCrop();
  const scratch = document.createElement("canvas");
  scratch.width = crop.w;
  scratch.height = crop.h;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(app.image, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  const data = ctx.getImageData(0, 0, crop.w, crop.h).data;
  let left = crop.w;
  let top = crop.h;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < crop.h; y += 1) {
    for (let x = 0; x < crop.w; x += 1) {
      const index = (y * crop.w + x) * 4;
      if (data[index + 3] > 8) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }

  if (right < left || bottom < top) {
    setStatus("Auto-trim found no opaque pixels in the selected crop.");
    return;
  }

  const before = captureCropState();
  setSelectedCrop({
    x: crop.x + left,
    y: crop.y + top,
    w: right - left + 1,
    h: bottom - top + 1,
  });
  pushUndoIfChanged(before);
  setStatus(`Auto-trimmed ${app.selectedId}.`);
}

function importSpritesheet(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  loadImage(url, file.name, true)
    .then(() => {
      setStatus(`Loaded ${file.name}.`);
      renderAll();
    })
    .catch((error) => {
      URL.revokeObjectURL(url);
      setStatus(error.message);
    })
    .finally(() => {
      event.target.value = "";
    });
}

function importProject(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", async () => {
    try {
      await applyProject(JSON.parse(reader.result), `Imported ${file.name}.`);
    } catch (error) {
      setStatus(`Could not import ${file.name}: ${error.message}`);
    } finally {
      event.target.value = "";
    }
  });
  reader.readAsText(file);
}

function exportProjectJson() {
  downloadJson("sprite-cropper-project.json", buildProjectExport());
}

function exportCropsJson() {
  downloadJson("crops.json", buildCropsExport());
}

function exportManifestJson() {
  downloadJson("manifest.json", buildManifestExport());
}

async function copyProjectJson() {
  await navigator.clipboard.writeText(JSON.stringify(buildProjectExport(), null, 2));
  els.copyProjectButton.textContent = "Copied";
  window.setTimeout(() => {
    els.copyProjectButton.textContent = "Copy Project";
  }, 900);
}

function exportSelectedPng() {
  if (app.selectedId) downloadCropPng(app.selectedId);
}

function exportAllPngs() {
  for (const item of app.project.items) {
    downloadCropPng(item.id);
  }
}

function downloadCropPng(id) {
  const crop = app.project.crops[id];
  if (!crop) return;
  const canvas = document.createElement("canvas");
  canvas.width = crop.w;
  canvas.height = crop.h;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(app.image, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(`${id}.png`, blob);
  }, "image/png");
}

function buildProjectExport() {
  return {
    version: 1,
    projectName: app.project.projectName,
    spritesheet: {
      name: app.project.spritesheet.name,
      url: app.project.spritesheet.url,
      width: app.imageWidth,
      height: app.imageHeight,
    },
    items: app.project.items.map((item) => ({ id: item.id, name: item.name })),
    crops: buildCropsExport(),
  };
}

function buildCropsExport() {
  return Object.fromEntries(app.project.items.map((item) => [item.id, { ...app.project.crops[item.id] }]));
}

function buildManifestExport() {
  return {
    version: 1,
    projectName: app.project.projectName,
    spritesheet: {
      name: app.project.spritesheet.name,
      width: app.imageWidth,
      height: app.imageHeight,
    },
    sprites: Object.fromEntries(
      app.project.items.map((item) => [
        item.id,
        {
          id: item.id,
          name: item.name,
          png: `${item.id}.png`,
          crop: { ...app.project.crops[item.id] },
        },
      ]),
    ),
  };
}

function downloadJson(filename, value) {
  downloadBlob(filename, new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
}

function downloadBlob(filename, blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function renderAll() {
  if (!app.initialized) return;
  renderItemList();
  renderItemThumbnails();
  renderItemFields();
  renderCropInputs();
  renderStatus();
  renderJson();
  renderSheet();
  renderPreview();
  updateUndoButton();
}

function renderItemList() {
  els.itemList.innerHTML = app.project.items
    .map(
      (item) => `
        <div class="item-row${item.id === app.selectedId ? " selected" : ""}">
          <button class="item-button" type="button" data-item-id="${escapeHtml(item.id)}">
            <canvas class="item-thumb" width="44" height="44" data-thumb-item-id="${escapeHtml(item.id)}" aria-hidden="true"></canvas>
            <span class="item-text">
              <strong>${escapeHtml(item.name)}</strong>
              <span>${escapeHtml(item.id)}</span>
            </span>
          </button>
          <details class="item-menu">
            <summary aria-label="Actions for ${escapeHtml(item.name)}">...</summary>
            <button class="item-delete" type="button" data-delete-item-id="${escapeHtml(item.id)}">Delete</button>
          </details>
        </div>
      `,
    )
    .join("");
}

function renderItemThumbnails() {
  for (const canvas of els.itemList.querySelectorAll("[data-thumb-item-id]")) {
    const id = canvas.dataset.thumbItemId;
    const crop = app.project.crops[id];
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    drawChecker(ctx, 0, 0, width, height, 8);
    if (!crop || !app.image.complete || !app.image.naturalWidth) continue;

    const scale = Math.min(width / crop.w, height / crop.h);
    const drawWidth = crop.w * scale;
    const drawHeight = crop.h * scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      app.image,
      crop.x,
      crop.y,
      crop.w,
      crop.h,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
  }
}

function renderItemFields() {
  const item = getSelectedItem();
  if (!item) return;
  if (document.activeElement !== els.itemIdInput) els.itemIdInput.value = item.id;
  if (document.activeElement !== els.itemNameInput) els.itemNameInput.value = item.name;
  els.selectedCropName.textContent = item.name;
}

function renderCropInputs() {
  const crop = getSelectedCrop();
  const maxes = {
    x: app.imageWidth - 1,
    y: app.imageHeight - 1,
    w: app.imageWidth,
    h: app.imageHeight,
  };

  for (const key of ["x", "y", "w", "h"]) {
    const range = document.querySelector(`#crop-${key}-range`);
    const number = document.querySelector(`#crop-${key}-number`);
    range.max = key === "w" ? app.imageWidth - crop.x : key === "h" ? app.imageHeight - crop.y : maxes[key];
    number.max = range.max;
    range.min = key === "w" || key === "h" ? 1 : 0;
    number.min = range.min;
    range.value = crop[key];
    number.value = crop[key];
  }
}

function renderStatus() {
  const item = getSelectedItem();
  const crop = getSelectedCrop();
  els.imageStatus.textContent = `${app.imageWidth} x ${app.imageHeight}`;
  els.selectedStatus.textContent = item ? `${item.id} / ${item.name}` : "-";
  els.cropStatus.textContent = `x ${crop.x}, y ${crop.y}, w ${crop.w}, h ${crop.h}`;
  els.zoomStatus.textContent = `${Math.round(app.zoom * 100)}%`;
}

function renderJson() {
  els.jsonText.value = JSON.stringify(buildProjectExport(), null, 2);
}

function renderSheet() {
  const ctx = els.sheetCanvas.getContext("2d");
  const width = els.sheetCanvas.clientWidth;
  const height = els.sheetCanvas.clientHeight;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#080c12";
  ctx.fillRect(0, 0, width, height);
  drawChecker(ctx, app.panX, app.panY, app.imageWidth * app.zoom, app.imageHeight * app.zoom, 18);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(app.image, app.panX, app.panY, app.imageWidth * app.zoom, app.imageHeight * app.zoom);

  for (const item of app.project.items) {
    drawCropBox(ctx, item, item.id === app.selectedId);
  }

  els.zoomRange.value = app.zoom;
  els.zoomLabel.textContent = `${Math.round(app.zoom * 100)}%`;
}

function drawChecker(ctx, x, y, w, h, size) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let row = 0; row < h / size; row += 1) {
    for (let col = 0; col < w / size; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? "#121821" : "#0f141c";
      ctx.fillRect(x + col * size, y + row * size, size, size);
    }
  }
  ctx.restore();
}

function drawCropBox(ctx, item, selected) {
  const crop = sourceToCanvas(app.project.crops[item.id]);
  ctx.save();
  ctx.lineWidth = selected ? 2 : 1;
  ctx.strokeStyle = selected ? "#f3ff72" : "rgba(154, 216, 109, 0.82)";
  ctx.fillStyle = selected ? "rgba(243, 255, 114, 0.08)" : "rgba(154, 216, 109, 0.05)";
  ctx.fillRect(crop.x, crop.y, crop.w, crop.h);
  ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
  ctx.font = "700 12px Inter, sans-serif";
  ctx.fillStyle = selected ? "#f3ff72" : "#c8efb4";
  ctx.fillText(item.name, crop.x + 4, crop.y - 6);

  if (selected) {
    for (const handle of getHandles(crop)) {
      ctx.fillStyle = "#f3ff72";
      ctx.strokeStyle = "#0b0d12";
      ctx.lineWidth = 1;
      ctx.fillRect(handle.x - 4, handle.y - 4, 8, 8);
      ctx.strokeRect(handle.x - 4, handle.y - 4, 8, 8);
    }
  }

  ctx.restore();
}

function renderPreview() {
  const crop = getSelectedCrop();
  const ctx = els.previewCanvas.getContext("2d");
  const width = els.previewCanvas.clientWidth;
  const height = els.previewCanvas.clientHeight;
  ctx.clearRect(0, 0, width, height);
  drawChecker(ctx, 0, 0, width, height, 14);
  ctx.imageSmoothingEnabled = els.smoothPreview.checked;

  let drawWidth = crop.w;
  let drawHeight = crop.h;
  if (app.previewMode === "fit") {
    const scale = Math.min(width / crop.w, height / crop.h);
    drawWidth = crop.w * scale;
    drawHeight = crop.h * scale;
  }

  const x = (width - drawWidth) / 2;
  const y = (height - drawHeight) / 2;
  ctx.drawImage(app.image, crop.x, crop.y, crop.w, crop.h, x, y, drawWidth, drawHeight);
  els.previewScaleNote.hidden = app.previewMode !== "fit" || (drawWidth === crop.w && drawHeight === crop.h);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function init() {
  initControls();
  app.initialized = true;
  resizeCanvases();
  await loadInitialProject();
  renderAll();
  els.sheetViewport.focus();
}

init();
