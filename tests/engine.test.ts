import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RAW_COMBINED_NAMES,
  buildParticleNamePool,
  deduplicatePeople,
  normalizeWhitespace,
  people,
} from '../src/data/names.ts';
import { AnimationManager } from '../src/engine/AnimationManager.ts';
import {
  type PortraitGlyphs,
  findNameOccurrences,
} from '../src/engine/PortraitSearch.ts';
import {
  computeFaceZoom,
  detectFaceFromPixels,
  detectFacesFromPixels,
} from '../src/engine/FaceDetector.ts';
import {
  buildCloudPortraitUrl,
  readCloudPortraitId,
} from '../src/engine/PortraitCloud.ts';
import {
  createPortraitShareUrl,
  isLocalhostUrl,
  readSavedPortraitId,
  readSharedPortrait,
  sanitizeAudioUrl,
} from '../src/engine/PortraitShare.ts';

test('normalizeWhitespace collapses tabs, newlines, and extra spaces', () => {
  assert.equal(normalizeWhitespace('  Jane   Doe \n '), 'Jane Doe');
  assert.equal(normalizeWhitespace('A.  K.\tSharma'), 'A. K. Sharma');
});

test('deduplicatePeople removes case-insensitive duplicates and keeps similar names', () => {
  const input = [
    '  Rohan   Verma ',
    'rohan verma',
    'ROHAN   VERMA',
    'Rohan V.',
    'Sai',
    'Sai Kiran',
    '   ',
    'Ananya Rao',
  ];

  const result = deduplicatePeople(input);
  assert.equal(result.length, 5);
  assert.deepEqual(
    result.map((p) => p.name),
    ['Rohan Verma', 'Rohan V.', 'Sai', 'Sai Kiran', 'Ananya Rao'],
  );
  assert.deepEqual(
    result.map((p) => p.id),
    ['person-001', 'person-002', 'person-003', 'person-004', 'person-005'],
  );
});

test('buildParticleNamePool guarantees every unique person and balanced distribution', () => {
  const list = deduplicatePeople(
    Array.from({ length: 40 }, (_, i) => `Member ${i + 1}`),
  );

  const poolLarge = buildParticleNamePool(list, 100);
  assert.equal(poolLarge.length, 100);
  const counts = new Map<string, number>();
  for (const p of poolLarge) {
    counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
  }
  assert.equal(counts.size, 40);
  const minCount = Math.min(...counts.values());
  const maxCount = Math.max(...counts.values());
  assert.ok(maxCount - minCount <= 1, `Unbalanced counts: ${minCount}..${maxCount}`);
});

test('AnimationManager transitions from intro to portrait and supports controls', () => {
  const visited: string[] = [];
  const mgr = new AnimationManager((s) => visited.push(s));

  assert.equal(mgr.getSnapshot().scene, 'intro');
  mgr.skipIntro();
  assert.equal(mgr.getSnapshot().scene, 'portrait');
  assert.ok(visited.includes('portrait'));

  // Advance portrait tour to completion
  for (let i = 0; i < 450; i++) {
    mgr.update(0.05);
  }
  assert.equal(mgr.getSnapshot().scene, 'portrait');
  assert.equal(mgr.getSnapshot().hasCompletedJourney, true);

  mgr.pause();
  assert.equal(mgr.getSnapshot().isPaused, true);
  const pausedElapsed = mgr.getSnapshot().totalElapsed;
  mgr.update(0.05);
  assert.equal(mgr.getSnapshot().totalElapsed, pausedElapsed);

  mgr.replay(false);
  assert.equal(mgr.getSnapshot().scene, 'intro');
  assert.equal(mgr.getSnapshot().isPaused, false);

  mgr.jumpToScene('portrait');
  assert.equal(mgr.getSnapshot().portraitBuildProgress, 0);
  mgr.setPortraitBuildProgress(1);
  for (let i = 0; i < 40; i++) {
    mgr.update(0.05);
  }
  assert.ok(mgr.getSnapshot().portraitBuildProgress > 0.95);
});

