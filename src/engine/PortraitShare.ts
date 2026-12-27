import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { deduplicatePeople, type Person } from '../data/names.ts';

export interface SharedPortrait {
  image: string;
  people: Person[];
  audioUrl?: string;
}

export function sanitizeAudioUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export interface ShareUrlResult {
  url: string;
  length: number;
  compressed: boolean;
  isLocalhost: boolean;
  warning?: string;
}

const COMPRESSED_PREFIX = 'z.';
const MAX_PAYLOAD_CHARS = 160_000;
const SOFT_URL_WARNING_CHARS = 12_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeSharePayload(
  image: string,
  people: readonly Person[],
  audioUrl?: string,
): {
  payload: string;
  compressed: boolean;
} {
  const safeAudioUrl = sanitizeAudioUrl(audioUrl);
  const json = JSON.stringify({
    version: 2,
    image,
    names: people.map((person) => person.name),
    ...(safeAudioUrl ? { audioUrl: safeAudioUrl } : {}),
  });
  const rawBytes = strToU8(json);
  const rawEncoded = bytesToBase64Url(rawBytes);

  try {
    const deflated = zlibSync(rawBytes, { level: 6 });
    const compressedEncoded = `${COMPRESSED_PREFIX}${bytesToBase64Url(deflated)}`;
    if (compressedEncoded.length < rawEncoded.length) {
      return { payload: compressedEncoded, compressed: true };
    }
  } catch {
    // Fall back to uncompressed base64url if compression fails
  }

  return { payload: rawEncoded, compressed: false };
}

function decodeSharePayload(payload: string): string {
  if (payload.startsWith(COMPRESSED_PREFIX)) {
    const bytes = base64UrlToBytes(payload.slice(COMPRESSED_PREFIX.length));
    return strFromU8(unzlibSync(bytes));
  }
  return strFromU8(base64UrlToBytes(payload));
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname.endsWith('.local')
    );
  } catch {
    return false;
  }
}

function buildUrlWithHash(hash: string, baseHref?: string): string {
  const href = baseHref ?? window.location.href;
  const url = new URL(href);
  url.hash = hash;
  return url.toString();
}

export function createPortraitShareUrl(
  image: string,
  people: readonly Person[],
  baseHref?: string,
  audioUrl?: string,
): string {
  const { payload } = encodeSharePayload(image, people, audioUrl);
  if (payload.length > MAX_PAYLOAD_CHARS) {
    throw new Error('This portrait is too large for a share link. Try a smaller or simpler image.');
  }

  return buildUrlWithHash(`portrait=${payload}`, baseHref);
}

async function reencodeImageForShare(
  sourceDataUrl: string,
  maxDim: number,
  quality: number,
): Promise<string> {
  const img = new Image();
  img.src = sourceDataUrl;
  await img.decode();

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Generates a shareable link and progressively optimizes the embedded image
 * when needed so the link stays as compact and reliable as possible.
 */
export async function createOptimizedShareUrl(
  image: string,
  people: readonly Person[],
  baseHref?: string,
  audioUrl?: string,
): Promise<ShareUrlResult> {
  let best = encodeSharePayload(image, people, audioUrl);

  // If the link is large, try compact WebP sizes (still clean for a mosaic portrait)
  const presets: Array<[number, number]> = [
    [420, 0.62],
    [340, 0.54],
    [280, 0.46],
    [220, 0.38],
  ];

  if (
    typeof document !== 'undefined' &&
    best.payload.length > SOFT_URL_WARNING_CHARS
  ) {
    for (const [maxDim, quality] of presets) {
      try {
        const smaller = await reencodeImageForShare(image, maxDim, quality);
        if (smaller.length < image.length) {
          const candidate = encodeSharePayload(smaller, people, audioUrl);
          if (candidate.payload.length < best.payload.length) {
            best = candidate;
          }
          if (best.payload.length <= SOFT_URL_WARNING_CHARS) {
            break;
          }
        }
      } catch {
        break;
      }
    }
  }

  if (best.payload.length > MAX_PAYLOAD_CHARS) {
    throw new Error('This portrait is too large for a share link. Try a smaller image or fewer names.');
  }

  const url = buildUrlWithHash(`portrait=${best.payload}`, baseHref);
  const localhost = isLocalhostUrl(url);
  let warning: string | undefined;

  if (localhost) {
    warning = 'This link points to localhost (this computer only). Deploy the app to share across devices.';
  } else if (url.length > 32_000) {
    warning = `Link is ${Math.round(url.length / 1000)} KB — some chat apps may truncate very long links.`;
  }

  return {
    url,
    length: url.length,
    compressed: best.compressed,
    isLocalhost: localhost,
    warning,
  };
}

export function readSharedPortrait(hash: string): SharedPortrait | null {
  const payload = new URLSearchParams(hash.replace(/^#/, '')).get('portrait');
  if (!payload) return null;

  try {
    const value = JSON.parse(decodeSharePayload(payload)) as {
      version?: unknown;
      image?: unknown;
      names?: unknown;
      audioUrl?: unknown;
    };
    if (
      (value.version !== 1 && value.version !== 2) ||
      typeof value.image !== 'string' ||
      !value.image.startsWith('data:image/') ||
      !Array.isArray(value.names)
    ) {
      return null;
    }

    const names = value.names.filter((name): name is string => typeof name === 'string');
    const people = deduplicatePeople(names);
    const audioUrl = sanitizeAudioUrl(value.audioUrl);
    return people.length > 0 ? { image: value.image, people, audioUrl } : null;
  } catch {
    return null;
  }
}

export function readSavedPortraitId(hash: string): string | null {
  const id = new URLSearchParams(hash.replace(/^#/, '')).get('saved');
  return id && id.trim().length > 0 ? id.trim() : null;
}

/**
 * Copies text to clipboard using Clipboard API with a textarea fallback.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
