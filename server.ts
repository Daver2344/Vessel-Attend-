import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type AttendanceStatus = 'present' | 'absent' | 'excused';
type ServiceCategory = 'morning_devotion' | 'chapel_service' | 'other';
type MemberGender = 'male' | 'female';
type ThemeMode = 'light' | 'dark';
type DateFormatOption = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY';

interface ChapelSettingsDTO {
  chapelName: string;
  appName: string;
  logoUrl: string;
  theme: ThemeMode;
  dateFormat: DateFormatOption;
  semesterNumber: '1' | '2';
  semesterName: string;
}

interface MemberDTO {
  id: string;
  fullName: string;
  academicLevel: string;
  gender: MemberGender;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AttendanceSessionDTO {
  id: string;
  category: ServiceCategory;
  panel: MemberGender;
  date: string;
  description: string;
  records: Record<string, AttendanceStatus>;
  recordVersions?: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

interface MemberRow {
  id: string;
  full_name: string;
  academic_level: string | null;
  gender?: string | null;
  is_active: boolean | null;
  created_at: string | null;
  updated_at: string | null;
}

interface SessionRow {
  id: string;
  category: ServiceCategory;
  panel?: string | null;
  session_date: string;
  description: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface RecordRow {
  id: string;
  session_id: string;
  member_id: string;
  status: AttendanceStatus;
  marked_at: string | null;
  updated_at: string | null;
  version?: number | null;
}

interface RecordVersionRow {
  session_id: string;
  member_id: string;
  version: number;
  status: AttendanceStatus | null;
  updated_at?: string | null;
}

interface SettingsRow {
  id: string;
  chapel_name: string;
  app_name: string;
  logo_url: string | null;
  theme: ThemeMode;
  date_format: DateFormatOption;
  semester_number?: string | null;
  semester_name?: string | null;
}

const DEFAULT_SETTINGS: ChapelSettingsDTO = {
  chapelName: 'Chapel',
  appName: 'Morning Flame',
  logoUrl: '',
  theme: 'light',
  dateFormat: 'YYYY-MM-DD',
  semesterNumber: '1',
  semesterName: 'Harmattan Semester',
};

const APP_ACCESS_COOKIE = 'vhm_app_access';
const APP_ACCESS_TTL_SECONDS = 60 * 60 * 24 * 30;
const APP_ACCESS_MIN_PASSWORD_LENGTH = 20;

function getAppAccessPassword(): string {
  const value = cleanEnvSecret(process.env.APP_ACCESS_PASSWORD);
  return value.length >= APP_ACCESS_MIN_PASSWORD_LENGTH ? value : '';
}

function getAppAccessCookie(req: express.Request): string | undefined {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === APP_ACCESS_COOKIE) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}

function makeAppAccessSignature(expiresAt: string, password: string): string {
  return crypto.createHmac('sha256', password).update(expiresAt).digest('base64url');
}

function getValidAppAccessExpiry(req: express.Request): number | null {
  const password = getAppAccessPassword();
  const token = getAppAccessCookie(req);
  if (!password || !token) return null;
  const [expiresAt, suppliedSignature, extra] = token.split('.');
  if (!expiresAt || !suppliedSignature || extra !== undefined) return null;
  const expires = Number(expiresAt);
  if (!Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) return null;
  const expected = Buffer.from(makeAppAccessSignature(expiresAt, password), 'base64url');
  const supplied = Buffer.from(suppliedSignature, 'base64url');
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)
    ? expires
    : null;
}

function hasAppAccess(req: express.Request): boolean {
  return getValidAppAccessExpiry(req) !== null;
}

function setAppAccessCookie(res: express.Response, expiresAt: number): void {
  const password = getAppAccessPassword();
  const expires = String(expiresAt);
  const token = `${expires}.${makeAppAccessSignature(expires, password)}`;
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  res.setHeader(
    'Set-Cookie',
    `${APP_ACCESS_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${APP_ACCESS_TTL_SECONDS}${secure ? '; Secure' : ''}`,
  );
}

function clearAppAccessCookie(res: express.Response): void {
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  res.setHeader('Set-Cookie', `${APP_ACCESS_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`);
}

const VALID_CATEGORIES = new Set<ServiceCategory>([
  'morning_devotion',
  'chapel_service',
  'other',
]);

const VALID_STATUSES = new Set<AttendanceStatus>(['present', 'absent', 'excused']);
const VALID_THEMES = new Set<ThemeMode>(['light', 'dark']);
const VALID_DATE_FORMATS = new Set<DateFormatOption>([
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
]);

function cleanEnvSecret(raw: string | undefined): string {
  if (!raw) return '';
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

interface ResolvedSupabaseConfig {
  client: SupabaseClient | null;
  configured: boolean;
  configError?: string;
}

function isPublicAnonKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
      ) as { role?: string };
      if (payload.role === 'anon') return true;
    } catch {
      return false;
    }
  }
  return false;
}

function resolveSupabaseAdmin(): ResolvedSupabaseConfig {
  const rawUrl = cleanEnvSecret(process.env.SUPABASE_URL);
  const serviceRoleKey = cleanEnvSecret(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!rawUrl || !serviceRoleKey) {
    return { client: null, configured: false };
  }

  if (isPublicAnonKey(serviceRoleKey)) {
    return {
      client: null,
      configured: false,
      configError:
        'SUPABASE_SERVICE_ROLE_KEY is currently set to your public/anon key. Update SUPABASE_SERVICE_ROLE_KEY in Secrets to your Secret key (sb_secret_... or service_role key).',
    };
  }

  const withProtocol = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return {
      client: null,
      configured: false,
      configError:
        'SUPABASE_URL is not a valid URL. Use your Supabase Project URL (https://<project-ref>.supabase.co) from Project Settings -> Data API.',
    };
  }

  if (
    parsed.hostname === 'supabase.com' &&
    parsed.pathname.startsWith('/dashboard')
  ) {
    return {
      client: null,
      configured: false,
      configError:
        'SUPABASE_URL is set to a Supabase Dashboard page URL. Replace it with your Project API URL (https://<project-ref>.supabase.co) from Project Settings -> Data API.',
    };
  }

  const normalizedOrigin = parsed.origin;
  const client = createClient(normalizedOrigin, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return { client, configured: true };
}

function getSupabaseAdmin(): SupabaseClient | null {
  return resolveSupabaseAdmin().client;
}

const VALID_ACADEMIC_LEVELS = new Set(['100', '200', '300', '400', '500', '600']);

function normalizeAcademicLevel(value: unknown): { ok: true; value: string } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: '' };
  const raw = String(value).trim();
  if (!raw) return { ok: true, value: '' };
  const match =
    raw.match(/^(100|200|300|400|500|600)(?:\s*(?:l|lvl|level))?$/i) ??
    raw.match(/^(?:l|lvl|level)\s*(100|200|300|400|500|600)$/i);
  if (!match || !VALID_ACADEMIC_LEVELS.has(match[1])) {
    return { ok: false };
  }
  return { ok: true, value: match[1] };
}

function normalizeMemberGender(
  value: unknown,
  defaultGender: MemberGender = 'male',
): { ok: true; value: MemberGender } | { ok: false } {
  if (value === undefined || value === null) {
    return { ok: true, value: defaultGender };
  }
  const raw = String(value).trim().toLowerCase();
  if (!raw) {
    return { ok: true, value: defaultGender };
  }
  if (['male', 'm', 'boy', 'boys', 'brother', 'bro', 'men', 'male panel'].includes(raw)) {
    return { ok: true, value: 'male' };
  }
  if (['female', 'f', 'girl', 'girls', 'sister', 'sis', 'women', 'female panel'].includes(raw)) {
    return { ok: true, value: 'female' };
  }
  return { ok: false };
}

