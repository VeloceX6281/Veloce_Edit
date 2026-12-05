/**
 * Utilities for content detection, bounding box calculations, and cropping
 */

/**
 * Calculates the bounding box of non-transparent pixel content on a canvas
 */
export function getLayerContentBounds(canvas) {
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const w = canvas.width;
  const h = canvas.height;
  let imgData;

  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch (err) {
    console.error('Error getting image data for bounds:', err);
    return { x: 40, y: 40, width: w - 80, height: h - 80, empty: true };
  }

  const data = imgData.data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let hasPixels = false;

  // Stride loop for efficient scan
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const alpha = data[(y * w + x) * 4 + 3];
      if (alpha > 10) {
        hasPixels = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!hasPixels) {
    return {
      x: Math.round(w * 0.1),
      y: Math.round(h * 0.1),
      width: Math.round(w * 0.8),
      height: Math.round(h * 0.8),
      empty: true
    };
  }

  const padding = 4;
  return {
    x: Math.max(0, minX - padding),
    y: Math.max(0, minY - padding),
    width: Math.min(w - Math.max(0, minX - padding), maxX - minX + padding * 2 + 1),
    height: Math.min(h - Math.max(0, minY - padding), maxY - minY + padding * 2 + 1),
    empty: false
  };
}

/**
 * Crops a canvas down to specified rectangle bounds
 */
export function cropCanvas(sourceCanvas, cropBox) {
  if (!sourceCanvas || !cropBox) return null;

  const cropped = document.createElement('canvas');
  cropped.width = Math.max(1, Math.round(cropBox.width));
  cropped.height = Math.max(1, Math.round(cropBox.height));

  const ctx = cropped.getContext('2d');
  ctx.drawImage(
    sourceCanvas,
    Math.round(cropBox.x),
    Math.round(cropBox.y),
    cropped.width,
    cropped.height,
    0,
    0,
    cropped.width,
    cropped.height
  );

  return cropped;
}

/**
 * Collects X and Y alignment target coordinates from artboard, guides, and sibling layer bounds
 */
function collectSnapTargets(targetBoundsList = [], guides = [], canvasWidth = 800, canvasHeight = 500) {
  const xTargets = [0, canvasWidth / 2, canvasWidth];
  const yTargets = [0, canvasHeight / 2, canvasHeight];

  if (Array.isArray(guides)) {
    guides.forEach((g) => {
      const axis = g.orientation || g.type;
      const pos = g.pos ?? g.position;
      if (typeof pos !== 'number') return;
      if (axis === 'vertical') xTargets.push(pos);
      else if (axis === 'horizontal') yTargets.push(pos);
    });
  }

  if (Array.isArray(targetBoundsList)) {
    targetBoundsList.forEach((tb) => {
      if (!tb) return;
      xTargets.push(tb.x, tb.x + tb.width / 2, tb.x + tb.width);
      yTargets.push(tb.y, tb.y + tb.height / 2, tb.y + tb.height);
    });
  }

  return { xTargets, yTargets };
}

function findClosestTarget(anchors, targets, threshold) {
  let bestDelta = 0;
  let minAbs = threshold + 0.0001;
  let matchedTarget = null;

  for (const anchor of anchors) {
    for (const target of targets) {
      const delta = target - anchor;
      const absDelta = Math.abs(delta);
      if (absDelta < minAbs) {
        minAbs = absDelta;
        bestDelta = delta;
        matchedTarget = target;
      }
    }
  }

  return { bestDelta, matchedTarget };
}

/**
 * Computes magnetic edge/center snapping for a moving or resizing box against
 * artboard edges/center, active user guides, and other visible layers' bounds.
 */
export function computeSnapAlignment(
  bounds,
  targetBoundsList = [],
  guides = [],
  canvasWidth = 800,
  canvasHeight = 500,
  threshold = 6,
  dragType = 'move'
) {
  const { xTargets, yTargets } = collectSnapTargets(targetBoundsList, guides, canvasWidth, canvasHeight);

  let xAnchors;
  let yAnchors;

  if (dragType === 'move') {
    xAnchors = [bounds.x, bounds.x + bounds.width / 2, bounds.x + bounds.width];
    yAnchors = [bounds.y, bounds.y + bounds.height / 2, bounds.y + bounds.height];
  } else {
    xAnchors = [];
    yAnchors = [];
    if (dragType.includes('w')) xAnchors.push(bounds.x);
    if (dragType.includes('e')) xAnchors.push(bounds.x + bounds.width);
    if (dragType.includes('n')) yAnchors.push(bounds.y);
    if (dragType.includes('s')) yAnchors.push(bounds.y + bounds.height);
  }

  const xMatch = xAnchors.length > 0 ? findClosestTarget(xAnchors, xTargets, threshold) : { bestDelta: 0, matchedTarget: null };
  const yMatch = yAnchors.length > 0 ? findClosestTarget(yAnchors, yTargets, threshold) : { bestDelta: 0, matchedTarget: null };

  const snappedX = Math.round(bounds.x + xMatch.bestDelta);
  const snappedY = Math.round(bounds.y + yMatch.bestDelta);

  const activeSmartGuides = [];
  if (xMatch.matchedTarget !== null) {
    activeSmartGuides.push({ orientation: 'vertical', pos: Math.round(xMatch.matchedTarget) });
  }
  if (yMatch.matchedTarget !== null) {
    activeSmartGuides.push({ orientation: 'horizontal', pos: Math.round(yMatch.matchedTarget) });
  }

  return {
    snappedX,
    snappedY,
    dx: xMatch.matchedTarget !== null ? xMatch.bestDelta : 0,
    dy: yMatch.matchedTarget !== null ? yMatch.bestDelta : 0,
    activeSmartGuides
  };
}
