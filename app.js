const ID_CARD = {
  widthMm: 85.6,
  heightMm: 53.98,
  ratio: 85.6 / 53.98,
};

const state = {
  front: createSideState(),
  back: createSideState(),
  editingSide: null,
  toastTimer: null,
  pdfUrl: null,
};

const elements = {
  captureView: document.querySelector("#captureView"),
  previewView: document.querySelector("#previewView"),
  generateButton: document.querySelector("#generateButton"),
  captureStatus: document.querySelector("#captureStatus"),
  resetButton: document.querySelector("#resetButton"),
  backButton: document.querySelector("#backButton"),
  paperPreview: document.querySelector("#paperPreview"),
  downloadButton: document.querySelector("#downloadButton"),
  shareButton: document.querySelector("#shareButton"),
  printButton: document.querySelector("#printButton"),
  cropDialog: document.querySelector("#cropDialog"),
  cropTitle: document.querySelector("#cropTitle"),
  cropStage: document.querySelector("#cropStage"),
  cropCanvas: document.querySelector("#cropCanvas"),
  magnifierCanvas: document.querySelector("#magnifierCanvas"),
  closeCropButton: document.querySelector("#closeCropButton"),
  cancelCropButton: document.querySelector("#cancelCropButton"),
  confirmCropButton: document.querySelector("#confirmCropButton"),
  resetCropButton: document.querySelector("#resetCropButton"),
  toast: document.querySelector("#toast"),
};

const cropContext = elements.cropCanvas.getContext("2d");
const magnifierContext = elements.magnifierCanvas.getContext("2d");
let cropDisplay = null;
let activeCropDrag = null;

function createSideState() {
  return {
    source: null,
    processed: null,
    points: null,
    fileName: "",
  };
}

function bindEvents() {
  for (const side of ["front", "back"]) {
    const input = document.querySelector(`#${side}Input`);
    input.addEventListener("change", (event) => handleFile(side, event.target.files[0]));
  }

  document.querySelectorAll(".edit-side").forEach((button) => {
    button.addEventListener("click", () => openCrop(button.dataset.side));
  });

  elements.generateButton.addEventListener("click", showPreview);
  elements.backButton.addEventListener("click", showCapture);
  elements.resetButton.addEventListener("click", resetAll);
  elements.downloadButton.addEventListener("click", downloadPdf);
  elements.shareButton.addEventListener("click", sharePdf);
  elements.printButton.addEventListener("click", printPdf);
  elements.closeCropButton.addEventListener("click", closeCrop);
  elements.cancelCropButton.addEventListener("click", closeCrop);
  elements.resetCropButton.addEventListener("click", resetCropPoints);
  elements.confirmCropButton.addEventListener("click", confirmCrop);
  elements.cropCanvas.addEventListener("pointerdown", handlePointerDown);
  elements.cropCanvas.addEventListener("pointermove", handlePointerMove);
  elements.cropCanvas.addEventListener("pointerup", handlePointerUp);
  elements.cropCanvas.addEventListener("pointercancel", handlePointerUp);
  elements.cropStage.addEventListener("contextmenu", preventCropGestureInterference);
  elements.cropStage.addEventListener("selectstart", preventCropGestureInterference);
  elements.cropStage.addEventListener("dragstart", preventCropGestureInterference);
  window.addEventListener("resize", () => {
    if (elements.cropDialog.open) {
      requestAnimationFrame(renderCropEditor);
    }
  });
}

function preventCropGestureInterference(event) {
  event.preventDefault();
}

async function handleFile(side, file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("请选择有效的图片文件");
    return;
  }

  try {
    const image = await loadImageFile(file);
    const oriented = normalizeImage(image);
    state[side].source = oriented;
    state[side].processed = null;
    state[side].points = defaultPoints(oriented.width, oriented.height);
    state[side].fileName = file.name;
    openCrop(side);
  } catch (error) {
    console.error(error);
    showToast("图片读取失败，请换一张照片重试");
  }
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image loading failed"));
    };
    image.src = url;
  });
}

