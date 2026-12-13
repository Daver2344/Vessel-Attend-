import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Row as ExcelWriteRow } from 'write-excel-file/browser';
import {
  ACADEMIC_LEVELS,
  AttendanceSession,
  ChapelSettings,
  Member,
  MemberGender,
  MemberInput,
} from '../types';
import {
  formatDisplayDate,
  getCategoryLabel,
  getGenderLabel,
  getSemesterLabel,
  getStatusLabel,
} from './formatters';

export interface ParsedImportRow {
  rowNumber: number;
  fullName: string;
  academicLevel: string;
  gender: string;
  status: 'valid' | 'duplicate_existing' | 'duplicate_in_file' | 'invalid';
  reason?: string;
}

export interface ImportSheetData {
  rawRows: string[][];
  columnCount: number;
  columnLabels: string[];
  hasHeader: boolean;
  headerRowIndex: number;
  fullNameCol: number;
  levelCol: number; // -1 means None (leave level blank)
  genderCol: number; // -1 means use default gender / panel
}

const VALID_LEVELS = new Set<string>(ACADEMIC_LEVELS);

export function normalizeLevel(
  raw: string,
): { ok: true; value: string } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };
  const match =
    trimmed.match(/^(100|200|300|400|500|600)(?:\s*(?:l|lvl|level))?$/i) ??
    trimmed.match(/^(?:l|lvl|level)\s*(100|200|300|400|500|600)$/i);
  if (!match || !VALID_LEVELS.has(match[1])) {
    return { ok: false };
  }
  return { ok: true, value: match[1] };
}