test('findNameOccurrences locates and ranks complete occurrences first', () => {
  // Partial run (3 chars) on row 0.1, complete bright run (6 chars) on row 0.5
  const glyphs: PortraitGlyphs = {
    count: 9,
    nx: Float32Array.from([0.1, 0.12, 0.14, 0.4, 0.42, 0.44, 0.46, 0.48, 0.5]),
    ny: Float32Array.from([0.1, 0.1, 0.1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]),
    cwNorm: Float32Array.from([0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02]),
    r: Uint8Array.from([120, 120, 120, 250, 250, 250, 250, 250, 250]),
    g: Uint8Array.from([120, 120, 120, 200, 200, 200, 200, 200, 200]),
    b: Uint8Array.from([120, 120, 120, 150, 150, 150, 150, 150, 150]),
    a: Uint8Array.from([255, 255, 255, 255, 255, 255, 255, 255, 255]),
    lum: Uint8Array.from([100, 100, 100, 220, 220, 220, 220, 220, 220]),
    chars: ['M', 'o', 'u', 'M', 'o', 'u', 'l', 'y', 'a'],
    personIndices: Uint16Array.from([7, 7, 7, 7, 7, 7, 7, 7, 7]),
    rowHeightNorm: 0.01,
    fontSizeNorm: 0.01,
  };

  const results = findNameOccurrences(glyphs, 7, 6);
  assert.equal(results.length, 2);
  assert.equal(results[0].completeness, 1);
  assert.equal(results[0].startIdx, 3);
  assert.equal(results[0].endIdx, 8);
});

test('Master names list has zero duplicates and every raw name is represented', () => {
  assert.equal(RAW_COMBINED_NAMES.length, 182);
  assert.equal(people.length, 182);

  const uniqueLower = new Set(people.map((p) => p.name.toLowerCase()));
  assert.equal(uniqueLower.size, people.length);

  for (const raw of RAW_COMBINED_NAMES) {
    assert.ok(
      uniqueLower.has(normalizeWhitespace(raw).toLowerCase()),
      `Missing name: ${raw}`,
    );
  }
});

test('detectFaceFromPixels locates a face on a blue sky and mountain background', () => {
  const w = 100;
  const h = 100;
  const data = new Uint8ClampedArray(w * h * 4);
  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const idx = (y * w + x) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Bright blue sky/mountain background
      setPx(x, y, 80, 120, 210);
    }
  }

  // Dark hair crown above face around x=42..62, y=42..50
  for (let y = 42; y <= 50; y++) {
    for (let x = 42; x <= 62; x++) {
      setPx(x, y, 24, 20, 22);
    }
  }
  // Skin face oval around x=44..60, y=50..72
  for (let y = 50; y <= 72; y++) {
    for (let x = 44; x <= 60; x++) {
      setPx(x, y, 198, 146, 112);
    }
  }
  // Dark sunglasses band across eyes
  for (let y = 56; y <= 61; y++) {
    for (let x = 46; x <= 58; x++) {
      setPx(x, y, 30, 28, 32);
    }
  }
  // Dark mouth/smile cue
  for (let x = 49; x <= 55; x++) {
    setPx(x, 67, 90, 50, 48);
  }
  // Dark jacket below shoulders
  for (let y = 73; y < h; y++) {
    for (let x = 34; x <= 70; x++) {
      setPx(x, y, 35, 38, 48);
    }
  }

  const face = detectFaceFromPixels({ width: w, height: h, data });
  assert.equal(face.source, 'heuristic');
  assert.ok(Math.abs(face.cx - 0.52) < 0.08, `Expected cx near 0.52, got ${face.cx}`);
  assert.ok(Math.abs(face.cy - 0.60) < 0.1, `Expected cy near 0.60, got ${face.cy}`);
  const zoom = computeFaceZoom(face);
  assert.ok(zoom >= 2.3 && zoom <= 5.2, `Expected bounded zoom, got ${zoom}`);
});

