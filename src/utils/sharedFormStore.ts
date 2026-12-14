import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DeptForm, FormRecord, LiveQuotaUsageSnapshot } from '../types.ts';
import { getRecordVerificationCode, validateRecordInput } from './deptLogic.ts';
import { injectAutoSubmissionTimestamps } from './importTimestampParser.ts';
import { checkDuplicateSubmission, evaluateFormAvailability } from './formLifecycle.ts';
import { computeQuotaCounts, evaluateQuotaForSubmission } from './formQuotas.ts';
import {
  sanitizePublicSubmissionPayload,
  type PublicBrandingSnapshot,
} from './formSync.ts';
import {
  validateSeminarAccessPin,
  validateSeminarRosterMatch,
} from './seminarCertificateClaim.ts';
import { DEFAULT_SETTINGS } from '../data/seedData.ts';
import {
  findStudentRegistrations,
  validateStudentLookupQuery,
  type StudentPortalWorkspaceSource,
} from './studentPortalEngine.ts';
import {
  buildCloudEntryFromPortalItem,
  matchesCloudEntryQuery,
  stripSensitiveRecordData,
  type StudentPortalCloudEntry,
} from './studentPortalCache.ts';
import {
  evaluateCertificateEligibility,
  findRegisteredParticipantForCertificateClaim,
  sanitizeRecordForPublicCertificateClaim,
  type CertificateEligibilityResult,
} from './certificateAutomationEngine.ts';

export interface StoredPublicFormEntry {
  workspaceId: string;
  form: DeptForm;
  branding: PublicBrandingSnapshot;
  updatedAt: string;
}

export interface StoredPublicSubmissionEntry {
  workspaceId: string;
  record: FormRecord;
}