export function normalizeGender(
  raw: string,
  defaultGender: MemberGender = 'male',
): { ok: true; value: MemberGender } | { ok: false } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { ok: true, value: defaultGender };
  if (
    ['male', 'm', 'boy', 'boys', 'brother', 'bro', 'men', 'male panel'].includes(
      trimmed,
    )
  ) {
    return { ok: true, value: 'male' };
  }
  if (
    [
      'female',
      'f',
      'girl',
      'girls',
      'sister',
      'sis',
      'women',
      'female panel',
    ].includes(trimmed)
  ) {
    return { ok: true, value: 'female' };
  }
  return { ok: false };
}

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerCsvDownload(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseDelimitedLine(line: string, delimiter: ',' | '\t'): string[] {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
}

function normalizeHeaderName(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

interface ColumnMap {
  fullName: number;
  academicLevel: number;
  gender: number;
  hasHeader: boolean;
  headerRowIndex: number;
}

const SERIAL_HEADERS = new Set([
  'sn',
  'no',
  'num',
  'number',
  'serial',
  'serialno',
  'serialnumber',
  'id',
]);

function columnLooksLikeSerialNumbers(
  rows: string[][],
  colIndex: number,
  startRow: number,
): boolean {
  const sampleEnd = Math.min(rows.length, startRow + 15);
  let nonEmpty = 0;
  let serialMatches = 0;
  for (let i = startRow; i < sampleEnd; i += 1) {
    const val = (rows[i][colIndex] ?? '').trim();
    if (!val) continue;
    nonEmpty += 1;
    if (/^\d{1,4}[.)]?$/.test(val) && !VALID_LEVELS.has(val)) {
      serialMatches += 1;
    }
  }
  return nonEmpty > 0 && serialMatches === nonEmpty;
}

function columnLooksLikeLevels(
  rows: string[][],
  colIndex: number,
  startRow: number,
  excludeCol?: number,
): boolean {
  const sampleEnd = Math.min(rows.length, startRow + 500);
  let nonEmpty = 0;
  let validLevels = 0;
  let identicalToExcluded = 0;

  for (let i = startRow; i < sampleEnd; i += 1) {
    const val = (rows[i][colIndex] ?? '').trim();
    if (!val) continue;
    nonEmpty += 1;
    if (excludeCol !== undefined && val === (rows[i][excludeCol] ?? '').trim()) {
      identicalToExcluded += 1;
    }
    const parsed = normalizeLevel(val);
    if (parsed.ok && parsed.value !== '') {
      validLevels += 1;
    }
  }

  if (nonEmpty === 0) return false;
  if (identicalToExcluded === nonEmpty) return false;
  return validLevels > 0;
}

function columnLooksLikeGenders(
  rows: string[][],
  colIndex: number,
  startRow: number,
  excludeCols: number[],
): boolean {
  const sampleEnd = Math.min(rows.length, startRow + 500);
  let nonEmpty = 0;
  let validGenders = 0;
  let hasExplicitWord = false;

  for (let i = startRow; i < sampleEnd; i += 1) {
    const val = (rows[i][colIndex] ?? '').trim();
    if (!val) continue;
    if (excludeCols.some((c) => val === (rows[i][c] ?? '').trim())) {
      continue;
    }
    nonEmpty += 1;
    const parsed = normalizeGender(val);
    if (parsed.ok) {
      validGenders += 1;
      if (val.length >= 3) {
        hasExplicitWord = true;
      }
    }
  }

  if (nonEmpty === 0) return false;
  return validGenders >= Math.ceil(nonEmpty * 0.7) && (hasExplicitWord || validGenders === nonEmpty);
}

function detectColumns(rows: string[][], columnCount: number): ColumnMap {
  const findCol = (
    normalized: string[],
    aliases: string[],
    excluded: number[] = [],
  ): number => {
    const isExcluded = (idx: number) => excluded.includes(idx);
    const exact = normalized.findIndex(
      (h, idx) => !isExcluded(idx) && aliases.some((alias) => h === alias),
    );
    if (exact !== -1) return exact;
    return normalized.findIndex(
      (h, idx) => !isExcluded(idx) && aliases.some((alias) => h.includes(alias)),
    );
  };

  let headerRowIndex = -1;
  let fullNameIdx = -1;
  let levelIdx = -1;
  let genderIdx = -1;
  let serialIdx = -1;

  const scanLimit = Math.min(rows.length, 8);
  for (let r = 0; r < scanLimit; r += 1) {
    const normalized = (rows[r] ?? []).map(normalizeHeaderName);
    const nameMatch = findCol(normalized, [
      'fullname',
      'membername',
      'studentname',
      'names',
      'name',
    ]);
    const levelMatch = findCol(
      normalized,
      ['academiclevel', 'level', 'lvl', 'class'],
      nameMatch !== -1 ? [nameMatch] : [],
    );
    const genderMatch = findCol(
      normalized,
      ['gender', 'sex', 'panel', 'wing'],
      [nameMatch, levelMatch].filter((v) => v !== -1),
    );
    if (nameMatch !== -1 || levelMatch !== -1 || genderMatch !== -1) {
      headerRowIndex = r;
      fullNameIdx = nameMatch;
      levelIdx = levelMatch;
      genderIdx = genderMatch;
      serialIdx = normalized.findIndex((h) => SERIAL_HEADERS.has(h));
      break;
    }
  }

  const hasHeader = headerRowIndex !== -1;
  const startRow = hasHeader ? headerRowIndex + 1 : 0;

  let resolvedNameCol = fullNameIdx;
  if (resolvedNameCol === -1) {
    for (let col = 0; col < columnCount; col += 1) {
      if (col === levelIdx || col === genderIdx || col === serialIdx) continue;
      if (!columnLooksLikeSerialNumbers(rows, col, startRow)) {
        resolvedNameCol = col;
        break;
      }
    }
    if (resolvedNameCol === -1) {
      resolvedNameCol = levelIdx === 0 && columnCount > 1 ? 1 : 0;
    }
  }

  let resolvedLevelCol = levelIdx;
  if (resolvedLevelCol === -1) {
    for (let col = 0; col < columnCount; col += 1) {
      if (col === resolvedNameCol || col === genderIdx || col === serialIdx) continue;
      if (columnLooksLikeLevels(rows, col, startRow, resolvedNameCol)) {
        resolvedLevelCol = col;
        break;
      }
    }
  }

  let resolvedGenderCol = genderIdx;
  if (resolvedGenderCol === -1) {
    for (let col = 0; col < columnCount; col += 1) {
      if (col === resolvedNameCol || col === resolvedLevelCol || col === serialIdx) {
        continue;
      }
      if (
        columnLooksLikeGenders(rows, col, startRow, [
          resolvedNameCol,
          ...(resolvedLevelCol >= 0 ? [resolvedLevelCol] : []),
        ])
      ) {
        resolvedGenderCol = col;
        break;
      }
    }
  }

  if (resolvedLevelCol === resolvedNameCol) {
    resolvedLevelCol = -1;
  }
  if (resolvedGenderCol === resolvedNameCol || resolvedGenderCol === resolvedLevelCol) {
    resolvedGenderCol = -1;
  }

  return {
    fullName: resolvedNameCol,
    academicLevel: resolvedLevelCol,
    gender: resolvedGenderCol,
    hasHeader,
    headerRowIndex,
  };
}

function buildColumnLabels(
  rows: string[][],
  columnCount: number,
  labelRowIndex: number,
): string[] {
  const sampleRow = rows[labelRowIndex >= 0 ? labelRowIndex : 0] ?? [];
  return Array.from({ length: columnCount }, (_, idx) => {
    const sample = (sampleRow[idx] ?? '').trim();
    const shortSample =
      sample.length > 26 ? `${sample.slice(0, 26)}...` : sample;
    return shortSample
      ? `Column ${idx + 1} (${shortSample})`
      : `Column ${idx + 1}`;
  });
}

function createSheetData(rawRows: string[][]): ImportSheetData | null {
  const nonEmptyRows = rawRows.filter((row) =>
    row.some((cell) => cell.trim() !== ''),
  );
  if (nonEmptyRows.length === 0) return null;

  const columnCount = Math.max(1, ...nonEmptyRows.map((row) => row.length));
  const cols = detectColumns(nonEmptyRows, columnCount);

  return {
    rawRows: nonEmptyRows,
    columnCount,
    columnLabels: buildColumnLabels(
      nonEmptyRows,
      columnCount,
      cols.headerRowIndex,
    ),
    hasHeader: cols.hasHeader,
    headerRowIndex: cols.headerRowIndex,
    fullNameCol: cols.fullName,
    levelCol: cols.academicLevel,
    genderCol: cols.gender,
  };
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function makeDedupeKey(
  fullName: string,
  academicLevel: string,
  gender: MemberGender,
): string {
  return `${fullName.trim().toLowerCase()}::${academicLevel.trim()}::${gender}`;
}

export function revalidateImportRows(
  rows: Array<
    Pick<ParsedImportRow, 'rowNumber' | 'fullName' | 'academicLevel' | 'gender'>
  >,
  existingMembers: Member[],
  defaultGender: MemberGender = 'male',
): ParsedImportRow[] {
  const existingKeys = new Set(
    existingMembers.map((m) =>
      makeDedupeKey(m.fullName, m.academicLevel ?? '', m.gender ?? 'male'),
    ),
  );
  const seenInFile = new Set<string>();

  return rows.map((row) => {
    const fullName = row.fullName.trim();
    const rawLevel = row.academicLevel.trim();
    const rawGender = (row.gender ?? '').trim();
    const parsedLevel = normalizeLevel(rawLevel);
    const parsedGender = normalizeGender(rawGender, defaultGender);

    if (!fullName) {
      return {
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        academicLevel: parsedLevel.ok ? parsedLevel.value : rawLevel,
        gender: parsedGender.ok ? parsedGender.value : rawGender,
        status: 'invalid',
        reason: 'Missing Full Name',
      };
    }

    if (!parsedLevel.ok) {
      return {
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        academicLevel: rawLevel,
        gender: parsedGender.ok ? parsedGender.value : rawGender,
        status: 'invalid',
        reason: 'Choose a valid level (100–600) or clear level',
      };
    }

    if (!parsedGender.ok) {
      return {
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        academicLevel: parsedLevel.value,
        gender: rawGender,
        status: 'invalid',
        reason: 'Gender must be Male or Female',
      };
    }

    const key = makeDedupeKey(fullName, parsedLevel.value, parsedGender.value);
    if (existingKeys.has(key)) {
      return {
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        academicLevel: parsedLevel.value,
        gender: parsedGender.value,
        status: 'duplicate_existing',
        reason: `Already exists in ${getGenderLabel(parsedGender.value)} list`,
      };
    }

    if (seenInFile.has(key)) {
      return {
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        academicLevel: parsedLevel.value,
        gender: parsedGender.value,
        status: 'duplicate_in_file',
        reason: 'Duplicate member in import list',
      };
    }

    seenInFile.add(key);
    return {
      rowNumber: row.rowNumber,
      fullName: row.fullName,
      academicLevel: parsedLevel.value,
      gender: parsedGender.value,
      status: 'valid',
    };
  });
}

export function buildMappedImportRows(
  sheet: ImportSheetData,
  existingMembers: Member[],
  defaultGender: MemberGender = 'male',
): ParsedImportRow[] {
  const startIndex = sheet.hasHeader
    ? sheet.headerRowIndex >= 0
      ? sheet.headerRowIndex + 1
      : 1
    : 0;
  const draftRows: Array<
    Pick<ParsedImportRow, 'rowNumber' | 'fullName' | 'academicLevel' | 'gender'>
  > = [];

  for (let i = startIndex; i < sheet.rawRows.length; i += 1) {
    const row = sheet.rawRows[i];
    const rowNumber = i + 1;
    const fullName = (row[sheet.fullNameCol] ?? '').trim();
    const rawLevel =
      sheet.levelCol >= 0 ? (row[sheet.levelCol] ?? '').trim() : '';
    const rawGender =
      sheet.genderCol >= 0 ? (row[sheet.genderCol] ?? '').trim() : '';

    draftRows.push({
      rowNumber,
      fullName,
      academicLevel: rawLevel,
      gender: rawGender,
    });
  }

  return revalidateImportRows(draftRows, existingMembers, defaultGender);
}

export function buildImportPreviewRows(
  rawRows: string[][],
  existingMembers: Member[],
  defaultGender: MemberGender = 'male',
): ParsedImportRow[] {
  const sheet = createSheetData(rawRows);
  if (!sheet) return [];
  return buildMappedImportRows(sheet, existingMembers, defaultGender);
}

export const MAX_BULK_MEMBERS = 500;

function stripBulletAndSerial(raw: string): { serial?: string; text: string } {
  const withoutBullet = raw.replace(/^[\u2022•*-](?=\s|\d)\s*/, '').trim();
  const serialMatch = withoutBullet.match(/^(\d{1,4})[.)]\s+(.+)$/);
  if (serialMatch && /[a-zA-Z]/.test(serialMatch[2])) {
    return { serial: serialMatch[1], text: serialMatch[2].trim() };
  }
  return { text: withoutBullet };
}

function splitInlineNameLevelGender(
  text: string,
): { name: string; level: string; gender: string } | null {
  let working = text.trim();
  let gender = '';

  const genderDelimiterMatch = working.match(
    /^(.+?)\s*(?:[-–|]\s*|\(\s*)(male|female|brother|sister|bro|sis)\s*\)?$/i,
  );
  const genderWordMatch =
    !genderDelimiterMatch &&
    working.match(/^([a-zA-Z][a-zA-Z0-9\s.'()-]+?)\s+(male|female)$/i);

  const gMatch = genderDelimiterMatch ?? genderWordMatch;
  if (gMatch && /[a-zA-Z]/.test(gMatch[1])) {
    const parsed = normalizeGender(gMatch[2]);
    if (parsed.ok) {
      working = gMatch[1].trim();
      gender = parsed.value;
    }
  }

  const delimitedLevel = working.match(
    /^(.+?)\s*(?:[-–|]\s*|\(\s*)((?:100|200|300|400|500|600)(?:\s*(?:l|lvl|level))?)\s*\)?$/i,
  );
  const suffixedLevel =
    !delimitedLevel &&
    working.match(
      /^([a-zA-Z][a-zA-Z\s.'-]+?)\s+((?:100|200|300|400|500|600)\s*(?:l|lvl|level))$/i,
    );
  const levelMatch = delimitedLevel ?? suffixedLevel;

  let level = '';
  if (levelMatch && /[a-zA-Z]/.test(levelMatch[1])) {
    working = levelMatch[1].trim();
    level = levelMatch[2].trim();
  }

  if (!level && !gender) return null;
  return { name: working, level, gender };
}

function parseSingleEntryToCells(rawText: string): string[] {
  const { serial, text: cleaned } = stripBulletAndSerial(rawText);
  const inline = splitInlineNameLevelGender(cleaned);
  if (!inline) {
    return serial ? [serial, cleaned] : [cleaned];
  }
  const cells: string[] = [];
  if (serial) cells.push(serial);
  cells.push(inline.name);
  if (inline.level || inline.gender) {
    cells.push(inline.level);
  }
  if (inline.gender) {
    cells.push(inline.gender);
  }
  return cells;
}

function parseTextToRows(text: string): string[][] {
  const rawLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];

  // Handle single-line comma- or semicolon-separated list of names (e.g. "John Doe, Jane Doe, Mary Smith")
  if (rawLines.length === 1 && !rawLines[0].includes('\t')) {
    const separator = rawLines[0].includes(';') ? ';' : ',';
    if (rawLines[0].includes(separator)) {
      const splitParts =
        separator === ';'
          ? rawLines[0]
              .split(';')
              .map((p) => p.trim())
              .filter(Boolean)
          : parseDelimitedLine(rawLines[0], ',').filter(Boolean);

      const secondIsLevel =
        splitParts.length >= 2 &&
        (normalizeLevel(splitParts[1]).ok && splitParts[1] !== ''
          ? true
          : /level|class/i.test(splitParts[1]));
      const secondIsGender =
        splitParts.length === 2 &&
        ['male', 'female', 'm', 'f', 'brother', 'sister'].includes(
          splitParts[1].toLowerCase(),
        );
      const thirdIsGender =
        splitParts.length === 3 &&
        ['male', 'female', 'm', 'f', 'brother', 'sister'].includes(
          splitParts[2].toLowerCase(),
        );
      const looksLikeHeaderPair =
        splitParts.length >= 2 &&
        splitParts.some((p) =>
          /^(full\s*name|name|level|gender|sex|s\/n)$/i.test(p),
        );

      if (
        splitParts.length >= 2 &&
        !secondIsLevel &&
        !secondIsGender &&
        !thirdIsGender &&
        !looksLikeHeaderPair
      ) {
        return splitParts.map((part) => parseSingleEntryToCells(part));
      }
    }
  }

  const delimiter: ',' | '\t' = rawLines[0].includes('\t') ? '\t' : ',';
  const rows: string[][] = [];

  for (const line of rawLines) {
    if (delimiter === ',' && !line.includes(',') && line.includes(';')) {
      const semiParts = line
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean);
      for (const part of semiParts) {
        rows.push(parseSingleEntryToCells(part));
      }
      continue;
    }

    const parsed = parseDelimitedLine(line, delimiter);
    if (parsed.length === 1) {
      rows.push(parseSingleEntryToCells(parsed[0]));
    } else {
      rows.push(parsed);
    }
  }

  return rows;
}

export function extractImportText(text: string): ImportSheetData | null {
  const rows = parseTextToRows(text);
  return createSheetData(rows);
}

export interface BulkPastedSummary {
  sheet: ImportSheetData | null;
  rows: ParsedImportRow[];
  validInputs: MemberInput[];
  totalCount: number;
  validCount: number;
  maleCount: number;
  femaleCount: number;
  duplicateCount: number;
  invalidCount: number;
  exceedsLimit: boolean;
}

export function parseBulkPastedMembers(
  text: string,
  defaultLevel: string,
  defaultGender: MemberGender,
  existingMembers: Member[],
): BulkPastedSummary {
  const sheet = extractImportText(text);
  if (!sheet) {
    return {
      sheet: null,
      rows: [],
      validInputs: [],
      totalCount: 0,
      validCount: 0,
      maleCount: 0,
      femaleCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
      exceedsLimit: false,
    };
  }

  const mapped = buildMappedImportRows(sheet, existingMembers, defaultGender);
  const withDefaultLevel = defaultLevel
    ? revalidateImportRows(
        mapped.map((row) =>
          row.academicLevel ? row : { ...row, academicLevel: defaultLevel },
        ),
        existingMembers,
        defaultGender,
      )
    : mapped;

  let validCount = 0;
  let maleCount = 0;
  let femaleCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;

  for (const row of withDefaultLevel) {
    if (row.status === 'valid') {
      validCount += 1;
      if (row.gender === 'female') femaleCount += 1;
      else maleCount += 1;
    } else if (
      row.status === 'duplicate_existing' ||
      row.status === 'duplicate_in_file'
    ) {
      duplicateCount += 1;
    } else {
      invalidCount += 1;
    }
  }

  return {
    sheet,
    rows: withDefaultLevel,
    validInputs: toValidMemberInputs(withDefaultLevel, defaultGender),
    totalCount: withDefaultLevel.length,
    validCount,
    maleCount,
    femaleCount,
    duplicateCount,
    invalidCount,
    exceedsLimit:
      withDefaultLevel.length > MAX_BULK_MEMBERS || validCount > MAX_BULK_MEMBERS,
  };
}

export async function extractImportFile(
  file: File,
): Promise<ImportSheetData | null> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    const sheetRows = await readSheet(file);
    const stringRows = sheetRows.map((row) => row.map(cellToString));
    return createSheetData(stringRows);
  }

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    return extractImportText(text);
  }

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const { extractPdfRows } = await import('./pdfImport');
    const pdfRows = await extractPdfRows(file);
    return createSheetData(pdfRows);
  }

  throw new Error('Please upload an Excel (.xlsx), CSV (.csv), or PDF (.pdf) file.');
}

