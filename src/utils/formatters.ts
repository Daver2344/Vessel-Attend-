import type {
  AttendanceStatus,
  ChapelSettings,
  DateFormatOption,
  MemberGender,
  ServiceCategory,
} from '../types';

export const DEFAULT_SETTINGS: ChapelSettings = {
  chapelName: 'Chapel',
  appName: 'Morning Flame',
  logoUrl: '',
  theme: 'light',
  dateFormat: 'YYYY-MM-DD',
  semesterNumber: '1',
  semesterName: 'Harmattan Semester',
  academicSession: '2025/2026',
};

export const DATE_FORMAT_OPTIONS: Array<{
  id: DateFormatOption;
  label: string;
  description: string;
}> = [
  { id: 'DD/MM/YYYY', label: 'DD/MM/YYYY', description: 'Day first, common international format' },
  { id: 'MM/DD/YYYY', label: 'MM/DD/YYYY', description: 'Month first, common US format' },
  { id: 'YYYY-MM-DD', label: 'YYYY-MM-DD', description: 'ISO format, sorts chronologically' },
];

export function formatDisplayDate(
  dateStr: string | undefined,
  format: ChapelSettings['dateFormat'] = 'YYYY-MM-DD',
): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('T')[0].split('-');
  if (parts.length !== 3) return dateStr;
  const [year, month, day] = parts;
  if (format === 'DD/MM/YYYY') return `${day}/${month}/${year}`;
  if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
  return `${year}-${month}-${day}`;
}

export function formatToday(format: DateFormatOption): string {
  return formatDisplayDate(new Date().toISOString().slice(0, 10), format);
}

export function getCategoryLabel(category: ServiceCategory | string): string {
  if (category === 'morning_devotion') return 'Morning Devotion';
  if (category === 'chapel_service') return 'Chapel Service';
  if (category === 'other') return 'Other Programme';
  return category;
}

export function getGenderLabel(gender: MemberGender | string): string {
  return gender === 'female' ? 'Female' : 'Male';
}

export function getPanelLabel(panel: MemberGender | string): string {
  return panel === 'female' ? 'Female Panel' : 'Male Panel';
}

export function getSemesterLabel(
  semesterNumber?: '1' | '2' | string,
  semesterName?: string,
): string {
  const numLabel = semesterNumber === '2' ? '2nd Semester' : '1st Semester';
  const name = semesterName?.trim();
  if (!name) return numLabel;
  if (name.toLowerCase().includes('semester')) {
    return `${name} (${numLabel})`;
  }
  return `${name} Semester (${numLabel})`;
}

export function getStatusLabel(status: AttendanceStatus): string {
  if (status === 'present') return 'Present';
  if (status === 'absent') return 'Absent';
  return 'Excused';
}

export function isSafeLogoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function getSessionCounts(records: Record<string, AttendanceStatus>) {
  let present = 0;
  let absent = 0;
  let excused = 0;
  for (const status of Object.values(records)) {
    if (status === 'present') present += 1;
    else if (status === 'absent') absent += 1;
    else if (status === 'excused') excused += 1;
  }
  return {
    present,
    absent,
    excused,
    total: present + absent + excused,
  };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