function normalizeImage(image) {
  const maxEdge = 2400;
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { alpha: false });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function defaultPoints(width, height) {
  const safeWidth = width * 0.86;
  const safeHeight = height * 0.72;
  let cardWidth = safeWidth;
  let cardHeight = cardWidth / ID_CARD.ratio;

  if (cardHeight > safeHeight) {
    cardHeight = safeHeight;
    cardWidth = cardHeight * ID_CARD.ratio;
  }

  const marginX = (width - cardWidth) / 2;
  const marginY = (height - cardHeight) / 2;
  return [
    { x: marginX, y: marginY },
    { x: width - marginX, y: marginY },
    { x: width - marginX, y: height - marginY },
    { x: marginX, y: height - marginY },
  ];
}

function openCrop(side) {
  if (!state[side].source) return;
  state.editingSide = side;
  elements.cropTitle.textContent = side === "front" ? "身份证人像面" : "身份证国徽面";
  elements.cropDialog.showModal();
  requestAnimationFrame(renderCropEditor);
}

function closeCrop() {
  activeCropDrag = null;
  hideMagnifier();
  elements.cropDialog.close();
}

function resetCropPoints() {
  const sideState = state[state.editingSide];
  sideState.points = defaultPoints(sideState.source.width, sideState.source.height);
  renderCropEditor();
}

function renderCropEditor() {
  const sideState = state[state.editingSide];
  if (!sideState?.source) return;

  const availableWidth = elements.cropStage.clientWidth;
  const availableHeight = elements.cropStage.clientHeight;
  const scale = Math.min(
    availableWidth / sideState.source.width,
    availableHeight / sideState.source.height,
  );
  const width = Math.floor(sideState.source.width * scale);
  const height = Math.floor(sideState.source.height * scale);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  elements.cropCanvas.style.width = `${width}px`;
  elements.cropCanvas.style.height = `${height}px`;
  elements.cropCanvas.width = Math.round(width * dpr);
  elements.cropCanvas.height = Math.round(height * dpr);
  cropContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  cropContext.clearRect(0, 0, width, height);
  cropContext.drawImage(sideState.source, 0, 0, width, height);

  cropDisplay = { width, height, scale };
  const points = sideState.points.map((point) => ({
    x: point.x * scale,
    y: point.y * scale,
  }));

  cropContext.save();
  cropContext.fillStyle = "rgba(0, 0, 0, 0.46)";
  cropContext.fillRect(0, 0, width, height);
  cropContext.globalCompositeOperation = "destination-out";
  drawPolygon(cropContext, points);
  cropContext.fill();
  cropContext.restore();

  cropContext.save();
  drawPolygon(cropContext, points);
  cropContext.strokeStyle = "#f3c34d";
  cropContext.lineWidth = 3;
  cropContext.lineJoin = "round";
  cropContext.stroke();
  drawCornerBrackets(points);
  drawEdgeHotZones(points);
  cropContext.restore();
}

function drawPolygon(context, points) {
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) {
    context.lineTo(points[index].x, points[index].y);
  }
  context.closePath();
}

function drawCornerBrackets(points) {
  const bracketLength = 34;
  cropContext.lineWidth = 7;
  cropContext.lineCap = "round";
  cropContext.strokeStyle = "#f3b72e";

  points.forEach((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const toPrevious = unitVector(point, previous);
    const toNext = unitVector(point, next);

    cropContext.beginPath();
    cropContext.moveTo(point.x, point.y);
    cropContext.lineTo(point.x + toPrevious.x * bracketLength, point.y + toPrevious.y * bracketLength);
    cropContext.moveTo(point.x, point.y);
    cropContext.lineTo(point.x + toNext.x * bracketLength, point.y + toNext.y * bracketLength);
    cropContext.stroke();

    cropContext.beginPath();
    cropContext.arc(point.x, point.y, 6, 0, Math.PI * 2);
    cropContext.fillStyle = "#ffffff";
    cropContext.fill();
  });
}

