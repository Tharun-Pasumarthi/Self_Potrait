import portraitUrl from '../assets/portrait-cutout.png';
import { Person, createSeededRng } from '../data/names';
import { FaceRegion, detectFaces } from './FaceDetector';
import {
  NameOccurrence,
  PortraitGlyphs,
  findNameOccurrences,
} from './PortraitSearch';

export type { FaceRegion, NameOccurrence, PortraitGlyphs };
export { findNameOccurrences };

export interface PortraitSlot {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  luminance: number;
  normY: number;
  isRim: boolean;
}

export interface PortraitRenderData {
  canvas: HTMLCanvasElement;
  renderDpr: number;
  slots: PortraitSlot[];
  glyphs: PortraitGlyphs;
  face: FaceRegion;
  faces: FaceRegion[];
  bounds: { x: number; y: number; width: number; height: number };
}

interface PixelSource {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Computes portrait stage bounds centered above the bottom HUD/timeline bar.
 */
export function getPortraitBounds(
  viewportW: number,
  viewportH: number,
  aspectRatio = 340 / 349,
): { x: number; y: number; width: number; height: number } {
  const isCompact = viewportW < 640;
  const maxH = viewportH * (isCompact ? 0.56 : 0.68);
  const maxW = viewportW * (isCompact ? 0.9 : 0.66);

  let height = maxH;
  let width = height * aspectRatio;
  if (width > maxW) {
    width = maxW;
    height = width / aspectRatio;
  }

  const x = (viewportW - width) * 0.5;
  const y = Math.max(isCompact ? 26 : 32, viewportH * 0.055);

  return { x, y, width, height };
}

/**
 * Dual-LOD typographic portrait builder:
 * 1) High-density cached canvas (>= 2.5x DPR) for photographic clarity at 1.0x–2.2x zoom.
 * 2) Indexed vector glyph arrays for razor-sharp, zero-pixelation rendering
 *    up to 40x macro zoom + instant cursor name lookup.
 */
export class PortraitBuilder {
  private pixelSource: PixelSource | null = null;
  private detectedFaces: FaceRegion[] = [
    {
      cx: 0.5,
      cy: 0.34,
      width: 0.24,
      height: 0.28,
      confidence: 0.15,
      source: 'fallback',
    },
  ];
  private loadingPromise: Promise<void> | null = null;
  private loadedSource = '';
  private loadingSource = '';
  private loadVersion = 0;
  private cached: PortraitRenderData | null = null;
  private cachedKey = '';

