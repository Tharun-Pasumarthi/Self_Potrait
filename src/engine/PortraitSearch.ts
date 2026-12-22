export interface PortraitGlyphs {
  count: number;
  nx: Float32Array;
  ny: Float32Array;
  cwNorm: Float32Array;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  a: Uint8Array;
  lum: Uint8Array;
  chars: string[];
  personIndices: Uint16Array;
  rowHeightNorm: number;
  fontSizeNorm: number;
}

export interface NameOccurrence {
  nx: number;
  ny: number;
  startIdx: number;
  endIdx: number;
  completeness: number;
  avgLum: number;
}

/**
 * Finds all placements of a specific person inside the woven portrait glyphs,
 * ranked so complete, well-lit occurrences appear first.
 */
export function findNameOccurrences(
  glyphs: PortraitGlyphs,
  personIndex: number,
  expectedLength: number,
): NameOccurrence[] {
  const occurrences: NameOccurrence[] = [];
  const safeExpected = Math.max(1, expectedLength);

  let i = 0;
  while (i < glyphs.count) {
    if (glyphs.personIndices[i] !== personIndex) {
      i++;
      continue;
    }

    const start = i;
    const rowY = glyphs.ny[start];
    let end = start;
    let sumX = 0;
    let sumLum = 0;
    let count = 0;

    while (
      end < glyphs.count &&
      glyphs.personIndices[end] === personIndex &&
      Math.abs(glyphs.ny[end] - rowY) < 0.002 &&
      (end === start || glyphs.nx[end] - glyphs.nx[end - 1] < 0.04)
    ) {
      sumX += glyphs.nx[end] + glyphs.cwNorm[end] * 0.5;
      sumLum += glyphs.lum[end] / 255;
      count++;
      end++;
    }

    if (count >= Math.min(3, safeExpected)) {
      occurrences.push({
        nx: sumX / count,
        ny: rowY,
        startIdx: start,
        endIdx: end - 1,
        completeness: Math.min(1, count / safeExpected),
        avgLum: sumLum / count,
      });
    }

    i = end;
  }

  occurrences.sort((a, b) => {
    const scoreA = a.completeness * 2.0 + a.avgLum * 0.7;
    const scoreB = b.completeness * 2.0 + b.avgLum * 0.7;
    return scoreB - scoreA;
  });

  return occurrences;
}