function drawEdgeHotZones(points) {
  cropContext.lineWidth = 10;
  cropContext.lineCap = "round";
  cropContext.strokeStyle = "rgba(243, 183, 46, 0.32)";
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    cropContext.beginPath();
    cropContext.moveTo(start.x, start.y);
    cropContext.lineTo(end.x, end.y);
    cropContext.stroke();
  }
}

function pointerPosition(event) {
  const rect = elements.cropCanvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function getDisplayPoints() {
  return state[state.editingSide].points.map((point) => ({
    x: point.x * cropDisplay.scale,
    y: point.y * cropDisplay.scale,
  }));
}

function displayToSource(point) {
  const sideState = state[state.editingSide];
  return {
    x: clamp(point.x / cropDisplay.scale, 0, sideState.source.width),
    y: clamp(point.y / cropDisplay.scale, 0, sideState.source.height),
  };
}

function nearestEdge(points, pointer) {
  return points.reduce((best, start, edgeIndex) => {
    const end = points[(edgeIndex + 1) % points.length];
    const candidate = {
      edgeIndex,
      distance: distanceToSegment(pointer, start, end),
    };
    return !best || candidate.distance < best.distance ? candidate : best;
  }, null);
}

function nearestCorner(points, pointer) {
  return points.reduce((best, point, cornerIndex) => {
    const candidate = {
      cornerIndex,
      distance: distance(pointer, point),
    };
    return !best || candidate.distance < best.distance ? candidate : best;
  }, null);
}

function distanceToSegment(point, start, end) {
  return distance(point, closestPointOnSegment(point, start, end));
}

function closestPointOnSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return { ...start };
  const ratio = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1);
  return {
    x: start.x + dx * ratio,
    y: start.y + dy * ratio,
  };
}

function constrainEdgeDelta(points, pointIndices, delta, width, height) {
  const selected = pointIndices.map((index) => points[index]);
  const minX = Math.min(...selected.map((point) => point.x));
  const maxX = Math.max(...selected.map((point) => point.x));
  const minY = Math.min(...selected.map((point) => point.y));
  const maxY = Math.max(...selected.map((point) => point.y));

  return {
    x: clamp(delta.x, -minX, width - maxX),
    y: clamp(delta.y, -minY, height - maxY),
  };
}

function unitVector(from, to) {
  const vector = {
    x: to.x - from.x,
    y: to.y - from.y,
  };
  const length = Math.hypot(vector.x, vector.y);
  if (length === 0) return { x: 0, y: 0 };
  return {
    x: vector.x / length,
    y: vector.y / length,
  };
}

function projectDeltaToEdgeNormal(delta, start, end) {
  const edge = {
    x: end.x - start.x,
    y: end.y - start.y,
  };
  const length = Math.hypot(edge.x, edge.y);
  if (length === 0) return delta;
  const normal = {
    x: -edge.y / length,
    y: edge.x / length,
  };
  const amount = delta.x * normal.x + delta.y * normal.y;
  return {
    x: normal.x * amount,
    y: normal.y * amount,
  };
}

function handlePointerDown(event) {
  event.preventDefault();
  if (!cropDisplay) return;
  const pointer = pointerPosition(event);
  const displayPoints = getDisplayPoints();
  const cornerHit = nearestCorner(displayPoints, pointer);
  const hit = nearestEdge(displayPoints, pointer);

  if (cornerHit && cornerHit.distance <= 58) {
    const sourcePointer = displayToSource(pointer);
    activeCropDrag = {
      mode: "corner",
      pointIndex: cornerHit.cornerIndex,
      lastSource: sourcePointer,
    };
    elements.cropCanvas.setPointerCapture(event.pointerId);
    renderMagnifier(event);
  } else if (hit && hit.distance <= 34) {
    const sourcePointer = displayToSource(pointer);
    activeCropDrag = {
      mode: "edge",
      edgeIndex: hit.edgeIndex,
      lastSource: sourcePointer,
    };
    elements.cropCanvas.setPointerCapture(event.pointerId);
    renderMagnifier(event);
  }
}

