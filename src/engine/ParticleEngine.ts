import { Person, createSeededRng } from '../data/names';
import { SceneSnapshot } from './AnimationManager';
import { FaceRegion, computeFaceZoom } from './FaceDetector';
import {
  NameOccurrence,
  PortraitBuilder,
  PortraitGlyphs,
  PortraitRenderData,
  findNameOccurrences,
} from './PortraitBuilder';

interface AmbientStar {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  phase: number;
  speed: number;
}

export interface PortraitCameraState {
  zoom: number;
  focusNx: number;
  focusNy: number;
  spotActive: boolean;
  spotNx: number;
  spotNy: number;
  stageLabel: string;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

const MACRO_PALETTE: ReadonlyArray<[number, number, number]> = [
  [245, 208, 138], // Champagne gold
  [255, 143, 177], // Soft pink
  [199, 146, 255], // Soft lavender
  [255, 244, 232], // Warm white
];

export const DEFAULT_FACE_REGION: FaceRegion = {
  cx: 0.23,
  cy: 0.28,
  width: 0.21,
  height: 0.25,
  confidence: 0.85,
  source: 'heuristic',
};

export function computePortraitCamera(
  t: number,
  faceOrFaces: FaceRegion | readonly FaceRegion[] = DEFAULT_FACE_REGION,
): PortraitCameraState {
  const clamped = Math.min(1, Math.max(0, t));
  const rawList = Array.isArray(faceOrFaces) ? faceOrFaces : [faceOrFaces];
  const faces: readonly FaceRegion[] = rawList.length > 0 ? rawList : [DEFAULT_FACE_REGION];
  const firstFace = faces[0];
  const macroNx = Math.min(0.92, Math.max(0.08, firstFace.cx));
  const macroNy = Math.min(0.92, Math.max(0.08, firstFace.cy + firstFace.height * 0.14));

  const keyframes: Array<[number, number, number, number, number, string]> = [
    [0.0, 22.0, macroNx, macroNy, 0, 'NAMES · MACRO'],
  ];

  if (faces.length === 1) {
    const faceZoom = computeFaceZoom(firstFace);
    keyframes.push(
      [0.34, faceZoom, firstFace.cx, firstFace.cy, 1, 'FACE REVEAL'],
      [0.54, Math.max(2.1, faceZoom * 0.94), firstFace.cx, firstFace.cy, 1, 'FACE FOCUS'],
    );
  } else {
    // Group photo tour: smoothly zoom & pan from face 1 through face N
    const startT = 0.24;
    const endT = 0.68;
    const span = endT - startT;
    const seg = span / faces.length;
    faces.forEach((face, i) => {
      const fZoom = Math.min(4.8, Math.max(2.4, computeFaceZoom(face)));
      const arrive = startT + i * seg;
      const holdEnd = arrive + seg * 0.55;
      const label = `FACE ${i + 1}/${faces.length}`;
      keyframes.push(
        [arrive, fZoom, face.cx, face.cy, 1, label],
        [holdEnd, Math.max(2.2, fZoom * 0.95), face.cx, face.cy, 1, label],
      );
    });
  }

  keyframes.push(
    [0.84, 1.0, 0.5, 0.5, 0, 'FULL PORTRAIT'],
    [1.0, 1.0, 0.5, 0.5, 0, 'ONE FAMILY'],
  );

  let idx = 0;
  while (idx < keyframes.length - 2 && clamped > keyframes[idx + 1][0]) {
    idx++;
  }

  const k0 = keyframes[idx];
  const k1 = keyframes[idx + 1];
  const span = k1[0] - k0[0] || 1;
  const local = Math.min(1, Math.max(0, (clamped - k0[0]) / span));
  const eased = idx === 0 ? easeOutQuart(local) : easeInOutCubic(local);

  const zoom = Math.exp(
    Math.log(k0[1]) + (Math.log(k1[1]) - Math.log(k0[1])) * eased,
  );
  const focusNx = k0[2] + (k1[2] - k0[2]) * eased;
  const focusNy = k0[3] + (k1[3] - k0[3]) * eased;
  const spotActive = k0[4] > 0.5 || k1[4] > 0.5;
  const stageLabel = local < 0.5 ? k0[5] : k1[5];

  return {
    zoom,
    focusNx,
    focusNy,
    spotActive,
    spotNx: focusNx,
    spotNy: focusNy,
    stageLabel,
  };
}

export class ParticleEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  private width = 0;
  private height = 0;
  private dpr = 1;
  private isCompact = false;
  private reducedMotion = false;

