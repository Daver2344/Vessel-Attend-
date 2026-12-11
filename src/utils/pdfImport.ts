import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PositionedText {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

interface MergedCell {
  text: string;
  x: number;
}

function isPageNoiseLine(cells: string[]): boolean {
  const joined = cells.join(' ').trim();
  if (!joined) return true;
  if (/^page\s+\d+(?:\s+of\s+\d+)?$/i.test(joined)) return true;
  if (/^\d+\s*\/\s*\d+$/.test(joined)) return true;
  return false;
}

function detectSectionGenderHeading(cells: string[]): 'Male' | 'Female' | null {
  const joined = cells
    .join(' ')
    .replace(/[:\-–|()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!joined) return null;
  if (
    /^(?:female|females|female\s+(?:members?|list|roll|roster|panel|students?|wing|section|fellowship)|sisters(?:\s+(?:list|members?))?|women(?:\s+(?:list|members?))?)$/.test(
      joined,
    )
  ) {
    return 'Female';
  }
  if (
    /^(?:male|males|male\s+(?:members?|list|roll|roster|panel|students?|wing|section|fellowship)|brothers(?:\s+(?:list|members?))?|men(?:\s+(?:list|members?))?)$/.test(
      joined,
    )
  ) {
    return 'Male';
  }
  return null;
}

function splitTrailingGender(text: string): { text: string; gender?: 'Male' | 'Female' } {
  const delimitedMatch = text.match(
    /^(.+?)\s*(?:[-–|,]\s*|\(\s*)(male|female|m|f|brother|sister|bro|sis)\s*\)?$/i,
  );
  if (delimitedMatch && /[a-zA-Z]/.test(delimitedMatch[1])) {
    const raw = delimitedMatch[2].toLowerCase();
    const gender = ['female', 'f', 'sister', 'sis'].includes(raw) ? 'Female' : 'Male';
    return { text: delimitedMatch[1].trim(), gender };
  }

  const wordMatch = text.match(/^([a-zA-Z][a-zA-Z0-9\s.'()-]+?)\s+(male|female)$/i);
  if (wordMatch && /[a-zA-Z]/.test(wordMatch[1])) {
    const gender = wordMatch[2].toLowerCase() === 'female' ? 'Female' : 'Male';
    return { text: wordMatch[1].trim(), gender };
  }

  return { text };
}

function cleanSingleColumnRow(cells: string[]): string[] {
  if (cells.length !== 1) return cells;
  let line = cells[0].trim();
  if (!line) return [];

  // Split leading serial numbers such as "1. John Doe" or "12) John Doe"
  const serialMatch = line.match(/^(\d{1,4})[.)]\s+(.+)$/);
  let serialPrefix: string | null = null;
  if (serialMatch && /[a-zA-Z]/.test(serialMatch[2])) {
    serialPrefix = serialMatch[1];
    line = serialMatch[2].trim();
  }

  // Extract trailing gender if present (e.g. "Jane Doe - 200L - Female" or "Jane Doe (Female)")
  const genderSplit = splitTrailingGender(line);
  line = genderSplit.text;

  // Split trailing level markers on single-line rosters such as "John Doe - 200L" or "John Doe (300 Level)"
  const trailingLevelMatch = line.match(
    /^(.+?)\s*(?:[-–|,]\s*|\(\s*)((?:100|200|300|400|500|600)(?:\s*(?:l|lvl|level))?)\s*\)?$/i,
  );
  const spaceLevelMatch =
    !trailingLevelMatch &&
    line.match(
      /^([a-zA-Z][a-zA-Z\s.'-]+?)\s+((?:100|200|300|400|500|600)(?:\s*(?:l|lvl|level))?)$/i,
    );

  const levelSplit = trailingLevelMatch ?? spaceLevelMatch;
  let namePart = line;
  let levelPart = '';
  if (levelSplit && /[a-zA-Z]/.test(levelSplit[1])) {
    namePart = levelSplit[1].trim();
    levelPart = levelSplit[2].trim();
  }

  const row: string[] = [];
  if (serialPrefix) row.push(serialPrefix);
  row.push(namePart);
  if (levelPart || genderSplit.gender) {
    row.push(levelPart);
  }
  if (genderSplit.gender) {
    row.push(genderSplit.gender);
  }
  return row;
}

function groupItemsIntoRows(items: PositionedText[]): MergedCell[][] {
  if (items.length === 0) return [];

  const sorted = [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > 3) return b.y - a.y;
    return a.x - b.x;
  });

  const rawLines: PositionedText[][] = [];
  let currentLine: PositionedText[] = [];
  let currentY = sorted[0].y;
  let currentFont = sorted[0].fontSize;

  for (const item of sorted) {
    const yTolerance = Math.max(3.5, Math.min(currentFont, item.fontSize) * 0.45);
    if (currentLine.length === 0 || Math.abs(item.y - currentY) <= yTolerance) {
      currentLine.push(item);
      if (currentLine.length === 1) {
        currentY = item.y;
        currentFont = item.fontSize;
      }
    } else {
      rawLines.push(currentLine);
      currentLine = [item];
      currentY = item.y;
      currentFont = item.fontSize;
    }
  }
  if (currentLine.length > 0) {
    rawLines.push(currentLine);
  }

  return rawLines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      const cells: MergedCell[] = [];
      let activeText = line[0].str;
      let activeX = line[0].x;
      let prevEnd = line[0].x + Math.max(line[0].width, 0);
      let activeFont = line[0].fontSize;

      for (let i = 1; i < line.length; i += 1) {
        const item = line[i];
        const gap = item.x - prevEnd;
        const columnGapThreshold = Math.max(14, activeFont * 1.3);

        if (gap > columnGapThreshold) {
          const trimmed = activeText.trim();
          if (trimmed) {
            cells.push({ text: trimmed, x: activeX });
          }
          activeText = item.str;
          activeX = item.x;
          activeFont = item.fontSize;
        } else {
          const needsSpace =
            gap > Math.max(1.2, activeFont * 0.14) &&
            !activeText.endsWith(' ') &&
            !item.str.startsWith(' ');
          activeText += (needsSpace ? ' ' : '') + item.str;
        }
        prevEnd = Math.max(prevEnd, item.x + Math.max(item.width, 0));
      }

      const lastTrimmed = activeText.trim();
      if (lastTrimmed) {
        cells.push({ text: lastTrimmed, x: activeX });
      }
      return cells;
    })
    .filter((cells) => cells.length > 0);
}

function alignRowsToColumns(cellRows: MergedCell[][]): string[][] {
  const multiCellRows = cellRows.filter((row) => row.length >= 2);
  if (multiCellRows.length === 0) {
    return cellRows
      .map((row) => cleanSingleColumnRow(row.map((c) => c.text)))
      .filter((row) => row.length > 0 && !isPageNoiseLine(row));
  }

  // Cluster column start X positions across multi-cell rows on the page
  const allXs = multiCellRows
    .flatMap((row) => row.map((c) => c.x))
    .sort((a, b) => a - b);

  const anchors: number[] = [];
  const clusterCounts: number[] = [];
  const bucketTolerance = 22;

  for (const x of allXs) {
    let matchedIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < anchors.length; i += 1) {
      const dist = Math.abs(x - anchors[i]);
      if (dist <= bucketTolerance && dist < bestDist) {
        bestDist = dist;
        matchedIdx = i;
      }
    }
    if (matchedIdx === -1) {
      anchors.push(x);
      clusterCounts.push(1);
    } else {
      const count = clusterCounts[matchedIdx];
      anchors[matchedIdx] = (anchors[matchedIdx] * count + x) / (count + 1);
      clusterCounts[matchedIdx] = count + 1;
    }
  }

  const orderedAnchors = anchors
    .map((x, idx) => ({ x, count: clusterCounts[idx] }))
    .filter((a) => a.count >= 1)
    .sort((a, b) => a.x - b.x)
    .map((a) => a.x);

  const mapped: string[][] = [];
  for (const row of cellRows) {
    if (row.length === 1) {
      const single = cleanSingleColumnRow([row[0].text]);
      if (single.length > 0 && !isPageNoiseLine(single)) {
        mapped.push(single);
      }
      continue;
    }

    const aligned = new Array<string>(orderedAnchors.length).fill('');
    for (const cell of row) {
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < orderedAnchors.length; c += 1) {
        const dist = Math.abs(cell.x - orderedAnchors[c]);
        if (dist < bestDist) {
          bestDist = dist;
          bestCol = c;
        }
      }
      aligned[bestCol] = aligned[bestCol]
        ? `${aligned[bestCol]} ${cell.text}`.trim()
        : cell.text;
    }

    if (!isPageNoiseLine(aligned)) {
      mapped.push(aligned);
    }
  }

  return mapped;
}

