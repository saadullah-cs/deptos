import type {
  DeptForm,
  DeptSettings,
  EventAutomationConfig,
  FormField,
  FormRecord,
  RecordAttachment,
} from '../types.ts';
import { getRecordVerificationCode } from './deptLogic.ts';
import { sanitizeUntrustedText } from './rateLimiter.ts';
import { normalizeLegacyCentralPortalName } from './universityAdmin.ts';

export interface PublicBrandingSnapshot {
  universityName: string;
  universityShortName?: string;
  departmentName: string;
  tagline: string;
  address: string;
  refPrefix: string;
  logoDataUrl: string;
  universityLogoDataUrl: string;
  extractedLogoColor?: string;
  autoMatchThemeToLogo?: boolean;
  accentColor: string;
  automation?: EventAutomationConfig;
}

export interface GoogleFormSchemaItem {
  itemId?: string;
  title?: string;
  questionItem?: {
    question?: {
      questionId?: string;
      required?: boolean;
    };
  };
  questionGroupItem?: {
    questions?: Array<{
      questionId?: string;
      rowQuestion?: { title?: string };
    }>;
  };
}

export interface GoogleFormSchemaResponse {
  formId?: string;
  info?: {
    title?: string;
    description?: string;
  };
  items?: GoogleFormSchemaItem[];
}

export interface GoogleFormAnswerValue {
  questionId?: string;
  textAnswers?: {
    answers?: Array<{ value?: string }>;
  };
  fileUploadAnswers?: {
    answers?: Array<{ fileId?: string; fileName?: string }>;
  };
}

export interface GoogleFormResponseItem {
  responseId: string;
  createTime?: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers?: Record<string, GoogleFormAnswerValue>;
}

export interface TitledExternalResponse {
  responseId: string;
  submittedAt?: string;
  respondentEmail?: string;
  answersByTitle: Record<string, string>;
}

const ALLOWED_ATTACHMENT_MIME_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Extracts ONLY non-sensitive public branding properties for public form / verification views.
 * Never exposes PIN hashes, biometric credentials, Apps Script URLs, or external auth headers.
 */
export function extractPublicBranding(settings: DeptSettings): PublicBrandingSnapshot {
  return {
    universityName: String(settings.universityName || 'Organization').slice(0, 160),
    universityShortName: settings.universityShortName
      ? String(settings.universityShortName).slice(0, 40)
      : undefined,
    departmentName: (
      normalizeLegacyCentralPortalName(settings.departmentName) || 'Department'
    ).slice(0, 160),
    tagline: String(settings.tagline || '').slice(0, 240),
    address: String(settings.address || '').slice(0, 240),
    refPrefix: String(settings.refPrefix || 'ORG/2026').slice(0, 40),
    logoDataUrl:
      typeof settings.logoDataUrl === 'string' && settings.logoDataUrl.length <= 2_500_000
        ? settings.logoDataUrl
        : '',
    universityLogoDataUrl:
      typeof settings.universityLogoDataUrl === 'string' &&
      settings.universityLogoDataUrl.length <= 2_500_000
        ? settings.universityLogoDataUrl
        : '',
    extractedLogoColor: settings.extractedLogoColor,
    autoMatchThemeToLogo: settings.autoMatchThemeToLogo,
    accentColor: settings.accentColor || '#1B3B8C',
    automation: settings.automation,
  };
}

function normalizeLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const FIELD_SYNONYM_GROUPS: string[][] = [
  ['name', 'full name', 'student name', 'participant name', 'applicant name', 'your name'],
  ['email', 'email address', 'e mail', 'mail', 'gmail', 'respondent email'],
  ['phone', 'phone number', 'mobile', 'mobile number', 'whatsapp', 'whatsapp number', 'contact', 'contact number'],
  ['reg no', 'registration no', 'registration number', 'roll no', 'roll number', 'student id', 'id no'],
  ['department', 'dept', 'department name'],
  ['university', 'institution', 'institute', 'college', 'organization'],
  ['semester', 'sem', 'batch', 'cohort'],
  ['section', 'sec'],
  ['address', 'home address', 'street address', 'postal address'],
  ['zip', 'zip code', 'postal code', 'postcode'],
];

