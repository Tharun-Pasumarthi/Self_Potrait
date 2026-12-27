import { deduplicatePeople, type Person } from '../data/names.ts';
import { sanitizeAudioUrl } from './PortraitShare.ts';

export interface CloudPortraitRecord {
  id: string;
  image: string;
  people: Person[];
  title?: string;
  audioUrl?: string;
}

export interface PublishCloudResult {
  id: string;
  url: string;
}

const CLOUD_ID_PATTERN = /^[A-Za-z0-9_-]{6,32}$/;

export function readCloudPortraitId(search: string): string | null {
  const id = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('p');
  if (!id) return null;
  const trimmed = id.trim();
  return CLOUD_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function buildCloudPortraitUrl(id: string, baseHref?: string): string {
  const href = baseHref ?? window.location.href;
  const url = new URL(href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('p', id);
  return url.toString();
}

export async function publishPortraitToCloud(input: {
  image: string;
  people: readonly Person[];
  title?: string;
  audioUrl?: string;
}): Promise<PublishCloudResult | null> {
  try {
    const response = await fetch('/api/portraits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        image: input.image,
        names: input.people.map((person) => person.name),
        ...(input.title ? { title: input.title } : {}),
        ...(input.audioUrl ? { audioUrl: input.audioUrl } : {}),
      }),
    });

    if (!response.ok) return null;

    const data = (await response.json()) as { id?: unknown };
    if (typeof data.id !== 'string' || !CLOUD_ID_PATTERN.test(data.id)) {
      return null;
    }

    return {
      id: data.id,
      url: buildCloudPortraitUrl(data.id),
    };
  } catch {
    return null;
  }
}

export async function fetchPortraitFromCloud(id: string): Promise<CloudPortraitRecord | null> {
  if (!CLOUD_ID_PATTERN.test(id)) return null;

  try {
    const response = await fetch(`/api/portraits/${encodeURIComponent(id)}`);
    if (!response.ok) return null;

    const data = (await response.json()) as {
      id?: unknown;
      image?: unknown;
      names?: unknown;
      title?: unknown;
      audioUrl?: unknown;
    };

    if (
      typeof data.image !== 'string' ||
      !data.image.startsWith('data:image/') ||
      !Array.isArray(data.names)
    ) {
      return null;
    }

    const names = data.names.filter((name): name is string => typeof name === 'string');
    const people = deduplicatePeople(names);
    if (people.length === 0) return null;

    return {
      id: typeof data.id === 'string' && CLOUD_ID_PATTERN.test(data.id) ? data.id : id,
      image: data.image,
      people,
      title: typeof data.title === 'string' ? data.title : undefined,
      audioUrl: sanitizeAudioUrl(data.audioUrl),
    };
  } catch {
    return null;
  }
}
