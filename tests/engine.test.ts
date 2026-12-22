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