function hasWholePhrase(haystack: string, phrase: string): boolean {
  if (haystack === phrase) return true;
  return ` ${haystack} `.includes(` ${phrase} `);
}

function areLabelsEquivalent(a: string, b: string): boolean {
  const na = normalizeLabel(a);
  const nb = normalizeLabel(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) {
    return true;
  }
  for (const group of FIELD_SYNONYM_GROUPS) {
    const matchA = group.some((syn) => hasWholePhrase(na, syn));
    const matchB = group.some((syn) => hasWholePhrase(nb, syn));
    if (matchA && matchB) {
      return true;
    }
  }
  return false;
}

function matchTitleToField(
  title: string,
  fields: FormField[],
  usedFieldIds: Set<string>,
  fallbackIndex?: number
): FormField | null {
  const norm = normalizeLabel(title);
  // 1. Exact normalized label or field id match
  const exact = fields.find(
    (f) => !usedFieldIds.has(f.id) && (normalizeLabel(f.label) === norm || normalizeLabel(f.id) === norm)
  );
  if (exact) return exact;

  // 2. Synonym / substring match
  const fuzzy = fields.find((f) => !usedFieldIds.has(f.id) && areLabelsEquivalent(f.label, title));
  if (fuzzy) return fuzzy;

  // 3. Positional fallback when Google Form questions were created from DeptForm.fields in order
  if (
    typeof fallbackIndex === 'number' &&
    fallbackIndex >= 0 &&
    fallbackIndex < fields.length &&
    !usedFieldIds.has(fields[fallbackIndex].id)
  ) {
    return fields[fallbackIndex];
  }

  return null;
}

function extractAnswerString(answer?: GoogleFormAnswerValue): string {
  if (!answer) return '';
  if (answer.textAnswers?.answers && answer.textAnswers.answers.length > 0) {
    return answer.textAnswers.answers
      .map((item) => (item.value ?? '').trim())
      .filter(Boolean)
      .join(', ');
  }
  if (answer.fileUploadAnswers?.answers && answer.fileUploadAnswers.answers.length > 0) {
    return answer.fileUploadAnswers.answers
      .map((item) => item.fileName || item.fileId || '')
      .filter(Boolean)
      .join(', ');
  }
  return '';
}

/**
 * Converts raw Google Forms API v1 responses + form schema into DeptOS FormRecord entries,
 * skipping any responses that already exist locally (deduped by externalResponseId or record id).
 */