export function parseImportText(
  text: string,
  existingMembers: Member[],
  defaultGender: MemberGender = 'male',
): ParsedImportRow[] {
  const sheet = extractImportText(text);
  if (!sheet) return [];
  return buildMappedImportRows(sheet, existingMembers, defaultGender);
}

export async function parseImportFile(
  file: File,
  existingMembers: Member[],
  defaultGender: MemberGender = 'male',
): Promise<ParsedImportRow[]> {
  const sheet = await extractImportFile(file);
  if (!sheet) return [];
  return buildMappedImportRows(sheet, existingMembers, defaultGender);
}

export function toValidMemberInputs(
  rows: ParsedImportRow[],
  defaultGender: MemberGender = 'male',
): MemberInput[] {
  return rows
    .filter((row) => row.status === 'valid')
    .map((row) => {
      const parsedGender = normalizeGender(row.gender, defaultGender);
      return {
        fullName: row.fullName.trim(),
        academicLevel: row.academicLevel || undefined,
        gender: parsedGender.ok ? parsedGender.value : defaultGender,
        isActive: true,
      };
    });
}

export function downloadMemberTemplateCsv(): void {
  triggerCsvDownload('morning-flame-members-template.csv', [
    ['Full Name', 'Level', 'Gender'],
    ['', '', ''],
  ]);
}