function handlePointerMove(event) {
  event.preventDefault();
  if (!activeCropDrag || !cropDisplay) return;
  const pointer = pointerPosition(event);
  const sideState = state[state.editingSide];
  const sourcePointer = displayToSource(pointer);
  const delta = {
    x: sourcePointer.x - activeCropDrag.lastSource.x,
    y: sourcePointer.y - activeCropDrag.lastSource.y,
  };

  if (activeCropDrag.mode === "corner") {
    const point = sideState.points[activeCropDrag.pointIndex];
    const constrained = {
      x: clamp(point.x + delta.x, 0, sideState.source.width) - point.x,
      y: clamp(point.y + delta.y, 0, sideState.source.height) - point.y,
    };
    sideState.points[activeCropDrag.pointIndex] = {
      x: point.x + constrained.x,
      y: point.y + constrained.y,
    };
    activeCropDrag.lastSource = {
      x: activeCropDrag.lastSource.x + constrained.x,
      y: activeCropDrag.lastSource.y + constrained.y,
    };
    renderCropEditor();
    renderMagnifier(event);
    return;
  }

  const edgePointIndices = [
    activeCropDrag.edgeIndex,
    (activeCropDrag.edgeIndex + 1) % sideState.points.length,
  ];
  const normalDelta = projectDeltaToEdgeNormal(
    delta,
    sideState.points[edgePointIndices[0]],
    sideState.points[edgePointIndices[1]],
  );
  const constrained = constrainEdgeDelta(
    sideState.points,
    edgePointIndices,
    normalDelta,
    sideState.source.width,
    sideState.source.height,
  );

  edgePointIndices.forEach((pointIndex) => {
    sideState.points[pointIndex] = {
      x: sideState.points[pointIndex].x + constrained.x,
      y: sideState.points[pointIndex].y + constrained.y,
    };
  });
  activeCropDrag.lastSource = {
    x: activeCropDrag.lastSource.x + constrained.x,
    y: activeCropDrag.lastSource.y + constrained.y,
  };
  renderCropEditor();
  renderMagnifier(event);
}

function handlePointerUp(event) {
  event.preventDefault();
  if (activeCropDrag && elements.cropCanvas.hasPointerCapture(event.pointerId)) {
    elements.cropCanvas.releasePointerCapture(event.pointerId);
  }
  activeCropDrag = null;
  hideMagnifier();
}

