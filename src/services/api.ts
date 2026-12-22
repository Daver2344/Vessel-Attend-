import {
  AttendanceSession,
  AttendanceSessionInput,
  AttendanceStatus,
  BootstrapPayload,
  ChapelSettings,
  Member,
  MemberInput,
} from '../types';
import type { OfflineAttendanceSyncItem } from './offlineAttendance';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getErrorMessage(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (value instanceof Error) return value.message.trim() || undefined;
  if (!value || typeof value !== 'object') return undefined;

  const record = value as Record<string, unknown>;
  return (
    getErrorMessage(record.message) ??
    getErrorMessage(record.error) ??
    getErrorMessage(record.details) ??
    getErrorMessage(record.hint)
  );
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let body: Record<string, unknown> = {};
  let nonJsonResponseMessage: string | undefined;
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      const readableText = text
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\s+/g, ' ')
        .trim();
      nonJsonResponseMessage = readableText
        ? readableText.slice(0, 240)
        : `The server returned a non-JSON response (HTTP ${response.status}).`;
    }
  }

  if (!response.ok) {
    const message =
      getErrorMessage(body.error) ??
      getErrorMessage(body.message) ??
      nonJsonResponseMessage ??
      `Request failed with status ${response.status}.`;
    const code = typeof body.code === 'string' ? body.code : undefined;
    throw new ApiError(message, response.status, code, body);
  }

  if (nonJsonResponseMessage) {
    throw new ApiError(nonJsonResponseMessage, response.status);
  }

  return body as T;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  const response = await fetch('/api/bootstrap', {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  const data = (await response.json()) as Record<string, unknown>;
  const errorMessage = getErrorMessage(data.error);
  if ('error' in data) data.error = errorMessage;
  if (
    !response.ok &&
    (data.code === 'SCHEMA_NOT_INITIALIZED' ||
      data.code === 'SUPABASE_URL_INVALID' ||
      data.code === 'SCHEMA_PERMISSIONS_MISSING')
  ) {
    return data as unknown as BootstrapPayload;
  }
  if (!response.ok) {
    throw new ApiError(
      errorMessage ??
        getErrorMessage(data.message) ??
        'Failed to load Vessels Attend data.',
      response.status,
      typeof data.code === 'string' ? data.code : undefined,
    );
  }
  return data as unknown as BootstrapPayload;
}

export async function fetchSessionsPageApi(offset: number, limit = 100): Promise<{
  sessions: AttendanceSession[];
  hasMore: boolean;
}> {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  return requestJson(`/api/sessions?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
}

export async function saveSettingsApi(
  settings: ChapelSettings,
): Promise<ChapelSettings> {
  const res = await requestJson<{ settings: ChapelSettings }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  return res.settings;
}

export async function createMemberApi(input: MemberInput): Promise<Member> {
  const res = await requestJson<{ member: Member }>('/api/members', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.member;
}

export async function bulkImportMembersApi(members: MemberInput[]): Promise<{
  members: Member[];
  insertedCount: number;
  skippedDuplicates: number;
  skippedInvalid: number;
}> {
  return requestJson('/api/members/bulk', {
    method: 'POST',
    body: JSON.stringify({ members }),
  });
}

export async function updateMemberApi(
  id: string,
  input: MemberInput,
): Promise<Member> {
  const res = await requestJson<{ member: Member }>(
    `/api/members/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
  );
  return res.member;
}

export async function deleteMemberApi(id: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/members/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function createSessionApi(
  input: AttendanceSessionInput,
): Promise<AttendanceSession> {
  const res = await requestJson<{ session: AttendanceSession }>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.session;
}

export async function updateSessionApi(
  id: string,
  input: AttendanceSessionInput,
): Promise<AttendanceSession> {
  const res = await requestJson<{ session: AttendanceSession }>(
    `/api/sessions/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
  );
  return res.session;
}

export async function updateSessionMetadataApi(
  id: string,
  input: Pick<AttendanceSessionInput, 'category' | 'panel' | 'date' | 'description'>,
): Promise<void> {
  await requestJson<{ updated: boolean }>(
    `/api/sessions/${encodeURIComponent(id)}/metadata`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export async function saveAttendanceRecordApi(
  sessionId: string,
  memberId: string,
  status: AttendanceStatus | null,
  expectedVersion: number,
): Promise<{ sessionId: string; memberId: string; status: AttendanceStatus | null; version: number; updatedAt: string | null }> {
  const res = await requestJson<{ record: { sessionId: string; memberId: string; status: AttendanceStatus | null; version: number; updatedAt: string | null } }>(
    '/api/attendance-records',
    {
      method: 'POST',
      body: JSON.stringify({ sessionId, memberId, status, expectedVersion }),
    },
  );
  return res.record;
}

export async function syncOfflineAttendanceApi(
  items: OfflineAttendanceSyncItem[],
): Promise<{ sessions: AttendanceSession[]; conflicts: OfflineAttendanceConflict[] }> {
  const res = await requestJson<{ sessions: AttendanceSession[]; conflicts?: OfflineAttendanceConflict[] }>(
    '/api/offline-sync',
    {
      method: 'POST',
      body: JSON.stringify({ sessions: items }),
    },
  );
  return { sessions: res.sessions, conflicts: res.conflicts ?? [] };
}

export interface OfflineAttendanceConflict {
  sessionId: string;
  memberId: string;
  status: AttendanceSessionInput['records'][string] | null;
  version: number;
  latest: {
    status: AttendanceSessionInput['records'][string] | null;
    version: number;
    updatedAt: string | null;
  };
}

export async function deleteSessionApi(id: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/api/sessions/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
  );
}