export async function downloadMemberTemplateXlsx(): Promise<void> {
  const headerRow: ExcelWriteRow = [
    { value: 'Full Name', fontWeight: 'bold' },
    { value: 'Level', fontWeight: 'bold' },
    { value: 'Gender', fontWeight: 'bold' },
  ];
  const guideRow: ExcelWriteRow = [
    { value: '', type: String },
    { value: '', type: String },
    { value: '', type: String },
  ];
  await writeXlsxFile([headerRow, guideRow], {
    sheet: 'Members Template',
    columns: [{ width: 30 }, { width: 16 }, { width: 14 }],
  }).toFile('morning-flame-members-template.xlsx');
}

export function exportMembersCsv(
  members: Member[],
  panel?: MemberGender,
): void {
  const rows: string[][] = [
    ['Full Name', 'Level', 'Gender', 'Status'],
    ...members.map((m) => [
      m.fullName,
      m.academicLevel ?? '',
      getGenderLabel(m.gender),
      m.isActive ? 'Active' : 'Inactive',
    ]),
  ];
  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = panel ? `-${panel}` : '';
  triggerCsvDownload(`morning-flame-members${suffix}-${dateStamp}.csv`, rows);
}

export async function exportMembersXlsx(
  members: Member[],
  panel?: MemberGender,
): Promise<void> {
  const headerRow: ExcelWriteRow = [
    { value: 'Full Name', fontWeight: 'bold' },
    { value: 'Level', fontWeight: 'bold' },
    { value: 'Gender', fontWeight: 'bold' },
    { value: 'Status', fontWeight: 'bold' },
  ];

  const dataRows: ExcelWriteRow[] = members.map((m) => [
    { value: m.fullName, type: String },
    { value: m.academicLevel ?? '', type: String },
    { value: getGenderLabel(m.gender), type: String },
    { value: m.isActive ? 'Active' : 'Inactive', type: String },
  ]);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = panel ? `-${panel}` : '';
  await writeXlsxFile([headerRow, ...dataRows], {
    sheet: panel ? `${getGenderLabel(panel)} Members` : 'Members',
    columns: [{ width: 30 }, { width: 14 }, { width: 12 }, { width: 14 }],
  }).toFile(`morning-flame-members${suffix}-${dateStamp}.xlsx`);
}