export function mapGoogleFormResponsesToRecords(
  form: DeptForm,
  googleSchema: GoogleFormSchemaResponse | null,
  responses: GoogleFormResponseItem[],
  existingRecords: FormRecord[],
  refPrefix = 'ORG/2026'
): FormRecord[] {
  const questionMeta = new Map<string, { title: string; index: number }>();
  let qIndex = 0;

  for (const item of googleSchema?.items ?? []) {
    const qId = item.questionItem?.question?.questionId;
    if (qId) {
      questionMeta.set(qId, { title: item.title || '', index: qIndex });
      qIndex += 1;
    }
    if (item.questionGroupItem?.questions) {
      for (const rowQ of item.questionGroupItem.questions) {
        if (rowQ.questionId) {
          questionMeta.set(rowQ.questionId, {
            title: rowQ.rowQuestion?.title || item.title || '',
            index: qIndex,
          });
          qIndex += 1;
        }
      }
    }
  }

  const existingIds = new Set<string>();
  for (const rec of existingRecords) {
    existingIds.add(rec.id);
    if (rec.externalResponseId) {
      existingIds.add(rec.externalResponseId);
    }
  }

  const created: FormRecord[] = [];
  for (const resp of responses) {
    if (!resp || !resp.responseId) continue;
    const safeRespId = resp.responseId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const deterministicId = `gresp-${form.id}-${safeRespId}`;
    if (existingIds.has(resp.responseId) || existingIds.has(deterministicId)) {
      continue;
    }

    const data: Record<string, string> = {};
    const usedFieldIds = new Set<string>();
    const answers = resp.answers ?? {};

    let fallbackOrder = 0;
    for (const [qId, ansObj] of Object.entries(answers)) {
      const value = extractAnswerString(ansObj);
      const meta = questionMeta.get(qId);
      const matched = matchTitleToField(
        meta?.title || '',
        form.fields,
        usedFieldIds,
        meta ? meta.index : fallbackOrder
      );
      if (matched) {
        data[matched.id] = value;
        usedFieldIds.add(matched.id);
      } else if (value) {
        // Preserve unmapped custom answers under readable key so no submitted data is ever lost
        const extraKey = meta?.title ? `extra_${normalizeLabel(meta.title).replace(/\s+/g, '_')}` : `extra_${qId}`;
        data[extraKey] = value;
      }
      fallbackOrder += 1;
    }

    // If Google Form collected respondentEmail automatically, populate any empty email field
    if (resp.respondentEmail && resp.respondentEmail.trim()) {
      const emailField = form.fields.find(
        (f) => f.type === 'email' || f.id.toLowerCase().includes('email') || f.label.toLowerCase().includes('email')
      );
      if (emailField && !data[emailField.id]) {
        data[emailField.id] = resp.respondentEmail.trim();
      }
    }

    const missingRequired = form.fields.some(
      (f) => f.required && !(data[f.id] || '').trim()
    );

    const submittedAt = resp.lastSubmittedTime || resp.createTime || new Date().toISOString();
    const record: FormRecord = {
      id: deterministicId,
      formId: form.id,
      submittedAt,
      status: missingRequired ? 'Pending' : 'Verified',
      syncState: 'Synced',
      data,
      notes: resp.respondentEmail
        ? `Imported from Google Form (${resp.respondentEmail})`
        : 'Imported from Google Form',
      verificationCode: getRecordVerificationCode({ id: deterministicId, formId: form.id }, refPrefix),
      certificateStatus: form.certificateConfig?.enabled ? 'Pending' : 'Not Enabled',
      externalResponseId: resp.responseId,
      source: 'google-form',
    };

    created.push(record);
    existingIds.add(resp.responseId);
    existingIds.add(deterministicId);
  }

  return created;
}

/**
 * Converts Apps Script getFormResponses items (keyed by question title) into FormRecord entries.
 */
export function mapTitledResponsesToRecords(
  form: DeptForm,
  responses: TitledExternalResponse[],
  existingRecords: FormRecord[],
  refPrefix = 'ORG/2026'
): FormRecord[] {
  const existingIds = new Set<string>();
  for (const rec of existingRecords) {
    existingIds.add(rec.id);
    if (rec.externalResponseId) {
      existingIds.add(rec.externalResponseId);
    }
  }

  const created: FormRecord[] = [];
  for (const resp of responses) {
    if (!resp || !resp.responseId) continue;
    const safeRespId = resp.responseId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const deterministicId = `gresp-${form.id}-${safeRespId}`;
    if (existingIds.has(resp.responseId) || existingIds.has(deterministicId)) {
      continue;
    }

    const data: Record<string, string> = {};
    const usedFieldIds = new Set<string>();
    const entries = Object.entries(resp.answersByTitle ?? {});
    entries.forEach(([title, value], idx) => {
      const cleanVal = String(value ?? '').trim();
      const matched = matchTitleToField(title, form.fields, usedFieldIds, idx);
      if (matched) {
        data[matched.id] = cleanVal;
        usedFieldIds.add(matched.id);
      } else if (cleanVal) {
        data[`extra_${normalizeLabel(title).replace(/\s+/g, '_') || idx}`] = cleanVal;
      }
    });

    if (resp.respondentEmail && resp.respondentEmail.trim()) {
      const emailField = form.fields.find(
        (f) => f.type === 'email' || f.id.toLowerCase().includes('email') || f.label.toLowerCase().includes('email')
      );
      if (emailField && !data[emailField.id]) {
        data[emailField.id] = resp.respondentEmail.trim();
      }
    }

    const missingRequired = form.fields.some(
      (f) => f.required && !(data[f.id] || '').trim()
    );

    const record: FormRecord = {
      id: deterministicId,
      formId: form.id,
      submittedAt: resp.submittedAt || new Date().toISOString(),
      status: missingRequired ? 'Pending' : 'Verified',
      syncState: 'Synced',
      data,
      notes: resp.respondentEmail
        ? `Imported from Google Form (${resp.respondentEmail})`
        : 'Imported from Google Form',
      verificationCode: getRecordVerificationCode({ id: deterministicId, formId: form.id }, refPrefix),
      certificateStatus: form.certificateConfig?.enabled ? 'Pending' : 'Not Enabled',
      externalResponseId: resp.responseId,
      source: 'google-form',
    };

    created.push(record);
    existingIds.add(resp.responseId);
    existingIds.add(deterministicId);
  }

  return created;
}

