import { randomBytes } from 'node:crypto';
import { put } from '@vercel/blob';

const MAX_IMAGE_CHARS = 1_500_000;
const MAX_NAMES = 1_000;
const MAX_NAME_LENGTH = 140;
const MAX_TITLE_LENGTH = 120;

interface CreatePortraitBody {
  image?: unknown;
  names?: unknown;
  title?: unknown;
  audioUrl?: unknown;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function sanitizeAudioUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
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

export async function POST(request: Request): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return jsonResponse(
      { error: 'Cloud storage is not configured on this server (missing BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID).' },
      503,
    );
  }

  let body: CreatePortraitBody;
  try {
    body = (await request.json()) as CreatePortraitBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const image = typeof body.image === 'string' ? body.image : '';
  if (!image.startsWith('data:image/') || image.length > MAX_IMAGE_CHARS) {
    return jsonResponse({ error: 'Please provide a valid resized image (under 1.5 MB).' }, 400);
  }

  if (!Array.isArray(body.names)) {
    return jsonResponse({ error: 'Names must be a list of strings.' }, 400);
  }

  const names = body.names
    .filter((entry): entry is string => typeof entry === 'string')
    .map((name) => name.replace(/\s+/g, ' ').trim())
    .filter((name) => name.length > 0 && name.length <= MAX_NAME_LENGTH)
    .slice(0, MAX_NAMES);

  if (names.length === 0) {
    return jsonResponse({ error: 'At least one valid name is required.' }, 400);
  }

  const title =
    typeof body.title === 'string'
      ? body.title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH) || undefined
      : undefined;

  const audioUrl = sanitizeAudioUrl(body.audioUrl);
  const id = randomBytes(6).toString('base64url');

  const payload = {
    version: 1,
    id,
    createdAt: Date.now(),
    image,
    names,
    ...(title ? { title } : {}),
    ...(audioUrl ? { audioUrl } : {}),
  };

  try {
    await put(`portraits/${id}.json`, JSON.stringify(payload), {
      access: 'public',
      addRandomSuffix: false,
      contentType: 'application/json',
    });

    return jsonResponse(
      {
        id,
        sharePath: `/?p=${id}`,
      },
      201,
    );
  } catch (error) {
    console.error('POST /api/portraits failed:', error);
    return jsonResponse(
      {
        error:
          error instanceof Error
            ? `Failed to store portrait: ${error.message}`
            : 'Failed to store portrait in Vercel Blob.',
      },
      500,
    );
  }
}