export function exportAttendanceCsv(
  sessions: AttendanceSession[],
  members: Member[],
  settings: ChapelSettings,
  panel?: MemberGender,
): void {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const semesterLabel = getSemesterLabel(
    settings.semesterNumber,
    settings.semesterName,
  );
  const rows: string[][] = [
    [
      'Date',
      'Semester',
      'Panel',
      'Gathering',
      'Description',
      'Full Name',
      'Level',
      'Gender',
      'Status',
    ],
  ];

  for (const session of sessions) {
    const categoryLabel = getCategoryLabel(session.category);
    const displayDate = formatDisplayDate(session.date, settings.dateFormat);
    const panelLabel = getGenderLabel(session.panel);
    for (const [memberId, status] of Object.entries(session.records)) {
      const member = memberMap.get(memberId);
      if (!member) continue;
      rows.push([
        displayDate,
        semesterLabel,
        panelLabel,
        categoryLabel,
        session.description ?? '',
        member.fullName,
        member.academicLevel ?? '',
        getGenderLabel(member.gender),
        getStatusLabel(status),
      ]);
    }
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = getAttendanceExportSuffix(sessions, panel);
  triggerCsvDownload(`morning-flame-records${suffix}-${dateStamp}.csv`, rows);
}

function getAttendanceExportSuffix(
  sessions: AttendanceSession[],
  panel?: MemberGender,
): string {
  if (sessions.length !== 1) return panel ? `-${panel}` : '';

  const [session] = sessions;
  const category = getCategoryLabel(session.category)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const sessionId = session.id.slice(-8).replace(/[^a-z0-9]/gi, '');
  return `-${panel ?? session.panel}-${session.date}-${category}${sessionId ? `-${sessionId}` : ''}`;
}

export async function exportAttendanceXlsx(
  sessions: AttendanceSession[],
  members: Member[],
  settings: ChapelSettings,
  panel?: MemberGender,
): Promise<void> {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const semesterLabel = getSemesterLabel(
    settings.semesterNumber,
    settings.semesterName,
  );
  const headerRow: ExcelWriteRow = [
    { value: 'Date', fontWeight: 'bold' },
    { value: 'Semester', fontWeight: 'bold' },
    { value: 'Panel', fontWeight: 'bold' },
    { value: 'Gathering', fontWeight: 'bold' },
    { value: 'Description', fontWeight: 'bold' },
    { value: 'Full Name', fontWeight: 'bold' },
    { value: 'Level', fontWeight: 'bold' },
    { value: 'Gender', fontWeight: 'bold' },
    { value: 'Status', fontWeight: 'bold' },
  ];

  const dataRows: ExcelWriteRow[] = [];
  for (const session of sessions) {
    const categoryLabel = getCategoryLabel(session.category);
    const displayDate = formatDisplayDate(session.date, settings.dateFormat);
    const panelLabel = getGenderLabel(session.panel);
    for (const [memberId, status] of Object.entries(session.records)) {
      const member = memberMap.get(memberId);
      if (!member) continue;
      dataRows.push([
        { value: displayDate, type: String },
        { value: semesterLabel, type: String },
        { value: panelLabel, type: String },
        { value: categoryLabel, type: String },
        { value: session.description ?? '', type: String },
        { value: member.fullName, type: String },
        { value: member.academicLevel ?? '', type: String },
        { value: getGenderLabel(member.gender), type: String },
        { value: getStatusLabel(status), type: String },
      ]);
    }
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = getAttendanceExportSuffix(sessions, panel);
  await writeXlsxFile([headerRow, ...dataRows], {
    sheet: panel ? `${getGenderLabel(panel)} Attendance` : 'Attendance Records',
    columns: [
      { width: 14 },
      { width: 22 },
      { width: 12 },
      { width: 20 },
      { width: 24 },
      { width: 28 },
      { width: 12 },
      { width: 12 },
      { width: 12 },
    ],
  }).toFile(`morning-flame-records${suffix}-${dateStamp}.xlsx`);
}
