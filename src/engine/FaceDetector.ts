export interface FaceRegion {
  /** Normalized center X in [0, 1] */
  cx: number;
  /** Normalized center Y in [0, 1] */
  cy: number;
  /** Normalized face box width in (0, 1] */
  width: number;
  /** Normalized face box height in (0, 1] */
  height: number;
  /** Detection confidence in [0, 1] */
  confidence: number;
  /** Which detector produced this region */
  source: 'mediapipe' | 'native' | 'heuristic' | 'fallback';
}

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

interface NativeDetectedFace {
  boundingBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

interface NativeFaceDetectorCtor {
  new (options?: { fastMode?: boolean; maxDetectedFaces?: number }): {
    detect(image: ImageBitmapSource): Promise<NativeDetectedFace[]>;
  };
}

interface MediaPipeDetection {
  boundingBox?: {
    originX: number;
    originY: number;
    width: number;
    height: number;
  };
  categories?: Array<{ score?: number }>;
}

interface MediaPipeFaceDetectorInstance {
  detect(image: HTMLImageElement): { detections: MediaPipeDetection[] };
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MEDIAPIPE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

let mediaPipeDetectorPromise: Promise<MediaPipeFaceDetectorInstance | null> | null = null;
let mediaPipeUnavailable = false;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function boxIoU(
  a: { x: number; y: number; bw: number; bh: number },
  b: { x: number; y: number; bw: number; bh: number },
): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.bw, b.x + b.bw);
  const y1 = Math.min(a.y + a.bh, b.y + b.bh);
  const interW = Math.max(0, x1 - x0);
  const interH = Math.max(0, y1 - y0);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;
  const unionArea = a.bw * a.bh + b.bw * b.bh - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

/**
 * Classifies whether an RGB pixel falls inside a broad human skin-tone range
 * using YCbCr color space (handles light, medium, warm, and deeper tones).
 */
function isSkinLike(r: number, g: number, b: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 32 || y > 248) return 0;

  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

  const inCb = cb >= 72 && cb <= 132;
  const inCr = cr >= 128 && cr <= 182;
  if (!inCb || !inCr) return 0;

  if (g > r + 10 || b > r + 6) return 0;

  const dCb = (cb - 106) / 28;
  const dCr = (cr - 148) / 24;
  const dist = Math.hypot(dCb, dCr);
  return clamp(1 - dist * 0.42, 0.15, 1);
}

/**
 * Pure-pixel multi-face heuristic detector using integral images + NMS.
 * Works fully offline without external ML models.
 */