export async function extractPdfRows(file: File): Promise<string[][]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  });
  const pdf = await loadingTask.promise;

  const allRows: string[][] = [];
  let totalItems = 0;
  let firstHeaderSignature = '';
  let activeSectionGender: 'Male' | 'Female' | null = null;
  let usedSectionHeadings = false;

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const positioned: PositionedText[] = [];

      for (const rawItem of content.items) {
        if (!('str' in rawItem)) continue;
        const str = rawItem.str;
        if (!str || !str.trim()) continue;
        const transform = rawItem.transform;
        const fontSize = Math.hypot(transform[0], transform[1]) || 10;
        positioned.push({
          str,
          x: transform[4],
          y: transform[5],
          width: rawItem.width ?? 0,
          fontSize,
        });
      }

      totalItems += positioned.length;
      if (positioned.length === 0) continue;

      const cellRows = groupItemsIntoRows(positioned);
      const pageRows = alignRowsToColumns(cellRows);
      if (pageRows.length === 0) continue;

      const filteredPageRows: string[][] = [];
      for (let idx = 0; idx < pageRows.length; idx += 1) {
        const row = pageRows[idx];
        const sectionHeading = detectSectionGenderHeading(row);
        if (sectionHeading) {
          activeSectionGender = sectionHeading;
          usedSectionHeadings = true;
          continue;
        }

        if (pageNum === 1) {
          if (!firstHeaderSignature && row.some((c) => /name|level|class|gender|sex/i.test(c))) {
            firstHeaderSignature = row.map((c) => c.trim().toLowerCase()).join('|');
          }
        } else if (idx <= 2 && firstHeaderSignature) {
          const sig = row.map((c) => c.trim().toLowerCase()).join('|');
          if (sig === firstHeaderSignature) {
            continue;
          }
        }

        if (activeSectionGender) {
          const hasGenderCell = row.some((cell) =>
            /^(male|female|gender|sex)$/i.test(cell.trim()),
          );
          if (!hasGenderCell) {
            filteredPageRows.push([...row, activeSectionGender]);
            continue;
          }
        }

        filteredPageRows.push(row);
      }

      allRows.push(...filteredPageRows);
    }
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }

  if (totalItems === 0) {
    throw new Error(
      'No selectable text was found in this PDF (it may be a scanned image). Please upload a text-based PDF, Excel (.xlsx), or CSV file, or paste the names directly.',
    );
  }

  if (usedSectionHeadings && allRows.length > 0) {
    const maxCols = Math.max(...allRows.map((r) => r.length));
    return allRows.map((r) => {
      if (r.length >= maxCols) return r;
      const last = r[r.length - 1];
      if (last === 'Male' || last === 'Female') {
        const padded = [...r.slice(0, -1)];
        while (padded.length < maxCols - 1) padded.push('');
        padded.push(last);
        return padded;
      }
      return r;
    });
  }

  return allRows;
}
