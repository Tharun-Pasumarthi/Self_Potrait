import { BlobNotFoundError, get } from '@vercel/blob';

const ID_PATTERN = /^[A-Za-z0-9_-]{6,32}$/;

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  cacheControl = 'no-store',
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cacheControl,
    },
  });
}

function extractId(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const segments = url.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last && ID_PATTERN.test(last)) {
      return last;
    }
    const queryId = url.searchParams.get('id');
    if (queryId && ID_PATTERN.test(queryId)) {
      return queryId;
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return jsonResponse({ error: 'Cloud storage is not configured.' }, 503);
  }

  const id = extractId(request);
  if (!id) {
    return jsonResponse({ error: 'Invalid portrait ID.' }, 400);
  }

  try {
    const result = await get(`portraits/${id}.json`, { access: 'public' });
    if (!result || result.statusCode === 304 || !result.stream) {
      return jsonResponse({ error: 'Portrait not found.' }, 404);
    }

    const text = await new Response(result.stream).text();
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return jsonResponse(parsed, 200, 'public, max-age=3600, s-maxage=86400');
  } catch (error) {
    if (error instanceof BlobNotFoundError) {
      return jsonResponse({ error: 'Portrait not found.' }, 404);
    }
    console.error('GET /api/portraits/[id] failed:', error);
    return jsonResponse({ error: 'Failed to load portrait.' }, 500);
  }
}