export function detectFacesFromPixels(
  src: PixelBuffer,
  maxFaces = 5,
): FaceRegion[] {
  const maxDim = 96;
  const scale = Math.min(1, maxDim / Math.max(src.width, src.height));
  const w = Math.max(12, Math.round(src.width * scale));
  const h = Math.max(12, Math.round(src.height * scale));
  const size = w * h;

  const skin = new Float32Array(size);
  const alpha = new Float32Array(size);
  const lum = new Float32Array(size);
  const dark = new Float32Array(size);
  const edge = new Float32Array(size);

  let opaqueCount = 0;
  let skinTotal = 0;
  let opaqueSumX = 0;
  let opaqueMinY = h;
  let opaqueMaxY = 0;

  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y / h) * src.height));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x / w) * src.width));
      const pIdx = (sy * src.width + sx) * 4;
      const r = src.data[pIdx];
      const g = src.data[pIdx + 1];
      const b = src.data[pIdx + 2];
      const a = src.data[pIdx + 3] / 255;

      const idx = y * w + x;
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      alpha[idx] = a;
      lum[idx] = l;
      dark[idx] = a >= 0.45 && l < 0.28 ? 1 : 0;

      if (a >= 0.45) {
        opaqueCount++;
        opaqueSumX += x;
        if (y < opaqueMinY) opaqueMinY = y;
        if (y > opaqueMaxY) opaqueMaxY = y;

        const s = isSkinLike(r, g, b);
        skin[idx] = s;
        skinTotal += s;
      }
    }
  }

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const idx = y * w + x;
      if (alpha[idx] < 0.45) continue;
      const dx = Math.abs(lum[idx] - lum[idx + 1]);
      const dy = Math.abs(lum[idx] - lum[idx + w]);
      edge[idx] = Math.min(1, (dx + dy) * 3.0);
    }
  }

  const stride = w + 1;
  const buildIntegral = (arr: Float32Array): Float32Array => {
    const sat = new Float32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      for (let x = 0; x < w; x++) {
        rowSum += arr[y * w + x];
        sat[(y + 1) * stride + (x + 1)] = sat[y * stride + (x + 1)] + rowSum;
      }
    }
    return sat;
  };

  const sumRect = (sat: Float32Array, x0: number, y0: number, x1: number, y1: number): number => {
    const cx0 = clamp(Math.floor(x0), 0, w);
    const cy0 = clamp(Math.floor(y0), 0, h);
    const cx1 = clamp(Math.ceil(x1), cx0, w);
    const cy1 = clamp(Math.ceil(y1), cy0, h);
    return (
      sat[cy1 * stride + cx1] -
      sat[cy0 * stride + cx1] -
      sat[cy1 * stride + cx0] +
      sat[cy0 * stride + cx0]
    );
  };

  const rectMean = (sat: Float32Array, x0: number, y0: number, x1: number, y1: number): number => {
    const cx0 = clamp(Math.floor(x0), 0, w);
    const cy0 = clamp(Math.floor(y0), 0, h);
    const cx1 = clamp(Math.ceil(x1), cx0, w);
    const cy1 = clamp(Math.ceil(y1), cy0, h);
    const area = (cx1 - cx0) * (cy1 - cy0);
    if (area <= 0) return 0;
    return sumRect(sat, cx0, cy0, cx1, cy1) / area;
  };

  const hasTransparency = opaqueCount < size * 0.88;
  const skinSat = buildIntegral(skin);
  const alphaSat = buildIntegral(alpha);
  const darkSat = buildIntegral(dark);
  const edgeSat = buildIntegral(edge);

  if (skinTotal > size * 0.004) {
    const minDim = Math.min(w, h);
    const boxSizes = [0.09, 0.12, 0.16, 0.21, 0.27, 0.34, 0.42].map((f) => f * minDim);

    const candidates: Array<{ x: number; y: number; bw: number; bh: number; score: number }> = [];

    for (const bw of boxSizes) {
      const bh = bw * 1.24;
      if (bw < 5 || bh < 6 || bh > h * 0.85) continue;

      const step = Math.max(1, Math.floor(bw * 0.22));
      for (let y = 0; y <= h - bh; y += step) {
        const cyNorm = (y + bh * 0.5) / h;
        if (cyNorm > 0.9) continue;

        for (let x = 0; x <= w - bw; x += step) {
          const alphaMean = rectMean(alphaSat, x, y, x + bw, y + bh);
          if (alphaMean < 0.72) continue;

          const skinMean = rectMean(skinSat, x, y, x + bw, y + bh);
          if (skinMean < 0.14) continue;

          const eyeBandY0 = y + bh * 0.22;
          const eyeBandY1 = y + bh * 0.55;
          const eyeEdge = rectMean(edgeSat, x + bw * 0.12, eyeBandY0, x + bw * 0.88, eyeBandY1);
          const eyeDark = rectMean(darkSat, x + bw * 0.12, eyeBandY0, x + bw * 0.88, eyeBandY1);

          const lowerSkin = rectMean(skinSat, x + bw * 0.15, y + bh * 0.52, x + bw * 0.85, y + bh * 0.94);

          const hairY0 = Math.max(0, y - bh * 0.36);
          const hairDark = y > bh * 0.1
            ? rectMean(darkSat, x + bw * 0.08, hairY0, x + bw * 0.92, y + bh * 0.08)
            : 0;

          const padW = bw * 0.45;
          const leftSkin = rectMean(skinSat, x - padW, y, x, y + bh);
          const rightSkin = rectMean(skinSat, x + bw, y, x + bw + padW, y + bh);
          const sideContrast = clamp(skinMean - (leftSkin + rightSkin) * 0.45, -0.35, 0.75);

          const featureScore = Math.min(1, eyeEdge * 2.2 + eyeDark * 0.9);
          if (featureScore < 0.18) continue;

          const leftEdge = rectMean(edgeSat, x, y + bh * 0.18, x + bw * 0.5, y + bh * 0.82);
          const rightEdge = rectMean(edgeSat, x + bw * 0.5, y + bh * 0.18, x + bw, y + bh * 0.82);
          const symmetry = 1 - Math.min(1, Math.abs(leftEdge - rightEdge) * 2.4);

          const cxNorm = (x + bw * 0.5) / w;
          const verticalPrior = 1 - clamp(Math.abs(cyNorm - 0.36) / 0.58, 0, 1) * 0.25;
          const edgePenalty = cxNorm < 0.08 || cxNorm > 0.92 ? 0.78 : 1;

          const sizeRatio = bw / minDim;
          const scalePrior = sizeRatio > 0.32 ? 0.82 : 1.0;

          const topOfSubjectBonus = hasTransparency
            ? 1 + (1 - clamp((y - opaqueMinY) / Math.max(1, opaqueMaxY - opaqueMinY), 0, 1)) * 0.35
            : 1;

          const score =
            (skinMean * 1.45 +
              lowerSkin * 0.65 +
              featureScore * 1.05 +
              hairDark * 0.75 +
              sideContrast * 0.9 +
              symmetry * 0.35) *
            verticalPrior *
            edgePenalty *
            scalePrior *
            topOfSubjectBonus;

          if (score > 0.95) {
            candidates.push({ x, y, bw, bh, score });
          }
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const bestScore = candidates[0].score;
      const minKeepScore = Math.max(1.4, bestScore * 0.72);

      const selected: Array<{ x: number; y: number; bw: number; bh: number; score: number }> = [];
      for (const cand of candidates) {
        if (selected.length > 0 && cand.score < minKeepScore) break;
        const candCx = cand.x + cand.bw * 0.5;
        const candCy = cand.y + cand.bh * 0.5;
        const overlaps = selected.some((kept) => {
          if (boxIoU(cand, kept) > 0.12) return true;
          const keptCx = kept.x + kept.bw * 0.5;
          const keptCy = kept.y + kept.bh * 0.5;
          const minDist = Math.max(cand.bh, kept.bh) * 1.15;
          return Math.hypot(candCx - keptCx, candCy - keptCy) < minDist;
        });
        if (overlaps) continue;
        selected.push(cand);
        if (selected.length >= maxFaces) break;
      }

      if (selected.length > 0) {
        const regions = selected.map((box) => ({
          cx: clamp((box.x + box.bw * 0.5) / w, 0.08, 0.92),
          cy: clamp((box.y + box.bh * 0.46) / h, 0.08, 0.92),
          width: clamp(box.bw / w, 0.08, 0.75),
          height: clamp(box.bh / h, 0.1, 0.75),
          confidence: clamp((box.score - 0.7) / 2.2, 0.25, 0.86),
          source: 'heuristic' as const,
        }));
        regions.sort((a, b) => a.cx - b.cx);
        return regions;
      }
    }
  }

  if (hasTransparency && opaqueCount > 0) {
    const cx = opaqueSumX / opaqueCount / w;
    const subjectHeight = Math.max(1, opaqueMaxY - opaqueMinY);
    const cy = (opaqueMinY + subjectHeight * 0.24) / h;
    return [
      {
        cx: clamp(cx, 0.12, 0.88),
        cy: clamp(cy, 0.12, 0.85),
        width: 0.24,
        height: 0.28,
        confidence: 0.3,
        source: 'fallback',
      },
    ];
  }

  return [
    {
      cx: 0.5,
      cy: 0.34,
      width: 0.26,
      height: 0.3,
      confidence: 0.15,
      source: 'fallback',
    },
  ];
}

export function detectFaceFromPixels(src: PixelBuffer): FaceRegion {
  return detectFacesFromPixels(src, 1)[0];
}

async function getMediaPipeDetector(): Promise<MediaPipeFaceDetectorInstance | null> {
  if (mediaPipeUnavailable) return null;
  if (!mediaPipeDetectorPromise) {
    mediaPipeDetectorPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        const detector = await vision.FaceDetector.createFromOptions(filesetResolver, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_MODEL_URL,
          },
          runningMode: 'IMAGE',
          minDetectionConfidence: 0.5,
        });
        return detector as unknown as MediaPipeFaceDetectorInstance;
      } catch {
        mediaPipeUnavailable = true;
        return null;
      }
    })();
  }
  return mediaPipeDetectorPromise;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => resolve(fallback), ms);
    promise
      .then((value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        globalThis.clearTimeout(timer);
        resolve(fallback);
      });
  });
}