function normalizeMemberDedupeKey(
  fullName: string,
  academicLevel: string,
  gender: MemberGender,
): string {
  return `${fullName.trim().toLowerCase()}::${academicLevel.trim()}::${gender}`;
}

const REGISTRY_ROW_ID = 'member_gender_registry';

interface PanelRegistryData {
  femaleIds: string[];
  sessionPanels: Record<string, MemberGender>;
  semesterNumber?: '1' | '2';
  semesterName?: string;
}

function parsePanelRegistry(rawLogoUrl: string | null | undefined): PanelRegistryData {
  if (!rawLogoUrl) {
    return { femaleIds: [], sessionPanels: {} };
  }
  try {
    const parsed = JSON.parse(rawLogoUrl) as {
      femaleIds?: unknown;
      sessionPanels?: unknown;
      semesterNumber?: unknown;
      semesterName?: unknown;
    };
    const femaleIds = Array.isArray(parsed.femaleIds)
      ? parsed.femaleIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];
    const sessionPanels: Record<string, MemberGender> = {};
    if (
      parsed.sessionPanels &&
      typeof parsed.sessionPanels === 'object' &&
      !Array.isArray(parsed.sessionPanels)
    ) {
      for (const [sid, val] of Object.entries(parsed.sessionPanels)) {
        if (sid && (val === 'male' || val === 'female')) {
          sessionPanels[sid] = val;
        }
      }
    }
    const semesterNumber =
      parsed.semesterNumber === '2' || parsed.semesterNumber === '1'
        ? parsed.semesterNumber
        : undefined;
    const semesterName =
      typeof parsed.semesterName === 'string' && parsed.semesterName.trim()
        ? parsed.semesterName.trim()
        : undefined;
    return { femaleIds, sessionPanels, semesterNumber, semesterName };
  } catch {
    return { femaleIds: [], sessionPanels: {} };
  }
}

async function readPanelRegistry(supabase: SupabaseClient): Promise<PanelRegistryData> {
  const { data } = await supabase
    .from('chapel_settings')
    .select('logo_url')
    .eq('id', REGISTRY_ROW_ID)
    .maybeSingle();
  return parsePanelRegistry((data as { logo_url?: string | null } | null)?.logo_url);
}

async function writePanelRegistry(
  supabase: SupabaseClient,
  registry: PanelRegistryData,
): Promise<void> {
  const uniqueFemales = Array.from(new Set(registry.femaleIds));
  const payload = JSON.stringify({
    femaleIds: uniqueFemales,
    sessionPanels: registry.sessionPanels,
    semesterNumber: registry.semesterNumber ?? '1',
    semesterName: registry.semesterName ?? 'Harmattan Semester',
  });
  await supabase.from('chapel_settings').upsert(
    {
      id: REGISTRY_ROW_ID,
      chapel_name: 'Panel Registry',
      app_name: 'Morning Flame',
      logo_url: payload,
      theme: 'light',
      date_format: 'YYYY-MM-DD',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
}

function isMissingColumnError(
  err: { code?: string; message?: string } | null,
  columnName: string,
): boolean {
  if (!err) return false;
  const msg = err.message ?? '';
  return (
    err.code === 'PGRST204' ||
    err.code === '42703' ||
    msg.includes(`'${columnName}'`) ||
    msg.includes(`"${columnName}"`)
  );
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

function isSafeLogoUrl(value: string): boolean {
  if (!value) return true;
  if (value.length > 200_000) return false;
  if (/^https?:\/\/[^\s]+$/i.test(value)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)) {
    return true;
  }
  return false;
}

function toMemberDTO(
  row: MemberRow,
  femaleIdSet?: Set<string>,
): MemberDTO {
  const normalizedLevel = normalizeAcademicLevel(row.academic_level);
  const parsedGender = normalizeMemberGender(
    row.gender,
    femaleIdSet?.has(row.id) ? 'female' : 'male',
  );
  return {
    id: row.id,
    fullName: row.full_name,
    academicLevel: normalizedLevel.ok ? normalizedLevel.value : (row.academic_level ?? ''),
    gender: parsedGender.ok ? parsedGender.value : 'male',
    isActive: row.is_active ?? true,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
  };
}

function toSettingsDTO(
  row: SettingsRow | null,
  registry?: PanelRegistryData,
): ChapelSettingsDTO {
  if (!row) return { ...DEFAULT_SETTINGS };
  const theme = VALID_THEMES.has(row.theme) ? row.theme : 'light';
  const dateFormat = VALID_DATE_FORMATS.has(row.date_format)
    ? row.date_format
    : 'YYYY-MM-DD';
  const semesterNumber =
    row.semester_number === '2'
      ? '2'
      : row.semester_number === '1'
        ? '1'
        : registry?.semesterNumber === '2'
          ? '2'
          : '1';
  const semesterName =
    row.semester_name !== undefined && row.semester_name !== null && row.semester_name.trim() !== ''
      ? row.semester_name.trim()
      : registry?.semesterName && registry.semesterName.trim() !== ''
        ? registry.semesterName.trim()
        : DEFAULT_SETTINGS.semesterName;

  return {
    chapelName: row.chapel_name || DEFAULT_SETTINGS.chapelName,
    appName:
      row.app_name &&
      row.app_name !== 'Vessels Attend' &&
      row.app_name !== 'Vessel Attend'
        ? row.app_name
        : DEFAULT_SETTINGS.appName,
    logoUrl: row.logo_url && isSafeLogoUrl(row.logo_url) ? row.logo_url : '',
    theme,
    dateFormat,
    semesterNumber,
    semesterName,
  };
}

function parseValidatedRecords(
  rawRecords: unknown,
  validMemberIds: Set<string>,
): { ok: true; records: Record<string, AttendanceStatus> } | { ok: false; error: string } {
  if (!rawRecords || typeof rawRecords !== 'object' || Array.isArray(rawRecords)) {
    return { ok: false, error: 'Attendance records must be a valid member status map.' };
  }
  const clean: Record<string, AttendanceStatus> = {};
  for (const [memberId, status] of Object.entries(rawRecords as Record<string, unknown>)) {
    const trimmedId = memberId.trim();
    if (!trimmedId || !validMemberIds.has(trimmedId)) {
      continue;
    }
    if (typeof status !== 'string' || !VALID_STATUSES.has(status as AttendanceStatus)) {
      return { ok: false, error: `Invalid attendance status for member ${trimmedId}.` };
    }
    clean[trimmedId] = status as AttendanceStatus;
  }
  return { ok: true, records: clean };
}

function isSupabaseSchemaError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (err.message?.includes('Could not find the table') ?? false)
  );
}

function sendNotConfigured(res: express.Response): void {
  res.status(503).json({
    code: 'SUPABASE_NOT_CONFIGURED',
    error:
      'Supabase is not configured on the server. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Secrets and run supabase/schema.sql.',
  });
}

async function fetchAllRows<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: { code?: string; message: string; details?: string; hint?: string } | null;
  }>,
): Promise<{
  data: T[];
  error: { code?: string; message: string; details?: string; hint?: string } | null;
}> {
  const pageSize = 1000;
  const all: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) {
      return { data: all, error };
    }
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return { data: all, error: null };
}

