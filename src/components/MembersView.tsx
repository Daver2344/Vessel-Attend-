import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ACADEMIC_LEVELS, Member, MemberGender, MemberInput } from '../types';
import {
  buildMappedImportRows,
  downloadMemberTemplateCsv,
  downloadMemberTemplateXlsx,
  exportMembersCsv,
  exportMembersXlsx,
  extractImportFile,
  extractImportText,
  ImportSheetData,
  MAX_BULK_MEMBERS,
  normalizeGender,
  normalizeLevel,
  parseBulkPastedMembers,
  ParsedImportRow,
  revalidateImportRows,
  toValidMemberInputs,
} from '../utils/excel';
import { getGenderLabel, getInitials } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface MembersViewProps {
  activePanel: MemberGender;
  members: Member[];
  allMembers: Member[];
  busy: boolean;
  onAddMember: (input: MemberInput) => Promise<void>;
  onUpdateMember: (id: string, input: MemberInput) => Promise<void>;
  onBulkImportMembers: (members: MemberInput[]) => Promise<{
    insertedCount: number;
    skippedDuplicates: number;
    skippedInvalid: number;
  }>;
  onDeleteMember: (id: string) => Promise<void>;
}

const EMPTY_FORM: MemberInput = {
  fullName: '',
  academicLevel: '',
  gender: 'male',
  isActive: true,
};