/**
 * Multi-tier automatic face detection (supports group photos):
 * 1. MediaPipe BlazeFace ML model (loaded lazily from CDN when online)
 * 2. Browser built-in FaceDetector API (when supported)
 * 3. Offline multi-face pixel heuristic with NMS
 */
export async function detectFaces(
  imageElement: HTMLImageElement,
  pixels: PixelBuffer,
  maxFaces = 5,
): Promise<FaceRegion[]> {
  if (pixels.width <= 0 || pixels.height <= 0) {
    return detectFacesFromPixels(pixels, maxFaces);
  }

  // Tier 1: MediaPipe BlazeFace (graceful 4s timeout so offline never blocks)
  const mpDetector = await withTimeout(getMediaPipeDetector(), 4000, null);
  if (mpDetector) {
    try {
      const result = mpDetector.detect(imageElement);
      const valid = (result.detections ?? [])
        .filter((d) => d.boundingBox && d.boundingBox.width > 8 && d.boundingBox.height > 8)
        .map((d) => {
          const box = d.boundingBox!;
          const score = d.categories?.[0]?.score ?? 0.85;
          const area = box.width * box.height;
          return {
            box,
            score,
            rank: area * (0.65 + score * 0.35),
          };
        })
        .sort((a, b) => b.rank - a.rank)
        .slice(0, maxFaces);

      if (valid.length > 0) {
        const regions: FaceRegion[] = valid.map(({ box, score }) => ({
          cx: clamp((box.originX + box.width * 0.5) / pixels.width, 0.06, 0.94),
          cy: clamp((box.originY + box.height * 0.5) / pixels.height, 0.06, 0.94),
          width: clamp(box.width / pixels.width, 0.06, 0.8),
          height: clamp(box.height / pixels.height, 0.08, 0.8),
          confidence: clamp(score, 0.5, 0.99),
          source: 'mediapipe',
        }));
        regions.sort((a, b) => a.cx - b.cx);
        return regions;
      }
    } catch {
      // Fall through to native / heuristic detector
    }
  }

  // Tier 2: Browser native FaceDetector API
  const ctor = (globalThis as { FaceDetector?: NativeFaceDetectorCtor }).FaceDetector;
  if (typeof ctor === 'function') {
    try {
      const detector = new ctor({ fastMode: true, maxDetectedFaces: maxFaces });
      const faces = await detector.detect(imageElement);
      const valid = faces
        .filter((f) => f.boundingBox.width > 8 && f.boundingBox.height > 8)
        .map((f) => ({
          box: f.boundingBox,
          area: f.boundingBox.width * f.boundingBox.height,
        }))
        .sort((a, b) => b.area - a.area)
        .slice(0, maxFaces);

      if (valid.length > 0) {
        const regions: FaceRegion[] = valid.map(({ box }) => ({
          cx: clamp((box.x + box.width * 0.5) / pixels.width, 0.06, 0.94),
          cy: clamp((box.y + box.height * 0.5) / pixels.height, 0.06, 0.94),
          width: clamp(box.width / pixels.width, 0.06, 0.8),
          height: clamp(box.height / pixels.height, 0.08, 0.8),
          confidence: 0.95,
          source: 'native',
        }));
        regions.sort((a, b) => a.cx - b.cx);
        return regions;
      }
    } catch {
      // Fall through to heuristic
    }
  }

  // Tier 3: Offline pixel heuristic with NMS
  return detectFacesFromPixels(pixels, maxFaces);
}

export async function detectFace(
  imageElement: HTMLImageElement,
  pixels: PixelBuffer,
): Promise<FaceRegion> {
  const faces = await detectFaces(imageElement, pixels, 1);
  return faces[0];
}

/**
 * Computes a comfortable portrait-stage camera zoom factor that frames a
 * detected face cleanly (covering ~42% of the frame height, clamped nicely).
 */
export function computeFaceZoom(face: FaceRegion): number {
  const dominant = Math.max(face.width * 0.95, face.height);
  const rawZoom = 0.44 / Math.max(0.08, dominant);
  return clamp(rawZoom, 2.3, 5.2);
}