test('detectFacesFromPixels finds multiple distinct faces in a group scene', () => {
  const w = 120;
  const h = 90;
  const data = new Uint8ClampedArray(w * h * 4);
  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const idx = (y * w + x) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = 255;
  };
  const drawFace = (cx: number, cy: number) => {
    for (let y = cy - 18; y <= cy - 9; y++) {
      for (let x = cx - 9; x <= cx + 9; x++) setPx(x, y, 22, 20, 22);
    }
    for (let y = cy - 9; y <= cy + 12; y++) {
      for (let x = cx - 8; x <= cx + 8; x++) setPx(x, y, 202, 152, 118);
    }
    for (let y = cy - 3; y <= cy + 1; y++) {
      for (let x = cx - 6; x <= cx + 6; x++) setPx(x, y, 32, 30, 34);
    }
    for (let x = cx - 3; x <= cx + 3; x++) setPx(x, cy + 7, 92, 52, 48);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) setPx(x, y, 75, 115, 205);
  }
  drawFace(32, 36);
  drawFace(86, 38);

  const faces = detectFacesFromPixels({ width: w, height: h, data }, 5);
  assert.equal(faces.length, 2, `Expected 2 faces, got ${faces.length}`);
  assert.ok(faces[0].cx < faces[1].cx, 'Faces should be sorted left-to-right');
  assert.ok(Math.abs(faces[0].cx - 32 / w) < 0.08);
  assert.ok(Math.abs(faces[1].cx - 86 / w) < 0.08);
});

test('PortraitShare compresses v2 share URLs and reads legacy v1 links', () => {
  const samplePeople = deduplicatePeople([
    'Ada Lovelace',
    'Grace Hopper',
    'Katherine Johnson',
    'Alan Turing',
  ]);
  const sampleImage = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const shareUrl = createPortraitShareUrl(
    sampleImage,
    samplePeople,
    'https://example.com/app',
  );
  const hash = new URL(shareUrl).hash;
  assert.ok(hash.startsWith('#portrait='));

  const decoded = readSharedPortrait(hash);
  assert.ok(decoded !== null);
  assert.equal(decoded.image, sampleImage);
  assert.deepEqual(
    decoded.people.map((p) => p.name),
    samplePeople.map((p) => p.name),
  );

  // Legacy uncompressed v1 format
  const legacyPayload = Buffer.from(
    JSON.stringify({
      version: 1,
      image: sampleImage,
      names: ['Ada Lovelace', 'Grace Hopper'],
    }),
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const legacyDecoded = readSharedPortrait(`#portrait=${legacyPayload}`);
  assert.ok(legacyDecoded !== null);
  assert.equal(legacyDecoded.people.length, 2);

  assert.equal(readSavedPortraitId('#saved=p-abc123'), 'p-abc123');
  assert.equal(readSavedPortraitId('#portrait=xyz'), null);
  assert.equal(isLocalhostUrl('http://localhost:5173/#saved=p-1'), true);
  assert.equal(isLocalhostUrl('https://my-portrait.vercel.app/#portrait=abc'), false);

  // Custom audio URL round-trip & scheme validation
  assert.equal(sanitizeAudioUrl('https://cdn.example.com/song.mp3'), 'https://cdn.example.com/song.mp3');
  assert.equal(sanitizeAudioUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeAudioUrl('data:audio/mp3;base64,abc'), undefined);

  const shareWithAudio = createPortraitShareUrl(
    sampleImage,
    samplePeople,
    'https://example.com/app',
    'https://cdn.example.com/song.mp3',
  );
  const decodedWithAudio = readSharedPortrait(new URL(shareWithAudio).hash);
  assert.equal(decodedWithAudio?.audioUrl, 'https://cdn.example.com/song.mp3');

  // Cloud short link (?p=<id>) parsing & generation
  assert.equal(readCloudPortraitId('?p=k7P2m9Qx'), 'k7P2m9Qx');
  assert.equal(readCloudPortraitId('?p=../bad'), null);
  assert.equal(readCloudPortraitId(''), null);
  assert.equal(
    buildCloudPortraitUrl('k7P2m9Qx', 'https://self-potrait.vercel.app/#saved=old'),
    'https://self-potrait.vercel.app/?p=k7P2m9Qx',
  );
});
