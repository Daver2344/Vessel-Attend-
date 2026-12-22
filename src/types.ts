export type AttendanceStatus = 'present' | 'absent' | 'excused';

export type ServiceCategory = 'morning_devotion' | 'chapel_service' | 'other';

export type MemberGender = 'male' | 'female';

export type DateFormatOption = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

export const ACADEMIC_LEVELS = [
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
] as const;

export type AcademicLevel = (typeof ACADEMIC_LEVELS)[number];

export interface Member {
  id: string;
  fullName: string;
  academicLevel?: string;
  gender: MemberGender;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface MemberInput {
  fullName: string;
  academicLevel?: string;
  gender?: MemberGender;
  isActive?: boolean;
}

export interface AttendanceSession {
  id: string;
  category: ServiceCategory;
  panel: MemberGender;
  date: string;
  description?: string;
  records: Record<string, AttendanceStatus>;
  recordVersions?: Record<string, number>;
  createdAt: string;
  updatedAt?: string;
}

export interface AttendanceSessionInput {
  category: ServiceCategory;
  panel?: MemberGender;
  date: string;
  description?: string;
  records: Record<string, AttendanceStatus>;
  recordVersions?: Record<string, number>;
}

export interface ChapelSettings {
  chapelName: string;
  appName: string;
  logoUrl: string;
  theme: 'light' | 'dark';
  dateFormat: DateFormatOption;
  semesterNumber: '1' | '2';
  semesterName: string;
  academicSession?: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'record'
  | 'records'
  | 'members'
  | 'settings';

export interface BootstrapPayload {
  supabaseConfigured: boolean;
  schemaReady: boolean;
  error?: string;
  code?: string;
  settings: ChapelSettings;
  members: Member[];
  sessions: AttendanceSession[];
  hasMoreSessions?: boolean;
}