function renderMagnifier(event) {
  const sideState = state[state.editingSide];
  if (!sideState?.source || !activeCropDrag || !cropDisplay) return;

  const sourcePointer = displayToSource(pointerPosition(event));
  let target;
  if (activeCropDrag.mode === "corner") {
    target = sideState.points[activeCropDrag.pointIndex];
  } else {
    const edgeStart = sideState.points[activeCropDrag.edgeIndex];
    const edgeEnd = sideState.points[(activeCropDrag.edgeIndex + 1) % sideState.points.length];
    target = closestPointOnSegment(sourcePointer, edgeStart, edgeEnd);
  }
  const displaySize = window.innerWidth <= 760 ? 132 : 148;
  const sourceSize = 64;
  const sampleWidth = Math.min(sourceSize, sideState.source.width);
  const sampleHeight = Math.min(sourceSize, sideState.source.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  elements.magnifierCanvas.width = displaySize * dpr;
  elements.magnifierCanvas.height = displaySize * dpr;
  elements.magnifierCanvas.style.width = `${displaySize}px`;
  elements.magnifierCanvas.style.height = `${displaySize}px`;
  magnifierContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  magnifierContext.clearRect(0, 0, displaySize, displaySize);

  const sampleX = clamp(target.x - sampleWidth / 2, 0, Math.max(0, sideState.source.width - sampleWidth));
  const sampleY = clamp(target.y - sampleHeight / 2, 0, Math.max(0, sideState.source.height - sampleHeight));
  magnifierContext.imageSmoothingEnabled = true;
  magnifierContext.imageSmoothingQuality = "high";
  magnifierContext.drawImage(
    sideState.source,
    sampleX,
    sampleY,
    sampleWidth,
    sampleHeight,
    0,
    0,
    displaySize,
    displaySize,
  );

  const targetX = ((target.x - sampleX) / sampleWidth) * displaySize;
  const targetY = ((target.y - sampleY) / sampleHeight) * displaySize;
  const zoomedPoints = sideState.points.map((item) => ({
    x: ((item.x - sampleX) / sampleWidth) * displaySize,
    y: ((item.y - sampleY) / sampleHeight) * displaySize,
  }));

  magnifierContext.save();
  drawPolygon(magnifierContext, zoomedPoints);
  magnifierContext.strokeStyle = "#f3b72e";
  magnifierContext.lineWidth = 3;
  magnifierContext.stroke();
  magnifierContext.restore();

  if (activeCropDrag.mode === "edge") {
    const zoomedStart = zoomedPoints[activeCropDrag.edgeIndex];
    const zoomedEnd = zoomedPoints[(activeCropDrag.edgeIndex + 1) % zoomedPoints.length];
    magnifierContext.beginPath();
    magnifierContext.moveTo(zoomedStart.x, zoomedStart.y);
    magnifierContext.lineTo(zoomedEnd.x, zoomedEnd.y);
    magnifierContext.strokeStyle = "#111820";
    magnifierContext.lineWidth = 2;
    magnifierContext.stroke();
  }

  magnifierContext.strokeStyle = "rgba(0, 0, 0, 0.62)";
  magnifierContext.lineWidth = 1;
  magnifierContext.beginPath();
  magnifierContext.moveTo(targetX, 0);
  magnifierContext.lineTo(targetX, displaySize);
  magnifierContext.moveTo(0, targetY);
  magnifierContext.lineTo(displaySize, targetY);
  magnifierContext.stroke();

  magnifierContext.beginPath();
  magnifierContext.arc(targetX, targetY, 9, 0, Math.PI * 2);
  magnifierContext.lineWidth = 3;
  magnifierContext.strokeStyle = "#f3b72e";
  magnifierContext.stroke();
  magnifierContext.beginPath();
  magnifierContext.arc(targetX, targetY, 3, 0, Math.PI * 2);
  magnifierContext.fillStyle = "#111820";
  magnifierContext.fill();

  const stageRect = elements.cropStage.getBoundingClientRect();
  const pointerX = event.clientX - stageRect.left;
  const pointerY = event.clientY - stageRect.top;
  const placeRight = pointerX < stageRect.width / 2;
  const placeBottom = pointerY < stageRect.height / 2;
  elements.magnifierCanvas.style.left = placeRight ? "auto" : "14px";
  elements.magnifierCanvas.style.right = placeRight ? "14px" : "auto";
  elements.magnifierCanvas.style.top = placeBottom ? "auto" : "14px";
  elements.magnifierCanvas.style.bottom = placeBottom ? "14px" : "auto";
  elements.magnifierCanvas.classList.add("is-visible");
}

function hideMagnifier() {
  elements.magnifierCanvas.classList.remove("is-visible");
}

function confirmCrop() {
  const sideState = state[state.editingSide];
  const normalizedPoints = normalizeQuadForLandscape(sideState.points);

  if (!isValidQuad(normalizedPoints)) {
    showToast("边框交叉或面积太小，请重新调整");
    return;
  }

  elements.confirmCropButton.disabled = true;
  elements.confirmCropButton.textContent = "处理中…";

  requestAnimationFrame(() => {
    try {
      sideState.points = normalizedPoints;
      sideState.processed = perspectiveCrop(sideState.source, normalizedPoints);
      updateSideCard(state.editingSide);
      closeCrop();
      updateCaptureState();
      showToast("证件边缘已调整");
    } catch (error) {
      console.error(error);
      showToast("裁切失败，请重新调整边框");
    } finally {
      elements.confirmCropButton.disabled = false;
      elements.confirmCropButton.textContent = "确认裁切";
    }
  });
}

function normalizeQuadForLandscape(points) {
  const center = points.reduce(
    (sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }),
    { x: 0, y: 0 },
  );
  const ordered = points
    .map((point) => ({ ...point }))
    .sort(
      (a, b) =>
        Math.atan2(a.y - center.y, a.x - center.x) -
        Math.atan2(b.y - center.y, b.x - center.x),
    );
  const topLeftIndex = ordered.reduce((bestIndex, point, index) => {
    const best = ordered[bestIndex];
    return point.x + point.y < best.x + best.y ? index : bestIndex;
  }, 0);
  const clockwise = rotateArray(ordered, topLeftIndex);
  const topBottomAverage = distance(clockwise[0], clockwise[1]) + distance(clockwise[2], clockwise[3]);
  const sideAverage = distance(clockwise[1], clockwise[2]) + distance(clockwise[3], clockwise[0]);

  if (sideAverage > topBottomAverage) {
    return rotateArray(clockwise, 1);
  }

  return clockwise;
}