  private people: readonly Person[] = [];
  private stars: AmbientStar[] = [];

  private pointerX = -9999;
  private pointerY = -9999;
  private pointerActive = false;

  private portraitBuilder = new PortraitBuilder();
  private portraitData: PortraitRenderData | null = null;

  // Live camera smoothing state (supports smooth fly-to during name search)
  private camZoom = 22.0;
  private camFocusNx = DEFAULT_FACE_REGION.cx;
  private camFocusNy = DEFAULT_FACE_REGION.cy + DEFAULT_FACE_REGION.height * 0.14;

  // Name search highlight state
  private searchPersonIdx: number | null = null;
  private searchOccurrenceIdx = 0;
  private searchOccurrences: NameOccurrence[] = [];
  private onSearchMatchCount?: (count: number) => void;
  private onPortraitMeta?: (meta: {
    face: FaceRegion;
    faces: FaceRegion[];
    glyphCount: number;
  }) => void;

  // Free-explore (pinch-to-zoom & drag pan) state
  private freeExplore = false;
  private freeZoom = 1.0;
  private freeFocusNx = 0.5;
  private freeFocusNy = 0.5;
  private onFreeExploreChange?: (active: boolean) => void;
  private recordingMode = false;

  constructor(canvas: HTMLCanvasElement, peopleList: readonly Person[], portraitImage?: string) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) {
      throw new Error('Could not acquire 2D rendering context');
    }
    this.ctx = context;
    this.people = peopleList;

    void this.portraitBuilder.load(portraitImage).then(() => {
      if (this.width > 0 && this.height > 0) {
        this.refreshPortraitData();
      }
    });

    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        this.portraitBuilder.invalidateCache();
        if (this.width > 0 && this.height > 0) {
          this.refreshPortraitData();
        }
      });
    }
  }

  public setOnSearchMatchCount(cb: (count: number) => void): void {
    this.onSearchMatchCount = cb;
  }

  public setOnPortraitMeta(
    cb: (meta: { face: FaceRegion; faces: FaceRegion[]; glyphCount: number }) => void,
  ): void {
    this.onPortraitMeta = cb;
    if (this.portraitData) {
      cb({
        face: this.portraitData.face,
        faces: this.portraitData.faces,
        glyphCount: this.portraitData.glyphs.count,
      });
    }
  }

  public setOnFreeExploreChange(cb: (active: boolean) => void): void {
    this.onFreeExploreChange = cb;
  }

  public setRecordingMode(active: boolean): void {
    this.recordingMode = active;
    if (active) {
      this.pointerActive = false;
      this.exitFreeExplore();
    }
  }

  public isFreeExplore(): boolean {
    return this.freeExplore;
  }

  public getPortraitRenderData(): PortraitRenderData | null {
    return this.portraitData;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  private clampFocus(nx: number, ny: number, zoom: number): [number, number] {
    if (zoom <= 1.02) return [0.5, 0.5];
    const pad = 0.48 / zoom;
    const minCoord = Math.min(0.45, pad * 0.65);
    const maxCoord = Math.max(0.55, 1 - pad * 0.65);
    return [
      Math.min(maxCoord, Math.max(minCoord, nx)),
      Math.min(maxCoord, Math.max(minCoord, ny)),
    ];
  }

  private enterFreeExploreIfNeeded(): void {
    if (!this.freeExplore) {
      this.freeExplore = true;
      this.freeZoom = this.camZoom;
      this.freeFocusNx = this.camFocusNx;
      this.freeFocusNy = this.camFocusNy;
      this.onFreeExploreChange?.(true);
    }
  }

  public zoomAtScreenPoint(factor: number, clientX: number, clientY: number): void {
    if (!this.portraitData) return;
    this.enterFreeExploreIfNeeded();

    const { bounds } = this.portraitData;
    const stageCx = bounds.x + bounds.width * 0.5;
    const stageCy = bounds.y + bounds.height * 0.5;

    const oldZoom = this.freeZoom;
    const nextZoom = Math.min(24.0, Math.max(1.0, oldZoom * factor));
    if (Math.abs(nextZoom - oldZoom) < 0.0001) return;

    // Image normalized point currently under the cursor/pinch midpoint
    const nxUnder =
      (this.freeFocusNx * bounds.width + (clientX - stageCx) / oldZoom) /
      bounds.width;
    const nyUnder =
      (this.freeFocusNy * bounds.height + (clientY - stageCy) / oldZoom) /
      bounds.height;

    const rawFocusNx = nxUnder - (clientX - stageCx) / (nextZoom * bounds.width);
    const rawFocusNy = nyUnder - (clientY - stageCy) / (nextZoom * bounds.height);
    const [clampedX, clampedY] = this.clampFocus(rawFocusNx, rawFocusNy, nextZoom);

    this.freeZoom = nextZoom;
    this.freeFocusNx = clampedX;
    this.freeFocusNy = clampedY;
  }

  public panByScreenDelta(dxPx: number, dyPx: number): void {
    if (!this.portraitData) return;
    this.enterFreeExploreIfNeeded();

    const { bounds } = this.portraitData;
    const nextNx = this.freeFocusNx - dxPx / (this.freeZoom * bounds.width);
    const nextNy = this.freeFocusNy - dyPx / (this.freeZoom * bounds.height);
    const [clampedX, clampedY] = this.clampFocus(nextNx, nextNy, this.freeZoom);
    this.freeFocusNx = clampedX;
    this.freeFocusNy = clampedY;
  }

  public toggleZoomAtPoint(clientX: number, clientY: number): void {
    if (!this.portraitData) return;
    if (this.freeExplore && this.freeZoom > 1.8) {
      this.freeZoom = 1.0;
      this.freeFocusNx = 0.5;
      this.freeFocusNy = 0.5;
      return;
    }

    const { bounds } = this.portraitData;
    const stageCx = bounds.x + bounds.width * 0.5;
    const stageCy = bounds.y + bounds.height * 0.5;
    const baseZoom = this.freeExplore ? this.freeZoom : this.camZoom;
    const baseFx = this.freeExplore ? this.freeFocusNx : this.camFocusNx;
    const baseFy = this.freeExplore ? this.freeFocusNy : this.camFocusNy;

    const targetNx = (baseFx * bounds.width + (clientX - stageCx) / baseZoom) / bounds.width;
    const targetNy = (baseFy * bounds.height + (clientY - stageCy) / baseZoom) / bounds.height;
    const nextZoom = 3.8;
    const [clampedX, clampedY] = this.clampFocus(targetNx, targetNy, nextZoom);

    this.freeExplore = true;
    this.freeZoom = nextZoom;
    this.freeFocusNx = clampedX;
    this.freeFocusNy = clampedY;
    this.onFreeExploreChange?.(true);
  }

  public exitFreeExplore(): void {
    if (this.freeExplore) {
      this.freeExplore = false;
      this.onFreeExploreChange?.(false);
    }
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  public setPeople(peopleList: readonly Person[]): void {
    this.people = peopleList;
    this.portraitBuilder.invalidateCache();
    if (this.width > 0 && this.height > 0) {
      this.refreshPortraitData();
    }
  }

  public setPortraitImage(source?: string): void {
    void this.portraitBuilder.load(source).then(() => {
      if (this.width > 0 && this.height > 0) {
        this.refreshPortraitData();
        const face = this.portraitBuilder.getFace();
        this.camZoom = 22.0;
        this.camFocusNx = face.cx;
        this.camFocusNy = Math.min(0.92, face.cy + face.height * 0.14);
      }
    });
  }

  public setSearchTarget(
    personIndex: number | null,
    occurrenceIndex = 0,
  ): void {
    this.searchPersonIdx = personIndex;
    this.searchOccurrenceIdx = occurrenceIndex;
    if (personIndex !== null) {
      this.exitFreeExplore();
    }
    this.resolveSearchOccurrences();
  }

  private resolveSearchOccurrences(): void {
    if (this.searchPersonIdx === null || !this.portraitData) {
      this.searchOccurrences = [];
      this.onSearchMatchCount?.(0);
      return;
    }

    const person = this.people[this.searchPersonIdx];
    if (!person) {
      this.searchOccurrences = [];
      this.onSearchMatchCount?.(0);
      return;
    }

    this.searchOccurrences = findNameOccurrences(
      this.portraitData.glyphs,
      this.searchPersonIdx,
      person.name.length,
    );
    this.onSearchMatchCount?.(this.searchOccurrences.length);
  }

  public resize(width: number, height: number, dpr: number): void {
    if (width <= 0 || height <= 0) return;

    this.width = width;
    this.height = height;
    this.dpr = Math.min(dpr, 2);
    this.isCompact = width < 640;

    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.initStars();
    this.refreshPortraitData();
  }

  private refreshPortraitData(): void {
    if (!this.portraitBuilder.isReady() || this.width <= 0 || this.height <= 0) {
      return;
    }
    this.portraitData = this.portraitBuilder.getOrBuild(
      this.width,
      this.height,
      this.dpr,
      this.people,
      Math.max(200, this.people.length),
    );
    if (this.portraitData) {
      this.onPortraitMeta?.({
        face: this.portraitData.face,
        faces: this.portraitData.faces,
        glyphCount: this.portraitData.glyphs.count,
      });
    }
    if (this.searchPersonIdx !== null) {
      this.resolveSearchOccurrences();
    }
  }

  private initStars(): void {
    const rng = createSeededRng(991122);
    const starCount = this.isCompact ? 45 : 85;
    this.stars = [];
    for (let i = 0; i < starCount; i++) {
      this.stars.push({
        x: rng() * this.width,
        y: rng() * this.height,
        radius: 0.6 + rng() * 1.4,
        alpha: 0.08 + rng() * 0.25,
        phase: rng() * Math.PI * 2,
        speed: 0.4 + rng() * 1.1,
      });
    }
  }

  public setPointer(x: number, y: number, active: boolean): void {
    this.pointerX = x;
    this.pointerY = y;
    this.pointerActive = active;
  }

  public reset(): void {
    const face = this.portraitData?.face ?? this.portraitBuilder.getFace();
    this.camZoom = 22.0;
    this.camFocusNx = face.cx;
    this.camFocusNy = Math.min(0.92, face.cy + face.height * 0.14);
    this.searchPersonIdx = null;
    this.searchOccurrenceIdx = 0;
    this.searchOccurrences = [];
    this.exitFreeExplore();
  }

  public updateAndRender(dt: number, snapshot: SceneSnapshot): void {
    const clampedDt = Math.min(dt, 0.05);
    const ctx = this.ctx;

    // Solid dark backdrop ensures video exports have a rich non-transparent background
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, this.width, this.height);

    this.renderStars(snapshot.totalElapsed);

    if (snapshot.scene === 'portrait') {
      this.renderPortraitScene(clampedDt, snapshot);
    }
  }

  private renderStars(time: number): void {
    const ctx = this.ctx;
    for (const s of this.stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(time * s.speed + s.phase);
      ctx.fillStyle = `rgba(255, 240, 248, ${(s.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private findFirstGlyphRow(glyphs: PortraitGlyphs, minNy: number): number {
    let lo = 0;
    let hi = glyphs.count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (glyphs.ny[mid] < minNy) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private renderPortraitScene(dt: number, snapshot: SceneSnapshot): void {
    if (!this.portraitData) {
      this.refreshPortraitData();
    }
    if (!this.portraitData) return;

    const { bounds, canvas, glyphs, faces } = this.portraitData;
    const cam = computePortraitCamera(snapshot.portraitBuildProgress, faces);

    // Target camera: search override -> free-explore pinch/pan -> timeline camera
    const activeOccurrence =
      this.searchPersonIdx !== null && this.searchOccurrences.length > 0
        ? this.searchOccurrences[
            this.searchOccurrenceIdx % this.searchOccurrences.length
          ]
        : null;

    const targetZoom = activeOccurrence
      ? (this.isCompact ? 3.2 : 3.8)
      : this.freeExplore
        ? this.freeZoom
        : cam.zoom;
    const targetNx = activeOccurrence
      ? activeOccurrence.nx
      : this.freeExplore
        ? this.freeFocusNx
        : cam.focusNx;
    const targetNy = activeOccurrence
      ? activeOccurrence.ny
      : this.freeExplore
        ? this.freeFocusNy
        : cam.focusNy;

    // Frame-rate independent camera damping (no jitter on variable refresh rates)
    const damp = this.freeExplore ? 15 : 8.5;
    const smoothRate = this.reducedMotion ? 1 : 1 - Math.exp(-damp * dt);
    this.camZoom = Math.exp(
      Math.log(this.camZoom) +
        (Math.log(targetZoom) - Math.log(this.camZoom)) * smoothRate,
    );
    this.camFocusNx += (targetNx - this.camFocusNx) * smoothRate;
    this.camFocusNy += (targetNy - this.camFocusNy) * smoothRate;

    const zoom = this.camZoom;
    const fx = this.camFocusNx * bounds.width;
    const fy = this.camFocusNy * bounds.height;
    const stageCx = bounds.x + bounds.width * 0.5;
    const stageCy = bounds.y + bounds.height * 0.5;

    const ctx = this.ctx;
    ctx.save();

    // Backlit aura when near full portrait
    if (zoom < 2.2) {
      const auraStrength = Math.max(0, 1 - (zoom - 1) / 1.2);
      const auraR = Math.max(bounds.width, bounds.height) * 0.68;
      const grad = ctx.createRadialGradient(
        stageCx,
        stageCy,
        auraR * 0.1,
        stageCx,
        stageCy,
        auraR,
      );
      grad.addColorStop(0, `rgba(255, 115, 36, ${(0.18 * auraStrength).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(181, 123, 255, ${(0.09 * auraStrength).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(stageCx, stageCy, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tier 1: Cached HD bitmap (>=2.5x DPR stays sharp all the way to ~3.4x zoom,
    // avoiding 25,000+ per-frame fillText calls during mid-zoom scrolling)
    const hdBaseAlpha =
      zoom <= 2.95 ? 1 : Math.max(0, 1 - (zoom - 2.95) / 0.7);
    const searchDim = activeOccurrence ? 0.34 : 1.0;
    if (hdBaseAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = hdBaseAlpha * searchDim;
      ctx.translate(stageCx, stageCy);
      ctx.scale(zoom, zoom);
      ctx.translate(-fx, -fy);
      ctx.drawImage(canvas, 0, 0, bounds.width, bounds.height);
      ctx.restore();
    }

    // Spotlight state (search override -> pointer -> timeline spotlight)
    const pointerInCanvas =
      !this.recordingMode &&
      this.pointerActive &&
      this.pointerX >= 0 &&
      this.pointerX <= this.width &&
      this.pointerY >= 0 &&
      this.pointerY <= this.height;
    const spotActive =
      Boolean(activeOccurrence) ||
      (!this.freeExplore && cam.spotActive && zoom > 1.35) ||
      (pointerInCanvas && zoom <= 8.5);

    const spotSx = activeOccurrence
      ? stageCx + (activeOccurrence.nx * bounds.width - fx) * zoom
      : pointerInCanvas
        ? this.pointerX
        : stageCx + (cam.spotNx * bounds.width - fx) * zoom;
    const spotSy = activeOccurrence
      ? stageCy + (activeOccurrence.ny * bounds.height - fy) * zoom
      : pointerInCanvas
        ? this.pointerY
        : stageCy + (cam.spotNy * bounds.height - fy) * zoom;
    const spotRadius = this.isCompact ? 95 : 135;

    // Tier 2: Vector LOD glyphs (only crossfades in once zoomed past 2.8x, or inside tight spotlight)
    const vectorAlpha =
      zoom <= 2.8 ? 0 : Math.min(1, (zoom - 2.8) / 0.65);

    let closestPersonIdx = -1;
    let closestDistSq = Infinity;

    if (vectorAlpha > 0.01 || spotActive) {
      const marginPx = 56;
      const viewMinNy = Math.max(
        0,
        (fy + (-marginPx - stageCy) / zoom) / bounds.height - 0.015,
      );
      const viewMaxNy = Math.min(
        1,
        (fy + (this.height + marginPx - stageCy) / zoom) / bounds.height + 0.015,
      );
      const viewMinNx = Math.max(
        0,
        (fx + (-marginPx - stageCx) / zoom) / bounds.width - 0.02,
      );
      const viewMaxNx = Math.min(
        1,
        (fx + (this.width + marginPx - stageCx) / zoom) / bounds.width + 0.02,
      );

      // When vector layer is off (wide/mid zoom), tightly cull to the spotlight circle
      // so hovering/scrolling checks ~600 glyphs instead of all 25,000+!
      const spotOnlyMode = vectorAlpha <= 0.01 && !activeOccurrence;
      const cullRadiusPx = spotRadius + 16;
      const minNy = spotOnlyMode
        ? Math.max(
            viewMinNy,
            (fy + (spotSy - cullRadiusPx - stageCy) / zoom) / bounds.height - 0.01,
          )
        : viewMinNy;
      const maxNy = spotOnlyMode
        ? Math.min(
            viewMaxNy,
            (fy + (spotSy + cullRadiusPx - stageCy) / zoom) / bounds.height + 0.01,
          )
        : viewMaxNy;
      const minNx = spotOnlyMode
        ? Math.max(
            viewMinNx,
            (fx + (spotSx - cullRadiusPx - stageCx) / zoom) / bounds.width - 0.015,
          )
        : viewMinNx;
      const maxNx = spotOnlyMode
        ? Math.min(
            viewMaxNx,
            (fx + (spotSx + cullRadiusPx - stageCx) / zoom) / bounds.width + 0.015,
          )
        : viewMaxNx;

      const startIdx = this.findFirstGlyphRow(glyphs, minNy);
      const fontPx = glyphs.fontSizeNorm * bounds.height * zoom;
      const macroBlend = Math.min(1, Math.max(0, (zoom - 4.5) / 8.0));
      const spotRadiusSq = spotRadius * spotRadius;
      const elapsed = snapshot.totalElapsed;
      const invBoundsW = bounds.width;
      const invBoundsH = bounds.height;

      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.min(160, fontPx).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;

      let lastFillStyle = '';
      let lastAlpha = -1;

      for (let k = startIdx; k < glyphs.count; k++) {
        const ny = glyphs.ny[k];
        if (ny > maxNy) break;
        const nx = glyphs.nx[k];
        if (nx < minNx || nx > maxNx) continue;

        let sx = stageCx + (nx * invBoundsW - fx) * zoom;
        let sy = stageCy + (ny * invBoundsH - fy) * zoom;

        const isMatchedGlyph =
          activeOccurrence !== null &&
          k >= activeOccurrence.startIdx &&
          k <= activeOccurrence.endIdx;
        const isSamePerson =
          this.searchPersonIdx !== null &&
          glyphs.personIndices[k] === this.searchPersonIdx;

        let spotBoost = 0;
        if (spotActive) {
          const dx = sx - spotSx;
          const dy = sy - spotSy;
          const distSq = dx * dx + dy * dy;
          if (distSq < closestDistSq) {
            closestDistSq = distSq;
            closestPersonIdx = glyphs.personIndices[k];
          }
          if (distSq < spotRadiusSq) {
            const dNorm = 1 - Math.sqrt(distSq) / spotRadius;
            spotBoost = dNorm * dNorm;
            if (!this.reducedMotion) {
              sy -= spotBoost * (3.2 + Math.sin(elapsed * 3.2 + nx * 18) * 2.0);
              sx += Math.cos(elapsed * 2.4 + ny * 16) * spotBoost * 1.5;
            }
          }
        }

        if (isMatchedGlyph && !this.reducedMotion) {
          sy -= 2.2 + Math.sin(elapsed * 3.0) * 1.5;
        }

        if (
          vectorAlpha <= 0.01 &&
          spotBoost <= 0.05 &&
          !isMatchedGlyph &&
          !isSamePerson
        ) {
          continue;
        }

        const r0 = glyphs.r[k];
        const g0 = glyphs.g[k];
        const b0 = glyphs.b[k];
        const a0 = glyphs.a[k] / 255;

        let rr = r0;
        let gg = g0;
        let bb = b0;

        if (macroBlend > 0.01) {
          const pal = MACRO_PALETTE[glyphs.personIndices[k] % MACRO_PALETTE.length];
          rr = Math.round(r0 + (pal[0] - r0) * macroBlend);
          gg = Math.round(g0 + (pal[1] - g0) * macroBlend);
          bb = Math.round(b0 + (pal[2] - b0) * macroBlend);
        }

        if (isMatchedGlyph) {
          rr = 255;
          gg = 228;
          bb = 158;
        } else if (spotBoost > 0.05) {
          rr = Math.min(255, Math.round(rr + (255 - rr) * spotBoost * 0.55));
          gg = Math.min(255, Math.round(gg + (185 - gg) * spotBoost * 0.45));
          bb = Math.min(255, Math.round(bb + (215 - bb) * spotBoost * 0.5));
        }

        const rawAlpha = activeOccurrence
          ? isMatchedGlyph
            ? 1.0
            : isSamePerson
              ? 0.65
              : vectorAlpha * a0 * 0.34
          : Math.max(vectorAlpha * a0, spotBoost * 0.95);

        if (rawAlpha < 0.02) continue;
        const finalAlpha = Math.min(1, Math.round(rawAlpha * 25) / 25);

        if (finalAlpha !== lastAlpha) {
          ctx.globalAlpha = finalAlpha;
          lastAlpha = finalAlpha;
        }

        const style = `rgb(${rr},${gg},${bb})`;
        if (style !== lastFillStyle) {
          ctx.fillStyle = style;
          lastFillStyle = style;
        }
        ctx.fillText(glyphs.chars[k], sx, sy);
      }

      ctx.restore();
    }

    // Spotlight glow + floating pill
    if (activeOccurrence && this.searchPersonIdx !== null) {
      const sGrad = ctx.createRadialGradient(
        spotSx,
        spotSy,
        8,
        spotSx,
        spotSy,
        spotRadius * 1.2,
      );
      sGrad.addColorStop(0, 'rgba(245, 208, 138, 0.28)');
      sGrad.addColorStop(0.5, 'rgba(255, 143, 177, 0.10)');
      sGrad.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(spotSx, spotSy, spotRadius * 1.2, 0, Math.PI * 2);
      ctx.fill();

      const person = this.people[this.searchPersonIdx];
      if (person) {
        this.renderSpotlightPill(ctx, spotSx, spotSy, `FOUND · ${person.name}`);
      }
    } else if (
      spotActive &&
      closestPersonIdx >= 0 &&
      closestDistSq < spotRadius * spotRadius
    ) {
      const sGrad = ctx.createRadialGradient(
        spotSx,
        spotSy,
        4,
        spotSx,
        spotSy,
        spotRadius,
      );
      sGrad.addColorStop(0, 'rgba(255, 143, 177, 0.22)');
      sGrad.addColorStop(0.5, 'rgba(245, 208, 138, 0.08)');
      sGrad.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(spotSx, spotSy, spotRadius, 0, Math.PI * 2);
      ctx.fill();

      const person = this.people[closestPersonIdx];
      if (person) {
        this.renderSpotlightPill(ctx, spotSx, spotSy, person.name);
      }
    }

    if (zoom < 1.35 && !activeOccurrence) {
      const fadeH = bounds.height * 0.16;
      const fadeY = bounds.y + bounds.height - fadeH;
      const fadeGrad = ctx.createLinearGradient(
        0,
        fadeY,
        0,
        bounds.y + bounds.height + 12,
      );
      fadeGrad.addColorStop(0, 'rgba(5, 5, 5, 0)');
      fadeGrad.addColorStop(1, 'rgba(5, 5, 5, 0.94)');
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(bounds.x - 16, fadeY, bounds.width + 32, fadeH + 14);
    }

    // Bake the closing tribute caption directly onto the canvas during video export
    // (DOM overlays are not captured by canvas.captureStream()).
    if (this.recordingMode && snapshot.portraitBuildProgress >= 0.86) {
      const capAlpha = Math.min(1, (snapshot.portraitBuildProgress - 0.86) / 0.1);
      ctx.save();
      ctx.globalAlpha = capAlpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const capY = Math.min(this.height - 62, bounds.y + bounds.height + 28);
      ctx.fillStyle = 'rgba(245, 208, 138, 0.94)';
      ctx.font = `italic 300 ${this.isCompact ? 17 : 22}px "Cormorant Garamond", Georgia, serif`;
      ctx.fillText('Every memory, woven into one.', this.width * 0.5, capY);
      ctx.fillStyle = 'rgba(255, 248, 242, 0.9)';
      ctx.font = `400 ${this.isCompact ? 22 : 30}px "Cormorant Garamond", Georgia, serif`;
      ctx.fillText('One unforgettable journey', this.width * 0.5, capY + (this.isCompact ? 24 : 30));
      ctx.restore();
    }

    ctx.restore();
  }

  private renderSpotlightPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    label: string,
  ): void {
    ctx.save();
    ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
    const textW = ctx.measureText(label).width;
    const padX = 10;
    const boxW = textW + padX * 2;
    const boxH = 22;

    const px = Math.min(this.width - boxW - 14, Math.max(14, x - boxW * 0.5));
    const py = Math.max(58, Math.min(this.height - 115, y - 38));

    ctx.fillStyle = 'rgba(14, 11, 18, 0.88)';
    ctx.strokeStyle = 'rgba(245, 208, 138, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(px, py, boxW, boxH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF8F2';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + padX, py + boxH * 0.5 + 0.5);
    ctx.restore();
  }
}