async function loadAttendanceSessionPage(
  supabase: SupabaseClient,
  offset: number,
  limit: number,
): Promise<{ sessions: AttendanceSessionDTO[]; hasMore: boolean }> {
  const { data: pageRows, error: pageError } = await supabase
    .from('attendance_sessions')
    .select('*')
    .order('session_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit);
  if (pageError) throw pageError;
  const hasMore = (pageRows ?? []).length > limit;
  const sessionRows = ((pageRows ?? []).slice(0, limit)) as SessionRow[];
  if (sessionRows.length === 0) return { sessions: [], hasMore: false };
  const sessionIds = sessionRows.map((row) => row.id);
  const [recordsResult, versionsResult, registry] = await Promise.all([
    fetchAllRows<RecordRow>((from, to) => supabase
      .from('attendance_records').select('*').in('session_id', sessionIds)
      .order('session_id', { ascending: true }).order('member_id', { ascending: true }).range(from, to)),
    fetchAllRows<RecordVersionRow>((from, to) => supabase
      .from('attendance_record_versions').select('session_id, member_id, version, status, updated_at')
      .in('session_id', sessionIds).order('session_id', { ascending: true })
      .order('member_id', { ascending: true }).range(from, to)),
    readPanelRegistry(supabase),
  ]);
  if (recordsResult.error) throw recordsResult.error;
  if (versionsResult.error) throw versionsResult.error;
  const recordsBySession = new Map<string, Record<string, AttendanceStatus>>();
  const versionsBySession = new Map<string, Record<string, number>>();
  for (const record of recordsResult.data) {
    const records = recordsBySession.get(record.session_id) ?? {};
    records[record.member_id] = record.status;
    recordsBySession.set(record.session_id, records);
  }
  for (const version of versionsResult.data) {
    const versions = versionsBySession.get(version.session_id) ?? {};
    versions[version.member_id] = version.version;
    versionsBySession.set(version.session_id, versions);
  }
  return {
    sessions: sessionRows.map((row) => {
      const records = recordsBySession.get(row.id) ?? {};
      let panel: MemberGender = row.panel === 'female' ? 'female' : 'male';
      if (row.panel !== 'female' && row.panel !== 'male') {
        panel = registry.sessionPanels[row.id] ?? 'male';
        const genders = Object.keys(records).map((id) => registry.femaleIds.includes(id) ? 'female' : 'male');
        if (!registry.sessionPanels[row.id] && genders.length > 0 && genders.every((gender) => gender === 'female')) panel = 'female';
      }
      return {
        id: row.id,
        category: row.category,
        panel,
        date: row.session_date,
        description: row.description ?? '',
        records,
        recordVersions: versionsBySession.get(row.id) ?? {},
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
      };
    }),
    hasMore,
  };
}

export function createApiApp(): express.Express {
  const app = express();

  // Express 4 does not forward rejected async route handlers automatically.
  // Without this wrapper, a thrown Supabase/network error can become Vercel's
  // HTML error page, which the client reports only as "Unexpected server response".
  const asyncRoute = (
    handler: express.RequestHandler,
  ): express.RequestHandler =>
    (req, res, next) => {
      Promise.resolve(handler(req, res, next)).catch(next);
    };

  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.get('/api/access', (req, res) => {
    const configured = Boolean(getAppAccessPassword());
    if (!configured) {
      res.status(503).json({
        configured: false,
        authenticated: false,
        code: 'APP_ACCESS_NOT_CONFIGURED',
        error: `Set APP_ACCESS_PASSWORD to a passphrase with at least ${APP_ACCESS_MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }
    const expiresAt = getValidAppAccessExpiry(req);
    res.json({ configured: true, authenticated: expiresAt !== null, expiresAt });
  });

  app.post('/api/access', asyncRoute(async (req, res) => {
    if (req.body?.action === 'logout') {
      clearAppAccessCookie(res);
      res.json({ signedOut: true });
      return;
    }

    const configuredPassword = getAppAccessPassword();
    if (!configuredPassword) {
      res.status(503).json({
        code: 'APP_ACCESS_NOT_CONFIGURED',
        error: `Set APP_ACCESS_PASSWORD to a passphrase with at least ${APP_ACCESS_MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      res.status(503).json({ code: 'APP_ACCESS_RATE_LIMIT_UNAVAILABLE', error: 'App access is temporarily unavailable. Please try again later.' });
      return;
    }
    const forwardedIp = req.headers['x-vercel-forwarded-for'] ?? req.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwardedIp) ? forwardedIp[0] : forwardedIp)?.split(',')[0]?.trim()
      || req.socket.remoteAddress
      || 'unknown';
    const rateLimitKey = crypto.createHmac('sha256', configuredPassword).update(ip).digest('hex');
    const checkLimit = await supabase.rpc('app_access_rate_limit', { p_key_hash: rateLimitKey, p_result: 'check' });
    if (checkLimit.error) {
      res.status(503).json({ code: 'APP_ACCESS_RATE_LIMIT_UNAVAILABLE', error: 'App access is temporarily unavailable. Please try again later.' });
      return;
    }
    const rateLimitState = checkLimit.data as { allowed?: boolean; retryAfter?: number };
    if (!rateLimitState.allowed) {
      res.setHeader('Retry-After', String(rateLimitState.retryAfter ?? 900));
      res.status(429).json({ code: 'APP_ACCESS_RATE_LIMITED', error: 'Too many attempts. Wait a little before trying again.' });
      return;
    }

    const suppliedPassword = typeof req.body?.password === 'string' && req.body.password.length <= 256
      ? req.body.password
      : '';
    const expectedDigest = crypto.createHash('sha256').update(configuredPassword).digest();
    const suppliedDigest = crypto.createHash('sha256').update(suppliedPassword).digest();
    if (!suppliedPassword || !crypto.timingSafeEqual(suppliedDigest, expectedDigest)) {
      const recordFailure = await supabase.rpc('app_access_rate_limit', { p_key_hash: rateLimitKey, p_result: 'failure' });
      if (recordFailure.error) {
        res.status(503).json({ code: 'APP_ACCESS_RATE_LIMIT_UNAVAILABLE', error: 'App access is temporarily unavailable. Please try again later.' });
        return;
      }
      res.status(401).json({ code: 'APP_ACCESS_DENIED', error: 'That passphrase is not correct.' });
      return;
    }

    await supabase.rpc('app_access_rate_limit', { p_key_hash: rateLimitKey, p_result: 'success' });
    const expiresAt = Math.floor(Date.now() / 1000) + APP_ACCESS_TTL_SECONDS;
    setAppAccessCookie(res, expiresAt);
    res.json({ authenticated: true, expiresAt });
  }));

  app.post('/api/logout', (_req, res) => {
    clearAppAccessCookie(res);
    res.json({ signedOut: true });
  });

  // Public landing pages need only the institution's branding preferences.
  // Keep this response narrow: never expose member or attendance data here.
  app.get('/api/public-branding', asyncRoute(async (_req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        branding: {
          appName: DEFAULT_SETTINGS.appName,
          chapelName: DEFAULT_SETTINGS.chapelName,
          logoUrl: DEFAULT_SETTINGS.logoUrl,
          theme: DEFAULT_SETTINGS.theme,
        },
      });
      return;
    }

    const { data, error } = await supabase
      .from('chapel_settings')
      .select('chapel_name, app_name, logo_url, theme')
      .eq('id', 'default')
      .maybeSingle();
    if (error) {
      res.status(503).json({ error: 'Public branding is temporarily unavailable.' });
      return;
    }

    const settings = toSettingsDTO((data as SettingsRow | null) ?? null);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      branding: {
        appName: settings.appName,
        chapelName: settings.chapelName,
        logoUrl: settings.logoUrl,
        theme: settings.theme,
      },
    });
  }));

  // Keep the public landing page available, but require app access before any
  // API route can return member data or make changes to attendance records.
  app.use('/api', (req, res, next) => {
    if (req.path === '/access' || req.path === '/logout') return next();
    if (!getAppAccessPassword()) {
      res.status(503).json({
        code: 'APP_ACCESS_NOT_CONFIGURED',
        error: 'The attendance app is temporarily unavailable until its access passphrase is configured.',
      });
      return;
    }
    if (!hasAppAccess(req)) {
      res.status(401).json({ code: 'APP_ACCESS_REQUIRED', error: 'Unlock the attendance app to continue.' });
      return;
    }
    next();
  });

  app.post('/api/attendance-records', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }
    const sessionId = cleanText(req.body?.sessionId, 100);
    const memberId = cleanText(req.body?.memberId, 100);
    const status = req.body?.status;
    const expectedVersion = req.body?.expectedVersion;
    if (!sessionId || !memberId ||
      (status !== null && (typeof status !== 'string' || !VALID_STATUSES.has(status as AttendanceStatus))) ||
      !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      res.status(400).json({ error: 'Attendance record changes need a session, member, status, and valid version.' });
      return;
    }
    const { data, error } = await supabase.rpc('set_attendance_record_status', {
      p_session_id: sessionId,
      p_member_id: memberId,
      p_status: status,
      p_expected_version: expectedVersion,
    });
    if (error) {
      res.status(error.code === '42501' ? 403 : 500).json({
        code: error.code === '42501' ? 'DATABASE_PERMISSION' : 'ATTENDANCE_SAVE_FAILED',
        error: error.code === '42501'
          ? 'The database denied the attendance update. Check the server database permissions.'
          : 'Could not save this attendance change.',
      });
      return;
    }
    const result = data as { conflict?: boolean; version?: number; status?: AttendanceStatus | null; updatedAt?: string | null };
    if (result?.conflict) {
      res.status(409).json({
        code: 'ATTENDANCE_CONFLICT',
        error: 'Someone else changed this member’s attendance. Review the latest saved value before trying again.',
        latest: { status: result.status ?? null, version: result.version ?? 0, updatedAt: result.updatedAt ?? null },
      });
      return;
    }
    res.json({ record: { sessionId, memberId, status: result.status ?? null, version: result.version ?? 0, updatedAt: result.updatedAt ?? null } });
  }));

  app.get('/api/sessions/:id/events', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }
    const sessionId = cleanText(req.params.id, 100);
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID is required.' });
      return;
    }
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write('retry: 3000\n\n');
    const channel = supabase
      .channel(`attendance-session-${sessionId}-${crypto.randomUUID()}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'attendance_record_versions', filter: `session_id=eq.${sessionId}`,
      }, (payload) => {
        const row = (payload.new && Object.keys(payload.new).length ? payload.new : payload.old) as Partial<RecordVersionRow>;
        if (!row?.member_id) return;
        const event = {
          memberId: row.member_id,
          status: payload.eventType === 'DELETE' ? null : row.status ?? null,
          version: row.version ?? 0,
          updatedAt: row.updated_at ?? null,
        };
        res.write(`event: attendance\ndata: ${JSON.stringify(event)}\n\n`);
      })
      .subscribe((state, error) => {
        if (state === 'SUBSCRIBED') res.write('event: ready\ndata: {}\n\n');
        if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
          res.write(`event: stream-error\ndata: ${JSON.stringify({ message: error?.message ?? state })}\n\n`);
        }
      });
    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(heartbeat);
      void supabase.removeChannel(channel);
    });
  }));

  app.get('/api/health', (_req, res) => {
    const resolved = resolveSupabaseAdmin();
    res.json({
      ok: true,
      supabaseConfigured: Boolean(resolved.client),
      configError: resolved.configError ?? null,
    });
  });

  app.get('/api/bootstrap', async (_req, res) => {
    const resolved = resolveSupabaseAdmin();
    if (!resolved.client) {
      res.json({
        supabaseConfigured: false,
        schemaReady: false,
        error: resolved.configError,
        settings: DEFAULT_SETTINGS,
        members: [],
        sessions: [],
      });
      return;
    }

    const supabase = resolved.client;

    try {
      const [settingsRes, registryRes, membersRes, sessionPage] = await Promise.all([
        supabase.from('chapel_settings').select('*').eq('id', 'default').maybeSingle(),
        supabase.from('chapel_settings').select('logo_url').eq('id', REGISTRY_ROW_ID).maybeSingle(),
        fetchAllRows<MemberRow>((from, to) =>
          supabase
            .from('members')
            .select('*')
            .order('full_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        ),
        loadAttendanceSessionPage(supabase, 0, 100),
      ]);

      const firstError = settingsRes.error || membersRes.error;
      if (firstError) {
        if (
          !isSupabaseSchemaError(firstError) &&
          firstError.code !== 'PGRST125' &&
          firstError.code !== '42501'
        ) {
          console.error('Supabase bootstrap error:', {
            code: firstError.code,
            message: firstError.message,
            details: firstError.details,
            hint: firstError.hint,
          });
        }
        if (isSupabaseSchemaError(firstError)) {
          res.json({
            code: 'SCHEMA_NOT_INITIALIZED',
            error:
              'Supabase tables are not initialized yet. Run supabase/schema.sql in your Supabase SQL Editor.',
            supabaseConfigured: true,
            schemaReady: false,
            settings: DEFAULT_SETTINGS,
            members: [],
            sessions: [],
          });
          return;
        }
        if (firstError.code === 'PGRST125') {
          res.json({
            code: 'SUPABASE_URL_INVALID',
            error:
              'Supabase rejected the API path (PGRST125). Verify SUPABASE_URL is your exact Project URL (https://<project-ref>.supabase.co) and that the public schema is exposed in Supabase API settings.',
            supabaseConfigured: true,
            schemaReady: false,
            settings: DEFAULT_SETTINGS,
            members: [],
            sessions: [],
          });
          return;
        }
        if (firstError.code === '42501') {
          res.json({
            code: 'SCHEMA_PERMISSIONS_MISSING',
            error:
              'Supabase tables exist, but service_role lacks table permissions. Run the GRANT statements in supabase/schema.sql inside your Supabase SQL Editor.',
            supabaseConfigured: true,
            schemaReady: false,
            settings: DEFAULT_SETTINGS,
            members: [],
            sessions: [],
          });
          return;
        }
        res.status(500).json({ error: firstError.message });
        return;
      }

      const registry = parsePanelRegistry(
        (registryRes.data as { logo_url?: string | null } | null)?.logo_url,
      );
      const femaleIdSet = new Set(registry.femaleIds);
      const members = ((membersRes.data ?? []) as MemberRow[]).map((row) =>
        toMemberDTO(row, femaleIdSet),
      );

      res.json({
        supabaseConfigured: true,
        schemaReady: true,
        settings: toSettingsDTO((settingsRes.data as SettingsRow | null) ?? null, registry),
        members,
        sessions: sessionPage.sessions,
        hasMoreSessions: sessionPage.hasMore,
      });
    } catch (error) {
      if (isSupabaseSchemaError(error as { code?: string; message?: string })) {
        res.json({
          code: 'SCHEMA_NOT_INITIALIZED',
          error: 'Apply the safe attendance concurrency migration in supabase/migrations before using attendance.',
          supabaseConfigured: true,
          schemaReady: false,
          settings: DEFAULT_SETTINGS,
          members: [],
          sessions: [],
        });
        return;
      }
      const message = error instanceof Error ? error.message : 'Failed to load data';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/sessions', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }
    const offset = Number(req.query.offset ?? 0);
    const limit = Number(req.query.limit ?? 100);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
      res.status(400).json({ error: 'Session page must use a valid offset and a limit from 1 to 200.' });
      return;
    }
    const page = await loadAttendanceSessionPage(supabase, offset, limit);
    res.json(page);
  }));

  app.put('/api/settings', async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const chapelName = cleanText(req.body?.chapelName, 120);
    const appName = cleanText(req.body?.appName, 80);
    const logoUrl = cleanText(req.body?.logoUrl, 200_000);
    const theme = req.body?.theme;
    const dateFormat = req.body?.dateFormat;
    const semesterNumber: '1' | '2' = req.body?.semesterNumber === '2' ? '2' : '1';
    const semesterName = cleanText(req.body?.semesterName, 120) || 'Harmattan Semester';

    if (!chapelName) {
      res.status(400).json({ error: 'Chapel name is required.' });
      return;
    }
    if (!appName) {
      res.status(400).json({ error: 'Application name is required.' });
      return;
    }
    if (!isSafeLogoUrl(logoUrl)) {
      res.status(400).json({
        error: 'Logo URL must be a valid http(s) URL or PNG/JPEG/WEBP/GIF image data URL.',
      });
      return;
    }
    if (!VALID_THEMES.has(theme)) {
      res.status(400).json({ error: 'Theme must be light or dark.' });
      return;
    }
    if (!VALID_DATE_FORMATS.has(dateFormat)) {
      res.status(400).json({ error: 'Invalid date format selection.' });
      return;
    }

    const now = new Date().toISOString();
    const baseRow = {
      id: 'default',
      chapel_name: chapelName,
      app_name: appName,
      logo_url: logoUrl,
      theme,
      date_format: dateFormat,
      updated_at: now,
    };

    let hasNativeSemesterCols = true;
    let { data, error } = await supabase
      .from('chapel_settings')
      .upsert(
        {
          ...baseRow,
          semester_number: semesterNumber,
          semester_name: semesterName,
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single();

    if (
      error &&
      (isMissingColumnError(error, 'semester_number') ||
        isMissingColumnError(error, 'semester_name'))
    ) {
      hasNativeSemesterCols = false;
      const retry = await supabase
        .from('chapel_settings')
        .upsert(baseRow, { onConflict: 'id' })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const registry = await readPanelRegistry(supabase);
    if (!hasNativeSemesterCols) {
      registry.semesterNumber = semesterNumber;
      registry.semesterName = semesterName;
      await writePanelRegistry(supabase, registry);
    }

    res.json({ settings: toSettingsDTO(data as SettingsRow, registry) });
  });

  app.post('/api/members', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const fullName = cleanText(req.body?.fullName, 160);
    const parsedLevel = normalizeAcademicLevel(req.body?.academicLevel);
    const parsedGender = normalizeMemberGender(req.body?.gender, 'male');
    const isActive = req.body?.isActive !== false;

    if (!fullName) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }
    if (!parsedLevel.ok) {
      res.status(400).json({
        error: 'Academic Level must be 100, 200, 300, 400, 500, or 600.',
      });
      return;
    }
    if (!parsedGender.ok) {
      res.status(400).json({
        error: 'Gender must be Male or Female.',
      });
      return;
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const baseRow = {
      id,
      full_name: fullName,
      academic_level: parsedLevel.value,
      is_active: isActive,
      created_at: now,
      updated_at: now,
    };

    let hasNativeGenderCol = true;
    let { data, error } = await supabase
      .from('members')
      .insert({ ...baseRow, gender: parsedGender.value })
      .select('*')
      .single();

    if (error && isMissingColumnError(error, 'gender')) {
      hasNativeGenderCol = false;
      const retry = await supabase
        .from('members')
        .insert(baseRow)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (
      error &&
      error.code === '23502' &&
      error.message.includes('matric_number')
    ) {
      const retryPayload = hasNativeGenderCol
        ? { ...baseRow, gender: parsedGender.value, matric_number: id }
        : { ...baseRow, matric_number: id };
      const retry = await supabase
        .from('members')
        .insert(retryPayload)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const femaleIdSet = new Set<string>();
    if (!hasNativeGenderCol && parsedGender.value === 'female') {
      const registry = await readPanelRegistry(supabase);
      registry.femaleIds.push(id);
      await writePanelRegistry(supabase, registry);
      femaleIdSet.add(id);
    }

    res.status(201).json({
      member: {
        ...toMemberDTO(data as MemberRow, femaleIdSet),
        gender: parsedGender.value,
      },
    });
  }));

  app.post('/api/members/bulk', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const incoming = Array.isArray(req.body?.members) ? req.body.members : null;
    if (!incoming || incoming.length === 0) {
      res.status(400).json({ error: 'Provide at least one member row to import.' });
      return;
    }
    if (incoming.length > 500) {
      res.status(400).json({
        error: 'You can add or import a maximum of 500 members at a time.',
      });
      return;
    }

    const [existingMembersRes, registry] = await Promise.all([
      fetchAllRows<MemberRow>((from, to) =>
        supabase
          .from('members')
          .select('*')
          .order('id', { ascending: true })
          .range(from, to),
      ),
      readPanelRegistry(supabase),
    ]);

    if (existingMembersRes.error) {
      res.status(500).json({ error: existingMembersRes.error.message });
      return;
    }

    const femaleIdSet = new Set(registry.femaleIds);
    const seenMembers = new Set(
      existingMembersRes.data.map((row) => {
        const dto = toMemberDTO(row, femaleIdSet);
        return normalizeMemberDedupeKey(dto.fullName, dto.academicLevel, dto.gender);
      }),
    );

    const now = new Date().toISOString();
    const rowsToInsert: Array<{
      id: string;
      full_name: string;
      academic_level: string;
      gender: MemberGender;
      is_active: boolean;
      created_at: string;
      updated_at: string;
    }> = [];

    let skippedDuplicates = 0;
    let skippedInvalid = 0;

    for (const item of incoming) {
      const fullName = cleanText(item?.fullName, 160);
      const parsedLevel = normalizeAcademicLevel(item?.academicLevel);
      const parsedGender = normalizeMemberGender(item?.gender, 'male');
      if (!fullName || !parsedLevel.ok || !parsedGender.ok) {
        skippedInvalid += 1;
        continue;
      }
      const key = normalizeMemberDedupeKey(
        fullName,
        parsedLevel.value,
        parsedGender.value,
      );
      if (seenMembers.has(key)) {
        skippedDuplicates += 1;
        continue;
      }
      seenMembers.add(key);
      rowsToInsert.push({
        id: crypto.randomUUID(),
        full_name: fullName,
        academic_level: parsedLevel.value,
        gender: parsedGender.value,
        is_active: item?.isActive !== false,
        created_at: now,
        updated_at: now,
      });
    }

    if (rowsToInsert.length === 0) {
      res.status(400).json({
        error:
          skippedDuplicates > 0
            ? 'All provided members already exist in the directory.'
            : 'No valid member rows were found to import.',
      });
      return;
    }

    const insertedRows: MemberRow[] = [];
    const insertedGenderById = new Map<string, MemberGender>();
    let hasNativeGenderCol = true;
    const chunkSize = 100;

    for (let i = 0; i < rowsToInsert.length; i += chunkSize) {
      const chunk = rowsToInsert.slice(i, i + chunkSize);
      for (const row of chunk) {
        insertedGenderById.set(row.id, row.gender);
      }

      const payloadChunk = hasNativeGenderCol
        ? chunk
        : chunk.map(({ gender: _ignored, ...rest }) => rest);

      let { data, error } = await supabase
        .from('members')
        .insert(payloadChunk)
        .select('*');

      if (error && isMissingColumnError(error, 'gender')) {
        hasNativeGenderCol = false;
        const withoutGender = chunk.map(({ gender: _ignored, ...rest }) => rest);
        const retry = await supabase
          .from('members')
          .insert(withoutGender)
          .select('*');
        data = retry.data;
        error = retry.error;
      }

      if (
        error &&
        error.code === '23502' &&
        error.message.includes('matric_number')
      ) {
        const retryChunk = (hasNativeGenderCol
          ? chunk
          : chunk.map(({ gender: _ignored, ...rest }) => rest)
        ).map((row) => ({ ...row, matric_number: row.id }));
        const retry = await supabase
          .from('members')
          .insert(retryChunk)
          .select('*');
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      insertedRows.push(...((data ?? []) as MemberRow[]));
    }

    if (!hasNativeGenderCol) {
      let changed = false;
      for (const row of insertedRows) {
        if (insertedGenderById.get(row.id) === 'female') {
          registry.femaleIds.push(row.id);
          femaleIdSet.add(row.id);
          changed = true;
        }
      }
      if (changed) {
        await writePanelRegistry(supabase, registry);
      }
    }

    res.status(201).json({
      members: insertedRows.map((row) => ({
        ...toMemberDTO(row, femaleIdSet),
        gender: insertedGenderById.get(row.id) ?? 'male',
      })),
      insertedCount: insertedRows.length,
      skippedDuplicates,
      skippedInvalid,
    });
  }));

  app.put('/api/members/:id', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const memberId = cleanText(req.params.id, 100);
    const fullName = cleanText(req.body?.fullName, 160);
    const parsedLevel = normalizeAcademicLevel(req.body?.academicLevel);
    const parsedGender = normalizeMemberGender(req.body?.gender, 'male');
    const isActive = req.body?.isActive !== false;

    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }
    if (!fullName) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }
    if (!parsedLevel.ok) {
      res.status(400).json({
        error: 'Academic Level must be 100, 200, 300, 400, 500, or 600.',
      });
      return;
    }
    if (!parsedGender.ok) {
      res.status(400).json({
        error: 'Gender must be Male or Female.',
      });
      return;
    }

    const now = new Date().toISOString();
    const baseUpdate = {
      full_name: fullName,
      academic_level: parsedLevel.value,
      is_active: isActive,
      updated_at: now,
    };

    let hasNativeGenderCol = true;
    let { data, error } = await supabase
      .from('members')
      .update({ ...baseUpdate, gender: parsedGender.value })
      .eq('id', memberId)
      .select('*')
      .maybeSingle();

    if (error && isMissingColumnError(error, 'gender')) {
      hasNativeGenderCol = false;
      const retry = await supabase
        .from('members')
        .update(baseUpdate)
        .eq('id', memberId)
        .select('*')
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    if (!data) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }

    const femaleIdSet = new Set<string>();
    if (!hasNativeGenderCol) {
      const registry = await readPanelRegistry(supabase);
      const nextFemales = new Set(registry.femaleIds);
      if (parsedGender.value === 'female') {
        nextFemales.add(memberId);
        femaleIdSet.add(memberId);
      } else {
        nextFemales.delete(memberId);
      }
      registry.femaleIds = Array.from(nextFemales);
      await writePanelRegistry(supabase, registry);
    }

    res.json({
      member: {
        ...toMemberDTO(data as MemberRow, femaleIdSet),
        gender: parsedGender.value,
      },
    });
  }));

  app.delete('/api/members/:id', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const memberId = cleanText(req.params.id, 100);
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }

    const { error } = await supabase.from('members').delete().eq('id', memberId);
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const registry = await readPanelRegistry(supabase);
    if (registry.femaleIds.includes(memberId)) {
      registry.femaleIds = registry.femaleIds.filter((id) => id !== memberId);
      await writePanelRegistry(supabase, registry);
    }

    res.json({ deleted: true, id: memberId });
  }));

  // Compatibility endpoint for attendance queues written by older offline-enabled
  // clients. The current client never queues new marks here.
  app.post('/api/offline-sync', async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }
    const items: unknown = req.body?.sessions;
    if (!Array.isArray(items) || items.length < 1 || items.length > 25) {
      res.status(400).json({ error: 'Send between 1 and 25 attendance sessions per sync.' });
      return;
    }
    const { data: memberRows, error: membersError } = await fetchAllRows<{ id: string }>(
      (from, to) => supabase.from('members').select('id').order('id').range(from, to),
    );
    if (membersError) {
      res.status(500).json({ error: membersError.message });
      return;
    }
    const validMemberIds = new Set(memberRows.map((row) => row.id));
    const savedSessions: AttendanceSessionDTO[] = [];
    const conflicts: Array<{ sessionId: string; memberId: string; status: AttendanceStatus | null; version: number; latest: { status: AttendanceStatus | null; version: number; updatedAt: string | null } }> = [];

    for (const raw of items) {
      if (!raw || typeof raw !== 'object') {
        res.status(400).json({ error: 'An offline attendance item is invalid.' });
        return;
      }
      const item = raw as Record<string, unknown>;
      const input = item.input && typeof item.input === 'object'
        ? item.input as Record<string, unknown>
        : undefined;
      const id = cleanText(item.id, 100);
      const category = input?.category as ServiceCategory;
      const panel = normalizeMemberGender(input?.panel, 'male');
      const date = cleanText(input?.date, 20);
      const description = cleanText(input?.description, 240);
      const changes = item.changes;
      if (!id || !input || !VALID_CATEGORIES.has(category) || !panel.ok ||
        !isValidIsoDate(date) || !changes || typeof changes !== 'object' || Array.isArray(changes)) {
        res.status(400).json({ error: 'An offline attendance session has invalid details.' });
        return;
      }

      const parsedChanges: Record<string, AttendanceStatus | null> = {};
      const expectedVersions = item.expectedVersions;
      if (!expectedVersions || typeof expectedVersions !== 'object' || Array.isArray(expectedVersions)) {
        res.status(400).json({ error: 'Offline attendance changes need their saved record versions.' });
        return;
      }
      for (const [memberId, value] of Object.entries(changes as Record<string, unknown>)) {
        if (!validMemberIds.has(memberId)) {
          res.status(400).json({ error: 'An offline attendance mark refers to an unknown member.' });
          return;
        }
        if (!Number.isSafeInteger((expectedVersions as Record<string, unknown>)[memberId]) ||
          ((expectedVersions as Record<string, number>)[memberId] < 0)) {
          res.status(400).json({ error: 'An offline attendance mark has an invalid record version.' });
          return;
        }
        if (value === null) parsedChanges[memberId] = null;
        else if (typeof value === 'string' && VALID_STATUSES.has(value as AttendanceStatus)) {
          parsedChanges[memberId] = value as AttendanceStatus;
        } else {
          res.status(400).json({ error: 'An offline attendance mark has an invalid status.' });
          return;
        }
      }

      const now = new Date().toISOString();
      const { data: existing, error: existingError } = await supabase
        .from('attendance_sessions').select('id').eq('id', id).maybeSingle();
      if (existingError) {
        res.status(500).json({ error: existingError.message });
        return;
      }
      if (!existing && item.isNew !== true) {
        res.status(404).json({ error: `Attendance session ${id} no longer exists.` });
        return;
      }

      let hasNativePanelCol = true;
      if (!existing) {
        const sessionRow = {
          id, category, session_date: date, description, created_at: now, updated_at: now,
        };
        let { error: createError } = await supabase
          .from('attendance_sessions').insert({ ...sessionRow, panel: panel.value });
        if (createError && isMissingColumnError(createError, 'panel')) {
          hasNativePanelCol = false;
          createError = (await supabase.from('attendance_sessions').insert(sessionRow)).error;
        }
        if (createError) {
          // An identical retry may race its first request; accept it if the row exists now.
          const retryCheck = await supabase.from('attendance_sessions').select('id').eq('id', id).maybeSingle();
          if (!retryCheck.data) {
            res.status(500).json({ error: createError.message });
            return;
          }
        }
        if (!hasNativePanelCol) {
          const registry = await readPanelRegistry(supabase);
          registry.sessionPanels[id] = panel.value;
          await writePanelRegistry(supabase, registry);
        }
      }

      for (const [memberId, nextStatus] of Object.entries(parsedChanges)) {
        const { data: result, error } = await supabase.rpc('set_attendance_record_status', {
          p_session_id: id,
          p_member_id: memberId,
          p_status: nextStatus,
          p_expected_version: (expectedVersions as Record<string, number>)[memberId],
        });
        if (error) {
          res.status(error.code === '42501' ? 403 : 500).json({
            code: error.code === '42501' ? 'DATABASE_PERMISSION' : 'OFFLINE_SYNC_FAILED',
            error: error.code === '42501'
              ? 'The database denied an offline attendance update. The change remains saved on this device.'
              : 'The database could not apply an offline attendance update. The change remains saved on this device.',
          });
          return;
        }
        const saved = result as { conflict?: boolean; version?: number; status?: AttendanceStatus | null; updatedAt?: string | null };
        if (saved.conflict) {
          conflicts.push({
            sessionId: id,
            memberId,
            status: nextStatus,
            version: (expectedVersions as Record<string, number>)[memberId],
            latest: { status: saved.status ?? null, version: saved.version ?? 0, updatedAt: saved.updatedAt ?? null },
          });
        }
      }

      const [{ data: recordRows, error: recordError }, { data: versionRows, error: versionError }, { data: sessionRow, error: sessionError }] =
        await Promise.all([
          supabase.from('attendance_records').select('member_id, status').eq('session_id', id),
          supabase.from('attendance_record_versions').select('member_id, version').eq('session_id', id),
          supabase.from('attendance_sessions').select('*').eq('id', id).single(),
        ]);
      if (recordError || versionError || sessionError) {
        res.status(500).json({ error: recordError?.message ?? versionError?.message ?? sessionError?.message ?? 'Could not read synced attendance.' });
        return;
      }
      const row = sessionRow as SessionRow;
      const registry = hasNativePanelCol ? undefined : await readPanelRegistry(supabase);
      savedSessions.push({
        id, category: row.category, panel: panel.value ?? registry?.sessionPanels[id] ?? 'male',
        date: row.session_date, description: row.description ?? '',
        records: Object.fromEntries((recordRows ?? []).map((record) => [record.member_id, record.status as AttendanceStatus])),
        recordVersions: Object.fromEntries((versionRows ?? []).map((record) => [record.member_id, record.version as number])),
        createdAt: row.created_at ?? now, updatedAt: row.updated_at ?? now,
      });
    }
    res.json({ sessions: savedSessions, conflicts });
  });

  app.post('/api/sessions', async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const category = req.body?.category as ServiceCategory;
    const parsedPanel = normalizeMemberGender(req.body?.panel, 'male');
    const date = cleanText(req.body?.date, 20);
    const description = cleanText(req.body?.description, 240);

    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Select a valid gathering category.' });
      return;
    }
    if (!parsedPanel.ok) {
      res.status(400).json({ error: 'Panel must be Male or Female.' });
      return;
    }
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Provide a valid attendance date (YYYY-MM-DD).' });
      return;
    }

    const { data: memberRows, error: membersError } = await fetchAllRows<{ id: string }>(
      (from, to) =>
        supabase
          .from('members')
          .select('id')
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (membersError) {
      res.status(500).json({ error: membersError.message });
      return;
    }

    const validMemberIds = new Set(memberRows.map((row) => row.id));
    const parsedRecords = parseValidatedRecords(req.body?.records, validMemberIds);
    if (!parsedRecords.ok) {
      res.status(400).json({ error: parsedRecords.error });
      return;
    }

    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();

    const baseSession = {
      id: sessionId,
      category,
      session_date: date,
      description,
      created_at: now,
      updated_at: now,
    };

    let hasNativePanelCol = true;
    let { data: sessionData, error: sessionError } = await supabase
      .from('attendance_sessions')
      .insert({ ...baseSession, panel: parsedPanel.value })
      .select('*')
      .single();

    if (sessionError && isMissingColumnError(sessionError, 'panel')) {
      hasNativePanelCol = false;
      const retry = await supabase
        .from('attendance_sessions')
        .insert(baseSession)
        .select('*')
        .single();
      sessionData = retry.data;
      sessionError = retry.error;
    }

    if (sessionError) {
      res.status(500).json({ error: sessionError.message });
      return;
    }

    const recordEntries = Object.entries(parsedRecords.records);
    if (recordEntries.length > 0) {
      for (const [memberId, status] of recordEntries) {
        const { data: savedRecord, error: recordError } = await supabase.rpc('set_attendance_record_status', {
          p_session_id: sessionId,
          p_member_id: memberId,
          p_status: status,
          p_expected_version: 0,
        });
        if (recordError || (savedRecord as { conflict?: boolean } | null)?.conflict) {
          await supabase.from('attendance_sessions').delete().eq('id', sessionId);
          res.status(recordError?.code === '42501' ? 403 : 500).json({
            error: recordError?.code === '42501'
              ? 'The database denied saving the attendance records.'
              : 'Could not save the attendance records.',
          });
          return;
        }
      }
    }

    if (!hasNativePanelCol) {
      const registry = await readPanelRegistry(supabase);
      registry.sessionPanels[sessionId] = parsedPanel.value;
      await writePanelRegistry(supabase, registry);
    }

    const row = sessionData as SessionRow;
    res.status(201).json({
      session: {
        id: row.id,
        category: row.category,
        panel: parsedPanel.value,
        date: row.session_date,
        description: row.description ?? '',
        records: parsedRecords.records,
        createdAt: row.created_at ?? now,
        updatedAt: row.updated_at ?? now,
      },
    });
  });

  // Update only session metadata while the recorder saves each attendance mark
  // through the versioned single-record endpoint. This avoids stale snapshots
  // replacing marks made by another authorized person.
  app.patch('/api/sessions/:id/metadata', asyncRoute(async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const sessionId = cleanText(req.params.id, 100);
    const category = req.body?.category as ServiceCategory;
    const panel = normalizeMemberGender(req.body?.panel, 'male');
    const date = cleanText(req.body?.date, 20);
    const description = cleanText(req.body?.description, 240);
    if (!sessionId || !VALID_CATEGORIES.has(category) || !panel.ok || !isValidIsoDate(date)) {
      res.status(400).json({ error: 'Provide a valid session, gathering category, panel, and attendance date.' });
      return;
    }

    const metadata = {
      category,
      session_date: date,
      description,
      updated_at: new Date().toISOString(),
    };
    let hasNativePanelColumn = true;
    let { data, error } = await supabase
      .from('attendance_sessions')
      .update({ ...metadata, panel: panel.value })
      .eq('id', sessionId)
      .select('id')
      .maybeSingle();
    if (error && isMissingColumnError(error, 'panel')) {
      hasNativePanelColumn = false;
      const retry = await supabase
        .from('attendance_sessions')
        .update(metadata)
        .eq('id', sessionId)
        .select('id')
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }
    if (!hasNativePanelColumn) {
      const registry = await readPanelRegistry(supabase);
      registry.sessionPanels[sessionId] = panel.value;
      await writePanelRegistry(supabase, registry);
    }
    res.json({ updated: true, id: sessionId });
  }));

  app.put('/api/sessions/:id', async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const sessionId = cleanText(req.params.id, 100);
    const category = req.body?.category as ServiceCategory;
    const parsedPanel = normalizeMemberGender(req.body?.panel, 'male');
    const date = cleanText(req.body?.date, 20);
    const description = cleanText(req.body?.description, 240);

    if (!sessionId) {
      res.status(400).json({ error: 'Session ID is required.' });
      return;
    }
    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Select a valid gathering category.' });
      return;
    }
    if (!parsedPanel.ok) {
      res.status(400).json({ error: 'Panel must be Male or Female.' });
      return;
    }
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Provide a valid attendance date (YYYY-MM-DD).' });
      return;
    }

    const { data: existingSession, error: existingError } = await supabase
      .from('attendance_sessions')
      .select('id, created_at')
      .eq('id', sessionId)
      .maybeSingle();

    if (existingError) {
      res.status(500).json({ error: existingError.message });
      return;
    }
    if (!existingSession) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }

    const { data: memberRows, error: membersError } = await fetchAllRows<{ id: string }>(
      (from, to) =>
        supabase
          .from('members')
          .select('id')
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (membersError) {
      res.status(500).json({ error: membersError.message });
      return;
    }

    const validMemberIds = new Set(memberRows.map((row) => row.id));
    const parsedRecords = parseValidatedRecords(req.body?.records, validMemberIds);
    if (!parsedRecords.ok) {
      res.status(400).json({ error: parsedRecords.error });
      return;
    }

    const now = new Date().toISOString();
    const baseUpdate = {
      category,
      session_date: date,
      description,
      updated_at: now,
    };

    let hasNativePanelCol = true;
    let { data: updatedSession, error: updateError } = await supabase
      .from('attendance_sessions')
      .update({ ...baseUpdate, panel: parsedPanel.value })
      .eq('id', sessionId)
      .select('*')
      .single();

    if (updateError && isMissingColumnError(updateError, 'panel')) {
      hasNativePanelCol = false;
      const retry = await supabase
        .from('attendance_sessions')
        .update(baseUpdate)
        .eq('id', sessionId)
        .select('*')
        .single();
      updatedSession = retry.data;
      updateError = retry.error;
    }

    if (updateError) {
      res.status(500).json({ error: updateError.message });
      return;
    }

    const expectedVersions = req.body?.recordVersions;
    if (!expectedVersions || typeof expectedVersions !== 'object' || Array.isArray(expectedVersions)) {
      res.status(400).json({ error: 'Reload this attendance session before saving corrections.' });
      return;
    }
    const [{ data: existingRecordRows, error: fetchRecordsError }, { data: currentVersionRows, error: fetchVersionsError }] = await Promise.all([
      supabase.from('attendance_records').select('member_id, status').eq('session_id', sessionId),
      supabase.from('attendance_record_versions').select('member_id, version').eq('session_id', sessionId),
    ]);
    if (fetchRecordsError || fetchVersionsError) {
      res.status(500).json({ error: fetchRecordsError?.message ?? fetchVersionsError?.message ?? 'Could not read attendance versions.' });
      return;
    }
    const existingRecords = Object.fromEntries((existingRecordRows ?? []).map((item) => [item.member_id, item.status as AttendanceStatus]));
    const currentVersions = Object.fromEntries((currentVersionRows ?? []).map((item) => [item.member_id, item.version as number]));
    const targetIds = new Set([...Object.keys(existingRecords), ...Object.keys(parsedRecords.records)]);
    const conflicts: Array<{ memberId: string; latestStatus: AttendanceStatus | null; latestVersion: number }> = [];
    for (const memberId of targetIds) {
      const previousStatus = existingRecords[memberId] ?? null;
      const nextStatus = parsedRecords.records[memberId] ?? null;
      if (previousStatus === nextStatus) continue;
      const expectedVersion = (expectedVersions as Record<string, unknown>)[memberId];
      if (!Number.isSafeInteger(expectedVersion) || (expectedVersion as number) < 0) {
        res.status(400).json({ error: 'Attendance correction is missing a valid record version.' });
        return;
      }
      const { data: result, error: saveError } = await supabase.rpc('set_attendance_record_status', {
        p_session_id: sessionId,
        p_member_id: memberId,
        p_status: nextStatus,
        p_expected_version: expectedVersion,
      });
      if (saveError) {
        res.status(saveError.code === '42501' ? 403 : 500).json({ error: saveError.code === '42501' ? 'The database denied this attendance correction.' : 'Could not save an attendance correction.' });
        return;
      }
      const outcome = result as { conflict?: boolean; status?: AttendanceStatus | null; version?: number };
      if (outcome.conflict) conflicts.push({ memberId, latestStatus: outcome.status ?? null, latestVersion: outcome.version ?? 0 });
    }

    if (!hasNativePanelCol) {
      const registry = await readPanelRegistry(supabase);
      registry.sessionPanels[sessionId] = parsedPanel.value;
      await writePanelRegistry(supabase, registry);
    }

    const row = updatedSession as SessionRow;
    const [{ data: latestRecordRows }, { data: latestVersionRows }] = await Promise.all([
      supabase.from('attendance_records').select('member_id, status').eq('session_id', sessionId),
      supabase.from('attendance_record_versions').select('member_id, version').eq('session_id', sessionId),
    ]);
    const latestRecords = Object.fromEntries((latestRecordRows ?? []).map((item) => [item.member_id, item.status as AttendanceStatus]));
    const latestVersions = Object.fromEntries((latestVersionRows ?? []).map((item) => [item.member_id, item.version as number]));
    if (conflicts.length) {
      res.status(409).json({
        code: 'ATTENDANCE_CONFLICT',
        error: 'Some attendance marks changed while you were editing. The latest saved values are shown for review.',
        conflicts,
        session: { id: sessionId, records: latestRecords, recordVersions: latestVersions },
      });
      return;
    }
    res.json({
      session: {
        id: row.id,
        category: row.category,
        panel: parsedPanel.value,
        date: row.session_date,
        description: row.description ?? '',
        records: latestRecords,
        recordVersions: latestVersions,
        createdAt: row.created_at ?? now,
        updatedAt: row.updated_at ?? now,
      },
    });
  });

  app.delete('/api/sessions/:id', async (req, res) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendNotConfigured(res);
      return;
    }

    const sessionId = cleanText(req.params.id, 100);
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID is required.' });
      return;
    }

    const { error } = await supabase
      .from('attendance_sessions')
      .delete()
      .eq('id', sessionId);
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const registry = await readPanelRegistry(supabase);
    if (registry.sessionPanels[sessionId]) {
      delete registry.sessionPanels[sessionId];
      await writePanelRegistry(supabase, registry);
    }

    res.json({ deleted: true, id: sessionId });
  });

  app.use((
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (res.headersSent) return;
    const message = error instanceof Error ? error.message : 'Unexpected API error.';
    console.error('VHM API request failed:', message);
    res.status(500).json({ error: message });
  });

  return app;
}

async function startServer(): Promise<void> {
  const app = createApiApp();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Vessels Attend server listening on http://0.0.0.0:${port}`);
  });
}

if (process.env.VERCEL !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start Vessels Attend server:', err);
    process.exit(1);
  });
}