function rotateArray(items, startIndex) {
  return [...items.slice(startIndex), ...items.slice(0, startIndex)].map((item) => ({ ...item }));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isValidQuad(points) {
  const area = Math.abs(
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );
  const crossProducts = points.map((point, index) => {
    const next = points[(index + 1) % points.length];
    const after = points[(index + 2) % points.length];
    return (next.x - point.x) * (after.y - next.y) -
      (next.y - point.y) * (after.x - next.x);
  });
  const sameDirection = crossProducts.every((value) => value > 0) ||
    crossProducts.every((value) => value < 0);
  return sameDirection && area > 5000;
}

function perspectiveCrop(source, points) {
  const outputWidth = 1284;
  const outputHeight = Math.round(outputWidth / ID_CARD.ratio);
  const output = document.createElement("canvas");
  output.width = outputWidth;
  output.height = outputHeight;

  const sourceContext = source.getContext("2d", { willReadFrequently: true });
  const sourceData = sourceContext.getImageData(0, 0, source.width, source.height);
  const outputContext = output.getContext("2d", { alpha: false });
  const outputData = outputContext.createImageData(outputWidth, outputHeight);

  const destination = [
    { x: 0, y: 0 },
    { x: outputWidth - 1, y: 0 },
    { x: outputWidth - 1, y: outputHeight - 1 },
    { x: 0, y: outputHeight - 1 },
  ];
  const transform = solveHomography(destination, points);

  for (let y = 0; y < outputHeight; y += 1) {
    for (let x = 0; x < outputWidth; x += 1) {
      const denominator = transform[6] * x + transform[7] * y + 1;
      const sourceX = (transform[0] * x + transform[1] * y + transform[2]) / denominator;
      const sourceY = (transform[3] * x + transform[4] * y + transform[5]) / denominator;
      sampleBilinear(sourceData, outputData, x, y, sourceX, sourceY);
    }
  }

  outputContext.putImageData(outputData, 0, 0);
  applyIdCardRoundedCorners(output);
  return output;
}

function applyIdCardRoundedCorners(canvas) {
  const radiusPx = Math.round(canvas.width * (3.18 / ID_CARD.widthMm));
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext("2d").drawImage(canvas, 0, 0);

  const context = canvas.getContext("2d", { alpha: false });
  context.save();
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  roundedRectPath(context, 0, 0, canvas.width, canvas.height, radiusPx);
  context.clip();
  context.drawImage(copy, 0, 0);
  context.restore();
}

function roundedRectPath(context, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.lineTo(x + width - safeRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  context.lineTo(x + width, y + height - safeRadius);
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  context.lineTo(x + safeRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}

function solveHomography(from, to) {
  const matrix = [];
  const values = [];
  for (let index = 0; index < 4; index += 1) {
    const x = from[index].x;
    const y = from[index].y;
    const u = to[index].x;
    const v = to[index].y;
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }
  return gaussianSolve(matrix, values);
}

function gaussianSolve(matrix, values) {
  const size = values.length;
  const augmented = matrix.map((row, index) => [...row, values[index]]);

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) {
        pivot = row;
      }
    }
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const divisor = augmented[column][column];
    if (Math.abs(divisor) < 1e-10) throw new Error("Invalid perspective");
    for (let cell = column; cell <= size; cell += 1) {
      augmented[column][cell] /= divisor;
    }
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let cell = column; cell <= size; cell += 1) {
        augmented[row][cell] -= factor * augmented[column][cell];
      }
    }
  }
  return augmented.map((row) => row[size]);
}