export const MembersView: React.FC<MembersViewProps> = ({
  activePanel,
  members,
  allMembers,
  busy,
  onAddMember,
  onUpdateMember,
  onBulkImportMembers,
  onDeleteMember,
}) => {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [addMode, setAddMode] = useState<'single' | 'multiple'>('single');
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [form, setForm] = useState<MemberInput>({
    ...EMPTY_FORM,
    gender: activePanel,
  });
  const [pasteNamesText, setPasteNamesText] = useState('');
  const [pasteDefaultLevel, setPasteDefaultLevel] = useState('');
  const [pasteDefaultGender, setPasteDefaultGender] =
    useState<MemberGender>(activePanel);
  const [pasteIsActive, setPasteIsActive] = useState(true);
  const [formError, setFormError] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [importSheet, setImportSheet] = useState<ImportSheetData | null>(null);
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importPaste, setImportPaste] = useState('');
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState('');
  const [importDefaultGender, setImportDefaultGender] =
    useState<MemberGender>(activePanel);
  const [bulkLevelChoice, setBulkLevelChoice] = useState('__keep__');
  const [bulkGenderChoice, setBulkGenderChoice] = useState<
    '__keep__' | 'male' | 'female'
  >('__keep__');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...members]
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .filter((m) => {
        if (levelFilter !== 'all' && (m.academicLevel ?? '') !== levelFilter) {
          return false;
        }
        if (!q) return true;
        return (
          m.fullName.toLowerCase().includes(q) ||
          (m.academicLevel ?? '').toLowerCase().includes(q)
        );
      });
  }, [members, search, levelFilter]);

  const activeCount = useMemo(
    () => members.filter((m) => m.isActive).length,
    [members],
  );

  const pasteSummary = useMemo(() => {
    if (!formOpen || editingMember || addMode !== 'multiple') {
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
    return parseBulkPastedMembers(
      pasteNamesText,
      pasteDefaultLevel,
      pasteDefaultGender,
      allMembers,
    );
  }, [
    formOpen,
    editingMember,
    addMode,
    pasteNamesText,
    pasteDefaultLevel,
    pasteDefaultGender,
    allMembers,
  ]);

  const openAddModal = () => {
    setEditingMember(null);
    setAddMode('single');
    setForm({ ...EMPTY_FORM, gender: activePanel });
    setPasteNamesText('');
    setPasteDefaultLevel('');
    setPasteDefaultGender(activePanel);
    setPasteIsActive(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (member: Member) => {
    setEditingMember(member);
    setAddMode('single');
    setForm({
      fullName: member.fullName,
      academicLevel: member.academicLevel ?? '',
      gender: member.gender,
      isActive: member.isActive,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!editingMember && addMode === 'multiple') {
      if (pasteSummary.totalCount === 0) {
        setFormError('Paste at least one member name to save.');
        return;
      }
      if (pasteSummary.exceedsLimit) {
        setFormError(
          `You can add a maximum of ${MAX_BULK_MEMBERS} members at a time (${pasteSummary.totalCount} detected). Please split into batches of ${MAX_BULK_MEMBERS}.`,
        );
        return;
      }
      if (pasteSummary.validInputs.length === 0) {
        setFormError(
          pasteSummary.duplicateCount > 0
            ? 'All pasted members already exist in the directory.'
            : 'No valid member names were found to save.',
        );
        return;
      }

      try {
        await onBulkImportMembers(
          pasteSummary.validInputs.map((item) => ({
            ...item,
            gender: item.gender ?? pasteDefaultGender,
            isActive: pasteIsActive,
          })),
        );
        setFormOpen(false);
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : 'Failed to save pasted members.',
        );
      }
      return;
    }

    const fullName = form.fullName.trim();
    if (!fullName) {
      setFormError('Full Name is required.');
      return;
    }

    try {
      const payload: MemberInput = {
        fullName,
        academicLevel: form.academicLevel?.trim() || '',
        gender: form.gender ?? activePanel,
        isActive: form.isActive ?? true,
      };
      if (editingMember) {
        await onUpdateMember(editingMember.id, payload);
      } else {
        await onAddMember(payload);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save member.',
      );
    }
  };

  const handleReviewPastedInImportModal = () => {
    if (!pasteSummary.sheet) return;
    setFormOpen(false);
    setImportDefaultGender(pasteDefaultGender);
    setImportSheet(pasteSummary.sheet);
    setImportRows(pasteSummary.rows);
    setImportPaste(pasteNamesText);
    setImportError('');
    setImportResult('');
    setBulkLevelChoice(pasteDefaultLevel || '__keep__');
    setBulkGenderChoice('__keep__');
    setImportOpen(true);
  };

  const openImportModal = () => {
    setImportSheet(null);
    setImportRows([]);
    setImportPaste('');
    setImportError('');
    setImportResult('');
    setImportDefaultGender(activePanel);
    setBulkLevelChoice('__keep__');
    setBulkGenderChoice('__keep__');
    setImportOpen(true);
  };

  const applyExtractedSheet = (
    sheet: ImportSheetData | null,
    emptyMessage: string,
    defaultGenderOverride: MemberGender = importDefaultGender,
  ) => {
    if (!sheet) {
      setImportSheet(null);
      setImportRows([]);
      setImportError(emptyMessage);
      return;
    }
    const mapped = buildMappedImportRows(sheet, allMembers, defaultGenderOverride);
    setImportSheet(sheet);
    setImportRows(mapped);
    setBulkLevelChoice('__keep__');
    setBulkGenderChoice('__keep__');
    if (mapped.length === 0) {
      setImportError(emptyMessage);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    setImportResult('');
    try {
      const sheet = await extractImportFile(file);
      applyExtractedSheet(
        sheet,
        'No data rows were found in the uploaded file.',
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Could not read the selected file.',
      );
      setImportSheet(null);
      setImportRows([]);
    }
  };

  const handleParsePasted = () => {
    setImportError('');
    setImportResult('');
    if (!importPaste.trim()) {
      setImportError('Paste CSV rows or upload an Excel/CSV/PDF file first.');
      return;
    }
    const sheet = extractImportText(importPaste);
    applyExtractedSheet(sheet, 'No rows detected in pasted text.');
  };

  const handleImportDefaultGenderChange = (nextGender: MemberGender) => {
    setImportDefaultGender(nextGender);
    if (!importSheet) return;
    setImportRows(buildMappedImportRows(importSheet, allMembers, nextGender));
    setBulkGenderChoice('__keep__');
    setImportError('');
  };

  const handleUpdateSheetMapping = (
    patch: Partial<
      Pick<ImportSheetData, 'fullNameCol' | 'levelCol' | 'genderCol' | 'hasHeader'>
    >,
  ) => {
    if (!importSheet) return;
    const nextSheet: ImportSheetData = {
      ...importSheet,
      ...patch,
    };
    setImportSheet(nextSheet);
    setImportRows(
      buildMappedImportRows(nextSheet, allMembers, importDefaultGender),
    );
    setBulkLevelChoice('__keep__');
    setBulkGenderChoice('__keep__');
    setImportError('');
  };

  const handleRowFieldChange = (
    rowNumber: number,
    patch: Partial<Pick<ParsedImportRow, 'fullName' | 'academicLevel' | 'gender'>>,
  ) => {
    setImportRows((prev) => {
      const next = prev.map((row) =>
        row.rowNumber === rowNumber ? { ...row, ...patch } : row,
      );
      return revalidateImportRows(next, allMembers, importDefaultGender);
    });
  };

  const handleRemoveImportRow = (rowNumber: number) => {
    setImportRows((prev) =>
      revalidateImportRows(
        prev.filter((row) => row.rowNumber !== rowNumber),
        allMembers,
        importDefaultGender,
      ),
    );
  };

  const handleClearInvalidLevels = () => {
    setImportRows((prev) => {
      const next = prev.map((row) => {
        const parsed = normalizeLevel(row.academicLevel);
        return parsed.ok ? row : { ...row, academicLevel: '' };
      });
      return revalidateImportRows(next, allMembers, importDefaultGender);
    });
  };

  const handleResetInvalidGenders = () => {
    setImportRows((prev) => {
      const next = prev.map((row) => {
        const parsed = normalizeGender(row.gender, importDefaultGender);
        return parsed.ok ? row : { ...row, gender: importDefaultGender };
      });
      return revalidateImportRows(next, allMembers, importDefaultGender);
    });
  };

  const handleBulkLevelApply = (value: string) => {
    setBulkLevelChoice(value);
    if (value === '__keep__') return;
    setImportRows((prev) => {
      const next = prev.map((row) => ({
        ...row,
        academicLevel: value,
      }));
      return revalidateImportRows(next, allMembers, importDefaultGender);
    });
  };

  const handleBulkGenderApply = (value: '__keep__' | 'male' | 'female') => {
    setBulkGenderChoice(value);
    if (value === '__keep__') return;
    setImportRows((prev) => {
      const next = prev.map((row) => ({
        ...row,
        gender: value,
      }));
      return revalidateImportRows(next, allMembers, importDefaultGender);
    });
  };

  const importSummary = useMemo(() => {
    let valid = 0;
    let maleCount = 0;
    let femaleCount = 0;
    let duplicates = 0;
    let invalid = 0;
    let invalidLevelCount = 0;
    let invalidGenderCount = 0;
    for (const row of importRows) {
      if (row.status === 'valid') {
        valid += 1;
        if (row.gender === 'female') femaleCount += 1;
        else maleCount += 1;
      } else if (
        row.status === 'duplicate_existing' ||
        row.status === 'duplicate_in_file'
      ) {
        duplicates += 1;
      } else {
        invalid += 1;
        if (!normalizeLevel(row.academicLevel).ok) {
          invalidLevelCount += 1;
        }
        if (!normalizeGender(row.gender, importDefaultGender).ok) {
          invalidGenderCount += 1;
        }
      }
    }
    return {
      valid,
      maleCount,
      femaleCount,
      duplicates,
      invalid,
      invalidLevelCount,
      invalidGenderCount,
    };
  }, [importRows, importDefaultGender]);

  const handleKeepFirst500Valid = () => {
    let keptValid = 0;
    setImportRows((prev) =>
      revalidateImportRows(
        prev.filter((row) => {
          if (row.status !== 'valid') return false;
          if (keptValid >= MAX_BULK_MEMBERS) return false;
          keptValid += 1;
          return true;
        }),
        allMembers,
        importDefaultGender,
      ),
    );
  };

  const handleConfirmImport = async () => {
    setImportError('');
    const validInputs = toValidMemberInputs(importRows, importDefaultGender);
    if (validInputs.length === 0) {
      setImportError('There are no valid non-duplicate rows to import.');
      return;
    }
    if (validInputs.length > MAX_BULK_MEMBERS) {
      setImportError(
        `You can import a maximum of ${MAX_BULK_MEMBERS} members at a time (currently ${validInputs.length}). Remove extra rows or click "Keep First ${MAX_BULK_MEMBERS}".`,
      );
      return;
    }
    try {
      const res = await onBulkImportMembers(validInputs);
      setImportResult(
        `Imported ${res.insertedCount} member${res.insertedCount === 1 ? '' : 's'}.`,
      );
      setImportSheet(null);
      setImportRows([]);
      setImportPaste('');
      setBulkLevelChoice('__keep__');
      setBulkGenderChoice('__keep__');
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Bulk import failed.',
      );
    }
  };

  const panelNoun = getGenderLabel(activePanel);

  return (
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {/* Header & Primary Actions */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
            {panelNoun} Members
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            {members.length === 0
              ? `Register ${panelNoun.toLowerCase()} chapel members by name and level (100–600), or import via Excel, CSV, and PDF.`
              : `${members.length} registered in ${panelNoun} panel · ${activeCount} active for roll call`}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
          <div className="grid grid-cols-3 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={openImportModal}
              className="tap-press min-h-[44px] sm:min-h-[42px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
              <span>Import</span>
            </button>

            {members.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => exportMembersCsv(members, activePanel)}
                  className="tap-press min-h-[44px] sm:min-h-[42px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void exportMembersXlsx(members, activePanel)}
                  className="tap-press min-h-[44px] sm:min-h-[42px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
                  <span>Excel</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="tap-press min-h-[44px] px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
          >
            <Plus className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
            <span>Add {panelNoun} Member</span>
          </button>
        </div>
      </div>

      {/* Search & Level Filter */}
      {members.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-8 relative">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members by name or level..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </div>

          <select
            aria-label="Filter by level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="sm:col-span-4 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
          >
            <option value="all">All Levels</option>
            <option value="">No level assigned</option>
            {ACADEMIC_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl} Level
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Member Directory */}
      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--card-shadow)] overflow-hidden">
        {members.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              No {panelNoun.toLowerCase()} members registered yet
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto">
              Add {panelNoun.toLowerCase()} members one by one, paste up to 500 names, or upload an Excel (.xlsx), CSV (.csv), or PDF (.pdf) file.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 text-[var(--brand-accent)]" />
                <span>Add {panelNoun} Member</span>
              </button>
              <button
                type="button"
                onClick={openImportModal}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>Import Excel / CSV / PDF</span>
              </button>
            </div>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
            No registered members match your search or level filter.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs font-bold text-[var(--text-secondary)]">
                    <th className="py-3 px-5">Full Name</th>
                    <th className="py-3 px-4">Level</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {filteredMembers.map((member) => (
                    <tr
                      key={member.id}
                      className="hover:bg-[var(--surface-hover)]/60 transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(member.fullName)}
                          </div>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {member.fullName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                        {member.academicLevel
                          ? `${member.academicLevel} Level`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            member.isActive
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {member.isActive ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{member.isActive ? 'Active' : 'Inactive'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(member)}
                            aria-label={`Edit ${member.fullName}`}
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl hover:bg-[var(--brand-soft)] text-[var(--brand-soft-text)] transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(member)}
                            aria-label={`Delete ${member.fullName}`}
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-300 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact List */}
            <ul className="md:hidden divide-y divide-[var(--border-subtle)]">
              {filteredMembers.map((member) => (
                <li
                  key={member.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-hover)]/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-bold flex items-center justify-center shrink-0">
                      {getInitials(member.fullName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {member.fullName}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)] mt-0.5">
                        <span className="font-mono tabular-nums">
                          {member.academicLevel
                            ? `${member.academicLevel} Level`
                            : 'No level'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold inline-flex items-center gap-1 ${
                            member.isActive
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {member.isActive ? (
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                          ) : (
                            <PauseCircle className="w-3 h-3 shrink-0" />
                          )}
                          <span>{member.isActive ? 'Active' : 'Inactive'}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(member)}
                      aria-label={`Edit ${member.fullName}`}
                      className="tap-press min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-[var(--brand-soft-text)] hover:bg-[var(--surface-hover)]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(member)}
                      aria-label={`Delete ${member.fullName}`}
                      className="tap-press min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Add / Edit Member Modal (Bottom Sheet on Phone) */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-modal-title"
          onClick={() => setFormOpen(false)}
        >
          <form
            onSubmit={handleSaveMember}
            onClick={(e) => e.stopPropagation()}
            className={`bg-[var(--surface)] rounded-t-3xl sm:rounded-2xl w-full max-h-[92vh] sm:max-h-[90vh] overflow-y-auto px-5 pt-3 pb-6 sm:p-6 border border-[var(--border-subtle)] shadow-2xl space-y-4 ${
              !editingMember && addMode === 'multiple' ? 'max-w-lg' : 'max-w-md'
            }`}
          >
            <div
              className="w-10 h-1 rounded-full bg-[var(--border-input)] mx-auto sm:hidden"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between gap-3">
              <h2
                id="member-modal-title"
                className="font-display text-lg font-bold text-[var(--text-primary)]"
              >
                {editingMember
                  ? 'Edit Member'
                  : addMode === 'multiple'
                    ? 'Add Multiple Members'
                    : 'Add Member'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-[var(--surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingMember && (
              <div
                role="tablist"
                aria-label="Add member mode"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={addMode === 'single'}
                  onClick={() => {
                    setAddMode('single');
                    setFormError('');
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    addMode === 'single'
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Single Member
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={addMode === 'multiple'}
                  onClick={() => {
                    setAddMode('multiple');
                    setFormError('');
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    addMode === 'multiple'
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Paste Multiple (Max 500)
                </button>
              </div>
            )}

            {formError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                {formError}
              </div>
            )}

            {!editingMember && addMode === 'multiple' ? (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="paste-multiple-names"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Paste Names *
                    </label>
                    <span
                      className={`text-[11px] font-mono font-semibold tabular-nums ${
                        pasteSummary.exceedsLimit
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {pasteSummary.totalCount} / {MAX_BULK_MEMBERS} max
                    </span>
                  </div>
                  <textarea
                    id="paste-multiple-names"
                    rows={7}
                    value={pasteNamesText}
                    onChange={(e) => setPasteNamesText(e.target.value)}
                    placeholder={
                      'Paste up to 500 names (one per line, or comma-separated):\nADEKUNLE ADEDAYO ISAIAH\nJANE DOE, 200, Female\nOLUSOLA OKIKI EMMANUEL - Male'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                  />
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Accepts one name per line, numbered lists, or <code className="font-mono">Name, Level, Gender</code> (Male / Female).
                  </p>
                </div>

                {pasteSummary.exceedsLimit && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                    Maximum of {MAX_BULK_MEMBERS} names can be saved at a time (currently {pasteSummary.totalCount}). Please split the list into batches of {MAX_BULK_MEMBERS}.
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[var(--text-primary)]">
                    Default Panel / Gender (for lines without Male/Female)
                  </span>
                  <div
                    role="group"
                    aria-label="Default Gender for Pasted Names"
                    className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
                  >
                    {(['male', 'female'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setPasteDefaultGender(g)}
                        aria-pressed={pasteDefaultGender === g}
                        className={`tap-press min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          pasteDefaultGender === g
                            ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {getGenderLabel(g)} Panel
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Default Level for Pasted Names (Optional)
                  </span>
                  <select
                    aria-label="Default Level for Pasted Names"
                    value={pasteDefaultLevel}
                    onChange={(e) => setPasteDefaultLevel(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                  >
                    <option value="">No level (unless included in line)</option>
                    {ACADEMIC_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl} Level
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2.5 pt-0.5 cursor-pointer min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={pasteIsActive}
                    onChange={(e) => setPasteIsActive(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--brand-primary)]"
                  />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Active members (include in Take Attendance roll call)
                  </span>
                </label>

                {pasteSummary.totalCount > 0 && (
                  <div className="rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-3 font-mono font-semibold tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Ready: {pasteSummary.validCount} ({pasteSummary.maleCount} Male · {pasteSummary.femaleCount} Female)
                      </span>
                      {pasteSummary.duplicateCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-300">
                          Duplicates skipped: {pasteSummary.duplicateCount}
                        </span>
                      )}
                      {pasteSummary.invalidCount > 0 && (
                        <span className="text-rose-700 dark:text-rose-300">
                          Invalid: {pasteSummary.invalidCount}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleReviewPastedInImportModal}
                      className="text-xs font-semibold text-[var(--brand-soft-text)] hover:underline"
                    >
                      Edit rows individually
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Full Name *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={form.fullName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, fullName: e.target.value }))
                    }
                    placeholder="Enter full name"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[var(--text-primary)]">
                    Gender / Panel *
                  </span>
                  <div
                    role="group"
                    aria-label="Member Gender"
                    className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
                  >
                    {(['male', 'female'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, gender: g }))
                        }
                        aria-pressed={(form.gender ?? activePanel) === g}
                        className={`tap-press min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          (form.gender ?? activePanel) === g
                            ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {getGenderLabel(g)}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Level (Optional)
                  </span>
                  <select
                    value={form.academicLevel ?? ''}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        academicLevel: e.target.value,
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                  >
                    <option value="">No level (optional)</option>
                    {ACADEMIC_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl} Level
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2.5 pt-1 cursor-pointer min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={form.isActive ?? true}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                    }
                    className="w-4 h-4 rounded accent-[var(--brand-primary)]"
                  />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Active member (include in Take Attendance roll call)
                  </span>
                </label>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="tap-press w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
              >
                Cancel
              </button>
              {!editingMember && addMode === 'multiple' ? (
                <button
                  type="submit"
                  disabled={
                    busy ||
                    pasteSummary.exceedsLimit ||
                    pasteSummary.validCount === 0
                  }
                  className="tap-press w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold"
                >
                  {busy
                    ? 'Saving...'
                    : `Save ${pasteSummary.validCount} Member${pasteSummary.validCount === 1 ? '' : 's'}`}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={busy}
                  className="tap-press w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold"
                >
                  {busy
                    ? 'Saving...'
                    : editingMember
                      ? 'Save Changes'
                      : 'Add Member'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Bulk Import Modal (Bottom Sheet on Phone) */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-import-title"
          onClick={() => setImportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--surface)] rounded-t-3xl sm:rounded-2xl max-w-3xl w-full max-h-[92vh] sm:max-h-[90vh] overflow-y-auto px-5 pt-3 pb-6 sm:p-6 border border-[var(--border-subtle)] shadow-2xl space-y-5"
          >
            <div
              className="w-10 h-1 rounded-full bg-[var(--border-input)] mx-auto sm:hidden"
              aria-hidden="true"
            />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="bulk-import-title"
                  className="font-display text-lg font-bold text-[var(--text-primary)]"
                >
                  Bulk Import Members (Excel, CSV & PDF)
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Upload an .xlsx, .csv, or .pdf file. Supports Male & Female columns or PDF headings, inline editing, and automatic duplicate checks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Close import modal"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-[var(--surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {importError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{importError}</span>
              </div>
            )}

            {importResult && (
              <div className="rounded-xl bg-[var(--brand-soft)] border border-[var(--brand-primary)]/30 px-3.5 py-2.5 text-xs font-semibold text-[var(--brand-soft-text)]">
                {importResult}
              </div>
            )}

            {/* Template Downloads & File Upload */}
            <div className="rounded-xl bg-[var(--surface-muted)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Step 1: Choose Default Panel, Template or Upload File
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadMemberTemplateXlsx()}
                    className="tap-press min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel Template (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={downloadMemberTemplateCsv}
                    className="tap-press min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Template (.csv)</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] px-3 py-2.5">
                <div className="text-xs">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Default Panel (if file has no Gender column or section)
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Rows with explicit Male/Female values or PDF headings still keep their own gender.
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Default Import Gender"
                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--surface-muted)] border border-[var(--border-subtle)] shrink-0"
                >
                  {(['male', 'female'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleImportDefaultGenderChange(g)}
                      aria-pressed={importDefaultGender === g}
                      className={`tap-press min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                        importDefaultGender === g
                          ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {getGenderLabel(g)}
                    </button>
                  ))}
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,.txt,.pdf,application/pdf"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="tap-press w-full min-h-[76px] rounded-xl border-2 border-dashed border-[var(--border-input)] hover:border-[var(--brand-primary)] bg-[var(--surface)] p-4 text-center space-y-1 transition-colors"
              >
                <p className="text-xs sm:text-sm font-semibold text-[var(--brand-soft-text)]">
                  Click to choose an Excel (.xlsx), CSV (.csv), or PDF (.pdf) file
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Columns: Full Name, optional Level (100–600), optional Gender (Male / Female). PDF Male/Female sections are detected automatically.
                </p>
              </button>
            </div>

            {/* Optional Paste CSV */}
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Or paste spreadsheet rows directly
                </span>
                <textarea
                  rows={3}
                  value={importPaste}
                  onChange={(e) => setImportPaste(e.target.value)}
                  placeholder="Full Name, Level, Gender (e.g. Jane Doe, 200, Female)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                />
              </label>
              <button
                type="button"
                onClick={handleParsePasted}
                className="tap-press min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                Preview Pasted Rows
              </button>
            </div>

            {/* Column Mapping & Editable Preview */}
            {importSheet && (
              <div className="space-y-3">
                {/* Column Mapper */}
                <div className="rounded-xl bg-[var(--surface-muted)] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Column Mapping & Level Options
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importSheet.hasHeader}
                        onChange={(e) =>
                          handleUpdateSheetMapping({ hasHeader: e.target.checked })
                        }
                        className="w-4 h-4 rounded accent-[var(--brand-primary)]"
                      />
                      <span>First row is header</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Full Name Column
                      </span>
                      <select
                        aria-label="Full Name Column"
                        value={importSheet.fullNameCol}
                        onChange={(e) =>
                          handleUpdateSheetMapping({
                            fullNameCol: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--border-input)] bg-[var(--surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                      >
                        {importSheet.columnLabels.map((label, idx) => (
                          <option key={idx} value={idx}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Level Column (Optional)
                      </span>
                      <select
                        aria-label="Level Column"
                        value={importSheet.levelCol}
                        onChange={(e) =>
                          handleUpdateSheetMapping({
                            levelCol: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--border-input)] bg-[var(--surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                      >
                        <option value={-1}>No Level column (leave blank)</option>
                        {importSheet.columnLabels.map((label, idx) => (
                          <option key={idx} value={idx}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Gender Column (Optional)
                      </span>
                      <select
                        aria-label="Gender Column"
                        value={importSheet.genderCol}
                        onChange={(e) =>
                          handleUpdateSheetMapping({
                            genderCol: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--border-input)] bg-[var(--surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                      >
                        <option value={-1}>
                          Use {getGenderLabel(importDefaultGender)} default
                        </option>
                        {importSheet.columnLabels.map((label, idx) => (
                          <option key={idx} value={idx}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                {/* Summary & Quick Level / Gender Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-[var(--text-primary)]">
                    Step 2: Review & Edit Rows ({importRows.length} rows · max {MAX_BULK_MEMBERS} per import)
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                    <span
                      className={
                        importSummary.valid > MAX_BULK_MEMBERS
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }
                    >
                      Valid: {importSummary.valid} / {MAX_BULK_MEMBERS} ({importSummary.maleCount}M · {importSummary.femaleCount}F)
                    </span>
                    <span className="text-amber-700 dark:text-amber-300">
                      Duplicates Skipped: {importSummary.duplicates}
                    </span>
                    <span className="text-rose-700 dark:text-rose-300">
                      Invalid: {importSummary.invalid}
                    </span>
                  </div>
                </div>

                {importSummary.valid > MAX_BULK_MEMBERS && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-200">
                    <span>
                      Maximum of {MAX_BULK_MEMBERS} members can be imported at a time (currently {importSummary.valid} valid rows).
                    </span>
                    <button
                      type="button"
                      onClick={handleKeepFirst500Valid}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--surface)] border border-rose-300 dark:border-rose-700 font-semibold text-rose-700 dark:text-rose-200 hover:bg-rose-100/60"
                    >
                      Keep First {MAX_BULK_MEMBERS}
                    </button>
                  </div>
                )}

                {importRows.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label
                          htmlFor="bulk-level-select"
                          className="text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Level:
                        </label>
                        <select
                          id="bulk-level-select"
                          value={bulkLevelChoice}
                          onChange={(e) => handleBulkLevelApply(e.target.value)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[var(--border-input)] bg-[var(--surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                        >
                          <option value="__keep__">Keep per-row levels</option>
                          <option value="">No level (leave blank)</option>
                          {ACADEMIC_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              All {lvl} Level
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <label
                          htmlFor="bulk-gender-select"
                          className="text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Gender:
                        </label>
                        <select
                          id="bulk-gender-select"
                          value={bulkGenderChoice}
                          onChange={(e) =>
                            handleBulkGenderApply(
                              e.target.value as '__keep__' | 'male' | 'female',
                            )
                          }
                          className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[var(--border-input)] bg-[var(--surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                        >
                          <option value="__keep__">Keep per-row genders</option>
                          <option value="male">All Male</option>
                          <option value="female">All Female</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {importSummary.invalidLevelCount > 0 && (
                        <button
                          type="button"
                          onClick={handleClearInvalidLevels}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[var(--brand-soft)] hover:opacity-90 border border-[var(--brand-primary)]/30 text-xs font-semibold text-[var(--brand-soft-text)]"
                        >
                          Clear {importSummary.invalidLevelCount} Invalid Level
                          {importSummary.invalidLevelCount === 1 ? '' : 's'}
                        </button>
                      )}
                      {importSummary.invalidGenderCount > 0 && (
                        <button
                          type="button"
                          onClick={handleResetInvalidGenders}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[var(--brand-soft)] hover:opacity-90 border border-[var(--brand-primary)]/30 text-xs font-semibold text-[var(--brand-soft-text)]"
                        >
                          Fix {importSummary.invalidGenderCount} Invalid Gender
                          {importSummary.invalidGenderCount === 1 ? '' : 's'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {importRows.length > 0 && (
                  <>
                    {/* Desktop Editable Table */}
                    <div className="hidden sm:block max-h-64 overflow-auto rounded-xl border border-[var(--border-subtle)]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-[var(--surface-muted)] sticky top-0 z-10 border-b border-[var(--border-subtle)]">
                          <tr>
                            <th className="py-2 px-3 w-12">Row</th>
                            <th className="py-2 px-3">Full Name</th>
                            <th className="py-2 px-3 w-36">Level</th>
                            <th className="py-2 px-3 w-32">Gender</th>
                            <th className="py-2 px-3">Check</th>
                            <th className="py-2 px-2 w-10 text-right">
                              <span className="sr-only">Remove</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {importRows.map((row) => {
                            const levelValid = normalizeLevel(row.academicLevel).ok;
                            const genderValid = normalizeGender(
                              row.gender,
                              importDefaultGender,
                            ).ok;
                            return (
                              <tr key={row.rowNumber}>
                                <td className="py-2 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                                  {row.rowNumber}
                                </td>
                                <td className="py-1.5 px-3">
                                  <input
                                    type="text"
                                    aria-label={`Full name for row ${row.rowNumber}`}
                                    value={row.fullName}
                                    onChange={(e) =>
                                      handleRowFieldChange(row.rowNumber, {
                                        fullName: e.target.value,
                                      })
                                    }
                                    placeholder="Enter full name"
                                    className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--border-input)] bg-[var(--surface)] text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                                  />
                                </td>
                                <td className="py-1.5 px-3">
                                  <select
                                    aria-label={`Level for row ${row.rowNumber}`}
                                    value={row.academicLevel}
                                    onChange={(e) =>
                                      handleRowFieldChange(row.rowNumber, {
                                        academicLevel: e.target.value,
                                      })
                                    }
                                    className={`w-full min-h-[34px] px-2 py-1 rounded-lg border text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40 ${
                                      levelValid
                                        ? 'border-[var(--border-input)] bg-[var(--surface)] text-[var(--text-primary)]'
                                        : 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200'
                                    }`}
                                  >
                                    {!levelValid && (
                                      <option value={row.academicLevel}>
                                        Invalid: {row.academicLevel}
                                      </option>
                                    )}
                                    <option value="">No level</option>
                                    {ACADEMIC_LEVELS.map((lvl) => (
                                      <option key={lvl} value={lvl}>
                                        {lvl} Level
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-1.5 px-3">
                                  <select
                                    aria-label={`Gender for row ${row.rowNumber}`}
                                    value={row.gender}
                                    onChange={(e) =>
                                      handleRowFieldChange(row.rowNumber, {
                                        gender: e.target.value,
                                      })
                                    }
                                    className={`w-full min-h-[34px] px-2 py-1 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40 ${
                                      genderValid
                                        ? 'border-[var(--border-input)] bg-[var(--surface)] text-[var(--text-primary)]'
                                        : 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200'
                                    }`}
                                  >
                                    {!genderValid && (
                                      <option value={row.gender}>
                                        Invalid: {row.gender}
                                      </option>
                                    )}
                                    <option value="male">Male</option>
                                    <option value="female">Female</option>
                                  </select>
                                </td>
                                <td className="py-2 px-3 font-semibold">
                                  {row.status === 'valid' ? (
                                    <span className="text-emerald-700 dark:text-emerald-300">
                                      Ready
                                    </span>
                                  ) : row.status === 'invalid' ? (
                                    <span className="text-rose-700 dark:text-rose-300">
                                      {row.reason}
                                    </span>
                                  ) : (
                                    <span className="text-amber-700 dark:text-amber-300">
                                      {row.reason}
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveImportRow(row.rowNumber)}
                                    aria-label={`Remove row ${row.rowNumber}`}
                                    className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[var(--text-secondary)] hover:text-rose-600"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Editable Row Cards */}
                    <ul className="sm:hidden max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)]">
                      {importRows.map((row) => {
                        const levelValid = normalizeLevel(row.academicLevel).ok;
                        const genderValid = normalizeGender(
                          row.gender,
                          importDefaultGender,
                        ).ok;
                        return (
                          <li key={row.rowNumber} className="p-3 space-y-2 bg-[var(--surface)]">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                                Row {row.rowNumber}
                              </span>
                              <div className="flex items-center gap-2">
                                {row.status === 'valid' ? (
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                    Ready
                                  </span>
                                ) : row.status === 'invalid' ? (
                                  <span className="font-semibold text-rose-700 dark:text-rose-300">
                                    {row.reason}
                                  </span>
                                ) : (
                                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                                    {row.reason}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveImportRow(row.rowNumber)}
                                  aria-label={`Remove row ${row.rowNumber}`}
                                  className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg hover:bg-rose-50 text-[var(--text-secondary)] hover:text-rose-600"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <input
                                type="text"
                                aria-label={`Full name for row ${row.rowNumber}`}
                                value={row.fullName}
                                onChange={(e) =>
                                  handleRowFieldChange(row.rowNumber, {
                                    fullName: e.target.value,
                                  })
                                }
                                placeholder="Full Name"
                                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text-primary)]"
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <select
                                  aria-label={`Level for row ${row.rowNumber}`}
                                  value={row.academicLevel}
                                  onChange={(e) =>
                                    handleRowFieldChange(row.rowNumber, {
                                      academicLevel: e.target.value,
                                    })
                                  }
                                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-mono ${
                                    levelValid
                                      ? 'border-[var(--border-input)] bg-[var(--surface-muted)] text-[var(--text-primary)]'
                                      : 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200'
                                  }`}
                                >
                                  {!levelValid && (
                                    <option value={row.academicLevel}>
                                      Invalid: {row.academicLevel}
                                    </option>
                                  )}
                                  <option value="">No level</option>
                                  {ACADEMIC_LEVELS.map((lvl) => (
                                    <option key={lvl} value={lvl}>
                                      {lvl} Level
                                    </option>
                                  ))}
                                </select>

                                <select
                                  aria-label={`Gender for row ${row.rowNumber}`}
                                  value={row.gender}
                                  onChange={(e) =>
                                    handleRowFieldChange(row.rowNumber, {
                                      gender: e.target.value,
                                    })
                                  }
                                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                    genderValid
                                      ? 'border-[var(--border-input)] bg-[var(--surface-muted)] text-[var(--text-primary)]'
                                      : 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200'
                                  }`}
                                >
                                  {!genderValid && (
                                    <option value={row.gender}>
                                      Invalid: {row.gender}
                                    </option>
                                  )}
                                  <option value="male">Male</option>
                                  <option value="female">Female</option>
                                </select>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="tap-press w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
              >
                Close
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  importSummary.valid === 0 ||
                  importSummary.valid > MAX_BULK_MEMBERS
                }
                onClick={handleConfirmImport}
                className="tap-press w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold"
              >
                {busy
                  ? 'Importing...'
                  : `Import ${importSummary.valid} Valid Member${importSummary.valid === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Member"
        message={
          deleteTarget
            ? `Remove ${deleteTarget.fullName}${deleteTarget.academicLevel ? ` (${deleteTarget.academicLevel} Level)` : ''}? Their past attendance marks will also be removed.`
            : ''
        }
        confirmLabel="Delete Member"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) {
            void onDeleteMember(target.id);
          }
        }}
      />
    </div>
  );
};
