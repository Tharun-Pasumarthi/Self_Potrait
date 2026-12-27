import type { PortraitRenderData } from './PortraitBuilder';

export interface PngExportResult {
  filename: string;
  width: number;
  height: number;
}

export interface VideoExportOptions {
  durationMs?: number;
  maxDurationMs?: number;
  endHoldMs?: number;
  fps?: number;
  bitrate?: number;
  title?: string;
  signal?: AbortSignal;
  /** Optional callback returning current animation progress in [0, 1]. */
  getProgress?: () => number;
  onProgress?: (progress: number) => void;
}

export interface VideoExportResult {
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

function slugifyFilename(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'one-unforgettable-journey';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports a high-resolution PNG of the typographic portrait with subtle dark
 * vignette backdrop and optional editorial caption.
 */
export async function exportPortraitPng(
  renderData: PortraitRenderData,
  title = 'One unforgettable journey',
  caption = 'Every memory, woven into one.',
): Promise<PngExportResult> {
  const srcCanvas = renderData.canvas;
  const srcW = Math.max(1, srcCanvas.width);
  const srcH = Math.max(1, srcCanvas.height);

  // Target sharp poster resolution (1600–2800px long side)
  const targetMaxSide = Math.min(2800, Math.max(1800, Math.max(srcW, srcH) * 1.4));
  const scale = targetMaxSide / Math.max(srcW, srcH);
  const drawW = Math.round(srcW * scale);
  const drawH = Math.round(srcH * scale);

  const padX = Math.round(drawW * 0.08);
  const padTop = Math.round(drawH * 0.06);
  const padBottom = Math.round(drawH * 0.11);

  const outW = drawW + padX * 2;
  const outH = drawH + padTop + padBottom;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create export canvas context.');
  }

  // Deep dark backdrop
  ctx.fillStyle = '#050505';
  ctx.fillRect(0, 0, outW, outH);

  // Subtle ambient warm glow behind portrait
  const cx = outW * 0.5;
  const cy = padTop + drawH * 0.48;
  const glowR = Math.max(drawW, drawH) * 0.68;
  const grad = ctx.createRadialGradient(cx, cy, glowR * 0.08, cx, cy, glowR);
  grad.addColorStop(0, 'rgba(255, 115, 36, 0.14)');
  grad.addColorStop(0.5, 'rgba(181, 123, 255, 0.07)');
  grad.addColorStop(1, 'rgba(5, 5, 5, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, outW, outH);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, padX, padTop, drawW, drawH);

  // Soft bottom fade so caption sits cleanly
  const fadeH = Math.round(drawH * 0.12);
  const fadeY = padTop + drawH - fadeH;
  const fadeGrad = ctx.createLinearGradient(0, fadeY, 0, padTop + drawH + 10);
  fadeGrad.addColorStop(0, 'rgba(5, 5, 5, 0)');
  fadeGrad.addColorStop(1, 'rgba(5, 5, 5, 0.86)');
  ctx.fillStyle = fadeGrad;
  ctx.fillRect(padX - 10, fadeY, drawW + 20, fadeH + 12);

  // Subtle italic caption
  if (caption) {
    const fontSize = Math.max(24, Math.round(outW * 0.024));
    ctx.fillStyle = 'rgba(245, 208, 138, 0.9)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 300 ${fontSize}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillText(caption, outW * 0.5, padTop + drawH + padBottom * 0.44);
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    out.toBlob((result) => resolve(result), 'image/png', 1);
  });
  if (!blob) {
    throw new Error('Could not encode PNG image.');
  }

  const filename = `${slugifyFilename(title)}-portrait.png`;
  triggerDownload(blob, filename);
  return { filename, width: outW, height: outH };
}

export function pickSupportedVideoMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;

  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];

  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // Ignore browser errors on unsupported codecs
    }
  }
  return null;
}

/**
 * Records the live canvas animation (Names → Face(s) → Full portrait)
 * into a downloadable .mp4 (if supported) or .webm video.
 */
export async function recordPortraitVideo(
  canvas: HTMLCanvasElement,
  options: VideoExportOptions = {},
): Promise<VideoExportResult> {
  if (typeof canvas.captureStream !== 'function') {
    throw new Error('Video recording is not supported in this browser.');
  }
  const picked = pickSupportedVideoMimeType();
  if (!picked) {
    throw new Error('No supported video encoder found in this browser.');
  }

  const durationMs = options.durationMs ?? 16_000;
  const maxDurationMs = options.maxDurationMs ?? 45_000;
  const endHoldMs = options.endHoldMs ?? 1_800;
  const fps = options.fps ?? 30;
  const bitrate = options.bitrate ?? 6_000_000;
  const title = options.title ?? 'one-unforgettable-journey';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: picked.mimeType,
    videoBitsPerSecond: bitrate,
  });

  const chunks: BlobPart[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  });

  const stopped = new Promise<void>((resolve, reject) => {
    recorder.addEventListener('stop', () => resolve());
    recorder.addEventListener('error', () => {
      reject(new Error('Video recording failed.'));
    });
  });

  recorder.start(250);
  const startTime = performance.now();
  let endHoldStart: number | null = null;

  let cancelled = false;
  const abortHandler = () => {
    cancelled = true;
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };
  options.signal?.addEventListener('abort', abortHandler, { once: true });

  await new Promise<void>((resolve) => {
    const tick = () => {
      if (cancelled) {
        resolve();
        return;
      }

      const now = performance.now();
      const elapsed = now - startTime;

      if (options.getProgress) {
        const animProgress = Math.min(1, Math.max(0, options.getProgress()));
        if (animProgress >= 0.992) {
          if (endHoldStart === null) endHoldStart = now;
          const holdFrac = Math.min(1, (now - endHoldStart) / Math.max(1, endHoldMs));
          options.onProgress?.(0.92 + holdFrac * 0.08);
          if (holdFrac >= 1) {
            resolve();
            return;
          }
        } else {
          options.onProgress?.(animProgress * 0.92);
        }

        if (elapsed >= maxDurationMs) {
          resolve();
          return;
        }
      } else {
        const progress = Math.min(1, elapsed / durationMs);
        options.onProgress?.(progress);
        if (progress >= 1) {
          resolve();
          return;
        }
      }

      window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
  });

  options.signal?.removeEventListener('abort', abortHandler);

  if (recorder.state !== 'inactive') {
    try {
      recorder.requestData();
    } catch {
      // Ignore if requestData is unsupported in this state
    }
    recorder.stop();
  }
  await stopped;
  stream.getTracks().forEach((track) => track.stop());

  if (cancelled) {
    throw new DOMException('Recording cancelled', 'AbortError');
  }

  const blob = new Blob(chunks, { type: picked.mimeType });
  if (blob.size === 0) {
    throw new Error('Recorded video was empty.');
  }

  const filename = `${slugifyFilename(title)}-journey.${picked.ext}`;
  triggerDownload(blob, filename);
  return { filename, mimeType: picked.mimeType, sizeBytes: blob.size };
}