function sampleBilinear(source, output, outputX, outputY, sourceX, sourceY) {
  const x = clamp(sourceX, 0, source.width - 1);
  const y = clamp(sourceY, 0, source.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, source.width - 1);
  const y1 = Math.min(y0 + 1, source.height - 1);
  const fx = x - x0;
  const fy = y - y0;
  const destinationIndex = (outputY * output.width + outputX) * 4;

  for (let channel = 0; channel < 3; channel += 1) {
    const topLeft = source.data[(y0 * source.width + x0) * 4 + channel];
    const topRight = source.data[(y0 * source.width + x1) * 4 + channel];
    const bottomLeft = source.data[(y1 * source.width + x0) * 4 + channel];
    const bottomRight = source.data[(y1 * source.width + x1) * 4 + channel];
    const top = topLeft + (topRight - topLeft) * fx;
    const bottom = bottomLeft + (bottomRight - bottomLeft) * fx;
    output.data[destinationIndex + channel] = top + (bottom - top) * fy;
  }
  output.data[destinationIndex + 3] = 255;
}

function updateSideCard(side) {
  const sideState = state[side];
  const card = document.querySelector(`.upload-card[data-side="${side}"]`);
  const canvas = document.querySelector(`#${side}Thumb`);
  const context = canvas.getContext("2d", { alpha: false });
  canvas.width = sideState.processed.width;
  canvas.height = sideState.processed.height;
  context.drawImage(sideState.processed, 0, 0);
  card.classList.add("has-image");
  card.querySelector(".edit-side").hidden = false;
  card.querySelector("label").textContent = "重新选择";
}

function updateCaptureState() {
  const readyCount = ["front", "back"].filter((side) => state[side].processed).length;
  elements.generateButton.disabled = readyCount !== 2;
  if (readyCount === 0) {
    elements.captureStatus.textContent = "请先添加身份证正反面";
  } else if (readyCount === 1) {
    elements.captureStatus.textContent = "还差一面即可生成";
  } else {
    elements.captureStatus.textContent = "正反面已准备完成";
  }
  setSteps(readyCount === 0 ? 1 : 2);
}

