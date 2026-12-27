import { deduplicatePeople, Person } from '../data/names';

export interface SharedPortrait {
  image: string;
  people: Person[];
}

function encodeBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function createPortraitShareUrl(image: string, people: readonly Person[]): string {
  const payload = encodeBase64Url(JSON.stringify({
    version: 1,
    image,
    names: people.map((person) => person.name),
  }));
  if (payload.length > 1_500_000) {
    throw new Error('This portrait is too large to fit in a share link. Try a smaller image.');
  }

  const url = new URL(window.location.href);
  url.hash = `portrait=${payload}`;
  return url.toString();
}

export function readSharedPortrait(hash: string): SharedPortrait | null {
  const payload = new URLSearchParams(hash.replace(/^#/, '')).get('portrait');
  if (!payload) return null;

  try {
    const value = JSON.parse(decodeBase64Url(payload)) as {
      version?: unknown;
      image?: unknown;
      names?: unknown;
    };
    if (
      value.version !== 1 ||
      typeof value.image !== 'string' ||
      !value.image.startsWith('data:image/') ||
      !Array.isArray(value.names)
    ) {
      return null;
    }

    const names = value.names.filter((name): name is string => typeof name === 'string');
    const people = deduplicatePeople(names);
    return people.length > 0 ? { image: value.image, people } : null;
  } catch {
    return null;
  }
}