interface PersistedSharedFormsFile {
  version: number;
  forms: Record<string, StoredPublicFormEntry>;
  submissions: StoredPublicSubmissionEntry[];
  studentIndex?: Record<string, StudentPortalCloudEntry>;
  deletedFormIds?: string[];
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;

function createEmptyStore(): PersistedSharedFormsFile {
  return { version: 1, forms: {}, submissions: [], studentIndex: {}, deletedFormIds: [] };
}

function isValidId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_RE.test(value.trim());
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export class SharedFormStore {
  private readonly baseDir: string;
  private readonly filePath: string;
  private state: PersistedSharedFormsFile;

  constructor(baseDir?: string) {
    const resolvedBase = path.resolve(baseDir || path.join(process.cwd(), 'data'));
    const resolvedFile = path.resolve(resolvedBase, 'shared-forms.json');
    if (!resolvedFile.startsWith(resolvedBase + path.sep)) {
      throw new Error('Invalid store path configuration.');
    }
    this.baseDir = resolvedBase;
    this.filePath = resolvedFile;
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedSharedFormsFile {
    try {
      if (!fs.existsSync(this.filePath)) {
        return createEmptyStore();
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedSharedFormsFile>;
      if (!parsed || typeof parsed !== 'object') {
        return createEmptyStore();
      }
      const deletedFormIds = Array.isArray(parsed.deletedFormIds)
        ? parsed.deletedFormIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        : [];
      const deletedSet = new Set(deletedFormIds);
      const rawForms = parsed.forms && typeof parsed.forms === 'object' ? parsed.forms : {};
      const cleanedForms: Record<string, StoredPublicFormEntry> = {};
      for (const [k, v] of Object.entries(rawForms)) {
        if (!deletedSet.has(k) && !deletedSet.has(v?.form?.id)) {
          cleanedForms[k] = v;
        }
      }
      const cleanedSubmissions = Array.isArray(parsed.submissions)
        ? parsed.submissions.filter((sub) => !deletedSet.has(sub?.record?.formId))
        : [];
      const rawStudentIndex =
        parsed.studentIndex && typeof parsed.studentIndex === 'object' ? parsed.studentIndex : {};
      const cleanedStudentIndex: Record<string, StudentPortalCloudEntry> = {};
      for (const [k, v] of Object.entries(rawStudentIndex)) {
        if (!deletedSet.has(v?.formId)) {
          cleanedStudentIndex[k] = v;
        }
      }
      return {
        version: 1,
        forms: cleanedForms,
        submissions: cleanedSubmissions,
        studentIndex: cleanedStudentIndex,
        deletedFormIds,
      };
    } catch {
      return createEmptyStore();
    }
  }

  private persistToDisk(): void {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const tmpPath = path.resolve(
      this.baseDir,
      `shared-forms.${process.pid}.${Date.now()}.tmp`
    );
    if (!tmpPath.startsWith(this.baseDir + path.sep)) {
      throw new Error('Refused write outside store directory.');
    }
    fs.writeFileSync(tmpPath, JSON.stringify(this.state), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  upsertPublicForm(input: {
    workspaceId: string;
    form: DeptForm;
    branding: PublicBrandingSnapshot;
  }): { ok: true; formId: string; workspaceId: string } {
    if (!isValidId(input.workspaceId)) {
      throw new Error('Invalid workspaceId format.');
    }
    if (!input.form || !isValidId(input.form.id) || !Array.isArray(input.form.fields)) {
      throw new Error('Invalid form schema payload.');
    }

    const workspaceId = input.workspaceId.trim();
    const formId = input.form.id.trim();

    // Never allow a stale device/browser to resurrect a permanently deleted form
    if (Array.isArray(this.state.deletedFormIds) && this.state.deletedFormIds.includes(formId)) {
      return { ok: true, formId, workspaceId };
    }

    // Prevent another workspace from overwriting an existing form belonging to a different workspace
    const existing = this.state.forms[formId];
    if (existing && existing.workspaceId !== workspaceId) {
      throw new Error('Form belongs to a different workspace.');
    }

    this.state.forms[formId] = {
      workspaceId,
      form: {
        ...input.form,
        id: formId,
        title: String(input.form.title || 'Untitled Form').slice(0, 200),
        description: String(input.form.description || '').slice(0, 2000),
      },
      branding: {
        universityName: String(input.branding?.universityName || 'Organization').slice(0, 160),
        universityShortName: input.branding?.universityShortName
          ? String(input.branding.universityShortName).slice(0, 40)
          : undefined,
        departmentName: String(input.branding?.departmentName || 'Department').slice(0, 160),
        tagline: String(input.branding?.tagline || '').slice(0, 240),
        address: String(input.branding?.address || '').slice(0, 240),
        refPrefix: String(input.branding?.refPrefix || 'ORG/2026').slice(0, 40),
        logoDataUrl:
          typeof input.branding?.logoDataUrl === 'string' &&
          input.branding.logoDataUrl.length <= 2_500_000
            ? input.branding.logoDataUrl
            : '',
        universityLogoDataUrl:
          typeof input.branding?.universityLogoDataUrl === 'string' &&
          input.branding.universityLogoDataUrl.length <= 2_500_000
            ? input.branding.universityLogoDataUrl
            : '',
        extractedLogoColor: input.branding?.extractedLogoColor,
        autoMatchThemeToLogo: input.branding?.autoMatchThemeToLogo,
        accentColor: input.branding?.accentColor || '#1B3B8C',
      },
      updatedAt: new Date().toISOString(),
    };

    this.persistToDisk();
    return { ok: true, formId, workspaceId };
  }

  getDeletedFormIds(): string[] {
    if (!Array.isArray(this.state.deletedFormIds)) return [];
    return Array.from(new Set(this.state.deletedFormIds.filter((id) => typeof id === 'string' && id.trim())));
  }

  recordDeletedFormIds(ids: string[]): void {
    if (!Array.isArray(ids) || ids.length === 0) return;
    if (!Array.isArray(this.state.deletedFormIds)) {
      this.state.deletedFormIds = [];
    }
    let changed = false;
    for (const rawId of ids) {
      if (!isValidId(rawId)) continue;
      const cleanFormId = rawId.trim();
      if (!this.state.deletedFormIds.includes(cleanFormId)) {
        this.state.deletedFormIds.push(cleanFormId);
        changed = true;
      }
      if (this.state.forms[cleanFormId]) {
        delete this.state.forms[cleanFormId];
        changed = true;
      }
      const prevSubCount = this.state.submissions.length;
      this.state.submissions = this.state.submissions.filter(
        (s) => s.record.formId !== cleanFormId
      );
      if (this.state.submissions.length !== prevSubCount) {
        changed = true;
      }
      if (this.state.studentIndex && typeof this.state.studentIndex === 'object') {
        for (const [key, idxEntry] of Object.entries(this.state.studentIndex)) {
          if (idxEntry?.formId === cleanFormId) {
            delete this.state.studentIndex[key];
            changed = true;
          }
        }
      }
    }
    if (this.state.deletedFormIds.length > 2000) {
      this.state.deletedFormIds = this.state.deletedFormIds.slice(-2000);
    }
    if (changed) {
      this.persistToDisk();
    }
  }

  getPublicForm(formId: string, orgId?: string): {
    workspaceId: string;
    form: DeptForm;
    branding: PublicBrandingSnapshot;
    submissionCount: number;
    quotaCounts: LiveQuotaUsageSnapshot;
  } | null {
    if (!isValidId(formId)) return null;
    const cleanFormId = formId.trim();
    if (Array.isArray(this.state.deletedFormIds) && this.state.deletedFormIds.includes(cleanFormId)) {
      return null;
    }
    const entry = this.state.forms[cleanFormId];
    if (!entry) return null;
    if (orgId && isValidId(orgId) && entry.workspaceId !== orgId.trim()) {
      return null;
    }
    const existingForForm = this.state.submissions
      .filter((s) => s.workspaceId === entry.workspaceId && s.record.formId === entry.form.id)
      .map((s) => s.record);
    const quotaCounts = computeQuotaCounts(entry.form, existingForForm);
    return {
      workspaceId: entry.workspaceId,
      form: { ...entry.form, liveQuotaCounts: quotaCounts },
      branding: entry.branding,
      submissionCount: existingForForm.length,
      quotaCounts,
    };
  }

  private idempotencyCache = new Map<string, { workspaceId: string; record: FormRecord; submissionCount: number; expiresAt: number }>();

  submitPublicEntry(input: {
    formId: string;
    orgId?: string;
    data: unknown;
    attachments?: unknown;
    accessPin?: string;
    clientSubmissionId?: string;
  }):
    | { ok: true; record: FormRecord; workspaceId: string; submissionCount: number }
    | { ok: false; status: number; error: string; fieldErrors?: Record<string, string> } {
    if (!isValidId(input.formId)) {
      return { ok: false, status: 400, error: 'Invalid form identifier.' };
    }
    const cleanIdemKey =
      typeof input.clientSubmissionId === 'string' && isValidId(input.clientSubmissionId)
        ? `${input.formId.trim()}:${input.clientSubmissionId.trim()}`
        : '';
    if (cleanIdemKey) {
      const cached = this.idempotencyCache.get(cleanIdemKey);
      if (cached && cached.expiresAt > Date.now()) {
        return {
          ok: true,
          record: cached.record,
          workspaceId: cached.workspaceId,
          submissionCount: cached.submissionCount,
        };
      }
    }
    const entry = this.state.forms[input.formId.trim()];
    if (!entry) {
      return { ok: false, status: 404, error: 'Form not found or not published yet.' };
    }
    if (input.orgId && isValidId(input.orgId) && entry.workspaceId !== input.orgId.trim()) {
      return { ok: false, status: 404, error: 'Form not found for this organization.' };
    }

    const existingForForm = this.state.submissions
      .filter((s) => s.workspaceId === entry.workspaceId && s.record.formId === entry.form.id)
      .map((s) => s.record);

    const availability = evaluateFormAvailability(entry.form, existingForForm);
    if (!availability.canAccept) {
      return {
        ok: false,
        status: 409,
        error: availability.message || availability.reason || 'This form is currently not accepting responses.',
      };
    }

    const pinCheck = validateSeminarAccessPin(entry.form, input.accessPin);
    if (!pinCheck.valid) {
      return {
        ok: false,
        status: 403,
        error: pinCheck.error || 'Invalid Seminar Hall PIN.',
      };
    }

    const { data, attachments } = sanitizePublicSubmissionPayload(
      entry.form,
      input.data,
      input.attachments
    );

    const rosterCheck = validateSeminarRosterMatch(entry.form, data);
    if (!rosterCheck.valid) {
      return {
        ok: false,
        status: 403,
        error: rosterCheck.error || 'Not listed on the authorized seminar roster.',
      };
    }

    const fieldErrors = validateRecordInput(entry.form, data);
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        status: 400,
        error: 'Please complete all required fields.',
        fieldErrors,
      };
    }

    const dup = checkDuplicateSubmission(entry.form, data, existingForForm);
    if (dup.isDuplicate) {
      return {
        ok: false,
        status: 409,
        error: `A submission with this ${dup.fieldLabel || 'identifier'} (${dup.matchedValue}) already exists for this form.`,
      };
    }

    const quotaCheck = evaluateQuotaForSubmission(entry.form, data, existingForForm);
    if (!quotaCheck.allowed) {
      return {
        ok: false,
        status: 409,
        error: quotaCheck.message || 'Seat quota for your selected department or university is full.',
      };
    }

    const newId = `pub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const verificationCode = getRecordVerificationCode(
      { id: newId, formId: entry.form.id },
      entry.branding.refPrefix
    );

    const stamped = injectAutoSubmissionTimestamps(entry.form, data);
    const record: FormRecord = {
      id: newId,
      formId: entry.form.id,
      submittedAt: stamped.submittedAt,
      status: 'Pending',
      syncState: 'Synced',
      data: stamped.data,
      attachments: attachments.length > 0 ? attachments : undefined,
      verificationCode,
      certificateStatus: entry.form.certificateConfig?.enabled ? 'Pending' : 'Not Enabled',
      source: 'public-link',
      notes: 'Submitted via public shareable form link',
    };

    this.state.submissions.unshift({
      workspaceId: entry.workspaceId,
      record,
    });
    this.persistToDisk();

    const resultPayload = {
      ok: true as const,
      record,
      workspaceId: entry.workspaceId,
      submissionCount: existingForForm.length + 1,
    };
    if (cleanIdemKey) {
      const now = Date.now();
      this.idempotencyCache.set(cleanIdemKey, {
        workspaceId: entry.workspaceId,
        record,
        submissionCount: resultPayload.submissionCount,
        expiresAt: now + 10 * 60 * 1000,
      });
      if (this.idempotencyCache.size > 500) {
        for (const [k, v] of this.idempotencyCache.entries()) {
          if (v.expiresAt <= now) this.idempotencyCache.delete(k);
        }
      }
    }

    return resultPayload;
  }

  listWorkspaceSubmissions(workspaceId: string, formId?: string): FormRecord[] {
    if (!isValidId(workspaceId)) return [];
    const targetWs = workspaceId.trim();
    const targetForm = formId && isValidId(formId) ? formId.trim() : null;
    const deletedSet = new Set(this.state.deletedFormIds || []);
    if (targetForm && deletedSet.has(targetForm)) return [];
    return this.state.submissions
      .filter(
        (s) =>
          s.workspaceId === targetWs &&
          !deletedSet.has(s.record.formId) &&
          (!targetForm || s.record.formId === targetForm)
      )
      .map((s) => s.record);
  }

  deleteForm(workspaceId: string, formId: string): boolean {
    if (!isValidId(formId)) return false;
    const cleanFormId = formId.trim();
    const cleanWsId = isValidId(workspaceId) ? workspaceId.trim() : '';
    const entry = this.state.forms[cleanFormId];

    // If a workspaceId was provided and the form exists under a different workspace, block unauthorized deletion
    if (entry && cleanWsId && entry.workspaceId !== cleanWsId) return false;

    const existed = Boolean(entry);
    if (entry) {
      delete this.state.forms[cleanFormId];
    }

    // Always purge ALL submissions & studentIndex entries associated with this formId
    this.state.submissions = this.state.submissions.filter(
      (s) => s.record.formId !== cleanFormId
    );
    if (this.state.studentIndex && typeof this.state.studentIndex === 'object') {
      for (const [key, idxEntry] of Object.entries(this.state.studentIndex)) {
        if (idxEntry?.formId === cleanFormId) {
          delete this.state.studentIndex[key];
        }
      }
    }

    // Record permanent server tombstone so stale clients cannot resurrect this form
    if (!Array.isArray(this.state.deletedFormIds)) {
      this.state.deletedFormIds = [];
    }
    if (!this.state.deletedFormIds.includes(cleanFormId)) {
      this.state.deletedFormIds.push(cleanFormId);
      if (this.state.deletedFormIds.length > 2000) {
        this.state.deletedFormIds = this.state.deletedFormIds.slice(-2000);
      }
    }

    this.persistToDisk();
    return existed || true;
  }

  verifyRecord(recordId: string, code: string): {
    record: FormRecord;
    form: DeptForm;
    branding: PublicBrandingSnapshot;
  } | null {
    if (!isValidId(recordId) || typeof code !== 'string' || !code.trim()) {
      return null;
    }
    const cleanCode = code.trim().toUpperCase();
    const hit = this.state.submissions.find((s) => s.record.id === recordId.trim());
    if (!hit || !hit.record.verificationCode) return null;
    if (!timingSafeEqualString(hit.record.verificationCode.toUpperCase(), cleanCode)) {
      return null;
    }
    const formEntry = this.state.forms[hit.record.formId];
    if (!formEntry) return null;
    return {
      record: hit.record,
      form: formEntry.form,
      branding: formEntry.branding,
    };
  }

  /**
   * Privacy-safe exact-match lookup for Student Self-Service Portal.
   * Requires exact Email, Registration/Roll/CMS ID, or Verification Code (no directory listing),
   * and strips CNIC fields, base64 blobs, and internal admin notes.
   */
  /**
   * Upserts privacy-safe student self-service entries (CNIC & admin notes strictly stripped)
   * so any student phone connected to the server can immediately find their registrations
   * across all synced university and department workspaces.
   */
  upsertStudentIndexEntries(rawEntries: StudentPortalCloudEntry[]): number {
    if (!Array.isArray(rawEntries) || rawEntries.length === 0) return 0;
    if (!this.state.studentIndex || typeof this.state.studentIndex !== 'object') {
      this.state.studentIndex = {};
    }
    const deletedSet = new Set(this.state.deletedFormIds || []);
    let upserted = 0;
    for (const raw of rawEntries.slice(0, 1000)) {
      if (!raw || typeof raw !== 'object') continue;
      const recordId = String(raw.recordId || '').trim().slice(0, 120);
      const formId = String(raw.formId || '').trim().slice(0, 120);
      if (!isValidId(recordId) || !isValidId(formId)) continue;
      // Never allow stale clients to re-insert a permanently deleted form into the student lookup index
      if (deletedSet.has(formId)) continue;
      const safeStatus: FormRecord['status'] =
        raw.verificationStatus === 'Verified' || raw.verificationStatus === 'Flagged'
          ? raw.verificationStatus
          : 'Pending';
      const cleanEntry: StudentPortalCloudEntry = {
        recordId,
        formId,
        workspaceId: String(raw.workspaceId || 'ws-primary').trim().slice(0, 120),
        portalLabel: String(raw.portalLabel || 'University Portal').trim().slice(0, 160),
        formTitle: String(raw.formTitle || 'Registered Event').trim().slice(0, 200),
        category: String(raw.category || 'Event').trim().slice(0, 80),
        venue: String(raw.venue || 'Campus Venue').trim().slice(0, 200),
        deadline: String(raw.deadline || '').trim().slice(0, 64),
        submittedAt: String(raw.submittedAt || new Date().toISOString()).trim().slice(0, 64),
        studentName: String(raw.studentName || 'Participant').trim().slice(0, 160),
        regNo: String(raw.regNo || '').trim().slice(0, 80),
        email: String(raw.email || '').trim().slice(0, 254),
        department: String(raw.department || '').trim().slice(0, 160),
        semester: String(raw.semester || '').trim().slice(0, 64),
        verificationStatus: safeStatus,
        verificationCode: String(raw.verificationCode || '').trim().slice(0, 80),
        certificateId:
          typeof raw.certificateId === 'string' && raw.certificateId.trim()
            ? raw.certificateId.trim().slice(0, 120)
            : undefined,
        certificateSentAt:
          typeof raw.certificateSentAt === 'string' && raw.certificateSentAt.trim()
            ? raw.certificateSentAt.trim().slice(0, 64)
            : undefined,
        certificateStatus:
          raw.certificateStatus === 'Sent' ||
          raw.certificateStatus === 'Pending' ||
          raw.certificateStatus === 'Queued' ||
          raw.certificateStatus === 'Failed' ||
          raw.certificateStatus === 'Not Enabled'
            ? raw.certificateStatus
            : undefined,
        payment: raw.payment && typeof raw.payment === 'object' ? raw.payment : undefined,
        safeData: stripSensitiveRecordData(raw.safeData),
      };
      this.state.studentIndex[`${formId}:${recordId}`] = cleanEntry;
      upserted += 1;
    }

    // Keep index bounded at 3,000 most recent entries to protect server disk/memory
    const keys = Object.keys(this.state.studentIndex);
    if (keys.length > 3000) {
      const sorted = keys.sort((a, b) => {
        const ta = this.state.studentIndex?.[a]?.submittedAt || '';
        const tb = this.state.studentIndex?.[b]?.submittedAt || '';
        return tb.localeCompare(ta);
      });
      const trimmed: Record<string, StudentPortalCloudEntry> = {};
      for (const k of sorted.slice(0, 3000)) {
        const entry = this.state.studentIndex[k];
        if (entry) trimmed[k] = entry;
      }
      this.state.studentIndex = trimmed;
    }

    if (upserted > 0) {
      this.persistToDisk();
    }
    return upserted;
  }

  /**
   * Privacy-safe exact-match student lookup across all stored server forms, submissions,
   * AND synced studentIndex entries. Strips CNIC fields and internal admin notes.
   */
  lookupStudentRegistrations(
    rawQuery: string,
    origin?: string
  ): Array<{
    entry: StudentPortalCloudEntry;
    form?: DeptForm;
    branding?: PublicBrandingSnapshot;
  }> {
    const check = validateStudentLookupQuery(rawQuery);
    if (!check.valid) return [];

    const deletedSet = new Set(this.state.deletedFormIds || []);
    const formsByWs = new Map<string, DeptForm[]>();
    const brandingByWs = new Map<string, PublicBrandingSnapshot>();
    const formEntryById = new Map<string, StoredPublicFormEntry>();

    for (const fEntry of Object.values(this.state.forms)) {
      if (!fEntry?.form?.id) continue;
      if (deletedSet.has(fEntry.form.id)) continue;
      formEntryById.set(fEntry.form.id, fEntry);
      const list = formsByWs.get(fEntry.workspaceId) || [];
      list.push(fEntry.form);
      formsByWs.set(fEntry.workspaceId, list);
      if (!brandingByWs.has(fEntry.workspaceId)) {
        brandingByWs.set(fEntry.workspaceId, fEntry.branding);
      }
    }

    const recordsByWs = new Map<string, FormRecord[]>();
    for (const sub of this.state.submissions) {
      if (!sub?.record?.id || !sub.record.formId) continue;
      if (deletedSet.has(sub.record.formId)) continue;
      if (!formEntryById.has(sub.record.formId)) continue;
      const list = recordsByWs.get(sub.workspaceId) || [];
      list.push(sub.record);
      recordsByWs.set(sub.workspaceId, list);
    }

    const sources: StudentPortalWorkspaceSource[] = Array.from(
      new Set([...formsByWs.keys(), ...recordsByWs.keys()])
    ).map((wsId) => {
      const b = brandingByWs.get(wsId);
      const wsSettings = {
        ...DEFAULT_SETTINGS,
        ...(b || {}),
      };
      return {
        workspaceId: wsId,
        portalLabel: wsSettings.departmentName || wsSettings.universityName || 'University Portal',
        settings: wsSettings,
        forms: formsByWs.get(wsId) || [],
        records: recordsByWs.get(wsId) || [],
      };
    });

    const matched = findStudentRegistrations({
      query: rawQuery,
      sources,
      origin,
    });

    const byKey = new Map<
      string,
      {
        entry: StudentPortalCloudEntry;
        form?: DeptForm;
        branding?: PublicBrandingSnapshot;
      }
    >();

    for (const item of matched) {
      if (deletedSet.has(item.formId)) continue;
      const storedForm = formEntryById.get(item.formId);
      byKey.set(`${item.formId}:${item.recordId}`, {
        entry: buildCloudEntryFromPortalItem(item),
        form: storedForm?.form || item.form,
        branding: storedForm?.branding || {
          universityName: item.settings.universityName,
          departmentName: item.settings.departmentName,
          tagline: item.settings.tagline,
          address: item.settings.address,
          logoDataUrl: '',
          universityLogoDataUrl: '',
          refPrefix: item.settings.refPrefix,
          accentColor: item.settings.accentColor,
        },
      });
    }

    // Also search synced studentIndex entries (covers Admin/Department synced Firestore records)
    for (const idxEntry of Object.values(this.state.studentIndex || {})) {
      if (!idxEntry?.formId || !idxEntry?.recordId) continue;
      if (deletedSet.has(idxEntry.formId)) continue;
      if (!matchesCloudEntryQuery(idxEntry, rawQuery)) continue;
      const key = `${idxEntry.formId}:${idxEntry.recordId}`;
      const storedForm = formEntryById.get(idxEntry.formId);
      if (!byKey.has(key)) {
        byKey.set(key, {
          entry: idxEntry,
          form: storedForm?.form,
          branding: storedForm?.branding,
        });
      }
    }

    return Array.from(byKey.values())
      .sort((a, b) => (b.entry.submittedAt || '').localeCompare(a.entry.submittedAt || ''))
      .slice(0, 40);
  }

  /**
   * Privacy-safe Type 1 Registered Student Certificate lookup scoped strictly to a single form
   * (and its optional linked registration source form). Blocks CNIC queries, strips sensitive
   * fields, and evaluates the form's configured Eligibility Gate.
   */
  lookupRegisteredCertificateClaim(
    formId: string,
    rawQuery: string,
    orgId?: string
  ):
    | { ok: false; status: number; error: string }
    | {
        ok: true;
        matched: false;
        blocked?: boolean;
        reason: string;
        formTitle: string;
      }
    | {
        ok: true;
        matched: true;
        record: FormRecord;
        eligibility: CertificateEligibilityResult;
        formTitle: string;
        workspaceId: string;
      } {
    const found = this.getPublicForm(formId, orgId);
    if (!found) {
      return { ok: false, status: 404, error: 'Certificate portal form not found or not published.' };
    }

    const { form, branding, workspaceId } = found;
    const allowedFormIds = new Set<string>([form.id]);
    const linkedSourceId = form.certificateConfig?.registeredSourceFormId?.trim();
    if (linkedSourceId) {
      allowedFormIds.add(linkedSourceId);
    }

    const candidatesById = new Map<string, FormRecord>();
    for (const sub of this.state.submissions) {
      if (!sub?.record?.id) continue;
      if (sub.workspaceId !== workspaceId) continue;
      if (!allowedFormIds.has(sub.record.formId)) continue;
      candidatesById.set(sub.record.id, sub.record);
    }

    for (const idxEntry of Object.values(this.state.studentIndex || {})) {
      if (!idxEntry?.recordId || !allowedFormIds.has(idxEntry.formId)) continue;
      if (idxEntry.workspaceId && idxEntry.workspaceId !== workspaceId) continue;
      if (candidatesById.has(idxEntry.recordId)) continue;

      const safeData: Record<string, string> = {
        ...(idxEntry.safeData || {}),
      };
      if (idxEntry.studentName && !safeData.fullName) safeData.fullName = idxEntry.studentName;
      if (idxEntry.regNo && !safeData.regNo) safeData.regNo = idxEntry.regNo;
      if (idxEntry.email && !safeData.email) safeData.email = idxEntry.email;
      if (idxEntry.department && !safeData.department) safeData.department = idxEntry.department;
      if (idxEntry.semester && !safeData.semester) safeData.semester = idxEntry.semester;

      candidatesById.set(idxEntry.recordId, {
        id: idxEntry.recordId,
        formId: idxEntry.formId,
        submittedAt: idxEntry.submittedAt || new Date().toISOString(),
        status: idxEntry.verificationStatus || 'Pending',
        syncState: 'Synced',
        data: safeData,
        verificationCode: idxEntry.verificationCode,
        certificateId: idxEntry.certificateId,
        certificateSentAt: idxEntry.certificateSentAt,
        certificateStatus: idxEntry.certificateStatus,
        payment: idxEntry.payment,
      });
    }

    const lookup = findRegisteredParticipantForCertificateClaim({
      query: rawQuery,
      records: Array.from(candidatesById.values()),
      form,
      refPrefix: branding.refPrefix,
    });

    if (!lookup.matched) {
      return {
        ok: true,
        matched: false,
        blocked: lookup.blocked,
        reason: lookup.reason,
        formTitle: form.title,
      };
    }

    const eligibility = evaluateCertificateEligibility(lookup.record, form);
    const safeRecord = sanitizeRecordForPublicCertificateClaim(lookup.record);

    return {
      ok: true,
      matched: true,
      record: safeRecord,
      eligibility,
      formTitle: form.title,
      workspaceId,
    };
  }
}