/**
 * Merges incoming cross-account or Google Form records into existing records without duplicates.
 */
export function mergeIncomingRecords(
  existingRecords: FormRecord[],
  incomingRecords: FormRecord[]
): { merged: FormRecord[]; addedCount: number; addedRecords: FormRecord[] } {
  if (!incomingRecords || incomingRecords.length === 0) {
    return { merged: existingRecords, addedCount: 0, addedRecords: [] };
  }

  const seenIds = new Set<string>();
  const seenExternal = new Set<string>();
  for (const rec of existingRecords) {
    seenIds.add(rec.id);
    if (rec.externalResponseId) seenExternal.add(rec.externalResponseId);
  }

  const addedRecords: FormRecord[] = [];
  for (const rec of incomingRecords) {
    if (!rec || !rec.id || !rec.formId) continue;
    if (seenIds.has(rec.id)) continue;
    if (rec.externalResponseId && seenExternal.has(rec.externalResponseId)) continue;
    addedRecords.push(rec);
    seenIds.add(rec.id);
    if (rec.externalResponseId) seenExternal.add(rec.externalResponseId);
  }

  if (addedRecords.length === 0) {
    return { merged: existingRecords, addedCount: 0, addedRecords: [] };
  }

  const merged = [...addedRecords, ...existingRecords].sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );
  return { merged, addedCount: addedRecords.length, addedRecords };
}

/**
 * Sanitizes untrusted public form submission data and image attachments.
 */
export function sanitizePublicSubmissionPayload(
  form: DeptForm,
  rawData: unknown,
  rawAttachments: unknown
): { data: Record<string, string>; attachments: RecordAttachment[] } {
  const safeData: Record<string, string> = {};
  const inputObj =
    rawData && typeof rawData === 'object' && !Array.isArray(rawData)
      ? (rawData as Record<string, unknown>)
      : {};

  for (const field of form.fields) {
    const rawVal = inputObj[field.id];
    if (rawVal === undefined || rawVal === null) {
      safeData[field.id] = '';
    } else {
      safeData[field.id] = sanitizeUntrustedText(rawVal, 2000);
    }
  }

  const safeAttachments: RecordAttachment[] = [];
  if (Array.isArray(rawAttachments)) {
    for (const item of rawAttachments.slice(0, 5)) {
      if (!item || typeof item !== 'object') continue;
      const att = item as Partial<RecordAttachment>;
      if (
        typeof att.dataUrl !== 'string' ||
        att.dataUrl.length > 3_500_000 ||
        !ALLOWED_ATTACHMENT_MIME_RE.test(att.dataUrl)
      ) {
        continue;
      }
      const kind =
        att.kind === 'screenshot' || att.kind === 'document' || att.kind === 'photo'
          ? att.kind
          : 'photo';
      safeAttachments.push({
        id:
          typeof att.id === 'string' && att.id.trim()
            ? att.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
            : `att-${Date.now()}-${safeAttachments.length}`,
        name: sanitizeUntrustedText(att.name || 'attachment.jpg', 140) || 'attachment.jpg',
        dataUrl: att.dataUrl,
        kind,
        uploadedAt: typeof att.uploadedAt === 'string' ? att.uploadedAt : new Date().toISOString(),
      });
    }
  }

  return { data: safeData, attachments: safeAttachments };
}