function showPreview() {
  if (!state.front.processed || !state.back.processed) return;
  renderPaperPreview();
  elements.captureView.hidden = true;
  elements.previewView.hidden = false;
  elements.resetButton.hidden = false;
  setSteps(3);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showCapture() {
  elements.previewView.hidden = true;
  elements.captureView.hidden = false;
  elements.resetButton.hidden = true;
  updateCaptureState();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setSteps(activeStep) {
  document.querySelectorAll(".step").forEach((step) => {
    const stepNumber = Number(step.dataset.step);
    step.classList.toggle("is-active", stepNumber === activeStep);
    step.classList.toggle("is-done", stepNumber < activeStep);
  });
}

function renderPaperPreview() {
  const canvas = elements.paperPreview;
  const scale = 4;
  const width = 210 * scale;
  const height = 297 * scale;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);

  const cardWidth = ID_CARD.widthMm * scale;
  const cardHeight = ID_CARD.heightMm * scale;
  const x = (width - cardWidth) / 2;
  const firstY = 54 * scale;
  const gap = 20 * scale;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(state.front.processed, x, firstY, cardWidth, cardHeight);
  context.drawImage(state.back.processed, x, firstY + cardHeight + gap, cardWidth, cardHeight);
}

function buildPdf() {
  const JsPdfConstructor = window.jspdf?.jsPDF || window.jsPDF;
  if (!JsPdfConstructor) {
    throw new Error("PDF library unavailable");
  }
  const pdf = new JsPdfConstructor({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  const x = (210 - ID_CARD.widthMm) / 2;
  const firstY = 54;
  const gap = 20;
  pdf.addImage(
    state.front.processed.toDataURL("image/jpeg", 0.94),
    "JPEG",
    x,
    firstY,
    ID_CARD.widthMm,
    ID_CARD.heightMm,
    undefined,
    "FAST",
  );
  pdf.addImage(
    state.back.processed.toDataURL("image/jpeg", 0.94),
    "JPEG",
    x,
    firstY + ID_CARD.heightMm + gap,
    ID_CARD.widthMm,
    ID_CARD.heightMm,
    undefined,
    "FAST",
  );
  pdf.setProperties({
    title: "身份证复印件",
    subject: "A4 标准尺寸身份证正反面",
    creator: "证件扫描助手",
  });
  return pdf;
}

function buildPdfBlob() {
  return buildPdf().output("blob");
}

function downloadPdf() {
  try {
    buildPdf().save(`身份证复印件-${formatDate()}.pdf`);
    showToast("PDF 已保存");
  } catch (error) {
    console.error(error);
    showToast("PDF 生成失败，请刷新页面重试");
  }
}

async function sharePdf() {
  try {
    const fileName = `身份证复印件-${formatDate()}.pdf`;
    const blob = buildPdfBlob();
    const file = new File([blob], fileName, { type: "application/pdf" });

    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      await navigator.share({
        title: "身份证复印件",
        text: "身份证正反面 A4 打印 PDF",
        files: [file],
      });
      showToast("PDF 已打开分享");
      return;
    }

    downloadBlob(blob, fileName);
    showToast("当前浏览器不支持直接分享，已改为保存 PDF");
  } catch (error) {
    if (error?.name === "AbortError") return;
    console.error(error);
    showToast("分享失败，请尝试保存 PDF 后手动发送");
  }
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printPdf() {
  try {
    if (state.pdfUrl) URL.revokeObjectURL(state.pdfUrl);
    state.pdfUrl = URL.createObjectURL(buildPdfBlob());
    const printWindow = window.open(state.pdfUrl, "_blank");
    if (!printWindow) {
      showToast("浏览器阻止了打印窗口，请允许弹窗后重试");
    }
  } catch (error) {
    console.error(error);
    showToast("打印文件生成失败");
  }
}

function resetAll() {
  if (!window.confirm("确定清除当前照片并重新开始吗？")) return;
  for (const side of ["front", "back"]) {
    state[side] = createSideState();
    const card = document.querySelector(`.upload-card[data-side="${side}"]`);
    card.classList.remove("has-image");
    card.querySelector(".edit-side").hidden = true;
    card.querySelector("label").textContent =
      side === "front" ? "选择人像面" : "选择国徽面";
    document.querySelector(`#${side}Input`).value = "";
  }
  showCapture();
  updateCaptureState();
}

function showToast(message) {
  clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  state.toastTimer = setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2200);
}

function formatDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

bindEvents();
updateCaptureState();