  public load(source = portraitUrl): Promise<void> {
    if (this.pixelSource && this.loadedSource === source) return Promise.resolve();
    if (this.loadingPromise && this.loadingSource === source) return this.loadingPromise;

    const version = ++this.loadVersion;
    this.pixelSource = null;
    this.invalidateCache();
    this.loadingSource = source;
    this.loadingPromise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        void (async () => {
          const off = document.createElement('canvas');
          off.width = img.naturalWidth || 340;
          off.height = img.naturalHeight || 349;
          const ctx = off.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            const imageData = ctx.getImageData(0, 0, off.width, off.height);
            const pixelBuffer = { width: off.width, height: off.height, data: imageData.data };
            const faces = await detectFaces(img, pixelBuffer, 5);
            if (version === this.loadVersion) {
              this.pixelSource = pixelBuffer;
              this.detectedFaces = faces;
              this.loadedSource = source;
            }
          }
          if (version === this.loadVersion) this.finishLoading();
          resolve();
        })();
      };
      img.onerror = () => {
        if (version === this.loadVersion) this.finishLoading();
        resolve();
      };
      img.src = source;
    });

    return this.loadingPromise;
  }

  public getFace(): FaceRegion {
    return this.detectedFaces[0];
  }

  public getFaces(): FaceRegion[] {
    return this.detectedFaces;
  }

  private finishLoading(): void {
    this.loadingPromise = null;
    this.loadingSource = '';
  }

  public isReady(): boolean {
    return this.pixelSource !== null;
  }

  public invalidateCache(): void {
    this.cached = null;
    this.cachedKey = '';
  }

  public getOrBuild(
    viewportW: number,
    viewportH: number,
    dpr: number,
    people: readonly Person[],
    slotCount: number,
  ): PortraitRenderData | null {
    if (!this.pixelSource || people.length === 0 || viewportW <= 0 || viewportH <= 0) {
      return null;
    }

    const renderDpr = Math.max(dpr, 2.5);
    const key = `${viewportW}x${viewportH}@${renderDpr}:${people.length}:${slotCount}`;
    if (this.cached && this.cachedKey === key) {
      return this.cached;
    }

    const src = this.pixelSource;
    const bounds = getPortraitBounds(viewportW, viewportH, src.width / src.height);
    const { canvas, glyphs } = this.buildPortraitData(
      src,
      bounds,
      renderDpr,
      people,
      viewportW < 640,
      this.loadedSource === portraitUrl,
      this.detectedFaces,
    );
    const slots = this.sampleSilhouetteSlots(src, bounds, slotCount);

    this.cached = {
      canvas,
      renderDpr,
      slots,
      glyphs,
      face: this.detectedFaces[0],
      faces: this.detectedFaces,
      bounds,
    };
    this.cachedKey = key;
    return this.cached;
  }

  private samplePixel(
    src: PixelSource,
    nx: number,
    ny: number,
  ): { r: number; g: number; b: number; a: number; lum: number; edge: number } {
    const px = Math.max(0, Math.min(src.width - 1, Math.round(nx * (src.width - 1))));
    const py = Math.max(0, Math.min(src.height - 1, Math.round(ny * (src.height - 1))));
    const idx = (py * src.width + px) * 4;
    const r = src.data[idx];
    const g = src.data[idx + 1];
    const b = src.data[idx + 2];
    const a = src.data[idx + 3] / 255;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    const pxR = Math.min(src.width - 1, px + 1);
    const pyD = Math.min(src.height - 1, py + 1);
    const idxR = (py * src.width + pxR) * 4;
    const idxD = (pyD * src.width + px) * 4;
    const lumR = (0.299 * src.data[idxR] + 0.587 * src.data[idxR + 1] + 0.114 * src.data[idxR + 2]) / 255;
    const lumD = (0.299 * src.data[idxD] + 0.587 * src.data[idxD + 1] + 0.114 * src.data[idxD + 2]) / 255;
    const edge = Math.min(1, Math.hypot(lum - lumR, lum - lumD) * 4.5);

    return { r, g, b, a, lum, edge };
  }

  private estimateRegionLuminance(src: PixelSource, face: FaceRegion): number {
    let sum = 0;
    let count = 0;
    const steps = 6;
    for (let iy = 0; iy < steps; iy++) {
      const ny = face.cy + ((iy + 0.5) / steps - 0.5) * face.height * 0.72;
      for (let ix = 0; ix < steps; ix++) {
        const nx = face.cx + ((ix + 0.5) / steps - 0.5) * face.width * 0.72;
        if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;
        const s = this.samplePixel(src, nx, ny);
        if (s.a >= 0.4) {
          sum += s.lum;
          count++;
        }
      }
    }
    return count > 0 ? sum / count : 0.4;
  }

  private buildPortraitData(
    src: PixelSource,
    bounds: { x: number; y: number; width: number; height: number },
    renderDpr: number,
    people: readonly Person[],
    isCompact: boolean,
    isDefaultPortrait: boolean,
    faces: readonly FaceRegion[],
  ): { canvas: HTMLCanvasElement; glyphs: PortraitGlyphs } {
    const pixelW = Math.max(1, Math.round(bounds.width * renderDpr));
    const pixelH = Math.max(1, Math.round(bounds.height * renderDpr));

    const textOff = document.createElement('canvas');
    textOff.width = pixelW;
    textOff.height = pixelH;
    const tCtx = textOff.getContext('2d');

    const rowHeight = isCompact ? 2.7 : 3.2;
    const fontSize = isCompact ? 3.25 : 3.85;
    const extraTracking = isCompact ? 0.12 : 0.16;
    const totalRows = Math.floor(bounds.height / rowHeight);

    const rng = createSeededRng(424242);
    const order = people.map((_, idx) => idx);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }

    // Build continuous character & personIndex stream
    const streamChars: string[] = [];
    const streamPersonIdx: number[] = [];
    const approxChars = totalRows * Math.ceil(bounds.width / (fontSize * 0.48)) + 500;
    let nameCursor = 0;
    while (streamChars.length < approxChars) {
      const pIdx = order[nameCursor % order.length];
      const text = `${people[pIdx].name} `;
      for (let k = 0; k < text.length; k++) {
        streamChars.push(text[k]);
        streamPersonIdx.push(pIdx);
      }
      nameCursor++;
    }

    const fontMid = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const fontHeavy = `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;

    const widthCache = new Map<string, number>();
    if (tCtx) {
      tCtx.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
      tCtx.textAlign = 'left';
      tCtx.textBaseline = 'middle';
      tCtx.font = fontHeavy;
    }

    const getCharWidth = (ch: string): number => {
      let w = widthCache.get(ch);
      if (w === undefined) {
        w = tCtx ? Math.max(1.5, tCtx.measureText(ch).width + extraTracking) : fontSize * 0.55;
        widthCache.set(ch, w);
      }
      return w;
    };

    const gNx: number[] = [];
    const gNy: number[] = [];
    const gCwNorm: number[] = [];
    const gR: number[] = [];
    const gG: number[] = [];
    const gB: number[] = [];
    const gA: number[] = [];
    const gLum: number[] = [];
    const gChars: string[] = [];
    const gPersonIdx: number[] = [];

    // Estimate brightness per detected face so backlit/shadowed faces in solo
    // or group photos get natural fill light without blowing out bright faces.
    const faceFillSpecs = faces.map((face) => {
      const avgLum = this.estimateRegionLuminance(src, face);
      const fillNeeded = Math.max(0, Math.min(1, (0.54 - avgLum) / 0.36));
      return {
        cx: face.cx,
        cy: face.cy,
        rx: Math.max(0.11, face.width * 0.85),
        ry: Math.max(0.13, face.height * 0.92),
        fillNeeded,
      };
    });

    let cursor = 0;

    for (let row = 0; row < totalRows; row++) {
      const localY = (row + 0.5) * rowHeight;
      const ny = localY / bounds.height;
      let localX = (row % 2) * (fontSize * 0.35);

      while (localX < bounds.width - 1.5) {
        const idx = cursor % streamChars.length;
        const ch = streamChars[idx];
        const pIdx = streamPersonIdx[idx];
        cursor++;
        const cw = getCharWidth(ch);

        if (ch !== ' ') {
          const sampleX = localX + cw * 0.5;
          const nx = sampleX / bounds.width;
          if (nx >= 0 && nx <= 1) {
            const px = this.samplePixel(src, nx, ny);
            const skipWaterSpot =
              isDefaultPortrait &&
              px.b - px.r > 14 &&
              nx < 0.25 &&
              ny > 0.4 &&
              ny < 0.65;

            if (px.a >= 0.14 && !skipWaterSpot) {
              // Option 1: Smooth global shadow lift (no harsh cliff at lum=0.22)
              const shadowFactor = Math.pow(1 - px.lum, 2.2);
              const maxChan = Math.max(1, px.r, px.g, px.b);

              // Option 2: Soft local elliptical fill light across all detected faces
              let faceMask = 0;
              for (const spec of faceFillSpecs) {
                if (spec.fillNeeded <= 0.02) continue;
                const fDist = Math.hypot(
                  (nx - spec.cx) / spec.rx,
                  (ny - spec.cy) / spec.ry,
                );
                if (fDist < 1.35) {
                  const candidate = Math.pow(1 - fDist / 1.35, 1.55) * spec.fillNeeded;
                  if (candidate > faceMask) faceMask = candidate;
                }
              }

              // Keep deep blacks (e.g., sunglasses) anchored while lifting shadowed skin/midtones
              const skinLiftMask = Math.min(1, Math.max(0, (px.lum - 0.05) / 0.16));
              const localFill = faceMask * (0.35 + 0.65 * skinLiftMask);

              const desiredGain =
                1.08 + shadowFactor * 0.56 + localFill * 0.58;
              const safeGain = Math.min(desiredGain, 255 / maxChan);
              const baseBoost =
                6 + shadowFactor * 22 + px.edge * 18 + localFill * 26;

              const rr = Math.min(255, Math.round(px.r * safeGain + baseBoost * 1.03));
              const gg = Math.min(255, Math.round(px.g * safeGain + baseBoost * 0.96));
              const bb = Math.min(255, Math.round(px.b * safeGain + baseBoost * 0.92));

              // Higher opacity floor so shadowed face glyphs stay solid against #050505
              const tone = Math.pow(px.lum, 0.72);
              const alpha = Math.min(
                1,
                px.a * (0.72 + tone * 0.28 + localFill * 0.18),
              );

              if (tCtx) {
                tCtx.font = px.lum >= 0.08 || px.edge > 0.2 || localFill > 0.12
                  ? fontHeavy
                  : fontMid;
                tCtx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(3)})`;
                tCtx.fillText(ch, localX, localY);
              }

              gNx.push(localX / bounds.width);
              gNy.push(ny);
              gCwNorm.push(cw / bounds.width);
              gR.push(rr);
              gG.push(gg);
              gB.push(bb);
              gA.push(Math.round(alpha * 255));
              gLum.push(Math.round(px.lum * 255));
              gChars.push(ch);
              gPersonIdx.push(pIdx);
            }
          }
        }

        localX += cw;
      }
    }

    const finalOff = document.createElement('canvas');
    finalOff.width = pixelW;
    finalOff.height = pixelH;
    const fCtx = finalOff.getContext('2d');
    if (fCtx) {
      fCtx.save();
      if ('filter' in fCtx) {
        fCtx.filter = `blur(${(0.72 * renderDpr).toFixed(1)}px)`;
      }
      fCtx.globalAlpha = 0.85;
      fCtx.drawImage(textOff, 0, 0);
      fCtx.restore();

      fCtx.globalAlpha = 1;
      fCtx.drawImage(textOff, 0, 0);
    }

    const glyphs: PortraitGlyphs = {
      count: gChars.length,
      nx: Float32Array.from(gNx),
      ny: Float32Array.from(gNy),
      cwNorm: Float32Array.from(gCwNorm),
      r: Uint8Array.from(gR),
      g: Uint8Array.from(gG),
      b: Uint8Array.from(gB),
      a: Uint8Array.from(gA),
      lum: Uint8Array.from(gLum),
      chars: gChars,
      personIndices: Uint16Array.from(gPersonIdx),
      rowHeightNorm: rowHeight / bounds.height,
      fontSizeNorm: fontSize / bounds.height,
    };

    return { canvas: finalOff, glyphs };
  }

  private sampleSilhouetteSlots(
    src: PixelSource,
    bounds: { x: number; y: number; width: number; height: number },
    count: number,
  ): PortraitSlot[] {
    const candidates: Array<PortraitSlot & { score: number }> = [];

    const gridStep = 4;
    for (let py = 2; py < src.height - 2; py += gridStep) {
      for (let px = 2; px < src.width - 2; px += gridStep) {
        const nx = px / (src.width - 1);
        const ny = py / (src.height - 1);
        const sample = this.samplePixel(src, nx, ny);
        if (sample.a < 0.45) continue;

        const aL = this.samplePixel(src, Math.max(0, nx - 0.02), ny).a;
        const aR = this.samplePixel(src, Math.min(1, nx + 0.02), ny).a;
        const aU = this.samplePixel(src, nx, Math.max(0, ny - 0.02)).a;
        const aD = this.samplePixel(src, nx, Math.min(1, ny + 0.02)).a;
        const isRim = aL < 0.3 || aR < 0.3 || aU < 0.3 || aD < 0.3;

        const score =
          (isRim ? 2.4 : 0.35) + sample.edge * 1.2 + sample.lum * 0.55;

        candidates.push({
          x: bounds.x + nx * bounds.width,
          y: bounds.y + ny * bounds.height,
          r: Math.min(255, Math.round(sample.r + (sample.lum < 0.2 ? 32 : 8))),
          g: Math.min(255, Math.round(sample.g + (sample.lum < 0.2 ? 30 : 6))),
          b: Math.min(255, Math.round(sample.b + (sample.lum < 0.2 ? 34 : 8))),
          luminance: sample.lum,
          normY: ny,
          isRim,
          score,
        });
      }
    }

    if (candidates.length === 0) return [];

    const rng = createSeededRng(884422);
    candidates.sort((a, b) => b.score - a.score);
    const topPool = candidates.slice(0, Math.min(candidates.length, count * 4));

    const slots: PortraitSlot[] = [];
    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i / count) * topPool.length + rng() * 2) % topPool.length;
      const c = topPool[idx];
      slots.push({
        x: c.x,
        y: c.y,
        r: c.r,
        g: c.g,
        b: c.b,
        luminance: c.luminance,
        normY: c.normY,
        isRim: c.isRim,
      });
    }

    slots.sort((a, b) => a.normY - b.normY || a.x - b.x);
    return slots;
  }
}
