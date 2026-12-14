import React, { Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Award,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FilePlus2,
  FileText,
  Fingerprint,
  Home,
  ImagePlus,
  Inbox,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Upload,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppStateBackup,
  AutomationLogEntry,
  CertificateRetryJob,
  DepartmentPortalAccount,
  DepartmentPortalSession,
  DeptContact,
  DeptForm,
  DeptNote,
  DeptSettings,
  EventAutomationConfig,
  ExternalAttendanceFilter,
  ExternalRecordFilter,
  FormRecord,
  PortalActiveDevice,
  RecordAttachment,
  RecordStatus,
  StaffAccount,
  StaffActiveDevice,
  StaffAuditActionType,
  StaffAuditLogEntry,
  StaffSession,
  TabId,
  ToastItem,
  UniversityBrandingConfig,
  UniversityRegistryState,
  WorkspacePersistedData,
  WorkspaceSession,
} from './types';
import {
  createBlankWorkspaceData,
  createDemoWorkspaceData,
  createEmptyWorkspaceData,
  DEFAULT_SETTINGS,
  isLegacySampleId,
  PRIMARY_WORKSPACE_ID,
  stripLegacySampleData,
} from './data/seedData';
import { OrgDB } from './services/orgDb';
import { BrandingProvider } from './context/BrandingContext';
import { useFirebase } from './context/FirebaseContext';
import { FIREBASE_PROJECT_ID, isFirestoreConfigured } from './firebase';
import firestoreRulesRaw from '../firestore.rules?raw';
import {
  authenticateDepartmentViaFirestore,
  authenticateStaffViaFirestore,
  cascadeDeleteFormFromFirestore,
  checkDepartmentSessionViaFirestore,
  checkStaffSessionStatusViaFirestore,
  clearStaffAuditEventsInFirestore,
  deleteAdminSubmissionsFromFirestore,
  deleteContactFromFirestore,
  deleteDepartmentAccessDocFromFirestore,
  deleteNoteFromFirestore,
  deleteStaffAccountFromFirestore,
  deleteStaffActionFromFirestore,
  deleteStaffDeviceDocsInFirestore,
  fetchDeletedFormIdsFromFirestore,
  fetchLiveAdminCloudSnapshot,
  fetchLiveContactsOnce,
  fetchLiveNotesOnce,
  fetchPublicFormFromFirestore,
  fetchStaffPortalSnapshotFromFirestore,
  fetchVerificationPassFromFirestore,
  fetchWorkspaceConfigFromFirestore,
  mirrorStudentEntriesToServer,
  publishPublicFormToFirestore,
  revokeAllStaffDevicesInFirestore,
  revokeStaffDeviceInFirestore,
  saveAdminSubmissionToFirestore,
  saveContactToFirestore,
  saveNoteToFirestore,
  saveUniversityRegistryToFirestore,
  saveWorkspaceConfigToFirestore,
  subscribeToLivePublicForms,
  subscribeToLiveSubmissions,
  subscribeToUniversityRegistry,
  subscribeToWorkspaceConfig,
  submitPublicFormToFirestore,
  syncAllFirestoreSubmissionsToStudentIndex,
  syncDepartmentAccessDocToFirestore,
  syncStaffAccountToFirestore,
  syncStaffPortalSnapshotToFirestore,
  syncStudentPortalIndexToFirestore,
  syncUserProfileToFirestore,
  syncWorkspaceToFirestore,
  writeStaffActionToFirestore,
  writeStaffAuditEventToFirestore,
  writeStaffDeviceHeartbeatToFirestore,
} from './services/firestoreSync';
import {
  clearCloudWriteCache,
  clearFirestoreQuotaGuard,
  computeChangedRecordsDelta,
  getQuotaGuardState,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  isLiveAdminSyncTab,
  subscribeQuotaGuard,
  tripFirestoreQuotaGuard,
  type QuotaGuardState,
} from './utils/firestoreQuotaGuard';
import { lazyWithRetry } from './utils/lazyWithRetry';
import {
  buildCloudEntryFromPortalItem,
  clearStudentPortalCache,
} from './utils/studentPortalCache';
import {
  extractAllStudentLookupTokens,
  findStudentRegistrations,
  isPrivateStudentDisplayField,
} from './utils/studentPortalEngine';
import {
  collectCurrentDeviceTelemetry,
  generateStaffSessionId,
  isSessionLocallyRevoked,
  markLocalAllSessionsRevokedForStaff,
  markLocalSessionRevoked,
  mergeActiveStaffDevices,
  readLocalActiveDevices,
  readLocalRevocationState,
  removeLocalActiveDevice,
  saveLocalActiveDevice,
} from './utils/deviceTelemetry';
import {
  buildDashboardAttendanceFilter,
  buildDashboardRecordsFilter,
  resolveFirstActiveFormId,
  resolveNeedsReviewRecordFilter,
} from './utils/quickViewNavigation';
import {
  buildContactFromRecord,
  extractParticipantName,
  extractRecordEmail,
  getRecordVerificationCode,
  normalizePhoneForWhatsApp,
  parseBackupJson,
  resolveSwipeTab,
  TAB_ORDER,
  validateRecordInput,
} from './utils/deptLogic';
import { saveOrShareBlob, saveOrShareDataUrl } from './utils/mobileFileShare';
import { parseInternalShortFormPath } from './utils/linkShortener';
import {
  checkDuplicateSubmission,
  evaluateFormAvailability,
  shouldRenderPublicFormShell,
} from './utils/formLifecycle';
import {
  applyFormDeletionState,
  isFormPermanentlyDeleted,
  isFormRecentlyDeleted,
  loadPermanentDeletedFormIds,
  pruneExpiredFormTombstones,
  reconcileRemoteFormsWithDeletions,
  reconcileRemoteRecordsWithDeletions,
  recordPermanentDeletedFormIds,
} from './utils/formDeletion';
import { clearLegacyCachedAuthCredentials } from './utils/authSession';
import {
  buildQuotaSummaryRows,
  computeQuotaCounts,
  evaluateQuotaForSubmission,
  getFieldQuotaOptionStatuses,
  hasAnyActiveQuota,
  normalizeFormQuotaConfig,
  resolveQuotaFieldIds,
} from './utils/formQuotas';
import {
  createDefaultCertificateConfig,
  deliverCertificateAutoDownloads,
  downloadCertificatePdf,
  downloadCertificatePng,
  downloadCertificateZipBundle,
  generateCertificateBundle,
  hasUploadedCertificateTemplate,
  normalizeCertificateConfig,
  type RenderedCertificateBundle,
} from './utils/certificateEngine';
import {
  formatClaimCountdown,
  isInstantCertificateClaimForm,
  normalizeSeminarPin,
  readDeviceClaimReceipt,
  resolveCertificateFormMode,
  resolveInstantClaimBehavior,
  saveDeviceClaimReceipt,
  validateSeminarAccessPin,
  validateSeminarRosterMatch,
} from './utils/seminarCertificateClaim';
import {
  getDueRetryJobs,
  loadCertificateRetryQueue,
  removeCertificateRetryJob,
  saveCertificateRetryQueue,
  shouldAutoDispatchOnRecordTransition,
  upsertCertificateRetryJob,
} from './utils/certificateAutomationEngine';
import {
  PersonalQrCertificatePanel,
  RegisteredQrHallLookupView,
} from './components/RegisteredQrCertificateClaimView';
import { CertificateRetryQueueBar } from './components/CertificateRetryQueueBar';
import {
  bindCertificateConfigToForm,
  isCertificateOwnedByForm,
  mergeRemoteFormPreservingCertificate,
} from './utils/certificatePersistence';
import {
  fetchFormCertificateOnline,
  removeFormCertificateOnline,
  saveFormCertificateOnline,
} from './services/certificateCloudSync';
import { dispatchParticipantCertificate } from './services/certificateDispatch';
import { readAndCompressImage } from './utils/imageUpload';
import {
  buildEntryVerificationPng,
  downloadEntryVerificationPdf,
  downloadEntryVerificationPng,
} from './services/exports';
import { extractPublicBranding, mergeIncomingRecords } from './utils/formSync';
import {
  getResponderVisibleFields,
  injectAutoSubmissionTimestamps,
} from './utils/importTimestampParser';
import {
  mergeRemoteBrandingIntoSettings,
  mergeUniversityRegistriesByTimestamp,
  reconcileLogoUpdateIntoRegistry,
} from './utils/logoSync';
import { HomeView } from './components/HomeView';
import type { FormsLaunchTab } from './components/FormsView';
import type { ToolSubTab } from './components/ToolsView';
import type { BulkEmailInitialScope } from './components/BrevoEmailBroadcastHub';
import { PinLockOverlay } from './components/PinLockOverlay';
import { SignInGate, type LoginPortalSection } from './components/SignInGate';
import { OfflineIndicator } from './components/PWAInstallUI';
import { NotificationCenter } from './components/NotificationCenter';
import {
  readPersistedSelectedFormId,
  resolveGlobalSelectedFormId,
  savePersistedSelectedFormId,
} from './utils/selectedFormState';
import {
  buildWorkspaceNotifications,
  loadNotificationState,
  saveNotificationState,
  type NotificationReadState,
  type WorkspaceNotificationItem,
} from './utils/notificationEngine';
import {
  deleteFormEmailThreadFromCloud,
  flushOfflineStudentQueriesToCloud,
  loadLocalFormEmails,
  saveFormEmailThreadToCloud,
  saveLocalFormEmails,
  subscribeToFormEmails,
  updateFormEmailThreadInCloud,
} from './services/formEmailSync';
import {
  fetchBrevoStatus,
  sendBrevoSingleEmail,
  type BrevoStatusResponse,
} from './services/brevoClient';
import {
  appendAutomationLog,
  buildAutomationDedupeKey,
  buildEventReminderEmailPayload,
  buildRegistrationPassEmailPayload,
  evaluateFormScheduleTransitions,
  findAutoDispatchCertificateTargets,
  findDueEventReminderTargets,
  loadAutomationLogs,
  loadSentPassLedger,
  loadSentReminderLedger,
  markPassSentInLedger,
  markReminderSentInLedger,
  normalizeAutomationConfig,
  saveAutomationLogs,
  shouldAutoVerifyOnAttendanceTransition,
  shouldAutoVerifyPublicSubmission,
} from './utils/eventAutomationEngine';
import { DEFAULT_UNIVERSITY_SENDER_EMAIL } from './utils/mailTransportConfig';
import type { FormEmailThread } from './utils/formEmailInbox';
import {
  cachePublicFormSnapshot,
  loadOfflineQueryQueue,
  readCachedPublicFormSnapshot,
  recordLastOfflineBackup,
} from './utils/offlineSyncEngine';
import { readOfflineCheckInQueue as loadOfflineCheckInQueue } from './utils/offlineCheckInQueue';
import { DynamicFormFieldInput } from './components/DynamicFormFieldInput';
import { StudioCreditBadge } from './components/StudioCreditBadge';
import { PublicFormClosedNotice } from './components/PublicFormClosedNotice';
import { StudentSelfServicePortal } from './components/StudentSelfServicePortal';
import { SectionLoadingCard, SystemLoadingScreen } from './components/SystemLoadingScreen';
import { resolveBootLoadingMode } from './utils/loadingScreen';
import { InlineHeaderSearch } from './components/InlineHeaderSearch';
import type { WorkspaceFeatureItem } from './utils/workspaceSearch';
import {
  computeUniversityShortName,
  normalizeLegacyBrandShortName,
  SYSTEM_BRAND_NAME,
} from './utils/brandingEngine';
import { isAppLockConfigured } from './utils/appLock';
import type { AttendanceMarkedEvent } from './components/AttendanceView';
import type {
  CreateDepartmentPortalInput,
  UpdateDepartmentPortalInput,
} from './components/UniversityAdminView';
import {
  UNIVERSITY_LEVEL_PORTAL_ID,
  UNIVERSITY_LEVEL_WORKSPACE_ID,
  applyUniversityBrandingToDepartmentSettings,
  belongsToWorkspaceScopedId,
  buildDepartmentWorkspaceId,
  createDefaultUniversityRegistry,
  createUniversityLevelPortalDescriptor,
  filterItemsByWorkspaceId,
  filterRecordsByWorkspaceForms,
  generateDepartmentPasswordSalt,
  getWorkspaceConfigDocId,
  hashDepartmentPassword,
  isUniversityLevelPortalId,
  isValidDepartmentEmail,
  makeWorkspaceScopedDocId,
  normalizeDepartmentEmail,
  normalizeLegacyCentralPortalName,
  readLocalUniversityRegistry,
  removeDepartmentFromRegistry,
  resolveUniversityPortalName,
  resolveUniversityPortalShortLabel,
  saveLocalUniversityRegistry,
  type DepartmentWorkspaceStats,
} from './utils/universityAdmin';
import { staffDeviceToPortalDevice } from './utils/logsAnalytics';
import {
  applyRecordAttendance,
  getRecordAttendance,
} from './utils/attendanceEngine';
import {
  STAFF_ROLE_DEFINITIONS,
  canRoleAccessTab,
  canStaffAccessForm,
  computeStaffAccessDocId,
  createStaffAuditLogEntry,
  formatSessionDuration,
  generateStaffPortalKey,
  getAllowedTabsForStaffRole,
  mergeAuditLogs,
  normalizeStaffUsername,
  sanitizeRecordForAttendanceRole,
} from './utils/staffRoles';
import { resolveActivePortalRole } from './utils/portalGovernance';
import type { SmartOperationAction } from './utils/smartOperations';
import type { ExecutiveDigestWorkspaceInput } from './utils/universityExecutiveDigest';
import type { StudentPortalWorkspaceSource } from './utils/studentPortalEngine';

const loadUniversityAdminView = () =>
  import('./components/UniversityAdminView').then((m) => ({ default: m.UniversityAdminView }));
const loadFormsView = () => import('./components/FormsView').then((m) => ({ default: m.FormsView }));
const loadRecordsView = () => import('./components/RecordsView').then((m) => ({ default: m.RecordsView }));
const loadAttendanceView = () => import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView }));
const loadToolsView = () => import('./components/ToolsView').then((m) => ({ default: m.ToolsView }));
const loadLogsView = () => import('./components/LogsView').then((m) => ({ default: m.LogsView }));
const loadSettingsView = () => import('./components/SettingsView').then((m) => ({ default: m.SettingsView }));
const loadExportSheet = () => import('./components/ExportSheet').then((m) => ({ default: m.ExportSheet }));
const loadFileDataImporterModal = () =>
  import('./components/FileDataImporterModal').then((m) => ({ default: m.FileDataImporterModal }));
const loadPublicQueryPortal = () =>
  import('./components/PublicQueryPortal').then((m) => ({ default: m.PublicQueryPortal }));
const loadFormEmailInboxPanel = () =>
  import('./components/FormEmailInboxPanel').then((m) => ({ default: m.FormEmailInboxPanel }));
const loadBrevoEmailBroadcastHub = () =>
  import('./components/BrevoEmailBroadcastHub').then((m) => ({ default: m.BrevoEmailBroadcastHub }));

const UniversityAdminView = lazyWithRetry(loadUniversityAdminView);
const FormsView = lazyWithRetry(loadFormsView);
const RecordsView = lazyWithRetry(loadRecordsView);
const AttendanceView = lazyWithRetry(loadAttendanceView);
const ToolsView = lazyWithRetry(loadToolsView);
const LogsView = lazyWithRetry(loadLogsView);
const SettingsView = lazyWithRetry(loadSettingsView);
const ExportSheet = lazyWithRetry(loadExportSheet);
const FileDataImporterModal = lazyWithRetry(loadFileDataImporterModal);
const PublicQueryPortal = lazyWithRetry(loadPublicQueryPortal);
const FormEmailInboxPanel = lazyWithRetry(loadFormEmailInboxPanel);
const BrevoEmailBroadcastHub = lazyWithRetry(loadBrevoEmailBroadcastHub);

const ViewLoadingFallback: React.FC = () => <SectionLoadingCard />;

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'university', label: 'University', mobileLabel: 'Univ', icon: Building2 },
  { id: 'home', label: 'Home', icon: Home },
  { id: 'forms', label: 'Forms', icon: FilePlus2 },
  { id: 'records', label: 'Records', icon: ClipboardList },
  { id: 'attendance', label: 'Attendance', mobileLabel: 'Attend', icon: UserCheck },
  { id: 'queries', label: 'Queries', icon: Inbox },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'logs', label: 'Logs', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DISMISSED_AUTO_CONTACTS_KEY = 'deptos_dismissed_auto_contacts';

function readDismissedAutoContactKeys(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_AUTO_CONTACTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map((v) => String(v))) : new Set();
  } catch {
    return new Set();
  }
}

function updateDismissedAutoContactKeys(add: string[], remove: string[] = []): void {
  try {
    const current = readDismissedAutoContactKeys();
    for (const k of add) {
      if (k) current.add(k);
    }
    for (const k of remove) {
      if (k) current.delete(k);
    }
    window.localStorage.setItem(DISMISSED_AUTO_CONTACTS_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export default function App() {
  // === Multi-Tenant Session & Hydration State ===
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const hydratedWorkspaceIdRef = useRef<string | null>(null);

  const [forms, setForms] = useState<DeptForm[]>([]);
  const [records, setRecords] = useState<FormRecord[]>([]);
  const [contacts, setContacts] = useState<DeptContact[]>([]);
  const [notes, setNotes] = useState<DeptNote[]>([]);
  const [settings, setSettings] = useState<DeptSettings>(() => {
    try {
      const raw = window.localStorage.getItem('deptos_login_branding_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<
          Pick<DeptSettings, 'universityName' | 'departmentName' | 'universityShortName'>
        >;
        return {
          ...DEFAULT_SETTINGS,
          universityName:
            parsed.universityName?.trim() &&
            parsed.universityName.trim() !== 'University Operations Portal'
              ? parsed.universityName.trim()
              : DEFAULT_SETTINGS.universityName,
          departmentName:
            parsed.departmentName?.trim() &&
            parsed.departmentName.trim() !== 'Department Administration'
              ? parsed.departmentName.trim()
              : DEFAULT_SETTINGS.departmentName,
          universityShortName:
            parsed.universityShortName !== undefined
              ? normalizeLegacyBrandShortName(parsed.universityShortName) || SYSTEM_BRAND_NAME
              : DEFAULT_SETTINGS.universityShortName,
        };
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_SETTINGS;
  });

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const adminSessionStartedAtRef = useRef<string>(new Date().toISOString());
  const universityDeviceSessionIdRef = useRef<string>(generateStaffSessionId());
  const [universityPortalDevices, setUniversityPortalDevices] = useState<PortalActiveDevice[]>([]);
  const [universityServerAuditLogs, setUniversityServerAuditLogs] = useState<StaffAuditLogEntry[]>([]);
  const remoteFormWorkspaceMapRef = useRef<Map<string, string>>(new Map());
  const activeWorkspaceIdRef = useRef<string>(PRIMARY_WORKSPACE_ID);
  const [swipeDir, setSwipeDir] = useState<-1 | 0 | 1>(0);
  const touchStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);
  const [selectedFormId, setSelectedFormIdState] = useState<string>(() =>
    readPersistedSelectedFormId(PRIMARY_WORKSPACE_ID)
  );
  const setSelectedFormId = useCallback((updater: React.SetStateAction<string>) => {
    setSelectedFormIdState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      savePersistedSelectedFormId(activeWorkspaceIdRef.current, next);
      return next;
    });
  }, []);
  const [formsLaunchTab, setFormsLaunchTab] = useState<FormsLaunchTab>('preview');
  const [formsLaunchTrigger, setFormsLaunchTrigger] = useState<number>(0);
  const [toolsSubTab, setToolsSubTab] = useState<ToolSubTab>('automation');
  const [automationLogs, setAutomationLogs] = useState<AutomationLogEntry[]>(() =>
    loadAutomationLogs(PRIMARY_WORKSPACE_ID)
  );
  const automationLogsRef = useRef<AutomationLogEntry[]>(automationLogs);
  automationLogsRef.current = automationLogs;
  const [isRunningAutomationSweep, setIsRunningAutomationSweep] = useState<boolean>(false);
  const automationSweepingRef = useRef<boolean>(false);
  const attemptedAutoCertsRef = useRef<Set<string>>(new Set());
  const [queriesSubTab, setQueriesSubTab] = useState<'inbox' | 'broadcast'>('inbox');
  const [bulkEmailScope, setBulkEmailScope] = useState<BulkEmailInitialScope | null>(null);
  const [externalRecordFilter, setExternalRecordFilter] = useState<ExternalRecordFilter | null>(null);
  const [externalAttendanceFilter, setExternalAttendanceFilter] =
    useState<ExternalAttendanceFilter | null>(null);
  const [focusedRecordId, setFocusedRecordId] = useState<string | null>(null);

  // Quick search, Export sheet & Universal File Importer
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [exportFormId, setExportFormId] = useState<string | null>(null);
  const [exportFilteredRecords, setExportFilteredRecords] = useState<FormRecord[] | undefined>(
    undefined
  );
  const [fileImporterOpen, setFileImporterOpen] = useState(false);
  const [desktopSidebarHovered, setDesktopSidebarHovered] = useState<boolean>(false);
  const desktopSidebarCollapsed = !desktopSidebarHovered;
  const lastLocalFormEditRef = useRef<Map<string, number>>(new Map());
  const recentlyDeletedFormIdsRef = useRef<Map<string, number>>(new Map());
  const permanentDeletedFormIdsRef = useRef<Set<string>>(loadPermanentDeletedFormIds());
  const knownRemoteFormIdsRef = useRef<Set<string>>(new Set());
  const knownRemoteRecordIdsRef = useRef<Set<string>>(new Set());
  const lastLocalRecordEditRef = useRef<Map<string, number>>(new Map());
  const remoteFormsApplyingRef = useRef<boolean>(false);
  const syncedAutoContactIdsRef = useRef<Set<string>>(new Set());

  // PIN lock state
  const [locked, setLocked] = useState<boolean>(false);

  // University Super Administration & Multi-Department Portal State
  // Department session tokens stay strictly in React memory (never persisted to localStorage)
  const [universityRegistry, setUniversityRegistry] = useState<UniversityRegistryState>(() => {
    return readLocalUniversityRegistry() || createDefaultUniversityRegistry(settings);
  });
  const universityRegistryRef = useRef<UniversityRegistryState>(universityRegistry);
  universityRegistryRef.current = universityRegistry;
  const [departmentSession, setDepartmentSession] = useState<DepartmentPortalSession | null>(null);
  const departmentSessionRef = useRef<DepartmentPortalSession | null>(null);
  departmentSessionRef.current = departmentSession;
  const [departmentForcedLogoutNotice, setDepartmentForcedLogoutNotice] = useState<string | null>(
    null
  );
  const [activeDepartmentId, setActiveDepartmentId] = useState<string>(UNIVERSITY_LEVEL_PORTAL_ID);
  const [workspaceStatsMap, setWorkspaceStatsMap] = useState<
    Record<string, DepartmentWorkspaceStats>
  >({});

  // Delegated Staff Role Session (kept strictly in React memory — never persisted to localStorage)
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [loginOverlaySection, setLoginOverlaySection] = useState<LoginPortalSection | null>(null);
  const [staffForcedLogoutNotice, setStaffForcedLogoutNotice] = useState<string | null>(null);
  const [serverAuditLogs, setServerAuditLogs] = useState<StaffAuditLogEntry[]>([]);
  const [cloudStaffAuditLogs, setCloudStaffAuditLogs] = useState<StaffAuditLogEntry[]>([]);
  const [isRefreshingAuditLogs, setIsRefreshingAuditLogs] = useState(false);
  const [serverActiveDevices, setServerActiveDevices] = useState<StaffActiveDevice[]>([]);
  const [cloudActiveDevices, setCloudActiveDevices] = useState<StaffActiveDevice[]>([]);
  const [localActiveDevices, setLocalActiveDevices] = useState<StaffActiveDevice[]>(() =>
    readLocalActiveDevices()
  );
  const [revokedSessionIdsState, setRevokedSessionIdsState] = useState<string[]>(
    () => readLocalRevocationState().revokedSessionIds
  );
  const [revokedBeforeByStaffState, setRevokedBeforeByStaffState] = useState<Record<string, string>>(
    () => readLocalRevocationState().revokedBeforeByStaff
  );
  const [isRefreshingDevices, setIsRefreshingDevices] = useState(false);
  const staffSessionRef = useRef<StaffSession | null>(null);
  staffSessionRef.current = staffSession;
  const activeStaffDeviceRef = useRef<StaffActiveDevice | null>(null);
  const lastFormEditAuditRef = useRef<Map<string, number>>(new Map());
  const processedStaffActionIdsRef = useRef<Set<string>>(new Set());

  // Firebase Auth (Admin Login) & Live Firestore Cloud Sync
  const {
    firebaseUser,
    authReady: firebaseAuthReady,
    isSigningIn: isFirebaseSigningIn,
    authError: firebaseAuthError,
    signInWithEmail: firebaseSignInWithEmail,
    signOut: firebaseSignOut,
    clearAuthError: clearFirebaseAuthError,
  } = useFirebase();
  const isLocalAutostart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname;
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    if (!isLocalHost) return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSyncingFirestore, setIsSyncingFirestore] = useState(false);
  const [lastFirestoreSyncLabel, setLastFirestoreSyncLabel] = useState<string | null>(null);
  const [firestorePermissionError, setFirestorePermissionError] = useState<string | null>(null);
  const [quotaGuardState, setQuotaGuardState] = useState<QuotaGuardState>(() => getQuotaGuardState());
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const [rulesCopiedFromBanner, setRulesCopiedFromBanner] = useState(false);
  const liveSubmissionsReadyRef = useRef(false);
  const knownRecordIdsRef = useRef<Set<string>>(new Set());
  const remoteSettingsApplyingRef = useRef(false);
  const studentIndexFingerprintsRef = useRef<Map<string, string>>(new Map());
  const studentIndexSeededWsRef = useRef<string>('');
  const loadedToolsCloudWsRef = useRef<Set<string>>(new Set());
  const allRemoteFormsRef = useRef<DeptForm[]>([]);
  const allRawRemoteRecordsRef = useRef<FormRecord[]>([]);
  const cloudSnapshotBootstrappedUidRef = useRef<string>('');
  const [cloudCatalogVersion, setCloudCatalogVersion] = useState(0);

  useEffect(() => {
    const unsub = subscribeQuotaGuard((nextState) => {
      setQuotaGuardState(nextState);
    });
    const onVisibilityChange = () => {
      setIsTabVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Public Fillable Link Mode (?form=<id>&org=<wsId> or /f/<id>?o=<wsId>) & QR Verification Mode (?verify=<recordId>&code=<code>&org=<wsId>)
  const [publicParams, setPublicParams] = useState<{ formId: string; orgId?: string } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const fId = params.get('form');
    if (fId) {
      return {
        formId: fId.trim(),
        orgId: params.get('org') || params.get('o') || undefined,
      };
    }
    return parseInternalShortFormPath(window.location.pathname, window.location.search);
  });
  const [verifyParams, setVerifyParams] = useState<{
    recordId: string;
    code: string;
    orgId?: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const vId = params.get('verify');
    return vId
      ? {
          recordId: vId,
          code: params.get('code') || '',
          orgId: params.get('org') || params.get('o') || undefined,
        }
      : null;
  });
  const [queryParams] = useState<{
    formId: string;
    orgId?: string;
    name?: string;
    email?: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const qFormId = params.get('query');
    if (!qFormId) return null;
    return {
      formId: qFormId,
      orgId: params.get('org') || params.get('o') || undefined,
      name: params.get('name') || undefined,
      email: params.get('email') || undefined,
    };
  });
  const [studentPortalOpen, setStudentPortalOpen] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('portal') === 'student' ||
      params.get('portal') === '1' ||
      params.get('student-portal') === '1' ||
      params.get('student') === '1'
    );
  });
  const [studentPortalInitialQuery] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') || params.get('reg') || '';
  });
  const [crossWorkspaceSnapshots, setCrossWorkspaceSnapshots] = useState<
    Record<string, WorkspacePersistedData>
  >({});
  const [loadingCrossWorkspaces, setLoadingCrossWorkspaces] = useState(false);

  const [publicResolved, setPublicResolved] = useState<{
    workspaceData: WorkspacePersistedData;
    form: DeptForm;
    fromServer?: boolean;
    fromFirestore?: boolean;
    serverSubmissionCount?: number;
  } | null>(null);
  const [publicFormLoading, setPublicFormLoading] = useState<boolean>(() => Boolean(publicParams));
  const [publicFormLoadError, setPublicFormLoadError] = useState<string | null>(null);
  const [publicFormRetryNonce, setPublicFormRetryNonce] = useState(0);
  const [verifyResolved, setVerifyResolved] = useState<{
    workspaceData: WorkspacePersistedData;
    record: FormRecord;
    form: DeptForm;
  } | null>(null);
  const recordsRef = useRef<FormRecord[]>(records);
  const formsRef = useRef<DeptForm[]>(forms);
  const contactsRef = useRef<DeptContact[]>(contacts);
  const notesRef = useRef<DeptNote[]>(notes);
  const settingsRef = useRef<DeptSettings>(settings);
  const studentPortalSourcesRef = useRef<StudentPortalWorkspaceSource[]>([]);
  recordsRef.current = records;
  formsRef.current = forms;
  contactsRef.current = contacts;
  notesRef.current = notes;
  settingsRef.current = settings;

  const [publicValues, setPublicValues] = useState<Record<string, string>>({});
  const [publicAttachments, setPublicAttachments] = useState<RecordAttachment[]>([]);
  const [publicFieldAttachments, setPublicFieldAttachments] = useState<
    Record<string, RecordAttachment>
  >({});
  const [publicErrors, setPublicErrors] = useState<Record<string, string>>({});
  const [publicDuplicateError, setPublicDuplicateError] = useState<string>('');
  const [publicSubmitting, setPublicSubmitting] = useState(false);
  const publicSubmittingRef = useRef(false);
  const publicSubmissionIdemKeyRef = useRef<string>('');
  const [publicSubmitOutcome, setPublicSubmitOutcome] = useState<{
    recordId: string;
    record: FormRecord;
    verificationCode: string;
    certificateStatus?: string;
    certificateNote?: string;
    certificateId?: string;
    recipientEmail?: string;
    certificateError?: string;
    instantCertificateClaim?: boolean;
  } | null>(null);
  const [publicBadgePreviewUrl, setPublicBadgePreviewUrl] = useState<string | null>(null);
  const [publicBadgeDownloading, setPublicBadgeDownloading] = useState<'png' | 'pdf' | null>(null);
  const [publicCertDownloading, setPublicCertDownloading] = useState<'pdf' | 'png' | 'zip' | null>(null);
  const [publicSeminarPin, setPublicSeminarPin] = useState('');
  const [publicSeminarPinError, setPublicSeminarPinError] = useState('');
  const [publicSubmitStage, setPublicSubmitStage] = useState('');
  const [publicCertPreviewUrl, setPublicCertPreviewUrl] = useState<string | null>(null);
  const publicCertBundleRef = useRef<RenderedCertificateBundle | null>(null);
  const [publicNowMs, setPublicNowMs] = useState<number>(() => Date.now());
  const [publicCertEmailRetrying, setPublicCertEmailRetrying] = useState(false);

  // Persistent Certificate Email Auto-Retry Queue & Event-Driven Dispatch State
  const [certRetryJobs, setCertRetryJobs] = useState<CertificateRetryJob[]>([]);
  const [certRetryingIds, setCertRetryingIds] = useState<Set<string>>(() => new Set());
  const [certRetryingAll, setCertRetryingAll] = useState(false);
  const inFlightCertDispatchRef = useRef<Set<string>>(new Set());
  const certRetryJobsRef = useRef<CertificateRetryJob[]>(certRetryJobs);
  certRetryJobsRef.current = certRetryJobs;

  const retryQueueWorkspaceId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
  useEffect(() => {
    setCertRetryJobs(loadCertificateRetryQueue(retryQueueWorkspaceId));
  }, [retryQueueWorkspaceId]);

  const updateCertRetryJobs = useCallback(
    (updater: (prev: CertificateRetryJob[]) => CertificateRetryJob[]) => {
      setCertRetryJobs((prev) => {
        const next = updater(prev);
        saveCertificateRetryQueue(activeWorkspaceIdRef.current, next);
        return next;
      });
    },
    []
  );

  // Live 1-second countdown ticker on public participant forms that have a scheduled closeAt deadline
  useEffect(() => {
    if (!publicParams || !publicResolved?.form?.closeAt || publicSubmitOutcome) return;
    setPublicNowMs(Date.now());
    const timer = window.setInterval(() => {
      setPublicNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [publicParams, publicResolved?.form?.closeAt, publicSubmitOutcome]);

  // Lightweight live poll (every 12s) on Instant Certificate Claim forms so an admin closing responses locks latecomers promptly
  useEffect(() => {
    if (
      !publicParams ||
      publicSubmitOutcome ||
      !publicResolved?.form ||
      !isInstantCertificateClaimForm(publicResolved.form)
    ) {
      return;
    }
    let active = true;
    const targetFormId = publicResolved.form.id;
    const targetWsId = publicResolved.workspaceData.workspaceId;

    const pollAvailability = async () => {
      try {
        let nextForm: DeptForm | null = null;
        let nextServerCount = publicResolved.serverSubmissionCount ?? 0;

        if (isFirestoreConfigured) {
          try {
            const fsDoc = await fetchPublicFormFromFirestore(targetFormId);
            if (fsDoc?.form) {
              nextForm = fsDoc.form;
            }
          } catch {
            // Continue to app server check
          }
        }
        try {
          const srvRes = await fetch(
            `/api/public-forms/${encodeURIComponent(targetFormId)}?optional=1${
              targetWsId ? `&orgId=${encodeURIComponent(targetWsId)}` : ''
            }`
          );
          if (srvRes.ok) {
            const srvJson = (await srvRes.json()) as {
              form?: DeptForm;
              submissionCount?: number;
            };
            if (typeof srvJson.submissionCount === 'number') {
              nextServerCount = Math.max(nextServerCount, srvJson.submissionCount);
            }
            if (srvJson.form) {
              if (!nextForm || srvJson.form.status !== 'Active') {
                nextForm = srvJson.form;
              }
            }
          }
        } catch {
          // Non-blocking
        }

        if (!active || !nextForm) return;
        setPublicResolved((prev) => {
          if (!prev || prev.form.id !== nextForm!.id) return prev;
          const statusChanged =
            prev.form.status !== nextForm!.status ||
            prev.form.closeAt !== nextForm!.closeAt ||
            prev.form.openAt !== nextForm!.openAt ||
            prev.form.certificateConfig?.accessPin !== nextForm!.certificateConfig?.accessPin ||
            prev.form.certificateConfig?.requireAccessPin !==
              nextForm!.certificateConfig?.requireAccessPin ||
            prev.form.certificateConfig?.claimVerificationMode !==
              nextForm!.certificateConfig?.claimVerificationMode ||
            (prev.form.certificateConfig?.rosterAllowedHashes?.length ?? 0) !==
              (nextForm!.certificateConfig?.rosterAllowedHashes?.length ?? 0);
          if (!statusChanged && nextServerCount === (prev.serverSubmissionCount ?? 0)) {
            return prev;
          }
          return {
            ...prev,
            form: nextForm!,
            serverSubmissionCount: nextServerCount,
          };
        });
      } catch {
        // Ignore transient network hiccups
      }
    };

    const interval = window.setInterval(() => {
      void pollAvailability();
    }, 12000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [
    publicParams,
    publicSubmitOutcome,
    publicResolved?.form?.id,
    publicResolved?.form?.certificateConfig?.instantClaimMode,
    publicResolved?.workspaceData?.workspaceId,
    publicResolved?.serverSubmissionCount,
  ]);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'info', undoAction?: () => void) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, type, undoAction }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, undoAction ? 6500 : 3800);
    },
    []
  );

  const hydrateWorkspace = useCallback(
    (
      wsSession: WorkspaceSession,
      rawData: WorkspacePersistedData,
      options?: { preferredTab?: TabId; skipLockCheck?: boolean }
    ) => {
      const data = stripLegacySampleData(rawData);
      const wsId = wsSession.workspaceId || PRIMARY_WORKSPACE_ID;
      const rawMergedSettings: DeptSettings = { ...DEFAULT_SETTINGS, ...data.settings };
      const normalizedDeptName = normalizeLegacyCentralPortalName(rawMergedSettings.departmentName);
      const mergedSettings: DeptSettings = {
        ...rawMergedSettings,
        departmentName:
          wsId === UNIVERSITY_LEVEL_WORKSPACE_ID && !normalizedDeptName
            ? resolveUniversityPortalName(universityRegistryRef.current.universityBranding)
            : normalizedDeptName || rawMergedSettings.departmentName,
      };
      // Strictly isolate every collection to THIS portal workspace AND strip permanently deleted forms
      const deletedSet = permanentDeletedFormIdsRef.current;
      const nextForms = filterItemsByWorkspaceId(
        (data.forms || []).filter((f) => f?.id && !deletedSet.has(f.id)),
        wsId,
        PRIMARY_WORKSPACE_ID
      ).map((f) => ({ ...f, workspaceId: f.workspaceId || wsId }));
      const validFormIds = new Set(nextForms.map((f) => f.id));
      const nextRecords = filterRecordsByWorkspaceForms(
        (data.records || []).filter((r) => r?.formId && !deletedSet.has(r.formId)),
        validFormIds
      );
      const nextContacts = (data.contacts || []).filter((c) =>
        belongsToWorkspaceScopedId(c.id, wsId, PRIMARY_WORKSPACE_ID)
      );
      const nextNotes = (data.notes || []).filter((n) =>
        belongsToWorkspaceScopedId(n.id, wsId, PRIMARY_WORKSPACE_ID)
      );
      hydratedWorkspaceIdRef.current = wsId;
      activeWorkspaceIdRef.current = wsId;
      formsRef.current = nextForms;
      recordsRef.current = nextRecords;
      contactsRef.current = nextContacts;
      notesRef.current = nextNotes;
      settingsRef.current = mergedSettings;
      setSession({ ...wsSession, workspaceId: wsId, role: 'Admin' });
      setForms(nextForms);
      setRecords(nextRecords);
      setContacts(nextContacts);
      setNotes(nextNotes);
      setSettings(mergedSettings);
      const restoredFormId = resolveGlobalSelectedFormId({
        forms: nextForms,
        persistedFormId: readPersistedSelectedFormId(wsId),
      });
      savePersistedSelectedFormId(wsId, restoredFormId);
      setSelectedFormIdState(restoredFormId);
      setExternalRecordFilter(null);
      setExternalAttendanceFilter(null);
      setFocusedRecordId(null);
      setActiveTab(options?.preferredTab || mergedSettings.defaultLandingTab || 'home');
      if (!options?.skipLockCheck) {
        setLocked(
          isAppLockConfigured(mergedSettings) && mergedSettings.autoLockOnLaunch !== false
        );
      }
    },
    []
  );

  // === Instant Direct-Access Bootstrapping from IndexedDB (OrgDB) ===
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        // 1. Resolve Public Verification Pass if requested (Live Firebase Firestore first, then local IndexedDB fallback)
        if (verifyParams) {
          let hit: {
            workspaceData: WorkspacePersistedData;
            record: FormRecord;
            form: DeptForm;
          } | null = null;

          if (isFirestoreConfigured) {
            try {
              const livePass = await fetchVerificationPassFromFirestore(verifyParams.recordId);
              if (livePass) {
                const liveFormDoc = livePass.formId
                  ? await fetchPublicFormFromFirestore(livePass.formId)
                  : null;
                const passSettings: DeptSettings = {
                  ...DEFAULT_SETTINGS,
                  ...(liveFormDoc?.branding || {}),
                  departmentName:
                    livePass.departmentName ||
                    liveFormDoc?.branding?.departmentName ||
                    DEFAULT_SETTINGS.departmentName,
                  universityName:
                    livePass.universityName ||
                    liveFormDoc?.branding?.universityName ||
                    DEFAULT_SETTINGS.universityName,
                };
                const passForm: DeptForm = liveFormDoc?.form || {
                  id: livePass.formId || 'form',
                  title: livePass.formTitle,
                  description: '',
                  category: 'Registration',
                  status: 'Active',
                  deadline: '',
                  venue: '',
                  maxResponses: null,
                  preventDuplicates: false,
                  createdAt: livePass.submittedAt || new Date().toISOString(),
                  fields: [{ id: 'fullName', label: 'Participant Name', type: 'text', required: true }],
                  announcements: { formal: '', friendly: '', urgent: '' },
                };
                const passRecord: FormRecord = {
                  id: livePass.recordId,
                  formId: passForm.id,
                  submittedAt: livePass.submittedAt || new Date().toISOString(),
                  status: livePass.status,
                  syncState: 'Synced',
                  source: 'public-link',
                  verificationCode: livePass.verificationCode,
                  data: { fullName: livePass.participantName },
                };
                hit = {
                  workspaceData: {
                    workspaceId: liveFormDoc?.workspaceId || verifyParams.orgId || PRIMARY_WORKSPACE_ID,
                    forms: [passForm],
                    records: [passRecord],
                    contacts: [],
                    notes: [],
                    settings: passSettings,
                    updatedAt: new Date().toISOString(),
                  },
                  record: passRecord,
                  form: passForm,
                };
              }
            } catch {
              // Ignore Firestore pass lookup failure; fall back to local IndexedDB below
            }
          }

          if (!hit) {
            hit = await OrgDB.findVerificationRecordAcrossWorkspaces(
              verifyParams.recordId,
              verifyParams.orgId
            );
          }
          if (active) setVerifyResolved(hit);
        }

        // 2. Public Fillable Form resolution runs in its dedicated resilient effect below
        // so mobile links get immediate UI feedback, a 12-second cloud window, and one-tap retry.

        // 3. Load clean local workspace (zero dummy data)
        const savedSession = await OrgDB.getActiveSession();
        if (isLocalAutostart) {
          const previewWsId = 'ws-local-autostart';
          const requestedTab = new URLSearchParams(window.location.search).get('tab') as TabId | null;
          const validRequestedTab: TabId =
            requestedTab && NAV_ITEMS.some((n) => n.id === requestedTab)
              ? requestedTab
              : 'university';
          const savedPreview = await OrgDB.getWorkspaceData(previewWsId);
          // Align primary department's workspaceId with previewWsId in local autostart mode
          setUniversityRegistry((prev) => ({
            ...prev,
            departments: prev.departments.map((d) =>
              d.isPrimary ? { ...d, workspaceId: previewWsId } : d
            ),
          }));
          if (savedPreview && savedPreview.forms.length > 0 && active) {
            hydrateWorkspace(
              {
                userId: 'local-preview',
                fullName: savedPreview.settings.adminName,
                email: 'preview@localhost',
                workspaceId: previewWsId,
                role: 'Admin',
                signedInAt: new Date().toISOString(),
              },
              savedPreview,
              { preferredTab: validRequestedTab }
            );
            return;
          }
          const demo = createDemoWorkspaceData();
          const previewData: WorkspacePersistedData = {
            ...demo,
            workspaceId: previewWsId,
            forms: demo.forms.map((f, idx) => ({
              ...f,
              id: f.id.replace('form-demo-', 'form-local-'),
              workspaceId: previewWsId,
              isSample: false,
              googleFormUrl:
                idx === 0
                  ? 'https://docs.google.com/forms/d/local-ai-summit/viewform'
                  : f.googleFormUrl,
            })),
            records: demo.records.map((r) => ({
              ...r,
              id: r.id.replace('rec-demo-', 'rec-local-'),
              formId: r.formId.replace('form-demo-', 'form-local-'),
              isSample: false,
            })),
            contacts: demo.contacts.map((c) => ({
              ...c,
              id: c.id.replace('cnt-demo-', 'cnt-local-'),
              isSample: false,
            })),
            notes: demo.notes.map((n) => ({
              ...n,
              id: n.id.replace('note-demo-', 'note-local-'),
              isSample: false,
            })),
          };
          if (active) {
            hydrateWorkspace(
              {
                userId: 'local-preview',
                fullName: previewData.settings.adminName,
                email: 'preview@localhost',
                workspaceId: previewWsId,
                role: 'Admin',
                signedInAt: new Date().toISOString(),
              },
              previewData,
              { preferredTab: validRequestedTab }
            );
          }
          return;
        }
        clearLegacyCachedAuthCredentials();
        if (savedSession) {
          const data = await OrgDB.getWorkspaceData(savedSession.workspaceId);
          if (data && active) {
            if (savedSession.workspaceId === UNIVERSITY_LEVEL_WORKSPACE_ID) {
              setActiveDepartmentId(UNIVERSITY_LEVEL_PORTAL_ID);
            } else {
              const matchedDept = universityRegistryRef.current.departments.find(
                (d) => d.workspaceId === savedSession.workspaceId
              );
              if (matchedDept) {
                setActiveDepartmentId(matchedDept.id);
              }
            }
            hydrateWorkspace(savedSession, data);
            return;
          }
        }
        // Default strictly to the isolated University Level Central workspace (never mixing department forms)
        const uniCentralData =
          (await OrgDB.getWorkspaceData(UNIVERSITY_LEVEL_WORKSPACE_ID)) ||
          createBlankWorkspaceData(UNIVERSITY_LEVEL_WORKSPACE_ID, {
            universityName: universityRegistryRef.current.universityBranding.universityName,
            departmentName: resolveUniversityPortalName(
              universityRegistryRef.current.universityBranding
            ),
            adminName: 'University Administration',
            adminEmail: '',
            tagline: universityRegistryRef.current.universityBranding.tagline,
            includeStarterForm: false,
          });
        if (active) {
          setActiveDepartmentId(UNIVERSITY_LEVEL_PORTAL_ID);
          hydrateWorkspace(
            {
              userId: 'admin-university-central',
              fullName: uniCentralData.settings.adminName || 'University Administration',
              email: '',
              workspaceId: UNIVERSITY_LEVEL_WORKSPACE_ID,
              role: 'Admin',
              signedInAt: new Date().toISOString(),
            },
            uniCentralData
          );
        }
      } catch {
        // Fallback cleanly to empty in-memory University Level workspace if IndexedDB is blocked
        if (active) {
          const fallbackData = createEmptyWorkspaceData(UNIVERSITY_LEVEL_WORKSPACE_ID);
          setActiveDepartmentId(UNIVERSITY_LEVEL_PORTAL_ID);
          hydrateWorkspace(
            {
              userId: 'admin-university-central',
              fullName: fallbackData.settings.adminName,
              email: '',
              workspaceId: UNIVERSITY_LEVEL_WORKSPACE_ID,
              role: 'Admin',
              signedInAt: new Date().toISOString(),
            },
            fallbackData
          );
        }
      } finally {
        if (active) setBooting(false);
      }
    };
    bootstrap();
    return () => {
      active = false;
    };
  }, [hydrateWorkspace, isLocalAutostart, verifyParams]);

  // === Dedicated Resilient Public Form Loader (Mobile-Safe 12s Cloud Window + Automatic Retry + Manual Retry) ===
  useEffect(() => {
    if (!publicParams) {
      setPublicFormLoading(false);
      setPublicFormLoadError(null);
      return;
    }
    let active = true;
    const resolvePublicForm = async () => {
      setPublicFormLoading(true);
      setPublicFormLoadError(null);
      let firestoreTimedOutOrFailed = false;
      let resolved: {
        workspaceData: WorkspacePersistedData;
        form: DeptForm;
        fromServer?: boolean;
        fromFirestore?: boolean;
        serverSubmissionCount?: number;
      } | null = null;

      try {
        if (isFirestoreConfigured && (typeof navigator === 'undefined' || navigator.onLine)) {
          let timeoutHandle: number | null = null;
          try {
            const timeoutToken = Symbol('firestore-timeout');
            const liveOrTimeout = await Promise.race([
              fetchPublicFormFromFirestore(publicParams.formId, {
                retries: 1,
                retryDelayMs: 800,
              }),
              new Promise<typeof timeoutToken>((resolve) => {
                timeoutHandle = window.setTimeout(() => resolve(timeoutToken), 12000);
              }),
            ]);
            if (timeoutHandle !== null) window.clearTimeout(timeoutHandle);
            if (liveOrTimeout === timeoutToken) {
              firestoreTimedOutOrFailed = true;
            } else if (liveOrTimeout?.form && !isLegacySampleId(liveOrTimeout.form.id)) {
              cachePublicFormSnapshot(liveOrTimeout.form, liveOrTimeout.branding);
              resolved = {
                workspaceData: {
                  workspaceId:
                    liveOrTimeout.workspaceId || publicParams.orgId || PRIMARY_WORKSPACE_ID,
                  forms: [liveOrTimeout.form],
                  records: [],
                  contacts: [],
                  notes: [],
                  settings: { ...DEFAULT_SETTINGS, ...(liveOrTimeout.branding || {}) },
                  updatedAt: new Date().toISOString(),
                },
                form: liveOrTimeout.form,
                fromServer: true,
                fromFirestore: true,
                serverSubmissionCount: 0,
              };
            }
          } catch {
            if (timeoutHandle !== null) window.clearTimeout(timeoutHandle);
            firestoreTimedOutOrFailed = true;
          }
        }

        if (!resolved) {
          const cachedPublic = readCachedPublicFormSnapshot(publicParams.formId);
          if (cachedPublic?.form && !isLegacySampleId(cachedPublic.form.id)) {
            resolved = {
              workspaceData: {
                workspaceId:
                  cachedPublic.form.workspaceId || publicParams.orgId || PRIMARY_WORKSPACE_ID,
                forms: [cachedPublic.form],
                records: [],
                contacts: [],
                notes: [],
                settings: { ...DEFAULT_SETTINGS, ...(cachedPublic.branding || {}) },
                updatedAt: cachedPublic.cachedAt,
              },
              form: cachedPublic.form,
              fromServer: false,
              fromFirestore: false,
              serverSubmissionCount: 0,
            };
          }
        }

        // Check app server for live per-department/per-university quota counts or server-hosted form snapshot
        if (
          !isLegacySampleId(publicParams.formId) &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          try {
            const abortCtrl =
              typeof AbortController !== 'undefined' ? new AbortController() : null;
            const abortTimer = abortCtrl
              ? window.setTimeout(() => abortCtrl.abort(), 5000)
              : null;
            const serverRes = await fetch(
              `/api/public-forms/${encodeURIComponent(publicParams.formId)}?optional=1${
                publicParams.orgId ? `&orgId=${encodeURIComponent(publicParams.orgId)}` : ''
              }`,
              abortCtrl ? { signal: abortCtrl.signal } : undefined
            );
            if (abortTimer) window.clearTimeout(abortTimer);
            if (serverRes.ok) {
              const serverData = (await serverRes.json()) as {
                workspaceId?: string;
                form?: DeptForm;
                branding?: Partial<DeptSettings>;
                submissionCount?: number;
                quotaCounts?: DeptForm['liveQuotaCounts'];
              };
              if (resolved && serverData.quotaCounts) {
                const mergedCounts = computeQuotaCounts(
                  resolved.form,
                  resolved.workspaceData.records,
                  serverData.quotaCounts
                );
                resolved = {
                  ...resolved,
                  form: { ...resolved.form, liveQuotaCounts: mergedCounts },
                  serverSubmissionCount: Math.max(
                    resolved.serverSubmissionCount ?? 0,
                    serverData.submissionCount ?? 0,
                    mergedCounts.total
                  ),
                };
              } else if (!resolved && serverData.form) {
                resolved = {
                  workspaceData: {
                    workspaceId:
                      serverData.workspaceId || publicParams.orgId || PRIMARY_WORKSPACE_ID,
                    forms: [serverData.form],
                    records: [],
                    contacts: [],
                    notes: [],
                    settings: { ...DEFAULT_SETTINGS, ...(serverData.branding || {}) },
                    updatedAt: new Date().toISOString(),
                  },
                  form: serverData.form,
                  fromServer: true,
                  fromFirestore: false,
                  serverSubmissionCount: serverData.submissionCount ?? 0,
                };
              }
            }
          } catch {
            // Non-blocking: Firestore or local IndexedDB fallback continues seamlessly
          }
        }

        if (!resolved && !isLegacySampleId(publicParams.formId)) {
          try {
            const localHit = await OrgDB.findPublicFormAcrossWorkspaces(
              publicParams.formId,
              publicParams.orgId
            );
            if (localHit) {
              resolved = { ...localHit, fromServer: false };
            }
          } catch {
            // Non-blocking
          }
        }

        // Enrich server/cloud resolved public forms with any local workspace records (same-device Type 1 Registered QR lookups)
        if (resolved && resolved.workspaceData.records.length === 0) {
          try {
            const localWs = await OrgDB.getWorkspaceData(resolved.workspaceData.workspaceId);
            if (localWs && localWs.records.length > 0) {
              resolved = {
                ...resolved,
                workspaceData: {
                  ...resolved.workspaceData,
                  records: localWs.records,
                },
              };
            }
          } catch {
            // Non-blocking
          }
        }

        if (active) {
          setPublicResolved(resolved);
          if (!resolved && firestoreTimedOutOrFailed) {
            setPublicFormLoadError(
              'Could not reach the cloud workspace in time. Check your mobile internet connection and tap Retry.'
            );
          }
        }
      } finally {
        if (active) setPublicFormLoading(false);
      }
    };
    void resolvePublicForm();
    return () => {
      active = false;
    };
  }, [publicParams, publicFormRetryNonce]);

  // === Persist Active Workspace State to IndexedDB & Publish Shareable Forms to Server ===
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'deptos_login_branding_v1',
        JSON.stringify({
          universityName: settings.universityName,
          departmentName: settings.departmentName,
          universityShortName: settings.universityShortName,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [settings.universityName, settings.departmentName, settings.universityShortName]);

  useEffect(() => {
    if (!session || hydratedWorkspaceIdRef.current !== session.workspaceId) return;
    const targetWsId = session.workspaceId;
    const payload: WorkspacePersistedData = {
      workspaceId: targetWsId,
      forms,
      records,
      contacts,
      notes,
      settings,
      updatedAt: new Date().toISOString(),
    };
    const timer = window.setTimeout(() => {
      if (hydratedWorkspaceIdRef.current !== targetWsId) return;
      OrgDB.saveWorkspaceData(payload).catch(() => {
        // Ignore transient write errors
      });
      // Mirror isolated workspace snapshot to server so Department Portal logins from any browser open their exact data
      const activeDept = departmentSessionRef.current;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (activeDept?.token && !activeDept.token.startsWith('local-') && !activeDept.token.startsWith('cloud-')) {
        if (activeDept.workspaceId === targetWsId) {
          headers.Authorization = `Bearer ${activeDept.token}`;
        } else {
          return;
        }
      } else if (!staffSessionRef.current && (firebaseUser || isLocalAutostart)) {
        headers['X-Requested-With'] = 'DeptOS-Admin';
      } else {
        return;
      }
      // Never let a brand-new unpopulated browser overwrite an existing server workspace snapshot with empty data
      if (
        payload.forms.length === 0 &&
        payload.records.length === 0 &&
        payload.contacts.length === 0 &&
        payload.notes.length === 0
      ) {
        return;
      }
      void fetch(`/api/university/workspaces/${encodeURIComponent(targetWsId)}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ data: payload }),
      }).catch(() => {});
    }, 220);
    return () => window.clearTimeout(timer);
  }, [session, forms, records, contacts, notes, settings, firebaseUser, isLocalAutostart]);

  // Automatically sync locally saved offline changes back to cloud when internet reconnects
  useEffect(() => {
    if (!session || !firebaseUser || !isFirestoreConfigured) return;
    const handleBackOnline = () => {
      if (isFirestoreQuotaPaused()) {
        showToast('Back online — changes remain saved locally while cloud sync is paused.', 'info');
        return;
      }
      const branding = extractPublicBranding(settings);
      const now = Date.now();
      for (const form of forms) {
        if (!form.title.trim()) continue;
        if (
          isFormPermanentlyDeleted(form.id, permanentDeletedFormIdsRef.current) ||
          isFormRecentlyDeleted(form.id, recentlyDeletedFormIdsRef.current, now)
        ) {
          continue;
        }
        const payloadForm = hasAnyActiveQuota(form)
          ? { ...form, liveQuotaCounts: computeQuotaCounts(form, records) }
          : form;
        publishPublicFormToFirestore(
          payloadForm,
          branding,
          session.workspaceId,
          firebaseUser.uid
        ).catch(() => {});
      }
      const configDocId = getWorkspaceConfigDocId(session.workspaceId, PRIMARY_WORKSPACE_ID);
      saveWorkspaceConfigToFirestore(settings, firebaseUser.uid, configDocId).catch(() => {});
      showToast('Back online — syncing workspace changes.', 'success');
    };
    window.addEventListener('online', handleBackOnline);
    return () => window.removeEventListener('online', handleBackOnline);
  }, [session, firebaseUser, forms, records, settings]);

  // Publish changed forms & safe public branding (deduplicated by payload hash so unchanged forms trigger 0 cloud writes)
  useEffect(() => {
    if (
      !isFirestoreConfigured ||
      !firebaseUser ||
      !session ||
      quotaGuardState.paused ||
      hydratedWorkspaceIdRef.current !== session.workspaceId ||
      forms.length === 0
    ) {
      return;
    }
    if (remoteFormsApplyingRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (isFirestoreQuotaPaused()) return;
      const branding = extractPublicBranding(settings);
      const now = Date.now();
      for (const form of forms) {
        // Avoid pushing an in-progress form whose title was temporarily cleared while editing
        if (!form.title.trim()) continue;
        // Never resurrect a deleted form back to Firestore or the app server
        if (
          isFormPermanentlyDeleted(form.id, permanentDeletedFormIdsRef.current) ||
          isFormRecentlyDeleted(form.id, recentlyDeletedFormIdsRef.current, now)
        ) {
          continue;
        }
        const payloadForm = hasAnyActiveQuota(form)
          ? { ...form, liveQuotaCounts: computeQuotaCounts(form, records) }
          : form;
        publishPublicFormToFirestore(
          payloadForm,
          branding,
          session.workspaceId,
          firebaseUser.uid
        ).catch((err) => {
          if (isFirestoreQuotaError(err)) {
            tripFirestoreQuotaGuard(err);
            return;
          }
          const msg = err instanceof Error ? err.message : String(err);
          if (/permission|insufficient/i.test(msg)) {
            setFirestorePermissionError(
              `Cloud access rules for workspace "${FIREBASE_PROJECT_ID}" are blocking live reads/writes. Publish the access rules in your Cloud Console.`
            );
          }
        });
        // Non-blocking mirror to app server so real-time quota counts stay synchronized even when Admin tab closes
        void fetch(`/api/public-forms/${encodeURIComponent(form.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: session.workspaceId,
            form: payloadForm,
            branding,
          }),
        }).catch(() => {});
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [session, forms, records, settings, firebaseUser, quotaGuardState.paused]);

  // Debounced live sync of branding & workspace settings to Firebase Firestore (deduplicated by hash)
  useEffect(() => {
    if (
      !isFirestoreConfigured ||
      !firebaseUser ||
      !session ||
      quotaGuardState.paused ||
      hydratedWorkspaceIdRef.current !== session.workspaceId
    ) {
      return;
    }
    if (remoteSettingsApplyingRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (isFirestoreQuotaPaused()) return;
      const configDocId = getWorkspaceConfigDocId(session.workspaceId, PRIMARY_WORKSPACE_ID);
      saveWorkspaceConfigToFirestore(settings, firebaseUser.uid, configDocId).catch(() => {
        // Non-blocking: permission/quota banners already handled centrally
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [session, settings, firebaseUser, quotaGuardState.paused]);

  // === LIVE Cross-Device Firestore Real-Time Listeners (Active Operational Admin Views & Visible Tab Only) ===
  useEffect(() => {
    if (
      !isFirestoreConfigured ||
      !firebaseAuthReady ||
      !firebaseUser ||
      publicParams ||
      verifyParams ||
      quotaGuardState.paused ||
      !isTabVisible ||
      !isLiveAdminSyncTab(activeTab)
    ) {
      return;
    }

    const currentWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    activeWorkspaceIdRef.current = currentWsId;
    const configDocId = getWorkspaceConfigDocId(currentWsId, PRIMARY_WORKSPACE_ID);

    liveSubmissionsReadyRef.current = false;
    knownRecordIdsRef.current = new Set(recordsRef.current.map((r) => r.id));

    const handleListenerError = (label: string) => (err: Error) => {
      console.warn(`Firestore live ${label} listener warning:`, err.message);
      if (isFirestoreQuotaError(err)) {
        tripFirestoreQuotaGuard(err);
        return;
      }
      if (/permission|insufficient/i.test(err.message)) {
        setFirestorePermissionError(
          `Cloud access rules for workspace "${FIREBASE_PROJECT_ID}" are currently blocking access. Paste the access rules into your Cloud Console and click Publish.`
        );
      }
    };

    knownRemoteFormIdsRef.current = new Set();
    knownRemoteRecordIdsRef.current = new Set();

    const applyRawRemoteRecordsForWorkspace = (
      rawLiveRecords: FormRecord[],
      notifyNewSubmissions: boolean
    ) => {
      if (activeWorkspaceIdRef.current !== currentWsId) return;

      // Build allowed form IDs strictly for THIS portal workspace (excluding all deleted forms)
      const allowedFormIds = new Set<string>(
        formsRef.current
          .filter((f) => !permanentDeletedFormIdsRef.current.has(f.id))
          .map((f) => f.id)
      );
      for (const [fid, wsId] of remoteFormWorkspaceMapRef.current.entries()) {
        if (wsId === currentWsId && !permanentDeletedFormIdsRef.current.has(fid)) {
          allowedFormIds.add(fid);
        }
      }

      const liveRecords = filterRecordsByWorkspaceForms(
        rawLiveRecords.filter(
          (r) =>
            !isLegacySampleId(r.id) &&
            !isLegacySampleId(r.formId) &&
            !permanentDeletedFormIdsRef.current.has(r.formId)
        ),
        allowedFormIds
      );
      let newlyArrivedCount = 0;
      const nextKnown = new Set(knownRecordIdsRef.current);
      for (const lr of liveRecords) {
        if (!nextKnown.has(lr.id)) {
          if (notifyNewSubmissions && liveSubmissionsReadyRef.current) {
            newlyArrivedCount++;
          }
          nextKnown.add(lr.id);
        }
      }
      knownRecordIdsRef.current = nextKnown;
      if (notifyNewSubmissions) {
        liveSubmissionsReadyRef.current = true;
      }

      const nowRec = Date.now();
      const recReconciled = reconcileRemoteRecordsWithDeletions({
        localRecords: recordsRef.current,
        remoteRecords: liveRecords,
        previouslyKnownRemoteRecordIds: knownRemoteRecordIdsRef.current,
        permanentDeletedFormIds: permanentDeletedFormIdsRef.current,
        lastLocalRecordEditMap: lastLocalRecordEditRef.current,
        now: nowRec,
      });
      knownRemoteRecordIdsRef.current = recReconciled.nextKnownRemoteRecordIds;

      if (recReconciled.changed) {
        recordsRef.current = recReconciled.nextRecords;
        setRecords(recReconciled.nextRecords);
      }

      setLastFirestoreSyncLabel(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );

      if (newlyArrivedCount > 0) {
        showToast(
          `${newlyArrivedCount} new live form ${newlyArrivedCount === 1 ? 'submission' : 'submissions'} received!`,
          'success'
        );
        if (firebaseUser) {
          void syncStudentPortalIndexToFirestore({
            records: liveRecords.slice(0, 30),
            forms: formsRef.current,
            settings: settingsRef.current,
            workspaceId: currentWsId,
            portalLabel:
              settingsRef.current.departmentName || settingsRef.current.universityName,
            ownerId: firebaseUser.uid,
          }).catch(() => {});
        }
      }
    };

    const applyRemoteFormsSnapshot = (remoteForms: DeptForm[]) => {
      setFirestorePermissionError(null);
      const cleanRemoteAll = remoteForms.filter(
        (f) => !isLegacySampleId(f.id) && !permanentDeletedFormIdsRef.current.has(f.id)
      );
      allRemoteFormsRef.current = cleanRemoteAll;
      // Track every form's workspace owner so submissions stay 100% isolated per portal
      remoteFormWorkspaceMapRef.current.clear();
      for (const rf of cleanRemoteAll) {
        remoteFormWorkspaceMapRef.current.set(rf.id, rf.workspaceId || PRIMARY_WORKSPACE_ID);
      }
      setCloudCatalogVersion((v) => v + 1);
      if (activeWorkspaceIdRef.current !== currentWsId) return;

      const scopedRemote = filterItemsByWorkspaceId(
        cleanRemoteAll,
        currentWsId,
        PRIMARY_WORKSPACE_ID
      );
      const now = Date.now();
      pruneExpiredFormTombstones(recentlyDeletedFormIdsRef.current, now);

      const prevForms = formsRef.current;
      const reconciled = reconcileRemoteFormsWithDeletions({
        localForms: prevForms,
        remoteForms: scopedRemote,
        previouslyKnownRemoteFormIds: knownRemoteFormIdsRef.current,
        permanentDeletedFormIds: permanentDeletedFormIdsRef.current,
        recentlyDeletedMap: recentlyDeletedFormIdsRef.current,
        lastLocalFormEditMap: lastLocalFormEditRef.current,
        workspaceId: currentWsId,
        mergeExisting: (existing, remote, wsId) =>
          existing
            ? mergeRemoteFormPreservingCertificate(existing, remote, wsId)
            : { ...remote, workspaceId: remote.workspaceId || wsId },
        now,
      });

      knownRemoteFormIdsRef.current = reconciled.nextKnownRemoteFormIds;

      if (reconciled.removedFormIds.length > 0) {
        const removedSet = new Set(reconciled.removedFormIds);
        recordPermanentDeletedFormIds(reconciled.removedFormIds);
        for (const rid of reconciled.removedFormIds) {
          permanentDeletedFormIdsRef.current.add(rid);
        }
        setRecords((prevRecs) => {
          const filtered = prevRecs.filter((r) => !removedSet.has(r.formId));
          if (filtered.length === prevRecs.length) return prevRecs;
          recordsRef.current = filtered;
          return filtered;
        });
      }

      if (reconciled.changed) {
        remoteFormsApplyingRef.current = true;
        formsRef.current = reconciled.nextForms;
        setForms(reconciled.nextForms);
        window.setTimeout(() => {
          remoteFormsApplyingRef.current = false;
        }, 1200);
      }

      // Immediately re-filter cached cloud submissions now that workspace form ownership is known
      // (eliminates race when submissions snapshot arrives before forms snapshot on fresh browsers)
      if (allRawRemoteRecordsRef.current.length > 0) {
        applyRawRemoteRecordsForWorkspace(allRawRemoteRecordsRef.current, false);
      }
    };

    // One-shot immediate cloud hydration on fresh sign-in or when cache is still empty
    // so new Chrome profiles and secondary devices never stall waiting on initial WebChannel frames
    let cancelledInitialPull = false;
    if (
      cloudSnapshotBootstrappedUidRef.current !== firebaseUser.uid ||
      allRemoteFormsRef.current.length === 0
    ) {
      cloudSnapshotBootstrappedUidRef.current = firebaseUser.uid;
      void fetchLiveAdminCloudSnapshot()
        .then((snap) => {
          if (cancelledInitialPull) return;
          if (snap.deletedFormIds.length > 0) {
            permanentDeletedFormIdsRef.current = recordPermanentDeletedFormIds(snap.deletedFormIds);
          }
          if (snap.records.length > 0) {
            allRawRemoteRecordsRef.current = snap.records;
          }
          if (snap.forms.length > 0) {
            applyRemoteFormsSnapshot(snap.forms);
          } else if (snap.records.length > 0) {
            setCloudCatalogVersion((v) => v + 1);
            applyRawRemoteRecordsForWorkspace(snap.records, false);
          }
        })
        .catch((err) => {
          if (cancelledInitialPull) return;
          handleListenerError('initial cloud snapshot')(
            err instanceof Error ? err : new Error(String(err || 'Initial cloud pull failed'))
          );
        });
    }

    const unsubForms = subscribeToLivePublicForms(
      (remoteForms) => {
        applyRemoteFormsSnapshot(remoteForms);
      },
      handleListenerError('forms'),
      (incomingDeletedIds) => {
        if (!incomingDeletedIds.length) return;
        const updatedSet = recordPermanentDeletedFormIds(incomingDeletedIds);
        permanentDeletedFormIdsRef.current = updatedSet;
        const delSet = new Set(incomingDeletedIds);
        allRemoteFormsRef.current = allRemoteFormsRef.current.filter((f) => !delSet.has(f.id));
        allRawRemoteRecordsRef.current = allRawRemoteRecordsRef.current.filter(
          (r) => !delSet.has(r.formId)
        );
        setCloudCatalogVersion((v) => v + 1);
        setForms((prev) => {
          const next = prev.filter((f) => !delSet.has(f.id));
          if (next.length === prev.length) return prev;
          formsRef.current = next;
          return next;
        });
        setRecords((prev) => {
          const next = prev.filter((r) => !delSet.has(r.formId));
          if (next.length === prev.length) return prev;
          recordsRef.current = next;
          return next;
        });
      }
    );

    const unsubSubmissions = subscribeToLiveSubmissions(
      (rawLiveRecords) => {
        setFirestorePermissionError(null);
        allRawRemoteRecordsRef.current = rawLiveRecords;
        setCloudCatalogVersion((v) => v + 1);
        applyRawRemoteRecordsForWorkspace(rawLiveRecords, true);
      },
      handleListenerError('submissions'),
      {
        onStaffAuditEvents: (cloudLogs) => {
          setCloudStaffAuditLogs(cloudLogs);
        },
        onStaffDeviceHeartbeats: (cloudDevices, staleDocIds) => {
          setCloudActiveDevices(cloudDevices);
          if (staleDocIds.length > 0 && firebaseUser) {
            void deleteStaffDeviceDocsInFirestore(staleDocIds);
          }
        },
        onStaffActions: (actions) => {
          const activeAdmin = firebaseUser;
          if (!activeAdmin) return;
          for (const action of actions) {
            if (!action.actionId || processedStaffActionIdsRef.current.has(action.actionId)) {
              continue;
            }
            processedStaffActionIdsRef.current.add(action.actionId);

            if (action.actionType === 'attendance_mark' && action.recordId && action.attendanceStatus) {
              const targetRec = recordsRef.current.find((r) => r.id === action.recordId);
              if (targetRec) {
                const updatedRec = applyRecordAttendance(
                  targetRec,
                  action.attendanceStatus,
                  action.attendanceMethod || 'manual',
                  action.checkedInAt || new Date().toISOString()
                );
                lastLocalRecordEditRef.current.set(updatedRec.id, Date.now());
                setRecords((prev) =>
                  prev.map((r) => (r.id === updatedRec.id ? updatedRec : r))
                );
                const targetForm = formsRef.current.find((f) => f.id === updatedRec.formId);
                void saveAdminSubmissionToFirestore(updatedRec, activeAdmin.uid, {
                  formTitle: targetForm?.title,
                  departmentName: settingsRef.current.departmentName,
                  universityName: settingsRef.current.universityName,
                }).catch(() => {});
              }
              void deleteStaffActionFromFirestore(action.actionId);
            } else if (action.actionType === 'form_upsert' && action.formPayload?.id) {
              const upsertedForm: DeptForm = {
                ...action.formPayload,
                workspaceId: action.formPayload.workspaceId || currentWsId,
              };
              lastLocalFormEditRef.current.set(upsertedForm.id, Date.now());
              setForms((prev) => {
                const exists = prev.some((f) => f.id === upsertedForm.id);
                return exists
                  ? prev.map((f) => (f.id === upsertedForm.id ? upsertedForm : f))
                  : [upsertedForm, ...prev];
              });
              void publishPublicFormToFirestore(
                upsertedForm,
                extractPublicBranding(settingsRef.current),
                currentWsId,
                activeAdmin.uid
              ).catch(() => {});
              void deleteStaffActionFromFirestore(action.actionId);
            }
          }
        },
      }
    );

    const unsubConfig = subscribeToWorkspaceConfig(
      (remotePatch) => {
        if (activeWorkspaceIdRef.current !== currentWsId) return;
        remoteSettingsApplyingRef.current = true;
        setSettings((prev) => ({
          ...prev,
          ...remotePatch,
          // Preserve custom logos if an older stripped cloud doc omitted them, while applying any synced remote logo
          logoDataUrl:
            typeof remotePatch.logoDataUrl === 'string' && remotePatch.logoDataUrl.trim()
              ? remotePatch.logoDataUrl
              : prev.logoDataUrl,
          universityLogoDataUrl:
            typeof remotePatch.universityLogoDataUrl === 'string' &&
            remotePatch.universityLogoDataUrl.trim()
              ? remotePatch.universityLogoDataUrl
              : prev.universityLogoDataUrl,
          // Preserve staff portal key, staff accounts & merged audit logs safely
          staffPortalKey: remotePatch.staffPortalKey || prev.staffPortalKey,
          staffAccounts:
            Array.isArray(remotePatch.staffAccounts) && remotePatch.staffAccounts.length > 0
              ? remotePatch.staffAccounts
              : prev.staffAccounts,
          staffAuditLogs: mergeAuditLogs(
            Array.isArray(prev.staffAuditLogs) ? prev.staffAuditLogs : [],
            Array.isArray(remotePatch.staffAuditLogs) ? remotePatch.staffAuditLogs : [],
            400
          ),
          // Always preserve device-local PIN & biometric lock settings
          pinHash: prev.pinHash,
          pinSalt: prev.pinSalt,
          pinLockEnabled: prev.pinLockEnabled,
          biometricCredentialId: prev.biometricCredentialId,
          biometricLockEnabled: prev.biometricLockEnabled,
          biometricEnrolledAt: prev.biometricEnrolledAt,
          autoLockOnLaunch: prev.autoLockOnLaunch,
        }));
        window.setTimeout(() => {
          remoteSettingsApplyingRef.current = false;
        }, 1200);
      },
      handleListenerError('settings'),
      configDocId
    );

    return () => {
      cancelledInitialPull = true;
      unsubForms();
      unsubSubmissions();
      unsubConfig();
    };
  }, [
    firebaseAuthReady,
    firebaseUser,
    publicParams,
    verifyParams,
    session?.workspaceId,
    activeTab,
    isTabVisible,
    quotaGuardState.paused,
    showToast,
  ]);

  // One-time on-demand Contacts & Notes fetch when opening the Tools view (replaces always-on listeners to conserve quota)
  useEffect(() => {
    if (
      !isFirestoreConfigured ||
      !firebaseAuthReady ||
      !firebaseUser ||
      publicParams ||
      verifyParams ||
      quotaGuardState.paused ||
      activeTab !== 'tools'
    ) {
      return;
    }
    const currentWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    if (loadedToolsCloudWsRef.current.has(currentWsId)) return;
    loadedToolsCloudWsRef.current.add(currentWsId);

    let cancelled = false;
    void (async () => {
      try {
        const [remoteContacts, remoteNotes] = await Promise.all([
          fetchLiveContactsOnce(),
          fetchLiveNotesOnce(),
        ]);
        if (cancelled || activeWorkspaceIdRef.current !== currentWsId) return;

        const cleanContacts = remoteContacts.filter(
          (c) =>
            !isLegacySampleId(c.id) &&
            belongsToWorkspaceScopedId(c.id, currentWsId, PRIMARY_WORKSPACE_ID)
        );
        if (cleanContacts.length > 0) {
          setContacts((prev) => {
            const byId = new Map(prev.map((c) => [c.id, c]));
            let changed = false;
            for (const rc of cleanContacts) {
              const existing = byId.get(rc.id);
              if (!existing || JSON.stringify(existing) !== JSON.stringify(rc)) {
                byId.set(rc.id, rc);
                changed = true;
              }
            }
            return changed ? Array.from(byId.values()) : prev;
          });
        }

        const cleanNotes = remoteNotes.filter(
          (n) =>
            !isLegacySampleId(n.id) &&
            belongsToWorkspaceScopedId(n.id, currentWsId, PRIMARY_WORKSPACE_ID)
        );
        if (cleanNotes.length > 0) {
          setNotes((prev) => {
            const byId = new Map(prev.map((n) => [n.id, n]));
            let changed = false;
            for (const rn of cleanNotes) {
              const existing = byId.get(rn.id);
              if (!existing || JSON.stringify(existing) !== JSON.stringify(rn)) {
                byId.set(rn.id, rn);
                changed = true;
              }
            }
            return changed ? Array.from(byId.values()) : prev;
          });
        }
      } catch (err) {
        loadedToolsCloudWsRef.current.delete(currentWsId);
        if (isFirestoreQuotaError(err)) {
          tripFirestoreQuotaGuard(err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    firebaseAuthReady,
    firebaseUser,
    publicParams,
    verifyParams,
    session?.workspaceId,
    activeTab,
    quotaGuardState.paused,
  ]);

  // Restore any form's privately saved online certificate from the server store if missing locally
  const checkedOnlineCertKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!session || hydratedWorkspaceIdRef.current !== session.workspaceId || forms.length === 0) {
      return;
    }
    const wsId = session.workspaceId;
    let cancelled = false;

    const formsNeedingRestore = forms.filter((f) => {
      if (isCertificateOwnedByForm(f.certificateConfig, f.id)) return false;
      if (f.certificateConfig?.removedAt) return false;
      const cacheKey = `${wsId}::${f.id}`;
      if (checkedOnlineCertKeysRef.current.has(cacheKey)) return false;
      checkedOnlineCertKeysRef.current.add(cacheKey);
      return true;
    });

    if (formsNeedingRestore.length === 0) return;

    void (async () => {
      const restoredByFormId = new Map<string, NonNullable<DeptForm['certificateConfig']>>();
      await Promise.all(
        formsNeedingRestore.map(async (targetForm) => {
          const onlineCert = await fetchFormCertificateOnline(wsId, targetForm.id);
          if (onlineCert && isCertificateOwnedByForm(onlineCert, targetForm.id)) {
            restoredByFormId.set(targetForm.id, onlineCert);
          }
        })
      );
      if (cancelled || restoredByFormId.size === 0 || activeWorkspaceIdRef.current !== wsId) {
        return;
      }
      setForms((prev) => {
        let changed = false;
        const next = prev.map((f) => {
          const restored = restoredByFormId.get(f.id);
          if (!restored) return f;
          if (f.certificateConfig?.removedAt) return f;
          if (isCertificateOwnedByForm(f.certificateConfig, f.id)) return f;
          changed = true;
          return {
            ...f,
            certificateConfig: bindCertificateConfigToForm(restored, f.id),
          };
        });
        return changed ? next : prev;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [session?.workspaceId, forms]);

  // Gently warm up lazy-loaded tab chunks during browser idle time so switching tabs is instantaneous
  useEffect(() => {
    if (booting || publicParams || verifyParams) return;
    const warmUp = () => {
      void loadUniversityAdminView();
      void loadFormsView();
      void loadRecordsView();
      void loadAttendanceView();
      void loadToolsView();
      void loadLogsView();
      void loadSettingsView();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warmUp, { timeout: 1800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmUp, 700);
    return () => window.clearTimeout(timer);
  }, [booting, publicParams, verifyParams]);

  // === Navigation & Swipe Transitions ===
  const visibleNavItems = useMemo(() => {
    if (staffSession) {
      const allowed = getAllowedTabsForStaffRole(staffSession.role);
      return NAV_ITEMS.filter((item) => allowed.includes(item.id));
    }
    if (departmentSession) {
      return NAV_ITEMS.filter((item) => item.id !== 'university');
    }
    return NAV_ITEMS;
  }, [staffSession, departmentSession]);

  const navigateTab = useCallback(
    (nextTab: TabId) => {
      if (staffSession && !canRoleAccessTab(staffSession.role, nextTab)) {
        return;
      }
      if (departmentSession && nextTab === 'university') {
        return;
      }
      if (nextTab === activeTab) return;
      const prevIdx = TAB_ORDER.indexOf(activeTab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      startTransition(() => {
        setSwipeDir(nextIdx > prevIdx ? 1 : -1);
        setActiveTab(nextTab);
      });
      if (window.scrollY > 40) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [activeTab, staffSession, departmentSession]
  );

  // Keyboard Alt+ArrowLeft / Alt+ArrowRight page switching
  useEffect(() => {
    if (!session) return;
    const order = staffSession ? getAllowedTabsForStaffRole(staffSession.role) : TAB_ORDER;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      const idx = order.indexOf(activeTab);
      if (e.key === 'ArrowRight' && idx >= 0 && idx < order.length - 1) {
        e.preventDefault();
        navigateTab(order[idx + 1]);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        navigateTab(order[idx - 1]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, navigateTab, session, staffSession]);

  const shouldIgnoreSwipeStart = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    if (target.closest('input, textarea, select, canvas, [role="dialog"], [data-no-swipe="true"]')) {
      return true;
    }
    let node: HTMLElement | null = target;
    while (node && node !== document.body) {
      const style = window.getComputedStyle(node);
      if (
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        node.scrollWidth > node.clientWidth + 4
      ) {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1 || searchOpen || exportFormId) return;
    const t = e.touches[0];
    touchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      ignored: shouldIgnoreSwipeStart(e.target),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignored || e.changedTouches.length === 0) return;
    if (staffSession && getAllowedTabsForStaffRole(staffSession.role).length <= 1) return;
    const t = e.changedTouches[0];
    const deltaX = t.clientX - start.x;
    const deltaY = t.clientY - start.y;
    const result = resolveSwipeTab(activeTab, deltaX, deltaY);
    if (
      result.direction !== 0 &&
      result.nextTab !== activeTab &&
      (!staffSession || canRoleAccessTab(staffSession.role, result.nextTab))
    ) {
      setSwipeDir(result.direction);
      setActiveTab(result.nextTab);
    }
  };

  // Automatically sync signed-in Firebase user profile & isolated PII doc to Firestore
  useEffect(() => {
    if (!isFirestoreConfigured || !firebaseAuthReady || !firebaseUser) return;
    void syncUserProfileToFirestore(
      firebaseUser,
      settings.departmentName,
      settings.universityName
    ).catch((err) => {
      console.warn('Firestore profile sync warning:', err);
    });
  }, [firebaseAuthReady, firebaseUser, settings.departmentName, settings.universityName]);

  const handleSyncFirestoreNow = useCallback(async () => {
    if (!firebaseUser) {
      showToast('Sign in first to sync live database records.', 'info');
      return;
    }
    // User explicitly requested manual Sync Cloud: reset any quota pause & write dedup cache
    clearFirestoreQuotaGuard();
    clearCloudWriteCache();
    loadedToolsCloudWsRef.current.clear();

    setIsSyncingFirestore(true);
    try {
      await syncUserProfileToFirestore(
        firebaseUser,
        settingsRef.current.departmentName,
        settingsRef.current.universityName
      );
      const result = await syncWorkspaceToFirestore(
        firebaseUser,
        formsRef.current,
        recordsRef.current,
        extractPublicBranding(settingsRef.current),
        session?.workspaceId || PRIMARY_WORKSPACE_ID,
        {
          contacts: contactsRef.current,
          notes: notesRef.current,
          settings: settingsRef.current,
        }
      );
      const indexStats = await syncAllFirestoreSubmissionsToStudentIndex(
        firebaseUser.uid,
        studentPortalSourcesRef.current
      ).catch(() => null);
      if (isFirestoreQuotaPaused()) {
        showToast(
          'Firebase daily free-tier quota is still reached (resets at midnight Pacific). Your changes stay saved locally.',
          'warning'
        );
        return;
      }
      setFirestorePermissionError(null);
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastFirestoreSyncLabel(timeLabel);
      const studentIndexSuffix =
        indexStats && indexStats.totalRecords > 0
          ? ` · Student Portal indexed (${indexStats.totalRecords} records, ${indexStats.written} new cloud keys)`
          : '';
      showToast(
        `Synced ${result.formsSynced} form(s), ${result.recordsSynced} record(s), ${result.contactsSynced} contact(s), and ${result.notesSynced} note(s) to cloud${studentIndexSuffix}.`,
        'success'
      );
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        tripFirestoreQuotaGuard(err);
        showToast(
          'Firebase daily free-tier quota is reached (resets at midnight Pacific). Background cloud sync is paused while changes continue saving locally.',
          'warning'
        );
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Cloud sync failed. Check access rules and connection.';
      if (/permission|insufficient/i.test(msg)) {
        setFirestorePermissionError(
          `Cloud access rules for workspace "${FIREBASE_PROJECT_ID}" blocked the sync. Publish your access rules in Cloud Console.`
        );
      }
      showToast(msg, 'warning');
    } finally {
      setIsSyncingFirestore(false);
    }
  }, [firebaseUser, session?.workspaceId, showToast]);

  const handleEmailPasswordLogin = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error(
          'An active internet connection is required to verify your University Admin credentials with Firebase.'
        );
      }
      setIsSigningIn(true);
      try {
        const user = await firebaseSignInWithEmail(email, password);
        if (!user) return false;
        setDepartmentSession(null);
        setStaffSession(null);
        // Always open University Super Admin in the isolated University Central workspace
        setActiveDepartmentId(UNIVERSITY_LEVEL_PORTAL_ID);
        if (activeWorkspaceIdRef.current !== UNIVERSITY_LEVEL_WORKSPACE_ID) {
          const uniPortal = createUniversityLevelPortalDescriptor(
            universityRegistryRef.current.universityBranding
          );
          const uniData =
            (await OrgDB.getWorkspaceData(UNIVERSITY_LEVEL_WORKSPACE_ID)) ||
            createBlankWorkspaceData(UNIVERSITY_LEVEL_WORKSPACE_ID, {
              universityName: universityRegistryRef.current.universityBranding.universityName,
              departmentName: uniPortal.departmentName,
              adminName: user.displayName || 'University Administration',
              adminEmail: user.email || email,
              tagline: universityRegistryRef.current.universityBranding.tagline,
              includeStarterForm: false,
            });
          hydrateWorkspace(
            {
              userId: user.uid,
              fullName: user.displayName || 'University Administration',
              email: user.email || email,
              workspaceId: UNIVERSITY_LEVEL_WORKSPACE_ID,
              role: 'Admin',
              signedInAt: new Date().toISOString(),
            },
            uniData,
            { preferredTab: 'university', skipLockCheck: true }
          );
        } else {
          setActiveTab('university');
        }
        showToast(`Signed in to University Super Admin as ${user.email || email}.`, 'success');

        // Lightweight profile sync only (live listeners pull cloud state; manual Sync Cloud pushes full snapshots)
        if (isFirestoreConfigured && !isFirestoreQuotaPaused()) {
          void syncUserProfileToFirestore(
            user,
            settingsRef.current.departmentName,
            settingsRef.current.universityName
          )
            .then(() => {
              setFirestorePermissionError(null);
              setLastFirestoreSyncLabel(
                new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              );
            })
            .catch((err) => {
              if (isFirestoreQuotaError(err)) {
                tripFirestoreQuotaGuard(err);
                return;
              }
              const msg = err instanceof Error ? err.message : '';
              if (/permission|insufficient/i.test(msg)) {
                setFirestorePermissionError(
                  `Cloud access rules for workspace "${FIREBASE_PROJECT_ID}" are blocking access. Paste the access rules into Cloud Console and click Publish.`
                );
              }
            });
        }
        return true;
      } finally {
        setIsSigningIn(false);
      }
    },
    [firebaseSignInWithEmail, hydrateWorkspace, showToast]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (staffSessionRef.current) return;
        e.preventDefault();
        setSearchOpen((prev) => {
          if (prev) setGlobalSearch('');
          return !prev;
        });
        return;
      }
      if (searchOpen && e.key === 'Escape') {
        setSearchOpen(false);
        setGlobalSearch('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  // === Delegated Staff Access Sync & Audit Log Management ===
  const staffAccounts = useMemo(
    () => (Array.isArray(settings.staffAccounts) ? settings.staffAccounts : []),
    [settings.staffAccounts]
  );

  const combinedStaffAuditLogs = useMemo(() => {
    const activeWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    const isUniversityWideView =
      !departmentSession &&
      !staffSession &&
      (activeTab === 'university' || isUniversityLevelPortalId(activeDepartmentId));

    const scopedUniServerLogs = isUniversityWideView
      ? universityServerAuditLogs
      : universityServerAuditLogs.filter(
          (entry) =>
            !entry.workspaceId ||
            entry.workspaceId === activeWsId ||
            (entry.departmentName &&
              settings.departmentName &&
              entry.departmentName.toLowerCase() === settings.departmentName.toLowerCase())
        );

    const scopedCloudStaffLogs = isUniversityWideView
      ? cloudStaffAuditLogs
      : cloudStaffAuditLogs.filter(
          (entry) => !entry.workspaceId || entry.workspaceId === activeWsId
        );

    const scopedServerStaffLogs = isUniversityWideView
      ? serverAuditLogs
      : serverAuditLogs.filter(
          (entry) => !entry.workspaceId || entry.workspaceId === activeWsId
        );

    return mergeAuditLogs(
      mergeAuditLogs(
        mergeAuditLogs(
          Array.isArray(settings.staffAuditLogs) ? settings.staffAuditLogs : [],
          scopedCloudStaffLogs,
          400
        ),
        scopedServerStaffLogs,
        400
      ),
      scopedUniServerLogs,
      400
    );
  }, [
    settings.staffAuditLogs,
    settings.departmentName,
    cloudStaffAuditLogs,
    serverAuditLogs,
    universityServerAuditLogs,
    session?.workspaceId,
    departmentSession,
    staffSession,
    activeTab,
    activeDepartmentId,
  ]);

  const ensureStaffPortalKey = useCallback((): string => {
    const existing = settingsRef.current.staffPortalKey;
    if (existing && existing.startsWith('staffptl_')) return existing;
    const generated = generateStaffPortalKey();
    setSettings((prev) => {
      const next = { ...prev, staffPortalKey: prev.staffPortalKey || generated };
      if (isFirestoreConfigured && firebaseUser) {
        saveWorkspaceConfigToFirestore(next, firebaseUser.uid).catch(() => {});
      }
      return next;
    });
    return generated;
  }, [firebaseUser]);

  const appendStaffAuditLog = useCallback(
    (entry: StaffAuditLogEntry, options?: { skipServer?: boolean; skipCloud?: boolean }) => {
      setSettings((prev) => {
        const existing = Array.isArray(prev.staffAuditLogs) ? prev.staffAuditLogs : [];
        return {
          ...prev,
          staffAuditLogs: mergeAuditLogs([entry], existing, 400),
        };
      });
      setServerAuditLogs((prev) => mergeAuditLogs([entry], prev, 400));

      const activeStaff = staffSessionRef.current;
      if (!options?.skipCloud && activeStaff?.accessId && isFirestoreConfigured) {
        void writeStaffAuditEventToFirestore(activeStaff.accessId, entry);
      }
      if (
        !options?.skipServer &&
        activeStaff &&
        activeStaff.token &&
        !activeStaff.token.startsWith('local-') &&
        !activeStaff.token.startsWith('cloud-') &&
        entry.action !== 'portal_open' &&
        entry.action !== 'portal_close'
      ) {
        void fetch('/api/staff/audit-logs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeStaff.token}`,
          },
          body: JSON.stringify({
            id: entry.id,
            action: entry.action,
            summary: entry.summary,
            targetId: entry.targetId,
            targetName: entry.targetName,
            meta: entry.meta,
          }),
        }).catch(() => {
          // Local & cloud audit logs already saved
        });
      }
    },
    []
  );

  const logCurrentStaffActivity = useCallback(
    (params: {
      action: StaffAuditActionType;
      summary: string;
      targetId?: string;
      targetName?: string;
      meta?: Record<string, string>;
    }) => {
      const current = staffSessionRef.current;
      if (!current) return;
      const entry = createStaffAuditLogEntry({
        actorId: current.staffId,
        actorName: current.name,
        actorUsername: current.username,
        actorRole: current.role,
        portal: current.portalName,
        action: params.action,
        summary: params.summary,
        targetId: params.targetId,
        targetName: params.targetName,
        meta: params.meta,
      });
      appendStaffAuditLog(entry);
    },
    [appendStaffAuditLog]
  );

  // Keep both live cloud & server staff stores synced with hashed staff accounts (including previously created ones)
  useEffect(() => {
    if (booting || staffSession) return;
    if (staffAccounts.length === 0) return;

    if (isFirestoreConfigured && firebaseUser) {
      const portalKey = ensureStaffPortalKey();
      for (const acct of staffAccounts) {
        void syncStaffAccountToFirestore(acct, firebaseUser.uid, portalKey).catch(() => {});
      }
    }

    void fetch('/api/staff/sync-accounts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'DeptOS-Admin',
      },
      body: JSON.stringify({ accounts: staffAccounts }),
    }).catch(() => {
      // Offline / dev fallback handled locally
    });
  }, [booting, staffSession, firebaseUser, staffAccounts, ensureStaffPortalKey]);

  // Sync a privacy-stripped workspace snapshot (forms + ONLY Name/RegNo/Semester/Dept records) to cloud & server for cross-device staff portals
  useEffect(() => {
    if (booting || staffSession || (!firebaseUser && !isLocalAutostart)) return;
    const timer = window.setTimeout(() => {
      const formMap = new Map(forms.map((f) => [f.id, f]));
      const minimalRecords = records.map((r) =>
        sanitizeRecordForAttendanceRole(
          r,
          formMap.get(r.formId),
          settings.departmentName,
          settings.refPrefix
        )
      );
      const safeBranding: Partial<DeptSettings> = {
        universityName: settings.universityName,
        universityShortName: settings.universityShortName,
        departmentName: settings.departmentName,
        refPrefix: settings.refPrefix,
        accentColor: settings.accentColor,
        logoDataUrl: settings.logoDataUrl,
        universityLogoDataUrl: settings.universityLogoDataUrl,
      };

      if (isFirestoreConfigured && firebaseUser && staffAccounts.length > 0) {
        const portalKey = ensureStaffPortalKey();
        void syncStaffPortalSnapshotToFirestore(portalKey, firebaseUser.uid, {
          forms,
          minimalRecords,
          branding: safeBranding,
        }).catch(() => {});
      }

      void fetch('/api/staff/sync-workspace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'DeptOS-Admin',
        },
        body: JSON.stringify({
          forms,
          minimalRecords,
          branding: safeBranding,
        }),
      }).catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    booting,
    staffSession,
    firebaseUser,
    isLocalAutostart,
    forms,
    records,
    settings,
    staffAccounts.length,
    ensureStaffPortalKey,
  ]);

  // Pull any attendance or form updates submitted by cross-device Staff sessions back into Admin workspace
  useEffect(() => {
    if (booting || staffSession || (!firebaseUser && !isLocalAutostart)) return;
    let cancelled = false;
    const pullPending = async () => {
      try {
        const res = await fetch('/api/staff/pending-updates', {
          headers: { 'X-Requested-With': 'DeptOS-Admin' },
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          ok?: boolean;
          attendanceUpdates?: Array<{
            recordId: string;
            formId: string;
            status: 'Present' | 'Absent';
            method: 'qr' | 'manual';
            checkedInAt?: string;
            updatedAt: string;
          }>;
          staffForms?: DeptForm[];
        };
        if (Array.isArray(data.staffForms) && data.staffForms.length > 0) {
          setForms((prev) => {
            const byId = new Map(prev.map((f) => [f.id, f]));
            for (const sf of data.staffForms!) {
              byId.set(sf.id, sf);
            }
            return Array.from(byId.values());
          });
        }
        if (Array.isArray(data.attendanceUpdates) && data.attendanceUpdates.length > 0) {
          const updateMap = new Map(data.attendanceUpdates.map((u) => [u.recordId, u]));
          setRecords((prev) =>
            prev.map((rec) => {
              const upd = updateMap.get(rec.id);
              if (!upd) return rec;
              return applyRecordAttendance(
                rec,
                upd.status,
                upd.method,
                upd.checkedInAt || upd.updatedAt
              );
            })
          );
        }
      } catch {
        // Non-blocking
      }
    };
    void pullPending();
    return () => {
      cancelled = true;
    };
  }, [booting, staffSession, firebaseUser, isLocalAutostart]);

  const activeStaffDevices = useMemo(
    () =>
      mergeActiveStaffDevices(
        [serverActiveDevices, cloudActiveDevices, localActiveDevices],
        {
          revokedSessionIds: revokedSessionIdsState,
          revokedBeforeByStaff: revokedBeforeByStaffState,
        }
      ),
    [
      serverActiveDevices,
      cloudActiveDevices,
      localActiveDevices,
      revokedSessionIdsState,
      revokedBeforeByStaffState,
    ]
  );

  const handleRefreshStaffDevices = useCallback(async () => {
    setIsRefreshingDevices(true);
    setLocalActiveDevices(readLocalActiveDevices());
    const localRev = readLocalRevocationState();
    setRevokedSessionIdsState((prev) =>
      Array.from(new Set([...prev, ...localRev.revokedSessionIds])).slice(-120)
    );
    setRevokedBeforeByStaffState((prev) => ({ ...prev, ...localRev.revokedBeforeByStaff }));
    try {
      const res = await fetch('/api/staff/devices', {
        headers: {
          'X-Requested-With': 'DeptOS-Admin',
        },
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; devices?: StaffActiveDevice[] };
        if (Array.isArray(data.devices)) {
          setServerActiveDevices(data.devices);
        }
      }
    } catch {
      // Offline / cloud-only devices remain visible
    } finally {
      setIsRefreshingDevices(false);
    }
  }, []);

  const handleRefreshAuditLogs = useCallback(async () => {
    setIsRefreshingAuditLogs(true);
    try {
      const res = await fetch('/api/staff/audit-logs?limit=250', {
        headers: {
          'X-Requested-With': 'DeptOS-Admin',
        },
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; logs?: StaffAuditLogEntry[] };
        if (Array.isArray(data.logs)) {
          setServerAuditLogs(data.logs);
        }
      }
    } catch {
      // Offline mode — local & cloud audit logs remain visible
    } finally {
      setIsRefreshingAuditLogs(false);
    }
  }, []);

  useEffect(() => {
    if (
      booting ||
      staffSession ||
      studentPortalOpen ||
      publicParams ||
      verifyParams ||
      queryParams ||
      (!firebaseUser && !departmentSession)
    ) {
      return;
    }
    void handleRefreshAuditLogs();
    void handleRefreshStaffDevices();
  }, [
    booting,
    staffSession,
    studentPortalOpen,
    publicParams,
    verifyParams,
    queryParams,
    firebaseUser,
    departmentSession,
    handleRefreshAuditLogs,
    handleRefreshStaffDevices,
  ]);

  // Keep Admin's active staff device list live while Settings tab is open (and on cross-tab storage changes)
  useEffect(() => {
    if (booting || staffSession) return;
    const handleStorageSync = () => {
      setLocalActiveDevices(readLocalActiveDevices());
      const localRev = readLocalRevocationState();
      setRevokedSessionIdsState((prev) =>
        Array.from(new Set([...prev, ...localRev.revokedSessionIds])).slice(-120)
      );
      setRevokedBeforeByStaffState((prev) => ({ ...prev, ...localRev.revokedBeforeByStaff }));
    };
    window.addEventListener('storage', handleStorageSync);
    let timer: number | undefined;
    if (activeTab === 'logs' || activeTab === 'settings') {
      void handleRefreshStaffDevices();
      if (activeTab === 'logs') {
        void handleRefreshAuditLogs();
      }
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void handleRefreshStaffDevices();
          if (activeTab === 'logs') {
            void handleRefreshAuditLogs();
          }
        }
      }, 6000);
    }
    return () => {
      window.removeEventListener('storage', handleStorageSync);
      if (timer) window.clearInterval(timer);
    };
  }, [booting, staffSession, activeTab, handleRefreshStaffDevices, handleRefreshAuditLogs]);

  const handleRevokeStaffDevice = useCallback(
    async (device: StaffActiveDevice) => {
      const adminName =
        settingsRef.current.adminName?.trim() ||
        firebaseUser?.displayName ||
        'Department Admin';
      setRevokedSessionIdsState((prev) =>
        Array.from(new Set([device.sessionId, ...prev])).slice(0, 120)
      );
      markLocalSessionRevoked(device.sessionId);
      setLocalActiveDevices(readLocalActiveDevices());
      setServerActiveDevices((prev) => prev.filter((d) => d.sessionId !== device.sessionId));
      setCloudActiveDevices((prev) => prev.filter((d) => d.sessionId !== device.sessionId));

      let serverAuditEntry: StaffAuditLogEntry | undefined;
      try {
        const res = await fetch(
          `/api/staff/devices/${encodeURIComponent(device.sessionId)}/revoke`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'DeptOS-Admin',
            },
            body: JSON.stringify({ adminName }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { auditEntry?: StaffAuditLogEntry };
          serverAuditEntry = data.auditEntry;
        }
      } catch {
        // Cloud & local revocation still proceed
      }

      if (isFirestoreConfigured && device.staffUsername) {
        void revokeStaffDeviceInFirestore(device.staffUsername, device.sessionId);
      }

      const logEntry =
        serverAuditEntry ||
        createStaffAuditLogEntry({
          actorId: 'admin',
          actorName: adminName,
          actorUsername: 'admin',
          actorRole: 'admin',
          portal: device.portalName,
          action: 'force_logout',
          summary: `Remotely signed out ${device.staffName} (@${device.staffUsername}) from ${device.deviceLabel} (${device.ipAddress})`,
          targetId: device.sessionId,
          targetName: device.staffName,
          meta: {
            staffUsername: device.staffUsername,
            device: device.deviceLabel,
            ip: device.ipAddress,
          },
        });
      appendStaffAuditLog(logEntry, { skipServer: true });
      showToast(
        `Signed out ${device.staffName} from ${device.deviceLabel} (${device.ipAddress}).`,
        'success'
      );
    },
    [appendStaffAuditLog, firebaseUser?.displayName, showToast]
  );

  const handleRevokeAllStaffDevices = useCallback(
    async (account: StaffAccount) => {
      const nowIso = new Date().toISOString();
      const adminName =
        settingsRef.current.adminName?.trim() ||
        firebaseUser?.displayName ||
        'Department Admin';
      const normUser = normalizeStaffUsername(account.username);
      setRevokedBeforeByStaffState((prev) => ({
        ...prev,
        [account.id]: nowIso,
        ...(normUser ? { [normUser]: nowIso } : {}),
      }));
      markLocalAllSessionsRevokedForStaff(account.id, account.username, nowIso);
      setLocalActiveDevices(readLocalActiveDevices());
      setServerActiveDevices((prev) =>
        prev.filter(
          (d) =>
            d.staffId !== account.id &&
            normalizeStaffUsername(d.staffUsername) !== normUser
        )
      );
      setCloudActiveDevices((prev) =>
        prev.filter(
          (d) =>
            d.staffId !== account.id &&
            normalizeStaffUsername(d.staffUsername) !== normUser
        )
      );

      let serverAuditEntry: StaffAuditLogEntry | undefined;
      try {
        const res = await fetch(
          `/api/staff/accounts/${encodeURIComponent(account.id)}/revoke-all`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'DeptOS-Admin',
            },
            body: JSON.stringify({ adminName }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { auditEntry?: StaffAuditLogEntry };
          serverAuditEntry = data.auditEntry;
        }
      } catch {
        // Cloud & local revocation still proceed
      }

      if (isFirestoreConfigured) {
        void revokeAllStaffDevicesInFirestore(account.username, nowIso);
      }

      const logEntry =
        serverAuditEntry ||
        createStaffAuditLogEntry({
          actorId: 'admin',
          actorName: adminName,
          actorUsername: 'admin',
          actorRole: 'admin',
          portal: 'Staff Access Manager',
          action: 'force_logout',
          summary: `Remotely signed out all active devices for ${account.name} (@${account.username})`,
          targetId: account.id,
          targetName: account.name,
          meta: { staffUsername: account.username },
        });
      appendStaffAuditLog(logEntry, { skipServer: true });
      showToast(`Signed out all active devices for ${account.name}.`, 'success');
    },
    [appendStaffAuditLog, firebaseUser?.displayName, showToast]
  );

  const handleSaveStaffAccounts = useCallback(
    (nextAccounts: StaffAccount[]) => {
      const prevAccounts = Array.isArray(settingsRef.current.staffAccounts)
        ? settingsRef.current.staffAccounts
        : [];
      const nextUsernames = new Set(nextAccounts.map((a) => normalizeStaffUsername(a.username)));
      const removedAccounts = prevAccounts.filter(
        (a) => !nextUsernames.has(normalizeStaffUsername(a.username))
      );

      const portalKey =
        settingsRef.current.staffPortalKey &&
        settingsRef.current.staffPortalKey.startsWith('staffptl_')
          ? settingsRef.current.staffPortalKey
          : generateStaffPortalKey();

      setSettings((prev) => {
        const nextSettings: DeptSettings = {
          ...prev,
          staffPortalKey: prev.staffPortalKey || portalKey,
          staffAccounts: nextAccounts,
        };
        if (isFirestoreConfigured && firebaseUser) {
          saveWorkspaceConfigToFirestore(nextSettings, firebaseUser.uid).catch(() => {});
        }
        // Immediately persist to IndexedDB so instant navigation/reloads never lose newly registered staff accounts
        if (session?.workspaceId) {
          void OrgDB.saveWorkspaceData({
            workspaceId: session.workspaceId,
            forms: formsRef.current,
            records: recordsRef.current,
            contacts: contactsRef.current,
            notes: notesRef.current,
            settings: nextSettings,
            updatedAt: new Date().toISOString(),
          }).catch(() => {});
        }
        return nextSettings;
      });

      if (isFirestoreConfigured && firebaseUser) {
        for (const removed of removedAccounts) {
          void deleteStaffAccountFromFirestore(removed.username);
        }
        for (const acct of nextAccounts) {
          void syncStaffAccountToFirestore(acct, firebaseUser.uid, portalKey).catch(() => {});
        }
        if (nextAccounts.length > 0) {
          const formMap = new Map(formsRef.current.map((f) => [f.id, f]));
          const minimalRecords = recordsRef.current.map((r) =>
            sanitizeRecordForAttendanceRole(
              r,
              formMap.get(r.formId),
              settingsRef.current.departmentName,
              settingsRef.current.refPrefix
            )
          );
          void syncStaffPortalSnapshotToFirestore(portalKey, firebaseUser.uid, {
            forms: formsRef.current,
            minimalRecords,
            branding: {
              universityName: settingsRef.current.universityName,
              universityShortName: settingsRef.current.universityShortName,
              departmentName: settingsRef.current.departmentName,
              refPrefix: settingsRef.current.refPrefix,
              accentColor: settingsRef.current.accentColor,
              logoDataUrl: settingsRef.current.logoDataUrl,
              universityLogoDataUrl: settingsRef.current.universityLogoDataUrl,
            },
          }).catch(() => {});
        }
      }

      void fetch('/api/staff/sync-accounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'DeptOS-Admin',
        },
        body: JSON.stringify({ accounts: nextAccounts }),
      }).catch(() => {
        // Saved locally & in cloud
      });
    },
    [firebaseUser, session?.workspaceId]
  );

  const handleClearAuditLogs = useCallback(() => {
    const cloudIds = cloudStaffAuditLogs.map((l) => l.id);
    setSettings((prev) => ({ ...prev, staffAuditLogs: [] }));
    setServerAuditLogs([]);
    setCloudStaffAuditLogs([]);
    if (isFirestoreConfigured && firebaseUser && cloudIds.length > 0) {
      void clearStaffAuditEventsInFirestore(cloudIds);
    }
    void fetch('/api/staff/audit-logs', {
      method: 'DELETE',
      headers: {
        'X-Requested-With': 'DeptOS-Admin',
      },
    }).catch(() => {});
    showToast('Cleared activity audit log.', 'info');
  }, [cloudStaffAuditLogs, firebaseUser, showToast]);

  const applyHydratedStaffWorkspace = useCallback(
    (
      role: StaffSession['role'],
      ws: {
        forms?: DeptForm[];
        records?: FormRecord[];
        branding?: Partial<DeptSettings>;
      }
    ) => {
      const roleDef = STAFF_ROLE_DEFINITIONS[role];
      if (Array.isArray(ws.forms) && ws.forms.length > 0) {
        setForms((prev) => {
          const byId = new Map(prev.map((f) => [f.id, f]));
          for (const f of ws.forms!) {
            if (f.id && !byId.has(f.id)) {
              byId.set(f.id, f);
            }
          }
          return Array.from(byId.values());
        });
        setSelectedFormId((prev) => prev || ws.forms![0]?.id || '');
      }
      // Strict privacy boundary: Form Creator NEVER loads participant records
      if (roleDef.canTakeAttendance && Array.isArray(ws.records) && ws.records.length > 0) {
        setRecords((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          let changed = false;
          for (const incomingRec of ws.records!) {
            if (!incomingRec.id) continue;
            const existing = byId.get(incomingRec.id);
            if (!existing) {
              byId.set(incomingRec.id, incomingRec);
              changed = true;
            } else {
              // Preserve Admin's full local fields on same browser while syncing Present check-in status
              const incomingAtt = getRecordAttendance(incomingRec);
              const existingAtt = getRecordAttendance(existing);
              if (incomingAtt.status === 'Present' && existingAtt.status !== 'Present') {
                byId.set(
                  incomingRec.id,
                  applyRecordAttendance(
                    existing,
                    'Present',
                    incomingAtt.method || 'manual',
                    incomingAtt.checkedInAt || new Date().toISOString()
                  )
                );
                changed = true;
              }
            }
          }
          return changed ? Array.from(byId.values()) : prev;
        });
      }
      if (ws.branding && typeof ws.branding === 'object') {
        setSettings((prev) => ({
          ...prev,
          universityName: ws.branding?.universityName || prev.universityName,
          universityShortName: ws.branding?.universityShortName || prev.universityShortName,
          departmentName: ws.branding?.departmentName || prev.departmentName,
          refPrefix: ws.branding?.refPrefix || prev.refPrefix,
          accentColor: ws.branding?.accentColor || prev.accentColor,
          logoDataUrl: ws.branding?.logoDataUrl || prev.logoDataUrl,
          universityLogoDataUrl: ws.branding?.universityLogoDataUrl || prev.universityLogoDataUrl,
        }));
      }
    },
    []
  );

  const hydrateStaffSessionWorkspace = useCallback(
    async (newSession: StaffSession) => {
      // 1. Live Cloud Snapshot (works across all devices, browsers, phones, and shared URLs)
      if (isFirestoreConfigured && newSession.portalKey) {
        try {
          const cloudWs = await fetchStaffPortalSnapshotFromFirestore(
            newSession.portalKey,
            newSession.role
          );
          if (cloudWs) {
            applyHydratedStaffWorkspace(newSession.role, cloudWs);
          }
        } catch {
          // Continue to server/local data
        }
      }

      // 2. Express Server Workspace Snapshot (same-instance fallback)
      if (
        newSession.token &&
        !newSession.token.startsWith('local-') &&
        !newSession.token.startsWith('cloud-')
      ) {
        try {
          const wsRes = await fetch('/api/staff/workspace', {
            headers: {
              Authorization: `Bearer ${newSession.token}`,
            },
          });
          if (!wsRes.ok) return;
          const ws = (await wsRes.json()) as {
            ok?: boolean;
            forms?: DeptForm[];
            records?: FormRecord[];
            branding?: Partial<DeptSettings>;
          };
          if (ws.ok) {
            applyHydratedStaffWorkspace(newSession.role, ws);
          }
        } catch {
          // Local/cloud workspace data remains available
        }
      }
    },
    [applyHydratedStaffWorkspace]
  );

  const handleStaffLogin = useCallback(
    async (usernameInput: string, passcodeInput: string): Promise<{ ok: boolean; error?: string }> => {
      setStaffForcedLogoutNotice(null);
      const currentAccounts = Array.isArray(settingsRef.current.staffAccounts)
        ? settingsRef.current.staffAccounts
        : [];
      const sessionId = generateStaffSessionId();
      const deviceTelemetry = await collectCurrentDeviceTelemetry();

      const registerActiveDevice = (
        sessionObj: StaffSession,
        overrideDevice?: StaffActiveDevice
      ) => {
        const activeDevice: StaffActiveDevice = overrideDevice || {
          ...deviceTelemetry,
          sessionId: sessionObj.sessionId || sessionId,
          staffId: sessionObj.staffId,
          staffName: sessionObj.name,
          staffUsername: sessionObj.username,
          staffRole: sessionObj.role,
          portalName: sessionObj.portalName,
          signedInAt: sessionObj.openedAt,
          lastSeenAt: sessionObj.openedAt,
          status: 'online',
          source: 'local',
        };
        activeStaffDeviceRef.current = activeDevice;
        saveLocalActiveDevice(activeDevice);
        setLocalActiveDevices(readLocalActiveDevices());
        if (sessionObj.accessId && isFirestoreConfigured) {
          void writeStaffDeviceHeartbeatToFirestore(sessionObj.accessId, activeDevice, 'online');
        }
      };

      // Online-only live Firebase check required for Staff Portal authentication
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          ok: false,
          error:
            'No internet connection detected. Staff sign-in requires an active internet connection to verify your role credentials with Firebase.',
        };
      }

      if (!isFirestoreConfigured) {
        return {
          ok: false,
          error: 'Firebase authentication is not configured for this workspace.',
        };
      }

      // 1. Live Firebase Staff Auth (verified live against Firestore server — never cached locally)
      const cloudResult = await authenticateStaffViaFirestore(usernameInput, passcodeInput);
      if (!cloudResult.ok) {
        return {
          ok: false,
          error: cloudResult.error || 'Invalid staff username or passcode.',
        };
      }

      const acct = cloudResult.account;
      const roleDef = STAFF_ROLE_DEFINITIONS[acct.role];
      const openedAt = new Date().toISOString();

      // Best-effort mirror to Express server so same-instance Admin also gets live Bearer session & IP
      let serverToken = '';
      let serverDevice: StaffActiveDevice | undefined;
      try {
        const mirrorRes = await fetch('/api/staff/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: usernameInput,
            passcode: passcodeInput,
            sessionId,
            deviceInfo: deviceTelemetry,
          }),
        });
        if (mirrorRes.ok) {
          const mirrorPayload = (await mirrorRes.json().catch(() => ({}))) as {
            ok?: boolean;
            session?: StaffSession;
            device?: StaffActiveDevice;
          };
          if (mirrorPayload.ok && mirrorPayload.session?.token) {
            serverToken = mirrorPayload.session.token;
          }
          if (mirrorPayload.device) {
            serverDevice = mirrorPayload.device;
          }
        }
      } catch {
        // Cloud-only session works independently
      }

      const cloudSession: StaffSession = {
        token: serverToken || `cloud-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        sessionId,
        staffId: acct.id,
        name: acct.name,
        username: acct.username,
        role: acct.role,
        assignedFormIds: [...acct.assignedFormIds],
        openedAt,
        portalName: roleDef.portalName,
        accessId: cloudResult.accessId,
        portalKey: cloudResult.portalKey || settingsRef.current.staffPortalKey,
      };
      staffSessionRef.current = cloudSession;
      setStaffSession(cloudSession);
      setLoginOverlaySection(null);
      setActiveTab(roleDef.defaultTab);
      if (roleDef.defaultTab === 'forms') {
        setFormsLaunchTab('editor');
      }
      setSettings((prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts || []).map((a) =>
          a.id === acct.id ? { ...a, lastLoginAt: openedAt } : a
        ),
      }));
      registerActiveDevice(cloudSession, serverDevice);
      const resolvedIp = serverDevice?.ipAddress || deviceTelemetry.ipAddress;
      const openEntry = createStaffAuditLogEntry({
        actorId: acct.id,
        actorName: acct.name,
        actorUsername: acct.username,
        actorRole: acct.role,
        portal: roleDef.portalName,
        action: 'portal_open',
        summary: `Opened ${roleDef.portalName} on ${deviceTelemetry.deviceLabel} (${deviceTelemetry.osName} · ${deviceTelemetry.browserName})`,
        meta: {
          device: deviceTelemetry.deviceLabel,
          os: deviceTelemetry.osName,
          browser: deviceTelemetry.browserVersion
            ? `${deviceTelemetry.browserName} ${deviceTelemetry.browserVersion}`
            : deviceTelemetry.browserName,
          ip: resolvedIp,
          ...(deviceTelemetry.batteryLevel !== null && deviceTelemetry.batteryLevel !== undefined
            ? {
                battery: `${deviceTelemetry.batteryLevel}%${deviceTelemetry.batteryCharging ? ' (Charging)' : ''}`,
              }
            : {}),
          ...(deviceTelemetry.networkType ? { network: deviceTelemetry.networkType } : {}),
          ...(deviceTelemetry.screenResolution ? { screen: deviceTelemetry.screenResolution } : {}),
          ...(deviceTelemetry.timezone ? { timezone: deviceTelemetry.timezone } : {}),
          sessionId,
        },
        timestamp: openedAt,
      });
      appendStaffAuditLog(openEntry, { skipServer: true });
      void hydrateStaffSessionWorkspace(cloudSession);
      showToast(`Signed in to ${roleDef.portalName} as ${acct.name}.`, 'success');
      return { ok: true };
    },
    [appendStaffAuditLog, hydrateStaffSessionWorkspace, showToast]
  );

  const handleForcedStaffLogout = useCallback(
    (reason?: 'revoked' | 'paused' | 'deleted') => {
      const current = staffSessionRef.current;
      if (!current) return;
      if (current.sessionId) {
        removeLocalActiveDevice(current.sessionId);
        setLocalActiveDevices(readLocalActiveDevices());
      }
      activeStaffDeviceRef.current = null;
      staffSessionRef.current = null;
      setStaffSession(null);

      const message =
        reason === 'paused'
          ? 'Your staff account was paused by the Department Admin. Contact the admin to restore access.'
          : reason === 'deleted'
            ? 'Your staff access was removed by the Department Admin.'
            : 'This device was signed out by the Department Admin.';

      setStaffForcedLogoutNotice(message);
      setLoginOverlaySection('staff');
      showToast(message, 'warning');
    },
    [showToast]
  );

  const handleStaffSignOut = useCallback(
    async (options?: { returnToAdmin?: boolean }) => {
      const current = staffSessionRef.current;
      if (!current) return;
      const closedAt = new Date().toISOString();
      const duration = formatSessionDuration(current.openedAt, closedAt);

      if (current.sessionId) {
        removeLocalActiveDevice(current.sessionId);
        setLocalActiveDevices(readLocalActiveDevices());
      }
      if (current.accessId && isFirestoreConfigured && activeStaffDeviceRef.current) {
        void writeStaffDeviceHeartbeatToFirestore(
          current.accessId,
          { ...activeStaffDeviceRef.current, lastSeenAt: closedAt, status: 'offline' },
          'offline'
        );
      }
      activeStaffDeviceRef.current = null;

      let serverEntry: StaffAuditLogEntry | null = null;
      if (
        current.token &&
        !current.token.startsWith('local-') &&
        !current.token.startsWith('cloud-')
      ) {
        try {
          const res = await fetch('/api/staff/logout', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${current.token}`,
            },
            body: JSON.stringify({ token: current.token }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            auditEntry?: StaffAuditLogEntry | null;
          };
          if (data?.auditEntry) {
            serverEntry = data.auditEntry;
          }
        } catch {
          // Local & cloud close log below
        }
      }

      const closeEntry =
        serverEntry ||
        createStaffAuditLogEntry({
          actorId: current.staffId,
          actorName: current.name,
          actorUsername: current.username,
          actorRole: current.role,
          portal: current.portalName,
          action: 'portal_close',
          summary: `Closed ${current.portalName} · Active for ${duration}`,
          meta: { duration },
          timestamp: closedAt,
        });

      appendStaffAuditLog(closeEntry, { skipServer: true });
      setStaffSession(null);
      if (options?.returnToAdmin && (firebaseUser || isLocalAutostart)) {
        setLoginOverlaySection(null);
        setActiveTab('settings');
      } else {
        setLoginOverlaySection('staff');
      }
      showToast(`Closed ${current.portalName}. Session logged.`, 'info');
    },
    [appendStaffAuditLog, firebaseUser, isLocalAutostart, showToast]
  );

  // Live Staff Device Heartbeat + Automatic Remote Logout Enforcement (Server + Cloud + Local)
  useEffect(() => {
    if (!staffSession) return;
    let cancelled = false;
    let lastCloudHeartbeatAt = Date.now();
    let lastBatteryKey = `${activeStaffDeviceRef.current?.batteryLevel ?? 'na'}:${
      activeStaffDeviceRef.current?.batteryCharging ?? 'na'
    }`;

    const runCheckAndHeartbeat = async (forceCloudBeat = false) => {
      const current = staffSessionRef.current;
      if (!current || cancelled) return;

      // 1. Instant local same-browser revocation check
      if (
        isSessionLocallyRevoked(
          current.sessionId,
          current.staffId,
          current.username,
          current.openedAt
        )
      ) {
        handleForcedStaffLogout('revoked');
        return;
      }

      const freshTelemetry = await collectCurrentDeviceTelemetry(
        activeStaffDeviceRef.current?.ipAddress
      );
      if (cancelled || !staffSessionRef.current) return;

      const nowIso = new Date().toISOString();
      const updatedDevice: StaffActiveDevice = {
        ...(activeStaffDeviceRef.current || {
          ...freshTelemetry,
          sessionId: current.sessionId || `sess_${Date.now()}`,
          staffId: current.staffId,
          staffName: current.name,
          staffUsername: current.username,
          staffRole: current.role,
          portalName: current.portalName,
          signedInAt: current.openedAt,
        }),
        ...freshTelemetry,
        ipAddress:
          freshTelemetry.ipAddress !== 'Unknown'
            ? freshTelemetry.ipAddress
            : activeStaffDeviceRef.current?.ipAddress || 'Unknown',
        lastSeenAt: nowIso,
        status: 'online',
      };
      activeStaffDeviceRef.current = updatedDevice;
      saveLocalActiveDevice(updatedDevice);

      // 2. Express Server Heartbeat & Instant Remote Revocation Check
      if (
        current.token &&
        !current.token.startsWith('local-') &&
        !current.token.startsWith('cloud-')
      ) {
        try {
          const res = await fetch('/api/staff/heartbeat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${current.token}`,
            },
            body: JSON.stringify({ deviceInfo: freshTelemetry }),
          });
          if (res.status === 401 || res.status === 403) {
            handleForcedStaffLogout('revoked');
            return;
          }
          if (res.ok) {
            const payload = (await res.json().catch(() => ({}))) as {
              revoked?: boolean;
              device?: StaffActiveDevice;
            };
            if (payload.revoked) {
              handleForcedStaffLogout('revoked');
              return;
            }
            if (payload.device) {
              activeStaffDeviceRef.current = payload.device;
              saveLocalActiveDevice(payload.device);
            }
          }
        } catch {
          // Network glitch — fall through to Cloud check
        }
      }

      // 3. Cross-Device Cloud Revocation & Account Status Check
      if (current.accessId && isFirestoreConfigured) {
        const status = await checkStaffSessionStatusViaFirestore(
          current.accessId,
          current.sessionId,
          current.openedAt
        );
        if (cancelled || !staffSessionRef.current) return;
        if (!status.active) {
          handleForcedStaffLogout(
            status.reason === 'paused' || status.reason === 'deleted' ? status.reason : 'revoked'
          );
          return;
        }

        const nextBatteryKey = `${freshTelemetry.batteryLevel ?? 'na'}:${
          freshTelemetry.batteryCharging ?? 'na'
        }`;
        const batteryChanged = nextBatteryKey !== lastBatteryKey;
        const elapsed = Date.now() - lastCloudHeartbeatAt;
        const isPageVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';
        if (
          isPageVisible &&
          !isFirestoreQuotaPaused() &&
          (forceCloudBeat || (batteryChanged && elapsed >= 60_000) || elapsed >= 300_000)
        ) {
          lastBatteryKey = nextBatteryKey;
          lastCloudHeartbeatAt = Date.now();
          void writeStaffDeviceHeartbeatToFirestore(
            current.accessId,
            activeStaffDeviceRef.current || updatedDevice,
            'online'
          );
        }
      }
    };

    const handleStorageRevocation = () => {
      const current = staffSessionRef.current;
      if (!current) return;
      if (
        isSessionLocallyRevoked(
          current.sessionId,
          current.staffId,
          current.username,
          current.openedAt
        )
      ) {
        handleForcedStaffLogout('revoked');
      }
    };

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void runCheckAndHeartbeat(false);
      }
    };

    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isFirestoreQuotaPaused()) return;
      void runCheckAndHeartbeat(false);
    }, 45_000);
    window.addEventListener('storage', handleStorageRevocation);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('storage', handleStorageRevocation);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [staffSession, handleForcedStaffLogout]);

  // Automatically record portal_close if staff closes browser tab or navigates away
  useEffect(() => {
    if (!staffSession) return;
    const handlePageHide = () => {
      const current = staffSessionRef.current;
      if (!current) return;
      if (current.sessionId) {
        removeLocalActiveDevice(current.sessionId);
      }
      if (
        current.token &&
        !current.token.startsWith('local-') &&
        !current.token.startsWith('cloud-') &&
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
      ) {
        const blob = new Blob(
          [JSON.stringify({ token: current.token, reason: 'tab_close' })],
          { type: 'application/json' }
        );
        navigator.sendBeacon('/api/staff/logout', blob);
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [staffSession]);

  // === University Super Administration Registry, Multi-Department Portals & Department Auth ===
  const persistUniversityRegistry = useCallback(
    async (
      nextRegistry: UniversityRegistryState,
      options?: { changedDeptIds?: string[]; deletedEmails?: string[]; syncAllDepts?: boolean }
    ) => {
      setUniversityRegistry(nextRegistry);
      universityRegistryRef.current = nextRegistry;
      saveLocalUniversityRegistry(nextRegistry);

      // Mirror to Express server so Department Portal logins & live session revocation work immediately
      try {
        await fetch('/api/university/sync-registry', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'DeptOS-Admin',
          },
          body: JSON.stringify(nextRegistry),
        });
      } catch {
        // Non-blocking: local & cloud sync continue independently
      }

      if (isFirestoreConfigured && firebaseUser) {
        try {
          await saveUniversityRegistryToFirestore(nextRegistry, firebaseUser.uid);
          const targetDepts = options?.syncAllDepts
            ? nextRegistry.departments
            : options?.changedDeptIds?.length
              ? nextRegistry.departments.filter((d) => options.changedDeptIds!.includes(d.id))
              : nextRegistry.departments;
          for (const dept of targetDepts) {
            if (dept.email && dept.passwordHash) {
              await syncDepartmentAccessDocToFirestore(
                dept,
                nextRegistry.universityBranding,
                firebaseUser.uid
              );
            }
          }
          for (const oldEmail of options?.deletedEmails || []) {
            if (oldEmail) {
              await deleteDepartmentAccessDocFromFirestore(oldEmail);
            }
          }
        } catch {
          // Non-blocking cloud sync fallback
        }
      }
    },
    [firebaseUser]
  );

  // Subscribe to University Master Registry in Firestore when University Admin is on active views
  useEffect(() => {
    if (
      !isFirestoreConfigured ||
      !firebaseAuthReady ||
      !firebaseUser ||
      departmentSession ||
      staffSession ||
      publicParams ||
      verifyParams ||
      quotaGuardState.paused ||
      !isTabVisible ||
      !isLiveAdminSyncTab(activeTab)
    ) {
      return;
    }
    const unsub = subscribeToUniversityRegistry((remoteRegistry) => {
      const merged = mergeUniversityRegistriesByTimestamp(
        universityRegistryRef.current,
        remoteRegistry
      );
      setUniversityRegistry(merged);
      universityRegistryRef.current = merged;
      saveLocalUniversityRegistry(merged);
      void fetch('/api/university/sync-registry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'DeptOS-Admin',
        },
        body: JSON.stringify(merged),
      }).catch(() => {});

      // Propagate remote university & active portal logo/name updates immediately into the open portal settings
      const currentWsId = activeWorkspaceIdRef.current;
      const matchingDept =
        currentWsId === UNIVERSITY_LEVEL_WORKSPACE_ID
          ? createUniversityLevelPortalDescriptor(merged.universityBranding)
          : merged.departments.find((d) => d.workspaceId === currentWsId);
      setSettings((prev) => {
        const { nextSettings, changed } = mergeRemoteBrandingIntoSettings(
          prev,
          merged.universityBranding,
          matchingDept
        );
        return changed ? nextSettings : prev;
      });
    });
    return () => unsub();
  }, [
    firebaseAuthReady,
    firebaseUser,
    departmentSession,
    staffSession,
    publicParams,
    verifyParams,
    activeTab,
    isTabVisible,
    quotaGuardState.paused,
  ]);

  // Bidirectional sync with Express server on startup & when opening University Admin so newer online department logos from other devices or department portals are pulled immediately (never clobbered)
  useEffect(() => {
    if (booting || departmentSession || staffSession || (!firebaseUser && !isLocalAutostart)) return;
    let cancelled = false;
    void (async () => {
      const localBefore = universityRegistryRef.current;
      let merged = localBefore;
      let pulledServerDeptCount = 0;
      try {
        const pullRes = await fetch('/api/university/registry', {
          headers: { 'X-Requested-With': 'DeptOS-Admin' },
        });
        if (pullRes.ok && !cancelled) {
          const pullBody = (await pullRes.json().catch(() => ({}))) as {
            ok?: boolean;
            registry?: Partial<UniversityRegistryState>;
          };
          if (pullBody.ok && pullBody.registry) {
            pulledServerDeptCount = Array.isArray(pullBody.registry.departments)
              ? pullBody.registry.departments.length
              : 0;
            merged = mergeUniversityRegistriesByTimestamp(
              universityRegistryRef.current,
              pullBody.registry
            );
            setUniversityRegistry(merged);
            universityRegistryRef.current = merged;
            saveLocalUniversityRegistry(merged);

            const currentWsId = activeWorkspaceIdRef.current;
            const matchingDept =
              currentWsId === UNIVERSITY_LEVEL_WORKSPACE_ID
                ? createUniversityLevelPortalDescriptor(merged.universityBranding)
                : merged.departments.find((d) => d.workspaceId === currentWsId);
            setSettings((prev) => {
              const { nextSettings, changed } = mergeRemoteBrandingIntoSettings(
                prev,
                merged.universityBranding,
                matchingDept
              );
              return changed ? nextSettings : prev;
            });
          }
        }
      } catch {
        // Non-blocking fallback
      }
      if (cancelled) return;
      // Only push back to server if local/cloud state actually contributes credentials or departments
      // (prevents a brand-new empty browser from echoing a hash-stripped pull straight back)
      const localHadCredentialsOrData =
        localBefore.departments.length > 0 ||
        (pulledServerDeptCount === 0 && merged.departments.length > 0);
      if (localHadCredentialsOrData) {
        void fetch('/api/university/sync-registry', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'DeptOS-Admin',
          },
          body: JSON.stringify(merged),
        }).catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [booting, firebaseUser, isLocalAutostart, departmentSession, staffSession, activeTab === 'university']);

  // Compute live cross-department analytics stats from Cloud Firestore cache + OrgDB + active React state
  useEffect(() => {
    if (booting || departmentSession || staffSession) return;
    let cancelled = false;
    const refreshStats = async () => {
      const statsMap: Record<string, DepartmentWorkspaceStats> = {};
      const activeWsId = session?.workspaceId;
      const workspaceIdsToInspect = [
        UNIVERSITY_LEVEL_WORKSPACE_ID,
        ...universityRegistry.departments.map((d) => d.workspaceId),
      ];
      const deletedSet = permanentDeletedFormIdsRef.current;
      const cloudFormsAll = allRemoteFormsRef.current.filter(
        (f) => f?.id && !deletedSet.has(f.id) && !isLegacySampleId(f.id)
      );
      const cloudRecordsAll = allRawRemoteRecordsRef.current.filter(
        (r) => r?.id && !deletedSet.has(r.formId) && !isLegacySampleId(r.id)
      );

      for (const wsId of workspaceIdsToInspect) {
        const cloudScopedForms = filterItemsByWorkspaceId(
          cloudFormsAll,
          wsId,
          PRIMARY_WORKSPACE_ID
        );
        const cloudFormIds = new Set(cloudScopedForms.map((f) => f.id));
        const cloudScopedRecords = filterRecordsByWorkspaceForms(cloudRecordsAll, cloudFormIds);

        if (activeWsId && wsId === activeWsId) {
          const mergedFormMap = new Map<string, DeptForm>();
          for (const f of cloudScopedForms) mergedFormMap.set(f.id, f);
          for (const f of forms) mergedFormMap.set(f.id, f);
          const mergedForms = Array.from(mergedFormMap.values());
          const mergedRecMap = new Map<string, FormRecord>();
          for (const r of cloudScopedRecords) mergedRecMap.set(r.id, r);
          for (const r of records) mergedRecMap.set(r.id, r);
          const mergedRecords = Array.from(mergedRecMap.values());
          statsMap[wsId] = {
            workspaceId: wsId,
            formsCount: mergedForms.length,
            activeFormsCount: mergedForms.filter((f) => f.status === 'Active').length,
            recordsCount: mergedRecords.length,
            verifiedRecordsCount: mergedRecords.filter((r) => r.status === 'Verified').length,
            staffCount: (settings.staffAccounts || []).length,
          };
        } else {
          try {
            const wsData = await OrgDB.getWorkspaceData(wsId);
            const mergedFormMap = new Map<string, DeptForm>();
            for (const f of wsData?.forms || []) {
              if (f?.id && !deletedSet.has(f.id)) mergedFormMap.set(f.id, f);
            }
            for (const f of cloudScopedForms) mergedFormMap.set(f.id, f);
            const mergedForms = Array.from(mergedFormMap.values());
            const mergedFormIds = new Set(mergedForms.map((f) => f.id));
            const mergedRecMap = new Map<string, FormRecord>();
            for (const r of wsData?.records || []) {
              if (r?.id && mergedFormIds.has(r.formId) && !deletedSet.has(r.formId)) {
                mergedRecMap.set(r.id, r);
              }
            }
            for (const r of cloudScopedRecords) {
              if (mergedFormIds.has(r.formId)) mergedRecMap.set(r.id, r);
            }
            const mergedRecords = Array.from(mergedRecMap.values());
            statsMap[wsId] = {
              workspaceId: wsId,
              formsCount: mergedForms.length,
              activeFormsCount: mergedForms.filter((f) => f.status === 'Active').length,
              recordsCount: mergedRecords.length,
              verifiedRecordsCount: mergedRecords.filter((r) => r.status === 'Verified').length,
              staffCount: (wsData?.settings?.staffAccounts || []).length,
            };
          } catch {
            statsMap[wsId] = {
              workspaceId: wsId,
              formsCount: cloudScopedForms.length,
              activeFormsCount: cloudScopedForms.filter((f) => f.status === 'Active').length,
              recordsCount: cloudScopedRecords.length,
              verifiedRecordsCount: cloudScopedRecords.filter((r) => r.status === 'Verified')
                .length,
              staffCount: 0,
            };
          }
        }
      }
      if (!cancelled) {
        setWorkspaceStatsMap(statsMap);
      }
    };
    void refreshStats();
    return () => {
      cancelled = true;
    };
  }, [
    booting,
    departmentSession,
    staffSession,
    universityRegistry.departments,
    session?.workspaceId,
    forms,
    records,
    settings.staffAccounts,
    activeTab,
    cloudCatalogVersion,
  ]);

  const propagatedCloudDeleteIdsRef = useRef<Set<string>>(new Set());

  // Permanently scrub deleted form IDs from ALL local IndexedDB workspaces and cross-workspace state
  const purgeDeletedFormsFromAllLocalWorkspaces = useCallback(async (deletedIds: Set<string>) => {
    if (!deletedIds || deletedIds.size === 0) return;
    setCrossWorkspaceSnapshots((prev) => {
      let changed = false;
      const next: Record<string, WorkspacePersistedData> = {};
      for (const [wsId, ws] of Object.entries(prev)) {
        if (!ws) continue;
        const nextForms = (ws.forms || []).filter((f) => f?.id && !deletedIds.has(f.id));
        const nextRecords = (ws.records || []).filter((r) => r?.formId && !deletedIds.has(r.formId));
        if (nextForms.length !== (ws.forms || []).length || nextRecords.length !== (ws.records || []).length) {
          changed = true;
          next[wsId] = { ...ws, forms: nextForms, records: nextRecords };
        } else {
          next[wsId] = ws;
        }
      }
      return changed ? next : prev;
    });

    try {
      const allWorkspaces = await OrgDB.listAllWorkspaceData();
      for (const ws of allWorkspaces) {
        if (!ws || !ws.workspaceId) continue;
        const nextForms = (ws.forms || []).filter((f) => f?.id && !deletedIds.has(f.id));
        const nextRecords = (ws.records || []).filter((r) => r?.formId && !deletedIds.has(r.formId));
        if (nextForms.length !== (ws.forms || []).length || nextRecords.length !== (ws.records || []).length) {
          await OrgDB.saveWorkspaceData({
            ...ws,
            forms: nextForms,
            records: nextRecords,
            updatedAt: new Date().toISOString(),
          }).catch(() => {});
        }
      }
    } catch {
      // Ignore transient IndexedDB read/write errors
    }
  }, []);

  // Cross-workspace loader for University Executive Digest & Dedicated Student Self-Service Portal
  const refreshCrossWorkspaceSnapshots = useCallback(async () => {
    setLoadingCrossWorkspaces(true);
    try {
      const deletedSet = new Set<string>([
        ...permanentDeletedFormIdsRef.current,
        ...loadPermanentDeletedFormIds(),
      ]);
      const allWorkspaces = await OrgDB.listAllWorkspaceData();
      const map: Record<string, WorkspacePersistedData> = {};
      for (const ws of allWorkspaces) {
        if (ws && ws.workspaceId) {
          const cleanForms = (ws.forms || []).filter((f) => f?.id && !deletedSet.has(f.id));
          const cleanRecords = (ws.records || []).filter((r) => r?.formId && !deletedSet.has(r.formId));
          map[ws.workspaceId] = {
            ...ws,
            forms: cleanForms,
            records: cleanRecords,
          };
        }
      }
      setCrossWorkspaceSnapshots(map);
    } catch {
      // Ignore transient IndexedDB listing errors
    } finally {
      setLoadingCrossWorkspaces(false);
    }
  }, []);

  // Global cross-device deleted-form tombstone sync (runs on boot and whenever an admin signs in):
  // Ensures fresh devices, other accounts, and Department Portal deletions stay permanently deleted
  // across Cloud Firestore, the Express server, local IndexedDB workspaces, and Student Portal.
  useEffect(() => {
    if (booting) return;
    let cancelled = false;
    const syncDeletedTombstones = async () => {
      const serverDeletedSet = new Set<string>();
      const cloudDeletedSet = new Set<string>();

      try {
        const res = await fetch('/api/public-forms/deleted-ids', { cache: 'no-store' });
        if (res.ok) {
          const payload = (await res.json()) as { ok?: boolean; deletedFormIds?: string[] };
          if (payload?.ok && Array.isArray(payload.deletedFormIds)) {
            for (const id of payload.deletedFormIds) {
              if (typeof id === 'string' && id.trim()) serverDeletedSet.add(id.trim());
            }
          }
        }
      } catch {
        // Offline or static hosting — continue with cloud + local tombstones
      }

      if (firebaseUser && isFirestoreConfigured && !isFirestoreQuotaPaused()) {
        try {
          const fsIds = await fetchDeletedFormIdsFromFirestore();
          for (const id of fsIds) {
            if (typeof id === 'string' && id.trim()) cloudDeletedSet.add(id.trim());
          }
        } catch {
          // Ignore transient Firestore read errors
        }
      }

      if (cancelled) return;

      const localBefore = loadPermanentDeletedFormIds();
      const mergedIds = Array.from(
        new Set<string>([...localBefore, ...serverDeletedSet, ...cloudDeletedSet])
      );

      if (mergedIds.length > 0) {
        permanentDeletedFormIdsRef.current = recordPermanentDeletedFormIds(mergedIds);
        const deletedSet = permanentDeletedFormIdsRef.current;

        const filteredForms = formsRef.current.filter((f) => f?.id && !deletedSet.has(f.id));
        const filteredRecords = recordsRef.current.filter(
          (r) => r?.formId && !deletedSet.has(r.formId)
        );
        if (
          filteredForms.length !== formsRef.current.length ||
          filteredRecords.length !== recordsRef.current.length
        ) {
          formsRef.current = filteredForms;
          recordsRef.current = filteredRecords;
          setForms(filteredForms);
          setRecords(filteredRecords);
          setSelectedFormIdState((prev) => (prev && deletedSet.has(prev) ? filteredForms[0]?.id || '' : prev));
        }

        clearStudentPortalCache();
        void purgeDeletedFormsFromAllLocalWorkspaces(deletedSet);

        // Propagate any Firestore/local tombstones back to the server store so Student Portal API stays in sync
        const missingOnServer = mergedIds.filter((id) => !serverDeletedSet.has(id));
        if (missingOnServer.length > 0 && (firebaseUser || departmentSessionRef.current || staffSessionRef.current)) {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'X-Requested-With': 'DeptOS-Admin',
          };
          const deptTok = departmentSessionRef.current?.token;
          if (deptTok && !deptTok.startsWith('local-') && !deptTok.startsWith('cloud-')) {
            headers.Authorization = `Bearer ${deptTok}`;
          }
          void fetch('/api/public-forms/deleted-ids', {
            method: 'POST',
            headers,
            body: JSON.stringify({ deletedFormIds: missingOnServer.slice(0, 200) }),
          }).catch(() => {});
        }

        // Propagate any server/local tombstones (e.g. deleted from a Department Portal without Firebase Auth
        // or while offline) to Cloud Firestore once an authenticated Firebase admin is online.
        if (firebaseUser && isFirestoreConfigured && !isFirestoreQuotaPaused()) {
          const missingInCloud = mergedIds
            .filter(
              (id) => !cloudDeletedSet.has(id) && !propagatedCloudDeleteIdsRef.current.has(id)
            )
            .slice(0, 10);
          for (const pendingFormId of missingInCloud) {
            if (cancelled || isFirestoreQuotaPaused()) break;
            propagatedCloudDeleteIdsRef.current.add(pendingFormId);
            await cascadeDeleteFormFromFirestore({
              formId: pendingFormId,
              ownerId: firebaseUser.uid,
            }).catch(() => {});
          }
        }
      }
    };

    void syncDeletedTombstones();
    return () => {
      cancelled = true;
    };
  }, [booting, firebaseUser?.uid, purgeDeletedFormsFromAllLocalWorkspaces]);

  useEffect(() => {
    if (booting) return;
    if (studentPortalOpen || activeTab === 'university') {
      void refreshCrossWorkspaceSnapshots();
    }
  }, [booting, studentPortalOpen, activeTab, universityRegistry.departments.length, refreshCrossWorkspaceSnapshots]);

  const handleOpenStudentPortal = useCallback(() => {
    try {
      document.documentElement.classList.remove('login-viewport-lock');
      document.body.classList.remove('login-viewport-lock');
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {
      // Ignore non-browser scroll errors
    }
    setLoginOverlaySection(null);
    void refreshCrossWorkspaceSnapshots();
    setStudentPortalOpen(true);
  }, [refreshCrossWorkspaceSnapshots]);

  // Delta-only Student Portal Cloud Indexer:
  // Seeds existing records on workspace hydration with 0 cloud writes, then syncs ONLY newly added
  // or edited records (keeping full cross-department backfill behind the manual "Sync Cloud" button).
  useEffect(() => {
    if (booting || publicParams || verifyParams || queryParams) return;
    if (records.length === 0) return;
    const wsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;

    // On first hydration or workspace switch, record fingerprints without triggering bulk cloud writes
    if (studentIndexSeededWsRef.current !== wsId) {
      const seeded = computeChangedRecordsDelta(records, new Map(), { seedOnly: true });
      studentIndexFingerprintsRef.current = seeded.nextFingerprints;
      studentIndexSeededWsRef.current = wsId;
      return;
    }

    const { changedRecords, nextFingerprints } = computeChangedRecordsDelta(
      records,
      studentIndexFingerprintsRef.current,
      { maxDelta: 25 }
    );
    if (changedRecords.length === 0) {
      studentIndexFingerprintsRef.current = nextFingerprints;
      return;
    }

    const timer = window.setTimeout(() => {
      studentIndexFingerprintsRef.current = nextFingerprints;
      if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
        void syncStudentPortalIndexToFirestore({
          records: changedRecords,
          forms,
          settings: settingsRef.current,
          workspaceId: wsId,
          portalLabel: settingsRef.current.departmentName || settingsRef.current.universityName,
          ownerId: firebaseUser.uid,
        }).catch(() => {});
      } else if (departmentSession) {
        // Department coordinators without Firebase Auth mirror only changed entries to the server lookup store
        const wsSource = [
          {
            workspaceId: wsId,
            portalLabel:
              settingsRef.current.departmentName || settingsRef.current.universityName,
            settings: settingsRef.current,
            forms,
            records: changedRecords,
          },
        ];
        const mirroredEntries = [];
        for (const rec of changedRecords) {
          const form = forms.find((f) => f.id === rec.formId);
          const tokens = extractAllStudentLookupTokens(rec, form, settingsRef.current.refPrefix);
          const seed = tokens.emails[0] || tokens.idTokens.find((t) => !t.startsWith('phone:')) || '';
          if (!seed) continue;
          const hit = findStudentRegistrations({ query: seed, sources: wsSource }).find(
            (m) => m.recordId === rec.id && m.formId === rec.formId
          );
          if (hit) mirroredEntries.push(buildCloudEntryFromPortalItem(hit));
        }
        if (mirroredEntries.length > 0) {
          void mirrorStudentEntriesToServer(mirroredEntries);
        }
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [
    booting,
    firebaseUser,
    departmentSession,
    publicParams,
    verifyParams,
    queryParams,
    quotaGuardState.paused,
    session?.workspaceId,
    forms,
    records,
  ]);

  const handleCloseStudentPortal = useCallback(() => {
    setStudentPortalOpen(false);
    try {
      const url = new URL(window.location.href);
      if (
        url.searchParams.has('portal') ||
        url.searchParams.has('student-portal') ||
        url.searchParams.has('student') ||
        url.searchParams.has('q') ||
        url.searchParams.has('reg')
      ) {
        url.searchParams.delete('portal');
        url.searchParams.delete('student-portal');
        url.searchParams.delete('student');
        url.searchParams.delete('q');
        url.searchParams.delete('reg');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore history errors in sandboxed iframes
    }
  }, []);

  const executiveDigestWorkspaces = useMemo<ExecutiveDigestWorkspaceInput[]>(() => {
    const activeWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    const result: ExecutiveDigestWorkspaceInput[] = [];
    const seenWs = new Set<string>();

    const addWorkspaceEntry = (entry: {
      portalId: string;
      workspaceId: string;
      departmentName: string;
      shortCode: string;
      isCentralPortal: boolean;
    }) => {
      if (seenWs.has(entry.workspaceId)) return;
      seenWs.add(entry.workspaceId);
      const isLive = entry.workspaceId === activeWsId;
      const snap = crossWorkspaceSnapshots[entry.workspaceId];
      result.push({
        portalId: entry.portalId,
        workspaceId: entry.workspaceId,
        departmentName: entry.departmentName,
        shortCode: entry.shortCode,
        isCentralPortal: entry.isCentralPortal,
        forms: isLive ? forms : snap?.forms || [],
        records: isLive ? records : snap?.records || [],
        settings: isLive ? settings : snap?.settings,
      });
    };

    // University Portal strictly bound ONLY to UNIVERSITY_LEVEL_WORKSPACE_ID (never mixes department data)
    addWorkspaceEntry({
      portalId: UNIVERSITY_LEVEL_PORTAL_ID,
      workspaceId: UNIVERSITY_LEVEL_WORKSPACE_ID,
      departmentName: resolveUniversityPortalName(universityRegistry.universityBranding),
      shortCode: universityRegistry.universityBranding.universityShortName || 'UNIV',
      isCentralPortal: true,
    });

    // All registered department portals
    for (const dept of universityRegistry.departments) {
      addWorkspaceEntry({
        portalId: dept.id,
        workspaceId: dept.workspaceId,
        departmentName: dept.departmentName,
        shortCode: dept.shortCode || 'DEPT',
        isCentralPortal: false,
      });
    }

    // Include active workspace if it uses another standalone/legacy ID with records
    if (!seenWs.has(activeWsId) && (forms.length > 0 || records.length > 0)) {
      addWorkspaceEntry({
        portalId: activeWsId,
        workspaceId: activeWsId,
        departmentName: settings.departmentName || settings.universityName || 'Active Portal',
        shortCode: settings.refPrefix || 'PORTAL',
        isCentralPortal: !settings.departmentName,
      });
    }

    return result;
  }, [
    session?.workspaceId,
    crossWorkspaceSnapshots,
    universityRegistry.universityBranding,
    universityRegistry.departments,
    forms,
    records,
    settings,
  ]);

  const studentPortalSources = useMemo<StudentPortalWorkspaceSource[]>(() => {
    const activeWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    const byWsId = new Map<string, StudentPortalWorkspaceSource>();

    const deptNameByWsId = new Map<string, string>();
    deptNameByWsId.set(
      UNIVERSITY_LEVEL_WORKSPACE_ID,
      resolveUniversityPortalName(universityRegistry.universityBranding)
    );
    for (const dept of universityRegistry.departments) {
      deptNameByWsId.set(dept.workspaceId, dept.departmentName);
    }

    // 1. Add all persisted OrgDB workspaces
    for (const ws of Object.values(crossWorkspaceSnapshots)) {
      if (!ws?.workspaceId) continue;
      const wsSettings = { ...DEFAULT_SETTINGS, ...(ws.settings || {}) };
      const label =
        deptNameByWsId.get(ws.workspaceId) ||
        wsSettings.departmentName ||
        wsSettings.universityName ||
        'University Portal';
      byWsId.set(ws.workspaceId, {
        workspaceId: ws.workspaceId,
        portalLabel: label,
        settings: wsSettings,
        forms: ws.forms || [],
        records: ws.records || [],
      });
    }

    // 2. Overlay live active workspace state so freshly submitted/updated records are instant
    if (forms.length > 0 || records.length > 0 || byWsId.has(activeWsId)) {
      const liveLabel =
        deptNameByWsId.get(activeWsId) ||
        settings.departmentName ||
        settings.universityName ||
        'University Portal';
      byWsId.set(activeWsId, {
        workspaceId: activeWsId,
        portalLabel: liveLabel,
        settings,
        forms,
        records,
      });
    }

    return Array.from(byWsId.values());
  }, [
    session?.workspaceId,
    crossWorkspaceSnapshots,
    universityRegistry.universityBranding.universityName,
    universityRegistry.departments,
    forms,
    records,
    settings,
  ]);
  studentPortalSourcesRef.current = studentPortalSources;

  const loadAndEnterDepartmentWorkspace = useCallback(
    async (
      dept: DepartmentPortalAccount,
      branding: UniversityBrandingConfig,
      options?: { preferredTab?: TabId; asDepartmentSession?: DepartmentPortalSession | null }
    ) => {
      // Flush current active workspace first so zero edits are lost when switching departments
      if (session && hydratedWorkspaceIdRef.current === session.workspaceId) {
        const flushPayload: WorkspacePersistedData = {
          workspaceId: session.workspaceId,
          forms: formsRef.current,
          records: recordsRef.current,
          contacts: contactsRef.current,
          notes: notesRef.current,
          settings: settingsRef.current,
          updatedAt: new Date().toISOString(),
        };
        try {
          await OrgDB.saveWorkspaceData(flushPayload);
        } catch {
          // Non-blocking save
        }
        // Mirror flush to server when University Admin is switching portals
        if (!options?.asDepartmentSession && !staffSessionRef.current) {
          void fetch(`/api/university/workspaces/${encodeURIComponent(session.workspaceId)}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'DeptOS-Admin',
            },
            body: JSON.stringify({ data: flushPayload }),
          }).catch(() => {});
        }
      }

      let wsData = await OrgDB.getWorkspaceData(dept.workspaceId);

      // Hydrate from server snapshot when logging in as Department Portal (cross-browser / fresh device)
      // or when local OrgDB has no saved data for this portal yet
      try {
        const headers: Record<string, string> = {};
        if (
          options?.asDepartmentSession?.token &&
          !options.asDepartmentSession.token.startsWith('local-') &&
          !options.asDepartmentSession.token.startsWith('cloud-')
        ) {
          headers.Authorization = `Bearer ${options.asDepartmentSession.token}`;
        } else if (!options?.asDepartmentSession) {
          headers['X-Requested-With'] = 'DeptOS-Admin';
        }
        if (Object.keys(headers).length > 0) {
          const res = await fetch(
            `/api/university/workspaces/${encodeURIComponent(dept.workspaceId)}`,
            { headers }
          );
          if (res.ok) {
            const payload = (await res.json()) as {
              ok?: boolean;
              data?: WorkspacePersistedData | null;
            };
            if (payload.ok && payload.data) {
              const serverTs = Date.parse(payload.data.updatedAt || '') || 0;
              const localTs = Date.parse(wsData?.updatedAt || '') || 0;
              if (!wsData || (options?.asDepartmentSession && serverTs >= localTs) || serverTs > localTs) {
                wsData = payload.data;
              }
            }
          }
        }
      } catch {
        // Non-blocking fallback to local OrgDB
      }

      // Pull latest cloud workspaceConfig from Firestore so fresh devices & accounts hydrate the saved portal name & branding immediately
      let cloudWorkspaceSettings: Partial<DeptSettings> | null = null;
      if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
        const configDocId = getWorkspaceConfigDocId(dept.workspaceId, PRIMARY_WORKSPACE_ID);
        cloudWorkspaceSettings = await fetchWorkspaceConfigFromFirestore(configDocId).catch(
          () => null
        );
      }

      if (!wsData) {
        wsData = createBlankWorkspaceData(dept.workspaceId, {
          universityName: branding.universityName,
          departmentName:
            (cloudWorkspaceSettings?.departmentName &&
              normalizeLegacyCentralPortalName(cloudWorkspaceSettings.departmentName)) ||
            dept.departmentName,
          adminName: dept.coordinatorName,
          adminEmail: dept.email,
          tagline: branding.tagline,
          includeStarterForm: false,
        });
      }

      const mergedRawSettings: DeptSettings = {
        ...DEFAULT_SETTINGS,
        ...wsData.settings,
        ...(cloudWorkspaceSettings || {}),
      };
      // Preserve a cloud-synced custom portal name on the University Portal if branding.portalName wasn't set yet
      const effectiveDeptDescriptor: DepartmentPortalAccount =
        isUniversityLevelPortalId(dept.id) &&
        !branding.portalName?.trim() &&
        cloudWorkspaceSettings?.departmentName?.trim()
          ? {
              ...dept,
              departmentName: normalizeLegacyCentralPortalName(
                cloudWorkspaceSettings.departmentName
              ),
            }
          : dept;

      const brandedSettings = applyUniversityBrandingToDepartmentSettings(
        mergedRawSettings,
        branding,
        effectiveDeptDescriptor
      );
      const deletedSet = permanentDeletedFormIdsRef.current;
      const baseForms = filterItemsByWorkspaceId(
        (wsData.forms || []).filter((f) => f?.id && !deletedSet.has(f.id)),
        dept.workspaceId,
        PRIMARY_WORKSPACE_ID
      ).map((f) => ({ ...f, workspaceId: f.workspaceId || dept.workspaceId }));

      // Immediately merge any live Cloud Firestore forms & submissions cached for this portal
      // so fresh Chrome profiles and portal switches show live cloud data with zero blank flash
      const cloudFormsForDept = filterItemsByWorkspaceId(
        allRemoteFormsRef.current.filter(
          (f) => f?.id && !deletedSet.has(f.id) && !isLegacySampleId(f.id)
        ),
        dept.workspaceId,
        PRIMARY_WORKSPACE_ID
      ).map((f) => ({ ...f, workspaceId: f.workspaceId || dept.workspaceId }));

      const mergedFormMap = new Map<string, DeptForm>();
      for (const f of baseForms) mergedFormMap.set(f.id, f);
      for (const cf of cloudFormsForDept) {
        const existing = mergedFormMap.get(cf.id);
        mergedFormMap.set(
          cf.id,
          existing ? mergeRemoteFormPreservingCertificate(existing, cf, dept.workspaceId) : cf
        );
      }
      const cleanForms = Array.from(mergedFormMap.values());
      const cleanFormIds = new Set(cleanForms.map((f) => f.id));

      const baseRecords = filterRecordsByWorkspaceForms(
        (wsData.records || []).filter((r) => r?.formId && !deletedSet.has(r.formId)),
        cleanFormIds
      );
      const cloudRecordsForDept = filterRecordsByWorkspaceForms(
        allRawRemoteRecordsRef.current.filter(
          (r) => r?.formId && !deletedSet.has(r.formId) && !isLegacySampleId(r.id)
        ),
        cleanFormIds
      );
      const mergedRecMap = new Map<string, FormRecord>();
      for (const r of baseRecords) mergedRecMap.set(r.id, r);
      for (const cr of cloudRecordsForDept) mergedRecMap.set(cr.id, cr);
      const cleanRecords = Array.from(mergedRecMap.values());
      const cleanContacts = (wsData.contacts || []).filter((c) =>
        belongsToWorkspaceScopedId(c.id, dept.workspaceId, PRIMARY_WORKSPACE_ID)
      );
      const cleanNotes = (wsData.notes || []).filter((n) =>
        belongsToWorkspaceScopedId(n.id, dept.workspaceId, PRIMARY_WORKSPACE_ID)
      );

      const nextWsData: WorkspacePersistedData = {
        ...wsData,
        workspaceId: dept.workspaceId,
        forms: cleanForms,
        records: cleanRecords,
        contacts: cleanContacts,
        notes: cleanNotes,
        settings: brandedSettings,
        updatedAt: wsData.updatedAt || new Date().toISOString(),
      };
      await OrgDB.saveWorkspaceData(nextWsData).catch(() => {});

      const nextWsSession: WorkspaceSession = {
        userId: options?.asDepartmentSession
          ? `dept-${dept.id}`
          : firebaseUser?.uid || 'uni-admin',
        workspaceId: dept.workspaceId,
        email: options?.asDepartmentSession ? dept.email : firebaseUser?.email || dept.email,
        fullName: dept.coordinatorName || dept.hodName || dept.departmentName,
        role: 'Admin',
        signedInAt: new Date().toISOString(),
      };
      if (!options?.asDepartmentSession) {
        await OrgDB.setActiveSession(nextWsSession).catch(() => {});
      }
      setActiveDepartmentId(dept.id);
      hydrateWorkspace(nextWsSession, nextWsData, {
        preferredTab: options?.preferredTab || 'home',
        skipLockCheck: true,
      });
    },
    [firebaseUser, hydrateWorkspace, session]
  );

  const handleCreateDepartmentPortal = useCallback(
    async (
      input: CreateDepartmentPortalInput
    ): Promise<{ ok: boolean; error?: string; department?: DepartmentPortalAccount }> => {
      const normalizedEmail = normalizeDepartmentEmail(input.email);
      if (!isValidDepartmentEmail(normalizedEmail)) {
        return { ok: false, error: 'Enter a valid department email address.' };
      }
      const cleanPassword = input.password.trim();
      if (cleanPassword.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters.' };
      }
      const current = universityRegistryRef.current;
      if (
        current.departments.some((d) => normalizeDepartmentEmail(d.email) === normalizedEmail)
      ) {
        return {
          ok: false,
          error: 'Another department portal is already using this email address.',
        };
      }

      const salt = generateDepartmentPasswordSalt();
      const passwordHash = await hashDepartmentPassword(cleanPassword, salt);
      const now = new Date().toISOString();
      const deptId = `dept-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const workspaceId = buildDepartmentWorkspaceId(input.shortCode);

      const newDept: DepartmentPortalAccount = {
        id: deptId,
        workspaceId,
        departmentName: input.departmentName.trim(),
        shortCode: input.shortCode.trim().toUpperCase(),
        refPrefix: input.refPrefix.trim(),
        hodName: input.hodName.trim() || 'Head of Department',
        coordinatorName: input.coordinatorName.trim() || 'Department Coordinator',
        email: normalizedEmail,
        passwordHash,
        passwordSalt: salt,
        credentialVersion: 1,
        active: true,
        logoDataUrl: input.logoDataUrl || '',
        allowCustomDepartmentLogo: input.allowCustomDepartmentLogo ?? true,
        createdAt: now,
        updatedAt: now,
      };

      // Pre-provision clean, isolated OrgDB workspace with official University Logo & Branding
      const blankData = createBlankWorkspaceData(workspaceId, {
        universityName: current.universityBranding.universityName,
        departmentName: newDept.departmentName,
        adminName: newDept.coordinatorName,
        adminEmail: normalizedEmail,
        tagline: current.universityBranding.tagline,
        includeStarterForm: false,
      });
      const brandedWs: WorkspacePersistedData = {
        ...blankData,
        settings: applyUniversityBrandingToDepartmentSettings(
          blankData.settings,
          current.universityBranding,
          newDept
        ),
      };
      await OrgDB.saveWorkspaceData(brandedWs).catch(() => {});

      const nextRegistry: UniversityRegistryState = {
        ...current,
        departments: [...current.departments, newDept],
        updatedAt: now,
      };
      await persistUniversityRegistry(nextRegistry, { changedDeptIds: [newDept.id] });
      showToast(
        `Created ready-to-use portal for ${newDept.departmentName} (${normalizedEmail}).`,
        'success'
      );
      return { ok: true, department: newDept };
    },
    [persistUniversityRegistry, showToast]
  );

  const handleUpdateDepartmentPortal = useCallback(
    async (
      deptId: string,
      patch: UpdateDepartmentPortalInput
    ): Promise<{ ok: boolean; error?: string }> => {
      const current = universityRegistryRef.current;
      const existing = current.departments.find((d) => d.id === deptId);
      if (!existing) return { ok: false, error: 'Department portal not found.' };

      const nextEmail =
        patch.email !== undefined
          ? normalizeDepartmentEmail(patch.email)
          : normalizeDepartmentEmail(existing.email);

      if (nextEmail && !isValidDepartmentEmail(nextEmail)) {
        return { ok: false, error: 'Enter a valid department email address.' };
      }
      if (
        nextEmail &&
        current.departments.some(
          (d) => d.id !== deptId && normalizeDepartmentEmail(d.email) === nextEmail
        )
      ) {
        return {
          ok: false,
          error: 'Another department portal is already assigned this email address.',
        };
      }

      const emailChanged = nextEmail !== normalizeDepartmentEmail(existing.email);
      const passwordChanged = Boolean(patch.password && patch.password.trim().length > 0);
      let nextHash = existing.passwordHash;
      let nextSalt = existing.passwordSalt;
      if (passwordChanged && patch.password) {
        nextSalt = generateDepartmentPasswordSalt();
        nextHash = await hashDepartmentPassword(patch.password.trim(), nextSalt);
      }

      const now = new Date().toISOString();
      const updatedDept: DepartmentPortalAccount = {
        ...existing,
        departmentName: patch.departmentName?.trim() || existing.departmentName,
        shortCode: patch.shortCode?.trim().toUpperCase() || existing.shortCode,
        refPrefix: patch.refPrefix?.trim() || existing.refPrefix,
        hodName: patch.hodName?.trim() || existing.hodName,
        coordinatorName: patch.coordinatorName?.trim() || existing.coordinatorName,
        email: nextEmail,
        passwordHash: nextHash,
        passwordSalt: nextSalt,
        logoDataUrl: patch.logoDataUrl !== undefined ? patch.logoDataUrl : existing.logoDataUrl,
        credentialVersion:
          emailChanged || passwordChanged
            ? existing.credentialVersion + 1
            : existing.credentialVersion,
        updatedAt: now,
      };

      const nextRegistry: UniversityRegistryState = {
        ...current,
        departments: current.departments.map((d) => (d.id === deptId ? updatedDept : d)),
        updatedAt: now,
      };

      // Update department's OrgDB workspace metadata, live settings, Firestore workspaceConfig, Express server snapshot & public forms
      try {
        let wsData = await OrgDB.getWorkspaceData(updatedDept.workspaceId);
        if (!wsData) {
          try {
            const serverRes = await fetch(
              `/api/university/workspaces/${encodeURIComponent(updatedDept.workspaceId)}`,
              { headers: { 'X-Requested-With': 'DeptOS-Admin' } }
            );
            if (serverRes.ok) {
              const serverBody = (await serverRes.json().catch(() => ({}))) as {
                ok?: boolean;
                data?: WorkspacePersistedData | null;
              };
              if (serverBody.ok && serverBody.data) {
                wsData = serverBody.data;
              }
            }
          } catch {
            // Non-blocking
          }
        }
        const baseWsData: WorkspacePersistedData =
          wsData ||
          createBlankWorkspaceData(updatedDept.workspaceId, {
            universityName: current.universityBranding.universityName,
            departmentName: updatedDept.departmentName,
            adminName: updatedDept.coordinatorName,
            adminEmail: updatedDept.email,
            tagline: current.universityBranding.tagline,
            includeStarterForm: false,
          });
        const nextSettings = applyUniversityBrandingToDepartmentSettings(
          baseWsData.settings,
          current.universityBranding,
          updatedDept
        );
        const updatedWsPayload: WorkspacePersistedData = {
          ...baseWsData,
          settings: nextSettings,
          updatedAt: now,
        };
        await OrgDB.saveWorkspaceData(updatedWsPayload);
        if (session?.workspaceId === updatedDept.workspaceId) {
          setSettings(nextSettings);
        }

        // Mirror updated department logo & settings to Express server immediately
        void fetch(`/api/university/workspaces/${encodeURIComponent(updatedDept.workspaceId)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'DeptOS-Admin',
          },
          body: JSON.stringify({ data: updatedWsPayload }),
        }).catch(() => {});

        // Push updated department settings & active public forms to Firebase Firestore immediately
        const deptConfigDocId = getWorkspaceConfigDocId(
          updatedDept.workspaceId,
          PRIMARY_WORKSPACE_ID
        );
        if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
          void saveWorkspaceConfigToFirestore(
            nextSettings,
            firebaseUser.uid,
            deptConfigDocId
          ).catch(() => {});
        }
        const liveDeptBranding = extractPublicBranding(nextSettings);
        for (const deptForm of (updatedWsPayload.forms || []).slice(0, 25)) {
          if (!deptForm.title?.trim()) continue;
          if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
            void publishPublicFormToFirestore(
              deptForm,
              liveDeptBranding,
              updatedDept.workspaceId,
              firebaseUser.uid
            ).catch(() => {});
          }
          void fetch(`/api/public-forms/${encodeURIComponent(deptForm.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              workspaceId: updatedDept.workspaceId,
              form: deptForm,
              branding: liveDeptBranding,
            }),
          }).catch(() => {});
        }
      } catch {
        // Non-blocking
      }

      if (emailChanged || passwordChanged) {
        void fetch(`/api/university/departments/${encodeURIComponent(deptId)}/revoke-sessions`, {
          method: 'POST',
          headers: { 'X-Requested-With': 'DeptOS-Admin' },
        }).catch(() => {});
      }

      await persistUniversityRegistry(nextRegistry, {
        changedDeptIds: [deptId],
        deletedEmails: emailChanged && existing.email ? [existing.email] : [],
      });

      showToast(
        emailChanged || passwordChanged
          ? `Updated login credentials for ${updatedDept.departmentName}. Previous sessions revoked.`
          : `Saved & synced ${updatedDept.departmentName} details and logo online.`,
        'success'
      );
      return { ok: true };
    },
    [firebaseUser, persistUniversityRegistry, session?.workspaceId, showToast]
  );

  const handleToggleDepartmentActive = useCallback(
    async (deptId: string, nextActive: boolean) => {
      const current = universityRegistryRef.current;
      const target = current.departments.find((d) => d.id === deptId);
      if (!target) return;
      const now = new Date().toISOString();
      const updatedDept: DepartmentPortalAccount = {
        ...target,
        active: nextActive,
        credentialVersion: nextActive ? target.credentialVersion : target.credentialVersion + 1,
        updatedAt: now,
      };
      const nextRegistry: UniversityRegistryState = {
        ...current,
        departments: current.departments.map((d) => (d.id === deptId ? updatedDept : d)),
        updatedAt: now,
      };
      if (!nextActive) {
        void fetch(`/api/university/departments/${encodeURIComponent(deptId)}/revoke-sessions`, {
          method: 'POST',
          headers: { 'X-Requested-With': 'DeptOS-Admin' },
        }).catch(() => {});
      }
      await persistUniversityRegistry(nextRegistry, { changedDeptIds: [deptId] });
      showToast(
        nextActive
          ? `Activated ${target.departmentName} portal.`
          : `Paused ${target.departmentName} portal and signed out active sessions.`,
        nextActive ? 'success' : 'warning'
      );
    },
    [persistUniversityRegistry, showToast]
  );

  const handleRevokeDepartmentSessions = useCallback(
    async (deptId: string) => {
      const current = universityRegistryRef.current;
      const target = current.departments.find((d) => d.id === deptId);
      if (!target) return;
      const now = new Date().toISOString();
      const nextRegistry: UniversityRegistryState = {
        ...current,
        departments: current.departments.map((d) =>
          d.id === deptId
            ? { ...d, credentialVersion: d.credentialVersion + 1, updatedAt: now }
            : d
        ),
        updatedAt: now,
      };
      void fetch(`/api/university/departments/${encodeURIComponent(deptId)}/revoke-sessions`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'DeptOS-Admin' },
      }).catch(() => {});
      await persistUniversityRegistry(nextRegistry, { changedDeptIds: [deptId] });
      showToast(`Signed out all active sessions for ${target.departmentName}.`, 'info');
    },
    [persistUniversityRegistry, showToast]
  );

  const handleDeleteDepartmentPortal = useCallback(
    async (deptId: string) => {
      const current = universityRegistryRef.current;
      const now = new Date().toISOString();
      const { nextRegistry, removed: target } = removeDepartmentFromRegistry(current, deptId, now);
      if (!target) return;
      void fetch(`/api/university/departments/${encodeURIComponent(deptId)}/revoke-sessions`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'DeptOS-Admin' },
      }).catch(() => {});
      await persistUniversityRegistry(nextRegistry, {
        deletedEmails: target.email ? [target.email] : [],
      });
      if (activeDepartmentId === deptId) {
        const nextPortal =
          nextRegistry.departments[0] ||
          createUniversityLevelPortalDescriptor(nextRegistry.universityBranding);
        await loadAndEnterDepartmentWorkspace(nextPortal, nextRegistry.universityBranding, {
          preferredTab: 'university',
        });
      }
      showToast(`Removed ${target.departmentName} portal.`, 'info');
    },
    [activeDepartmentId, loadAndEnterDepartmentWorkspace, persistUniversityRegistry, showToast]
  );

  const handleOpenDepartmentPortal = useCallback(
    async (deptId: string, targetTab: TabId = 'home') => {
      const current = universityRegistryRef.current;
      const target = isUniversityLevelPortalId(deptId)
        ? createUniversityLevelPortalDescriptor(current.universityBranding)
        : current.departments.find((d) => d.id === deptId);
      if (!target) return;
      await loadAndEnterDepartmentWorkspace(target, current.universityBranding, {
        preferredTab: targetTab,
      });
      showToast(
        isUniversityLevelPortalId(deptId)
          ? `Switched to ${target.departmentName}.`
          : `Opened ${target.departmentName} portal.`,
        'success'
      );
    },
    [loadAndEnterDepartmentWorkspace, showToast]
  );

  const handleUpdateUniversityBranding = useCallback(
    async (nextBranding: UniversityBrandingConfig, applyToAllDepartments: boolean) => {
      const current = universityRegistryRef.current;
      const now = new Date().toISOString();
      const cleanedBranding: UniversityBrandingConfig = {
        ...nextBranding,
        portalName: nextBranding.portalName?.trim()
          ? normalizeLegacyCentralPortalName(nextBranding.portalName.trim())
          : undefined,
        updatedAt: now,
      };
      const nextRegistry: UniversityRegistryState = {
        ...current,
        universityBranding: cleanedBranding,
        updatedAt: now,
      };

      const uniPortalDescriptor = createUniversityLevelPortalDescriptor(cleanedBranding);
      const targets = applyToAllDepartments
        ? [uniPortalDescriptor, ...nextRegistry.departments]
        : [uniPortalDescriptor];

      // Propagate Official University Logo, Portal Name & Branding onto University Portal + Department workspaces, Firestore workspaceConfig & existing publicForms
      for (const dept of targets) {
        try {
          const wsData =
            (await OrgDB.getWorkspaceData(dept.workspaceId)) ||
            createBlankWorkspaceData(dept.workspaceId, {
              universityName: cleanedBranding.universityName,
              departmentName: dept.departmentName,
              adminName: dept.coordinatorName,
              adminEmail: dept.email,
              tagline: cleanedBranding.tagline,
              includeStarterForm: false,
            });
          const brandedSettings = applyUniversityBrandingToDepartmentSettings(
            wsData.settings,
            cleanedBranding,
            dept
          );
          const nextWsPayload: WorkspacePersistedData = {
            ...wsData,
            settings: brandedSettings,
            updatedAt: now,
          };
          await OrgDB.saveWorkspaceData(nextWsPayload);

          // Mirror to Express server
          void fetch(`/api/university/workspaces/${encodeURIComponent(dept.workspaceId)}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'DeptOS-Admin',
            },
            body: JSON.stringify({ data: nextWsPayload }),
          }).catch(() => {});

          // Push updated workspaceConfig + republish existing forms to Firestore & Express so every existing form shows the new portal name everywhere
          const cfgDocId = getWorkspaceConfigDocId(dept.workspaceId, PRIMARY_WORKSPACE_ID);
          if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
            void saveWorkspaceConfigToFirestore(brandedSettings, firebaseUser.uid, cfgDocId).catch(
              () => {}
            );
          }

          const deletedSet = permanentDeletedFormIdsRef.current;
          const wsFormMap = new Map<string, DeptForm>();
          for (const f of nextWsPayload.forms || []) {
            if (f?.id && !deletedSet.has(f.id)) wsFormMap.set(f.id, f);
          }
          for (const cf of filterItemsByWorkspaceId(
            allRemoteFormsRef.current,
            dept.workspaceId,
            PRIMARY_WORKSPACE_ID
          )) {
            if (cf?.id && !deletedSet.has(cf.id) && !wsFormMap.has(cf.id)) {
              wsFormMap.set(cf.id, cf);
            }
          }
          if (activeWorkspaceIdRef.current === dept.workspaceId) {
            for (const lf of formsRef.current) {
              if (lf?.id && !deletedSet.has(lf.id)) wsFormMap.set(lf.id, lf);
            }
          }
          const liveBranding = extractPublicBranding(brandedSettings);
          for (const existingForm of Array.from(wsFormMap.values()).slice(0, 60)) {
            if (!existingForm.title?.trim()) continue;
            if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
              void publishPublicFormToFirestore(
                existingForm,
                liveBranding,
                dept.workspaceId,
                firebaseUser.uid
              ).catch(() => {});
            }
            void fetch(`/api/public-forms/${encodeURIComponent(existingForm.id)}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                workspaceId: dept.workspaceId,
                form: existingForm,
                branding: liveBranding,
              }),
            }).catch(() => {});
          }
        } catch {
          // Non-blocking
        }
      }

      // Immediately update active workspace settings so Header, Sidebar, Emails, and PDF reports reflect changes right away
      const activeWs = activeWorkspaceIdRef.current;
      const activeDeptMatch =
        activeWs === UNIVERSITY_LEVEL_WORKSPACE_ID
          ? uniPortalDescriptor
          : nextRegistry.departments.find((d) => d.workspaceId === activeWs);
      setSettings((prev) =>
        applyUniversityBrandingToDepartmentSettings(prev, cleanedBranding, activeDeptMatch)
      );

      await persistUniversityRegistry(nextRegistry, { syncAllDepts: applyToAllDepartments });
      showToast(
        applyToAllDepartments
          ? `Official University branding & portal name synced across ${resolveUniversityPortalShortLabel(cleanedBranding)}, all ${nextRegistry.departments.length} department portals & existing forms!`
          : `Portal name updated to "${uniPortalDescriptor.departmentName}" and synced to cloud & existing forms!`,
        'success'
      );
    },
    [firebaseUser, persistUniversityRegistry, showToast]
  );

  const handleDepartmentSignOut = useCallback(
    async (notice?: string) => {
      const activeDept = departmentSessionRef.current;
      if (activeDept?.token && !activeDept.token.startsWith('local-') && !activeDept.token.startsWith('cloud-')) {
        void fetch('/api/university/department-logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeDept.token}`,
          },
          body: JSON.stringify({ token: activeDept.token }),
        }).catch(() => {});
      }
      departmentSessionRef.current = null;
      setDepartmentSession(null);
      if (notice) {
        setDepartmentForcedLogoutNotice(notice);
      }
      setLoginOverlaySection('department');
      showToast(notice || 'Signed out of Department Portal.', notice ? 'warning' : 'info');
    },
    [showToast]
  );

  const handleDepartmentLogin = useCallback(
    async (emailInput: string, passwordInput: string): Promise<{ ok: boolean; error?: string }> => {
      setDepartmentForcedLogoutNotice(null);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          ok: false,
          error:
            'No internet connection detected. Department login requires an active internet connection to verify credentials with Firebase.',
        };
      }
      if (!isFirestoreConfigured) {
        return {
          ok: false,
          error: 'Firebase authentication is not configured for this workspace.',
        };
      }
      const normalizedEmail = normalizeDepartmentEmail(emailInput);
      const cleanPassword = passwordInput.trim();
      const deviceSessionId = generateStaffSessionId();
      const deviceInfo = await collectCurrentDeviceTelemetry().catch(() => undefined);

      // 1. Live Firebase Firestore server verification (never uses localStorage or offline fallback)
      const cloudRes = await authenticateDepartmentViaFirestore(normalizedEmail, cleanPassword);
      if (!cloudRes.ok) {
        return {
          ok: false,
          error: cloudRes.error || 'Invalid department portal email or password.',
        };
      }

      // 2. Best-effort mirror to Express server for live device telemetry & session token
      let serverToken = '';
      try {
        const res = await fetch('/api/university/department-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: normalizedEmail,
            password: cleanPassword,
            sessionId: deviceSessionId,
            deviceInfo,
          }),
        });
        if (res.ok) {
          const payload = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            session?: DepartmentPortalSession;
          };
          if (payload.ok && payload.session?.token) {
            serverToken = payload.session.token;
          }
        }
      } catch {
        // Cloud-verified session operates independently
      }

      const deptSess: DepartmentPortalSession = {
        token: serverToken || `cloud-dept-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        sessionId: deviceSessionId,
        departmentId: cloudRes.department.id,
        workspaceId: cloudRes.department.workspaceId,
        departmentName: cloudRes.department.departmentName,
        shortCode: cloudRes.department.shortCode,
        email: cloudRes.department.email,
        hodName: cloudRes.department.hodName,
        coordinatorName: cloudRes.department.coordinatorName,
        credentialVersion: cloudRes.department.credentialVersion,
        signedInAt: new Date().toISOString(),
        accessDocId: cloudRes.accessDocId,
        source: serverToken ? 'server' : 'cloud',
      };
      departmentSessionRef.current = deptSess;
      setDepartmentSession(deptSess);
      setStaffSession(null);
      setLoginOverlaySection(null);
      clearFirebaseAuthError();
      await loadAndEnterDepartmentWorkspace(cloudRes.department, cloudRes.universityBranding, {
        preferredTab: 'home',
        asDepartmentSession: deptSess,
      });
      showToast(`Signed in to ${cloudRes.department.departmentName}.`, 'success');
      return { ok: true };
    },
    [clearFirebaseAuthError, loadAndEnterDepartmentWorkspace, showToast]
  );

  // Live all-portal device heartbeat (tracks University Admin & Department Portal devices on server)
  useEffect(() => {
    if (booting || staffSession || publicParams || verifyParams) return;
    if (!departmentSession && !firebaseUser && !isLocalAutostart) return;

    let cancelled = false;
    const sendHeartbeat = async () => {
      try {
        const deviceInfo = await collectCurrentDeviceTelemetry();
        if (cancelled) return;
        const activeDept = departmentSessionRef.current;
        if (activeDept?.token && !activeDept.token.startsWith('local-') && !activeDept.token.startsWith('cloud-')) {
          await fetch('/api/university/device-heartbeat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeDept.token}`,
            },
            body: JSON.stringify({ deviceInfo }),
          }).catch(() => {});
        } else if (!activeDept) {
          const currentWsId = activeWorkspaceIdRef.current;
          const activeLabel = isUniversityLevelPortalId(activeDepartmentId)
            ? resolveUniversityPortalShortLabel(universityRegistryRef.current.universityBranding)
            : settingsRef.current.departmentName;
          await fetch('/api/university/device-heartbeat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-DeptOS-Admin': '1',
            },
            body: JSON.stringify({
              sessionId: universityDeviceSessionIdRef.current,
              actorId: firebaseUser?.uid || 'uni-admin',
              actorName:
                firebaseUser?.displayName ||
                settingsRef.current.adminName ||
                'University Administrator',
              actorEmail: firebaseUser?.email || 'admin@university.edu',
              portalName: `${universityRegistryRef.current.universityBranding.universityName} — University Portal`,
              workspaceId: currentWsId,
              departmentName: activeLabel,
              signedInAt: adminSessionStartedAtRef.current,
              deviceInfo,
            }),
          }).catch(() => {});
        }
      } catch {
        // Non-blocking heartbeat
      }
    };

    void sendHeartbeat();
    const timer = window.setInterval(() => {
      void sendHeartbeat();
    }, 20_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    booting,
    staffSession,
    publicParams,
    verifyParams,
    departmentSession,
    firebaseUser,
    isLocalAutostart,
    activeDepartmentId,
  ]);

  const fetchUniversityActiveDevices = useCallback(async () => {
    if (staffSession) return;
    try {
      const activeDept = departmentSessionRef.current;
      const headers: Record<string, string> = {};
      let url = '/api/university/active-devices';
      if (activeDept?.token && !activeDept.token.startsWith('local-') && !activeDept.token.startsWith('cloud-')) {
        headers.Authorization = `Bearer ${activeDept.token}`;
      } else if (!activeDept) {
        headers['X-DeptOS-Admin'] = '1';
        // When University Admin is inspecting a specific department inside Logs tab, filter devices to that department;
        // when on University Portal or University Level Central Portal, show ALL university-wide devices!
        if (activeTab === 'logs' && !isUniversityLevelPortalId(activeDepartmentId)) {
          const wsId = activeWorkspaceIdRef.current;
          url = `/api/university/active-devices?workspaceId=${encodeURIComponent(wsId)}&includeUniversity=1`;
        }
      } else {
        return;
      }
      const res = await fetch(url, { headers });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        devices?: PortalActiveDevice[];
        logs?: StaffAuditLogEntry[];
      };
      if (Array.isArray(data.devices)) {
        setUniversityPortalDevices(data.devices);
      }
      if (Array.isArray(data.logs)) {
        setUniversityServerAuditLogs(data.logs);
      }
    } catch {
      // Non-blocking
    }
  }, [staffSession, activeTab, activeDepartmentId]);

  useEffect(() => {
    if (booting || staffSession || publicParams || verifyParams) return;
    if (!departmentSession && !firebaseUser && !isLocalAutostart) return;
    void fetchUniversityActiveDevices();
    if (activeTab !== 'logs' && activeTab !== 'university') return;
    const timer = window.setInterval(() => {
      void fetchUniversityActiveDevices();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [
    booting,
    staffSession,
    publicParams,
    verifyParams,
    departmentSession,
    firebaseUser,
    isLocalAutostart,
    activeTab,
    fetchUniversityActiveDevices,
  ]);

  const combinedPortalDevices = useMemo<PortalActiveDevice[]>(() => {
    const map = new Map<string, PortalActiveDevice>();
    for (const dev of universityPortalDevices) {
      map.set(dev.sessionId, dev);
    }
    const wsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    for (const stf of activeStaffDevices) {
      if (!map.has(stf.sessionId)) {
        map.set(stf.sessionId, staffDeviceToPortalDevice(stf, settings.departmentName, wsId));
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.lastSeenAt || b.signedInAt).getTime() -
        new Date(a.lastSeenAt || a.signedInAt).getTime()
    );
  }, [universityPortalDevices, activeStaffDevices, settings.departmentName, session?.workspaceId]);

  const handleRevokePortalDevice = useCallback(
    async (device: PortalActiveDevice) => {
      if (device.portalTier === 'staff') {
        const match = activeStaffDevices.find((d) => d.sessionId === device.sessionId);
        if (match) {
          await handleRevokeStaffDevice(match);
        }
        return;
      }
      if (device.portalTier === 'department') {
        try {
          const res = await fetch(
            `/api/university/devices/${encodeURIComponent(device.sessionId)}/revoke`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'DeptOS-Admin',
              },
              body: JSON.stringify({
                adminName:
                  firebaseUser?.displayName || settingsRef.current.adminName || 'University Admin',
              }),
            }
          );
          if (res.ok) {
            setUniversityPortalDevices((prev) =>
              prev.filter((d) => d.sessionId !== device.sessionId)
            );
            showToast(
              `Remotely logged out ${device.departmentName || device.actorName} (${device.deviceLabel}).`,
              'success'
            );
            void fetchUniversityActiveDevices();
          } else {
            showToast('Could not remotely log out that department device.', 'warning');
          }
        } catch {
          showToast('Network error while revoking device session.', 'error');
        }
      }
    },
    [activeStaffDevices, fetchUniversityActiveDevices, firebaseUser?.displayName, handleRevokeStaffDevice, showToast]
  );

  // Live Department Portal revocation & University Logo refresh polling
  useEffect(() => {
    if (!departmentSession) return;
    let cancelled = false;

    const verifyDeptSession = async () => {
      const current = departmentSessionRef.current;
      if (!current || cancelled) return;

      if (current.source === 'server' && current.token && !current.token.startsWith('local-')) {
        try {
          const res = await fetch('/api/university/department-session', {
            headers: { Authorization: `Bearer ${current.token}` },
          });
          if (res.status === 401 || res.status === 403) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            if (!cancelled) {
              await handleDepartmentSignOut(
                body.error ||
                  'University Administration updated your credentials or paused this department portal.'
              );
            }
            return;
          }
          if (res.ok) {
            const payload = (await res.json().catch(() => ({}))) as {
              department?: Partial<DepartmentPortalAccount>;
              universityBranding?: UniversityBrandingConfig;
            };
            if ((payload.universityBranding || payload.department) && !cancelled) {
              setSettings((prev) => {
                const { nextSettings, changed } = mergeRemoteBrandingIntoSettings(
                  prev,
                  payload.universityBranding,
                  payload.department
                );
                return changed ? nextSettings : prev;
              });
            }
          }
        } catch {
          // Network hiccup — retry on next tick
        }
      } else if (current.accessDocId && isFirestoreConfigured) {
        const status = await checkDepartmentSessionViaFirestore(
          current.accessDocId,
          current.credentialVersion
        );
        if (cancelled) return;
        if (!status.active && status.reason !== 'unreachable') {
          const message =
            status.reason === 'paused'
              ? 'Your department portal was paused by University Administration.'
              : status.reason === 'deleted'
                ? 'This department portal was removed by University Administration.'
                : 'University Administration updated your department email or password. Sign in with the new credentials.';
          await handleDepartmentSignOut(message);
          return;
        }
        if (status.universityBranding || status.department) {
          setSettings((prev) => {
            const { nextSettings, changed } = mergeRemoteBrandingIntoSettings(
              prev,
              status.universityBranding,
              status.department
            );
            return changed ? nextSettings : prev;
          });
        }
      }
    };

    // Pull latest university & department logo immediately on session start as well as on focus/interval
    if (!isFirestoreQuotaPaused()) {
      void verifyDeptSession();
    }

    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isFirestoreQuotaPaused()) return;
      void verifyDeptSession();
    }, 60_000);
    const onFocus = () => {
      if (!isFirestoreQuotaPaused()) void verifyDeptSession();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [departmentSession, handleDepartmentSignOut]);

  const handleWorkspaceSignOut = async () => {
    if (staffSession) {
      await handleStaffSignOut();
      return;
    }
    if (departmentSession) {
      await handleDepartmentSignOut();
      return;
    }
    await firebaseSignOut();
    setLoginOverlaySection('university');
    setLastFirestoreSyncLabel(null);
    setFirestorePermissionError(null);
    showToast('Signed out.', 'info');
  };

  const portalBrandingCloudSyncTimerRef = useRef<number | null>(null);

  const syncPortalBrandingToCloudAndForms = useCallback(
    async (
      targetSettings: DeptSettings,
      patch: Partial<DeptSettings>,
      options?: { notify?: boolean }
    ): Promise<{ formsSynced: number }> => {
      const activeWsId = activeWorkspaceIdRef.current || PRIMARY_WORKSPACE_ID;
      const nowIso = new Date().toISOString();
      const cleanedSettings: DeptSettings = {
        ...targetSettings,
        departmentName:
          normalizeLegacyCentralPortalName(targetSettings.departmentName) ||
          targetSettings.departmentName,
      };

      // 1. Save immediately to local OrgDB and mirror workspace snapshot to Express server
      const wsPayload: WorkspacePersistedData = {
        workspaceId: activeWsId,
        forms: formsRef.current,
        records: recordsRef.current,
        contacts: contactsRef.current,
        notes: notesRef.current,
        settings: cleanedSettings,
        updatedAt: nowIso,
      };
      await OrgDB.saveWorkspaceData(wsPayload).catch(() => {});

      const activeDeptSess = departmentSessionRef.current;
      const serverHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (
        activeDeptSess?.token &&
        !activeDeptSess.token.startsWith('local-') &&
        !activeDeptSess.token.startsWith('cloud-')
      ) {
        serverHeaders.Authorization = `Bearer ${activeDeptSess.token}`;
      } else if (!staffSessionRef.current) {
        serverHeaders['X-Requested-With'] = 'DeptOS-Admin';
      }
      void fetch(`/api/university/workspaces/${encodeURIComponent(activeWsId)}`, {
        method: 'PUT',
        headers: serverHeaders,
        body: JSON.stringify({ data: wsPayload }),
      }).catch(() => {});

      // 2. Reconcile portal name / branding back into University Registry (Firestore + Express + dropdowns)
      if (!staffSessionRef.current) {
        const reconciled = reconcileLogoUpdateIntoRegistry(
          universityRegistryRef.current,
          activeWsId,
          {
            logoDataUrl: patch.logoDataUrl ?? cleanedSettings.logoDataUrl,
            universityLogoDataUrl:
              patch.universityLogoDataUrl ?? cleanedSettings.universityLogoDataUrl,
            departmentName: patch.departmentName ?? cleanedSettings.departmentName,
            universityName: patch.universityName,
            universityShortName: patch.universityShortName,
            tagline: patch.tagline,
            address: patch.address,
          },
          nowIso
        );
        if (reconciled.changed) {
          await persistUniversityRegistry(reconciled.nextRegistry, {
            changedDeptIds: reconciled.changedDeptId ? [reconciled.changedDeptId] : undefined,
            syncAllDepts: reconciled.universityBrandingChanged,
          });
        }
      }

      // 3. Push updated settings to Firestore workspaceConfig/{configDocId} immediately
      if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
        const configDocId = getWorkspaceConfigDocId(activeWsId, PRIMARY_WORKSPACE_ID);
        await saveWorkspaceConfigToFirestore(cleanedSettings, firebaseUser.uid, configDocId).catch(
          () => {}
        );
      }

      // 4. Immediately republish ALL existing forms in this workspace to Firestore /publicForms & Express so every existing form link & cross-device view shows the new portal name everywhere
      const deletedSet = permanentDeletedFormIdsRef.current;
      const mergedWsForms = new Map<string, DeptForm>();
      for (const f of formsRef.current) {
        if (f?.id && !deletedSet.has(f.id)) mergedWsForms.set(f.id, f);
      }
      for (const cf of filterItemsByWorkspaceId(
        allRemoteFormsRef.current,
        activeWsId,
        PRIMARY_WORKSPACE_ID
      )) {
        if (cf?.id && !deletedSet.has(cf.id) && !mergedWsForms.has(cf.id)) {
          mergedWsForms.set(cf.id, cf);
        }
      }
      const liveBranding = extractPublicBranding(cleanedSettings);
      let formsSynced = 0;
      for (const existingForm of Array.from(mergedWsForms.values()).slice(0, 60)) {
        if (!existingForm.title?.trim()) continue;
        const payloadForm = hasAnyActiveQuota(existingForm)
          ? { ...existingForm, liveQuotaCounts: computeQuotaCounts(existingForm, recordsRef.current) }
          : existingForm;
        if (isFirestoreConfigured && firebaseUser && !isFirestoreQuotaPaused()) {
          await publishPublicFormToFirestore(
            payloadForm,
            liveBranding,
            activeWsId,
            firebaseUser.uid
          ).catch(() => {});
        }
        void fetch(`/api/public-forms/${encodeURIComponent(existingForm.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: activeWsId,
            form: payloadForm,
            branding: liveBranding,
          }),
        }).catch(() => {});
        formsSynced += 1;
      }

      if (options?.notify) {
        showToast(
          formsSynced > 0
            ? `Portal name "${cleanedSettings.departmentName}" synced to Cloud Storage & ${formsSynced} existing form${formsSynced === 1 ? '' : 's'}!`
            : `Portal name "${cleanedSettings.departmentName}" synced to Cloud Storage across all devices!`,
          'success'
        );
      }

      return { formsSynced };
    },
    [firebaseUser, persistUniversityRegistry, showToast]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<DeptSettings>) => {
      const nextSettings: DeptSettings = { ...settingsRef.current, ...patch };
      settingsRef.current = nextSettings;
      setSettings(nextSettings);

      const brandingChanged =
        patch.logoDataUrl !== undefined ||
        patch.universityLogoDataUrl !== undefined ||
        patch.departmentName !== undefined ||
        patch.universityName !== undefined ||
        patch.universityShortName !== undefined ||
        patch.tagline !== undefined ||
        patch.address !== undefined;
      if (!brandingChanged) return;

      // Logos sync immediately; text edits debounce 550ms so typing doesn't spam Firestore per character
      const isLogoEdit =
        patch.logoDataUrl !== undefined || patch.universityLogoDataUrl !== undefined;
      if (portalBrandingCloudSyncTimerRef.current !== null) {
        window.clearTimeout(portalBrandingCloudSyncTimerRef.current);
        portalBrandingCloudSyncTimerRef.current = null;
      }
      if (isLogoEdit) {
        void syncPortalBrandingToCloudAndForms(nextSettings, patch);
      } else {
        portalBrandingCloudSyncTimerRef.current = window.setTimeout(() => {
          portalBrandingCloudSyncTimerRef.current = null;
          void syncPortalBrandingToCloudAndForms(settingsRef.current, patch);
        }, 550);
      }
    },
    [syncPortalBrandingToCloudAndForms]
  );

  const handleSyncPortalNameToCloudNow = useCallback(async () => {
    if (portalBrandingCloudSyncTimerRef.current !== null) {
      window.clearTimeout(portalBrandingCloudSyncTimerRef.current);
      portalBrandingCloudSyncTimerRef.current = null;
    }
    const currentSettings = settingsRef.current;
    await syncPortalBrandingToCloudAndForms(
      currentSettings,
      {
        departmentName: currentSettings.departmentName,
        universityName: currentSettings.universityName,
        universityShortName: currentSettings.universityShortName,
        tagline: currentSettings.tagline,
        address: currentSettings.address,
      },
      { notify: true }
    );
  }, [syncPortalBrandingToCloudAndForms]);

  const reportFirestoreWriteError = useCallback(
    (err: unknown) => {
      if (isFirestoreQuotaError(err)) {
        tripFirestoreQuotaGuard(err);
        showToast(
          'Cloud sync paused temporarily (Firebase daily limit reached). Saved locally.',
          'warning'
        );
        return;
      }
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/permission|insufficient/i.test(msg)) {
        setFirestorePermissionError(
          `Cloud access rules for workspace "${FIREBASE_PROJECT_ID}" are blocking writes. Click "Copy Access Rules" below, paste into Cloud Console → Rules, and click Publish.`
        );
        return;
      }
      if (msg) {
        console.warn('Cloud Firestore write warning:', msg);
        showToast('Saved locally — retrying cloud sync shortly.', 'warning');
      }
    },
    [showToast]
  );

  // === CRUD Handlers (Local OrgDB + Live Firebase Firestore) ===
  const handleAddForm = (rawForm: DeptForm) => {
    const form: DeptForm = {
      ...rawForm,
      workspaceId: rawForm.workspaceId || session?.workspaceId || PRIMARY_WORKSPACE_ID,
    };
    remoteFormWorkspaceMapRef.current.set(form.id, form.workspaceId || PRIMARY_WORKSPACE_ID);
    lastLocalFormEditRef.current.set(form.id, Date.now());
    const nextFormsList = [form, ...formsRef.current.filter((f) => f.id !== form.id)];
    formsRef.current = nextFormsList;
    allRemoteFormsRef.current = [
      form,
      ...allRemoteFormsRef.current.filter((f) => f.id !== form.id),
    ];
    setCloudCatalogVersion((v) => v + 1);
    setForms(nextFormsList);
    setSelectedFormId(form.id);
    if (staffSessionRef.current) {
      const activeStaff = staffSessionRef.current;
      const staffToken = activeStaff.token;
      if (activeStaff.accessId && isFirestoreConfigured) {
        void writeStaffActionToFirestore({
          accessId: activeStaff.accessId,
          actorId: activeStaff.staffId,
          actorUsername: activeStaff.username,
          actionType: 'form_upsert',
          formId: form.id,
          formPayload: form,
        });
      }
      if (staffToken && !staffToken.startsWith('local-') && !staffToken.startsWith('cloud-')) {
        void fetch('/api/staff/forms', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ form }),
        }).catch(() => {});
      }
      logCurrentStaffActivity({
        action: 'form_create',
        summary: `Created new form "${form.title || 'Untitled Form'}" (${form.fields.length} fields)`,
        targetId: form.id,
        targetName: form.title,
      });
    }
    const liveWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
    const liveBranding = extractPublicBranding(settings);
    if (isFirestoreConfigured && firebaseUser && form.title.trim()) {
      publishPublicFormToFirestore(form, liveBranding, liveWsId, firebaseUser.uid).catch(
        reportFirestoreWriteError
      );
    }
    if (form.title.trim()) {
      void fetch(`/api/public-forms/${encodeURIComponent(form.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: liveWsId,
          form,
          branding: liveBranding,
        }),
      }).catch(() => {});
    }
  };

  const handleUpdateForm = (updated: DeptForm) => {
    const previous = formsRef.current.find((f) => f.id === updated.id);
    const normalizedUpdated: DeptForm = updated.certificateConfig
      ? {
          ...updated,
          certificateConfig: bindCertificateConfigToForm(updated.certificateConfig, updated.id),
        }
      : updated;
    lastLocalFormEditRef.current.set(normalizedUpdated.id, Date.now());
    const nextFormsList = formsRef.current.map((f) =>
      f.id === normalizedUpdated.id ? normalizedUpdated : f
    );
    formsRef.current = nextFormsList;
    allRemoteFormsRef.current = allRemoteFormsRef.current.map((f) =>
      f.id === normalizedUpdated.id ? normalizedUpdated : f
    );
    setForms(nextFormsList);

    // Immediately propagate title / status / closedMessage / certificate claim config changes to live public endpoints
    const lifecycleChanged =
      !previous ||
      previous.title !== normalizedUpdated.title ||
      previous.status !== normalizedUpdated.status ||
      (previous.closedMessage || '') !== (normalizedUpdated.closedMessage || '') ||
      (previous.closeAt || '') !== (normalizedUpdated.closeAt || '') ||
      (previous.openAt || '') !== (normalizedUpdated.openAt || '') ||
      previous.maxResponses !== normalizedUpdated.maxResponses ||
      previous.certificateConfig?.instantClaimMode !==
        normalizedUpdated.certificateConfig?.instantClaimMode ||
      previous.certificateConfig?.claimVerificationMode !==
        normalizedUpdated.certificateConfig?.claimVerificationMode ||
      previous.certificateConfig?.requireAccessPin !==
        normalizedUpdated.certificateConfig?.requireAccessPin ||
      (previous.certificateConfig?.accessPin || '') !==
        (normalizedUpdated.certificateConfig?.accessPin || '') ||
      (previous.certificateConfig?.rosterAllowedHashes?.length ?? 0) !==
        (normalizedUpdated.certificateConfig?.rosterAllowedHashes?.length ?? 0) ||
      Boolean(previous.certificateConfig?.templateDataUrl) !==
        Boolean(normalizedUpdated.certificateConfig?.templateDataUrl);
    if (lifecycleChanged && normalizedUpdated.title.trim()) {
      const liveWsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
      const liveBranding = extractPublicBranding(settingsRef.current);
      const liveQuotaCounts = computeQuotaCounts(normalizedUpdated, recordsRef.current);
      const payloadForm = { ...normalizedUpdated, liveQuotaCounts };
      if (isFirestoreConfigured && firebaseUser) {
        void publishPublicFormToFirestore(
          payloadForm,
          liveBranding,
          liveWsId,
          firebaseUser.uid
        ).catch(() => {});
      }
      void fetch(`/api/public-forms/${encodeURIComponent(normalizedUpdated.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: liveWsId,
          form: payloadForm,
          branding: liveBranding,
        }),
      }).catch(() => {});
    }
    if (staffSessionRef.current && previous) {
      const activeStaff = staffSessionRef.current;
      const staffToken = activeStaff.token;
      if (activeStaff.accessId && isFirestoreConfigured) {
        void writeStaffActionToFirestore({
          accessId: activeStaff.accessId,
          actorId: activeStaff.staffId,
          actorUsername: activeStaff.username,
          actionType: 'form_upsert',
          formId: normalizedUpdated.id,
          formPayload: normalizedUpdated,
        });
      }
      if (staffToken && !staffToken.startsWith('local-') && !staffToken.startsWith('cloud-')) {
        void fetch('/api/staff/forms', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ form: normalizedUpdated }),
        }).catch(() => {});
      }
      if (previous.status !== normalizedUpdated.status) {
        logCurrentStaffActivity({
          action: 'form_status_change',
          summary: `Changed form "${normalizedUpdated.title}" status from ${previous.status} to ${normalizedUpdated.status}`,
          targetId: normalizedUpdated.id,
          targetName: normalizedUpdated.title,
          meta: { from: previous.status, to: normalizedUpdated.status },
        });
      } else {
        const now = Date.now();
        const lastLogged = lastFormEditAuditRef.current.get(normalizedUpdated.id) || 0;
        if (now - lastLogged > 4000) {
          lastFormEditAuditRef.current.set(normalizedUpdated.id, now);
          const fieldDelta = normalizedUpdated.fields.length - previous.fields.length;
          const detail =
            fieldDelta > 0
              ? `added field (now ${normalizedUpdated.fields.length} fields)`
              : fieldDelta < 0
                ? `removed field (now ${normalizedUpdated.fields.length} fields)`
                : previous.title !== normalizedUpdated.title
                  ? `renamed to "${normalizedUpdated.title}"`
                  : 'updated form fields or settings';
          logCurrentStaffActivity({
            action: 'form_edit',
            summary: `Edited form "${normalizedUpdated.title || previous.title}" — ${detail}`,
            targetId: normalizedUpdated.id,
            targetName: normalizedUpdated.title,
          });
        }
      }
    }
  };

  const handlePersistCertificateOnline = useCallback(
    async (
      formId: string,
      certConfig: NonNullable<DeptForm['certificateConfig']>,
      action: 'save' | 'remove'
    ): Promise<boolean> => {
      const wsId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
      const targetForm = formsRef.current.find((f) => f.id === formId);
      if (!targetForm) return false;

      const boundConfig = bindCertificateConfigToForm(certConfig, formId);
      const updatedForm: DeptForm = { ...targetForm, certificateConfig: boundConfig };
      lastLocalFormEditRef.current.set(formId, Date.now());

      // Flush local OrgDB immediately so an instant reload right after upload never loses it
      const nextForms = formsRef.current.map((f) => (f.id === formId ? updatedForm : f));
      formsRef.current = nextForms;
      void OrgDB.saveWorkspaceData({
        workspaceId: wsId,
        forms: nextForms,
        records: recordsRef.current,
        contacts,
        notes,
        settings: settingsRef.current,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});

      const branding = extractPublicBranding(settingsRef.current);
      const bearerToken =
        departmentSessionRef.current?.workspaceId === wsId
          ? departmentSessionRef.current.token
          : staffSessionRef.current?.token;

      if (action === 'remove') {
        const res = await removeFormCertificateOnline({
          workspaceId: wsId,
          form: updatedForm,
          certificateConfig: boundConfig,
          branding,
          ownerId: firebaseUser?.uid,
          bearerToken,
        });
        return res.ok;
      }

      const res = await saveFormCertificateOnline({
        workspaceId: wsId,
        form: updatedForm,
        certificateConfig: boundConfig,
        branding,
        ownerId: firebaseUser?.uid,
        bearerToken,
      });
      if (res.ok) {
        checkedOnlineCertKeysRef.current.add(`${wsId}::${formId}`);
      }
      return res.ok;
    },
    [session?.workspaceId, firebaseUser?.uid, contacts, notes]
  );

  const handleCommitNewTable = (newForm: DeptForm, newRecords: FormRecord[]) => {
    lastLocalFormEditRef.current.set(newForm.id, Date.now());
    setForms((prev) => [newForm, ...prev]);
    for (const rec of newRecords) {
      knownRecordIdsRef.current.add(rec.id);
    }
    setRecords((prev) => [...newRecords, ...prev]);
    setSelectedFormId(newForm.id);
    navigateTab('records');

    if (isFirestoreConfigured && firebaseUser) {
      publishPublicFormToFirestore(
        newForm,
        extractPublicBranding(settings),
        session?.workspaceId || PRIMARY_WORKSPACE_ID,
        firebaseUser.uid
      ).catch(reportFirestoreWriteError);
      for (const rec of newRecords) {
        saveAdminSubmissionToFirestore(rec, firebaseUser.uid, {
          formTitle: newForm.title,
          departmentName: settings.departmentName,
          universityName: settings.universityName,
        }).catch(reportFirestoreWriteError);
      }
    }

    showToast(
      `Created separate table "${newForm.title}" with ${newRecords.length} record${newRecords.length === 1 ? '' : 's'}.`,
      'success'
    );
  };

  const handleAppendToExistingForm = (targetFormId: string, newRecords: FormRecord[]) => {
    const targetForm = formsRef.current.find((f) => f.id === targetFormId);
    for (const rec of newRecords) {
      knownRecordIdsRef.current.add(rec.id);
    }
    setRecords((prev) => [...newRecords, ...prev]);
    setSelectedFormId(targetFormId);
    navigateTab('records');

    if (isFirestoreConfigured && firebaseUser) {
      for (const rec of newRecords) {
        saveAdminSubmissionToFirestore(rec, firebaseUser.uid, {
          formTitle: targetForm?.title,
          departmentName: settings.departmentName,
          universityName: settings.universityName,
        }).catch(reportFirestoreWriteError);
      }
    }

    showToast(
      `Added ${newRecords.length} extracted record${newRecords.length === 1 ? '' : 's'} to "${targetForm?.title || 'table'}".`,
      'success'
    );
  };

  const handleDeleteForm = (formId: string) => {
    const now = Date.now();
    const deletedRecords = recordsRef.current.filter((r) => r.formId === formId);
    const deletion = applyFormDeletionState(
      formsRef.current,
      recordsRef.current,
      selectedFormId,
      formId
    );
    if (!deletion.deletedForm) {
      return;
    }

    // Record durable tombstone so this form and its records NEVER resurrect across devices/tabs/reloads
    permanentDeletedFormIdsRef.current = recordPermanentDeletedFormIds([formId]);
    recentlyDeletedFormIdsRef.current.set(formId, now);
    lastLocalFormEditRef.current.set(formId, now);
    remoteFormWorkspaceMapRef.current.delete(formId);
    knownRemoteFormIdsRef.current.delete(formId);
    allRemoteFormsRef.current = allRemoteFormsRef.current.filter((f) => f.id !== formId);
    allRawRemoteRecordsRef.current = allRawRemoteRecordsRef.current.filter(
      (r) => r.formId !== formId
    );
    setCloudCatalogVersion((v) => v + 1);
    clearStudentPortalCache();

    formsRef.current = deletion.nextForms;
    recordsRef.current = deletion.nextRecords;
    setForms(deletion.nextForms);
    setRecords(deletion.nextRecords);
    if (selectedFormId === formId) {
      setSelectedFormId(deletion.nextSelectedFormId);
    }
    if (exportFormId === formId) {
      setExportFormId(null);
      setExportFilteredRecords(undefined);
    }

    const activeWsId = session?.workspaceId || UNIVERSITY_LEVEL_WORKSPACE_ID;
    const deptTok =
      departmentSessionRef.current?.workspaceId === activeWsId
        ? departmentSessionRef.current.token
        : undefined;
    const certDelHeaders: Record<string, string> = {};
    if (deptTok && !deptTok.startsWith('local-') && !deptTok.startsWith('cloud-')) {
      certDelHeaders.Authorization = `Bearer ${deptTok}`;
    } else {
      certDelHeaders['X-Requested-With'] = 'DeptOS-Admin';
    }

    // Immediately persist the deletion to IndexedDB (active + ALL workspaces) & server workspace snapshot
    const flushedPayload: WorkspacePersistedData = {
      workspaceId: activeWsId,
      forms: deletion.nextForms,
      records: deletion.nextRecords,
      contacts: contactsRef.current,
      notes: notesRef.current,
      settings: settingsRef.current,
      updatedAt: new Date().toISOString(),
    };
    void OrgDB.saveWorkspaceData(flushedPayload).catch(() => {});
    void purgeDeletedFormsFromAllLocalWorkspaces(new Set([formId]));
    void fetch(`/api/university/workspaces/${encodeURIComponent(activeWsId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...certDelHeaders },
      body: JSON.stringify({ data: flushedPayload, allowEmptyOverwrite: true }),
    }).catch(() => {});

    // Permanently revoke the live public form, its server-side submissions, student index & certificate
    void fetch(
      `/api/public-forms/${encodeURIComponent(formId)}?orgId=${encodeURIComponent(activeWsId)}`,
      { method: 'DELETE', headers: certDelHeaders }
    ).catch(() => {});

    void fetch(
      `/api/certificates/${encodeURIComponent(activeWsId)}/${encodeURIComponent(formId)}`,
      { method: 'DELETE', headers: certDelHeaders }
    ).catch(() => {});

    // Cascade-delete form, tombstone, ALL submissions, verificationPasses, stuidx_* & staffptl_* in Firestore
    if (isFirestoreConfigured) {
      void cascadeDeleteFormFromFirestore({
        formId,
        knownRecordIds: deletion.deletedRecordIds,
        knownRecords: deletedRecords,
        deletedForm: deletion.deletedForm,
        refPrefix: settingsRef.current.refPrefix,
        workspaceId: activeWsId,
        ownerId: firebaseUser?.uid || departmentSessionRef.current?.departmentId || 'admin',
      }).catch(reportFirestoreWriteError);
    }

    const recCount = deletion.deletedRecordIds.length;
    showToast(
      recCount > 0
        ? `Permanently deleted "${deletion.deletedForm.title}" and ${recCount} linked record${recCount === 1 ? '' : 's'}.`
        : `Permanently deleted "${deletion.deletedForm.title}".`,
      'info'
    );
  };

  const handleAddRecord = (
    formId: string,
    data: Record<string, string>,
    status: RecordStatus = 'Pending',
    notesText?: string,
    attachments?: RecordAttachment[]
  ) => {
    const targetForm = forms.find((f) => f.id === formId);
    const stamped = injectAutoSubmissionTimestamps(targetForm, data);
    const newId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newRec: FormRecord = {
      id: newId,
      formId,
      submittedAt: stamped.submittedAt,
      status,
      syncState: 'Synced',
      data: stamped.data,
      notes: notesText,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      verificationCode: getRecordVerificationCode({ id: newId, formId }, settings.refPrefix),
      certificateStatus:
        targetForm?.certificateConfig?.enabled &&
        hasUploadedCertificateTemplate(targetForm.certificateConfig, targetForm.id)
          ? 'Pending'
          : 'Not Enabled',
    };
    knownRecordIdsRef.current.add(newId);
    setRecords((prev) => [newRec, ...prev]);
    if (isFirestoreConfigured && firebaseUser) {
      saveAdminSubmissionToFirestore(newRec, firebaseUser.uid, {
        formTitle: targetForm?.title,
        departmentName: settings.departmentName,
        universityName: settings.universityName,
      }).catch(reportFirestoreWriteError);
      if (targetForm) {
        void syncStudentPortalIndexToFirestore({
          records: [newRec],
          forms: [targetForm],
          settings: settingsRef.current,
          workspaceId: activeWorkspaceIdRef.current,
          portalLabel: settingsRef.current.departmentName || settingsRef.current.universityName,
          ownerId: firebaseUser.uid,
        }).catch(() => {});
      }
    }
    return newRec;
  };

  const dispatchCertificateAutomated = useCallback(
    async (
      targetForm: DeptForm,
      record: FormRecord,
      triggerSource: CertificateRetryJob['triggerSource'],
      options?: { silentToast?: boolean; jobId?: string }
    ): Promise<'sent' | 'queued' | 'failed' | 'skipped'> => {
      if (record.certificateStatus === 'Sent') return 'skipped';
      if (!hasUploadedCertificateTemplate(targetForm.certificateConfig, targetForm.id)) {
        return 'skipped';
      }
      const recipientEmail = (
        (targetForm.certificateConfig?.emailFieldId
          ? record.data[targetForm.certificateConfig.emailFieldId]
          : '') || extractRecordEmail(record)
      ).trim();
      if (!recipientEmail || !recipientEmail.includes('@')) {
        return 'skipped';
      }

      const dispatchKey = `${targetForm.id}:${record.id}`;
      if (inFlightCertDispatchRef.current.has(dispatchKey)) return 'skipped';
      inFlightCertDispatchRef.current.add(dispatchKey);

      const jobKey = options?.jobId || `retry-${targetForm.id}-${record.id}`;
      setCertRetryingIds((prev) => {
        const next = new Set(prev);
        next.add(jobKey);
        return next;
      });

      const participantName = extractParticipantName(record, targetForm) || 'Participant';

      try {
        const res = await dispatchParticipantCertificate({
          form: targetForm,
          record,
          settings: settingsRef.current,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        });

        const patchRecord = (patch: Partial<FormRecord>) => {
          const latest = recordsRef.current.find((r) => r.id === record.id) || record;
          const updatedRec: FormRecord = { ...latest, ...patch, syncState: 'Synced' };
          lastLocalRecordEditRef.current.set(updatedRec.id, Date.now());
          setRecords((prev) => prev.map((r) => (r.id === updatedRec.id ? updatedRec : r)));
          if (isFirestoreConfigured && firebaseUser) {
            saveAdminSubmissionToFirestore(updatedRec, firebaseUser.uid, {
              formTitle: targetForm.title,
              departmentName: settingsRef.current.departmentName,
              universityName: settingsRef.current.universityName,
            }).catch(reportFirestoreWriteError);
          }
        };

        if (res.status === 'Sent') {
          patchRecord({
            certificateStatus: 'Sent',
            certificateId: res.certificateId,
            certificateSentAt: new Date().toISOString(),
            certificateError: undefined,
          });
          updateCertRetryJobs((prev) => removeCertificateRetryJob(prev, targetForm.id, record.id));
          if (!options?.silentToast) {
            showToast(
              `Certificate (${res.certificateId}) auto-emailed to ${participantName} (${res.recipientEmail}).`,
              'success'
            );
          }
          return 'sent';
        }

        const autoRetryEnabled = targetForm.certificateConfig?.autoRetryFailedEmails !== false;
        if (autoRetryEnabled) {
          patchRecord({
            certificateStatus: 'Queued',
            certificateId: res.certificateId || record.certificateId,
            certificateError: res.error || 'Email service temporarily unavailable',
          });
          updateCertRetryJobs((prev) =>
            upsertCertificateRetryJob(prev, {
              workspaceId: activeWorkspaceIdRef.current,
              formId: targetForm.id,
              formTitle: targetForm.title,
              recordId: record.id,
              participantName,
              recipientEmail: res.recipientEmail || recipientEmail,
              triggerSource,
              error: res.error || 'Email service temporarily unavailable',
            })
          );
          if (!options?.silentToast) {
            showToast(
              `Certificate email for ${participantName} queued for automatic retry.`,
              'warning'
            );
          }
          return 'queued';
        }

        patchRecord({
          certificateStatus: 'Failed',
          certificateError: res.error || 'Email delivery failed',
        });
        return 'failed';
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to send certificate email.';
        updateCertRetryJobs((prev) =>
          upsertCertificateRetryJob(prev, {
            workspaceId: activeWorkspaceIdRef.current,
            formId: targetForm.id,
            formTitle: targetForm.title,
            recordId: record.id,
            participantName,
            recipientEmail,
            triggerSource,
            error: msg,
          })
        );
        return 'queued';
      } finally {
        inFlightCertDispatchRef.current.delete(dispatchKey);
        setCertRetryingIds((prev) => {
          const next = new Set(prev);
          next.delete(jobKey);
          return next;
        });
      }
    },
    [firebaseUser, reportFirestoreWriteError, showToast, updateCertRetryJobs]
  );

  const handleRetryCertJob = useCallback(
    async (jobId: string) => {
      const job = certRetryJobsRef.current.find((j) => j.id === jobId);
      if (!job) return;
      const targetForm = formsRef.current.find((f) => f.id === job.formId);
      const targetRecord = recordsRef.current.find((r) => r.id === job.recordId);
      if (!targetForm || !targetRecord) {
        updateCertRetryJobs((prev) => prev.filter((j) => j.id !== jobId));
        return;
      }
      await dispatchCertificateAutomated(targetForm, targetRecord, job.triggerSource, {
        jobId: job.id,
      });
    },
    [dispatchCertificateAutomated, updateCertRetryJobs]
  );

  const handleRetryAllCertJobs = useCallback(async () => {
    const snapshot = [...certRetryJobsRef.current];
    if (snapshot.length === 0) return;
    setCertRetryingAll(true);
    let sentCount = 0;
    try {
      for (const job of snapshot) {
        const targetForm = formsRef.current.find((f) => f.id === job.formId);
        const targetRecord = recordsRef.current.find((r) => r.id === job.recordId);
        if (!targetForm || !targetRecord) {
          updateCertRetryJobs((prev) => prev.filter((j) => j.id !== job.id));
          continue;
        }
        const outcome = await dispatchCertificateAutomated(
          targetForm,
          targetRecord,
          job.triggerSource,
          { silentToast: true, jobId: job.id }
        );
        if (outcome === 'sent') sentCount += 1;
      }
      if (sentCount > 0) {
        showToast(
          `Retried queue: ${sentCount} certificate email${sentCount === 1 ? '' : 's'} delivered.`,
          'success'
        );
      } else {
        showToast(
          'Retry attempted — email service is still unavailable. Items remain queued.',
          'warning'
        );
      }
    } finally {
      setCertRetryingAll(false);
    }
  }, [dispatchCertificateAutomated, showToast, updateCertRetryJobs]);

  const handleDismissCertJob = useCallback(
    (jobId: string) => {
      updateCertRetryJobs((prev) => prev.filter((j) => j.id !== jobId));
    },
    [updateCertRetryJobs]
  );

  const handleClearCertRetryQueue = useCallback(() => {
    updateCertRetryJobs(() => []);
    showToast('Cleared certificate retry queue.', 'info');
  }, [showToast, updateCertRetryJobs]);

  // Background Auto-Retry Worker (20s poll + instant online reconnect flush)
  useEffect(() => {
    if (!session || publicParams || verifyParams || queryParams || studentPortalOpen) return;
    const processDueQueue = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const due = getDueRetryJobs(certRetryJobsRef.current);
      if (due.length === 0) return;
      for (const job of due.slice(0, 5)) {
        const targetForm = formsRef.current.find((f) => f.id === job.formId);
        const targetRecord = recordsRef.current.find((r) => r.id === job.recordId);
        if (!targetForm || !targetRecord || targetRecord.certificateStatus === 'Sent') {
          updateCertRetryJobs((prev) => prev.filter((j) => j.id !== job.id));
          continue;
        }
        await dispatchCertificateAutomated(targetForm, targetRecord, job.triggerSource, {
          silentToast: true,
          jobId: job.id,
        });
      }
    };

    const intervalId = window.setInterval(() => {
      void processDueQueue();
    }, 20_000);
    const onOnline = () => {
      void processDueQueue();
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
    };
  }, [
    dispatchCertificateAutomated,
    publicParams,
    queryParams,
    session,
    studentPortalOpen,
    updateCertRetryJobs,
    verifyParams,
  ]);

  // Reload workspace-scoped automation logs whenever active workspace changes
  useEffect(() => {
    const wsId = session?.workspaceId || activeWorkspaceIdRef.current || PRIMARY_WORKSPACE_ID;
    setAutomationLogs(loadAutomationLogs(wsId));
    attemptedAutoCertsRef.current.clear();
  }, [session?.workspaceId]);

  const recordAutomationEvent = useCallback(
    (
      entry: Omit<AutomationLogEntry, 'id' | 'timestamp'>,
      workspaceOverride?: string
    ) => {
      const wsId =
        workspaceOverride ||
        activeWorkspaceIdRef.current ||
        session?.workspaceId ||
        PRIMARY_WORKSPACE_ID;
      setAutomationLogs((prev) => appendAutomationLog(wsId, prev, entry));
    },
    [session?.workspaceId]
  );

  const handleUpdateAutomationConfig = useCallback(
    (patch: Partial<EventAutomationConfig>) => {
      const current = normalizeAutomationConfig(settingsRef.current.automation);
      const next = normalizeAutomationConfig({ ...current, ...patch });
      handleUpdateSettings({ automation: next });
    },
    [handleUpdateSettings]
  );

  const handleClearAutomationLogs = useCallback(() => {
    const wsId = activeWorkspaceIdRef.current || session?.workspaceId || PRIMARY_WORKSPACE_ID;
    saveAutomationLogs(wsId, []);
    setAutomationLogs([]);
    showToast('Cleared automation activity log.', 'info');
  }, [session?.workspaceId, showToast]);

  const runAutomationSweep = useCallback(
    async (trigger: 'auto' | 'manual') => {
      if (automationSweepingRef.current) return;
      const wsId = activeWorkspaceIdRef.current || session?.workspaceId || PRIMARY_WORKSPACE_ID;
      const cfg = normalizeAutomationConfig(settingsRef.current.automation);
      if (!cfg.enabled) {
        if (trigger === 'manual') {
          showToast('Master Autopilot is paused. Enable it to run automated workflows.', 'info');
        }
        return;
      }

      automationSweepingRef.current = true;
      if (trigger === 'manual') setIsRunningAutomationSweep(true);

      let formsOpened = 0;
      let formsClosed = 0;
      let remindersSent = 0;
      let remindersFailed = 0;
      let certificatesSent = 0;
      let certificatesFailed = 0;

      try {
        const currentForms = formsRef.current;
        const currentRecords = recordsRef.current;
        const nowMs = Date.now();

        // 1. Scheduled Form Lifecycle Transitions (Auto-Open & Auto-Close)
        const transitions = evaluateFormScheduleTransitions(
          currentForms,
          currentRecords,
          cfg,
          nowMs
        );
        for (const tr of transitions) {
          const updatedForm: DeptForm = {
            ...tr.form,
            status: tr.nextStatus,
            ...(tr.closedMessage ? { closedMessage: tr.closedMessage } : {}),
          };
          handleUpdateForm(updatedForm);
          if (tr.nextStatus === 'Active') {
            formsOpened += 1;
            recordAutomationEvent({
              ruleId: 'autoOpenScheduledForms',
              ruleLabel: 'Auto-Open Scheduled Form',
              trigger,
              formId: tr.form.id,
              formTitle: tr.form.title,
              affectedCount: 1,
              status: 'success',
              summary: `Activated "${tr.form.title}" automatically (${tr.reasonLabel}).`,
            });
          } else {
            formsClosed += 1;
            recordAutomationEvent({
              ruleId: 'autoCloseExpiredOrFullForms',
              ruleLabel: 'Auto-Close Expired / Full Form',
              trigger,
              formId: tr.form.id,
              formTitle: tr.form.title,
              affectedCount: 1,
              status: 'success',
              summary: `Closed "${tr.form.title}" automatically (${tr.reasonLabel}).`,
            });
          }
        }

        // 2. Automated Upcoming Event Reminders (deduplicated per form+record, paced)
        if (
          cfg.autoSendEventReminders &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          const ledger = loadSentReminderLedger(wsId);
          const reminderTargets = findDueEventReminderTargets(
            formsRef.current,
            recordsRef.current,
            cfg,
            ledger,
            nowMs
          );
          if (reminderTargets.length > 0) {
            const origin = typeof window !== 'undefined' ? window.location.origin : 'https://deptos.app';
            const senderName =
              settingsRef.current.departmentName ||
              settingsRef.current.universityName ||
              'UETMEvents Portal';
            const replyTo = DEFAULT_UNIVERSITY_SENDER_EMAIL;

            for (const target of reminderTargets) {
              const payload = buildEventReminderEmailPayload({
                target,
                settings: settingsRef.current,
                workspaceId: wsId,
                origin,
                replyToEmail: replyTo,
              });
              const res = await sendBrevoSingleEmail({
                to: { email: payload.recipientEmail, name: payload.participantName },
                sender: { name: senderName, email: replyTo },
                replyTo: { name: senderName, email: replyTo },
                subject: payload.subject,
                htmlContent: payload.htmlContent,
                textContent: payload.textContent,
                tags: ['autopilot-reminder', target.form.id],
                formReferenceId: target.form.id,
                maxRetries: 1,
              });
              if (res.ok) {
                remindersSent += 1;
                markReminderSentInLedger(wsId, target.dedupeKey);
              } else {
                remindersFailed += 1;
                if (res.errorCode === 'smtp_unactivated' || res.errorCode === 'auth_invalid') {
                  break;
                }
              }
            }

            if (remindersSent > 0 || remindersFailed > 0) {
              recordAutomationEvent({
                ruleId: 'autoSendEventReminders',
                ruleLabel: 'Automated Event Reminders',
                trigger,
                affectedCount: remindersSent,
                status:
                  remindersFailed === 0
                    ? 'success'
                    : remindersSent > 0
                      ? 'partial'
                      : 'error',
                summary:
                  remindersFailed === 0
                    ? `Emailed ${remindersSent} upcoming event reminder${remindersSent === 1 ? '' : 's'} within the ${cfg.reminderLeadHours}h window.`
                    : `Sent ${remindersSent} reminder${remindersSent === 1 ? '' : 's'}, ${remindersFailed} failed to deliver.`,
              });
            }
          }
        }

        // 3. Auto-Dispatch Eligible Certificates (paced batch up to 5 per sweep)
        if (
          cfg.autoDispatchEligibleCertificates &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          const certTargets = findAutoDispatchCertificateTargets(
            formsRef.current,
            recordsRef.current,
            cfg,
            attemptedAutoCertsRef.current
          );
          for (const target of certTargets) {
            const key = buildAutomationDedupeKey(target.form.id, target.record.id);
            attemptedAutoCertsRef.current.add(key);
            const res = await dispatchCertificateAutomated(
              target.form,
              target.record,
              target.triggerSource,
              { silentToast: true }
            );
            if (res === 'sent') {
              certificatesSent += 1;
            } else if (res !== 'skipped') {
              certificatesFailed += 1;
            }
          }
          if (certificatesSent > 0 || certificatesFailed > 0) {
            recordAutomationEvent({
              ruleId: 'autoDispatchEligibleCertificates',
              ruleLabel: 'Auto-Dispatch Eligible Certificates',
              trigger,
              affectedCount: certificatesSent,
              status:
                certificatesFailed === 0
                  ? 'success'
                  : certificatesSent > 0
                    ? 'partial'
                    : 'error',
              summary:
                certificatesFailed === 0
                  ? `Automatically emailed ${certificatesSent} eligible certificate${certificatesSent === 1 ? '' : 's'}.`
                  : `Emailed ${certificatesSent} certificate${certificatesSent === 1 ? '' : 's'}, ${certificatesFailed} queued/failed.`,
            });
          }
        }

        const totalActions =
          formsOpened + formsClosed + remindersSent + certificatesSent;
        const executedAt = new Date().toISOString();
        handleUpdateSettings({
          automation: normalizeAutomationConfig({
            ...settingsRef.current.automation,
            lastSweepAt: executedAt,
          }),
        });

        if (trigger === 'manual') {
          if (totalActions === 0 && remindersFailed === 0 && certificatesFailed === 0) {
            recordAutomationEvent({
              ruleId: 'sweep',
              ruleLabel: 'Automation Sweep',
              trigger: 'manual',
              affectedCount: 0,
              status: 'skipped',
              summary: 'All forms, reminders, and certificates are already up to date.',
            });
            showToast('Autopilot sweep complete — everything is already up to date.', 'info');
          } else {
            const parts: string[] = [];
            if (formsOpened > 0) parts.push(`${formsOpened} form${formsOpened === 1 ? '' : 's'} opened`);
            if (formsClosed > 0) parts.push(`${formsClosed} form${formsClosed === 1 ? '' : 's'} closed`);
            if (remindersSent > 0) parts.push(`${remindersSent} reminder${remindersSent === 1 ? '' : 's'} sent`);
            if (certificatesSent > 0) parts.push(`${certificatesSent} certificate${certificatesSent === 1 ? '' : 's'} emailed`);
            showToast(
              parts.length > 0
                ? `Autopilot completed: ${parts.join(', ')}.`
                : 'Autopilot sweep finished with delivery warnings — check Activity Log.',
              parts.length > 0 ? 'success' : 'warning'
            );
          }
        }
      } finally {
        automationSweepingRef.current = false;
        if (trigger === 'manual') setIsRunningAutomationSweep(false);
      }
    },
    [
      dispatchCertificateAutomated,
      handleUpdateSettings,
      recordAutomationEvent,
      session?.workspaceId,
      showToast,
    ]
  );

  // Background Event Autopilot Worker (lightweight 60s sweep when admin session is open and tab is visible)
  useEffect(() => {
    if (!session || staffSession || publicParams || verifyParams || queryParams || studentPortalOpen) {
      return;
    }
    const kickoffTimer = window.setTimeout(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runAutomationSweep('auto');
    }, 6_000);
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runAutomationSweep('auto');
    }, 60_000);
    return () => {
      window.clearTimeout(kickoffTimer);
      window.clearInterval(intervalId);
    };
  }, [
    publicParams,
    queryParams,
    runAutomationSweep,
    session,
    staffSession,
    studentPortalOpen,
    verifyParams,
  ]);

  const handleUpdateRecord = (updated: FormRecord) => {
    const prevRec = recordsRef.current.find((r) => r.id === updated.id);
    lastLocalRecordEditRef.current.set(updated.id, Date.now());
    const autoVerifyAttendance = shouldAutoVerifyOnAttendanceTransition(
      prevRec,
      updated,
      settingsRef.current.automation
    );
    const syncedRec: FormRecord = {
      ...updated,
      status: autoVerifyAttendance ? 'Verified' : updated.status,
      syncState: 'Synced',
    };
    setRecords((prev) => prev.map((r) => (r.id === syncedRec.id ? syncedRec : r)));
    const targetForm = formsRef.current.find((f) => f.id === syncedRec.formId);
    if (autoVerifyAttendance) {
      const pName = extractParticipantName(syncedRec, targetForm) || 'Participant';
      recordAutomationEvent({
        ruleId: 'autoVerifyOnAttendance',
        ruleLabel: 'Auto-Verify on Check-In',
        trigger: 'attendance',
        formId: targetForm?.id,
        formTitle: targetForm?.title,
        affectedCount: 1,
        status: 'success',
        summary: `Promoted ${pName} from Pending to Verified upon Present attendance check-in.`,
      });
    }
    if (isFirestoreConfigured && firebaseUser) {
      saveAdminSubmissionToFirestore(syncedRec, firebaseUser.uid, {
        formTitle: targetForm?.title,
        departmentName: settings.departmentName,
        universityName: settings.universityName,
      }).catch(reportFirestoreWriteError);
      if (targetForm) {
        void syncStudentPortalIndexToFirestore({
          records: [syncedRec],
          forms: [targetForm],
          settings: settingsRef.current,
          workspaceId: activeWorkspaceIdRef.current,
          portalLabel: settingsRef.current.departmentName || settingsRef.current.universityName,
          ownerId: firebaseUser.uid,
        }).catch(() => {});
      }
    }
    if (targetForm) {
      const trigger = shouldAutoDispatchOnRecordTransition(prevRec, syncedRec, targetForm);
      if (trigger.shouldDispatch && trigger.triggerSource) {
        void dispatchCertificateAutomated(targetForm, syncedRec, trigger.triggerSource);
      }
    }
  };

  const handleBulkUpdateRecords = (updatedList: FormRecord[]) => {
    if (updatedList.length === 0) return;
    const prevById = new Map(recordsRef.current.map((r) => [r.id, r]));
    const nowTs = Date.now();
    const updatedMap = new Map<string, FormRecord>();
    let bulkAutoVerifiedCount = 0;
    for (const item of updatedList) {
      lastLocalRecordEditRef.current.set(item.id, nowTs);
      const autoPromoted = shouldAutoVerifyOnAttendanceTransition(
        prevById.get(item.id),
        item,
        settingsRef.current.automation
      );
      if (autoPromoted) bulkAutoVerifiedCount += 1;
      updatedMap.set(item.id, {
        ...item,
        status: autoPromoted ? 'Verified' : item.status,
        syncState: 'Synced',
      });
    }
    if (bulkAutoVerifiedCount > 0) {
      recordAutomationEvent({
        ruleId: 'autoVerifyOnAttendance',
        ruleLabel: 'Auto-Verify on Check-In',
        trigger: 'attendance',
        affectedCount: bulkAutoVerifiedCount,
        status: 'success',
        summary: `Automatically promoted ${bulkAutoVerifiedCount} checked-in participant${bulkAutoVerifiedCount === 1 ? '' : 's'} from Pending to Verified.`,
      });
    }
    setRecords((prev) => prev.map((r) => updatedMap.get(r.id) ?? r));
    if (isFirestoreConfigured && firebaseUser) {
      for (const syncedRec of updatedMap.values()) {
        const targetForm = formsRef.current.find((f) => f.id === syncedRec.formId);
        saveAdminSubmissionToFirestore(syncedRec, firebaseUser.uid, {
          formTitle: targetForm?.title,
          departmentName: settings.departmentName,
          universityName: settings.universityName,
        }).catch(reportFirestoreWriteError);
      }
      void syncStudentPortalIndexToFirestore({
        records: Array.from(updatedMap.values()),
        forms: formsRef.current,
        settings: settingsRef.current,
        workspaceId: activeWorkspaceIdRef.current,
        portalLabel: settingsRef.current.departmentName || settingsRef.current.universityName,
        ownerId: firebaseUser.uid,
      }).catch(() => {});
    }
    // Event-driven Auto-Email trigger for bulk Present / Verified transitions
    for (const syncedRec of updatedMap.values()) {
      const targetForm = formsRef.current.find((f) => f.id === syncedRec.formId);
      if (!targetForm) continue;
      const trigger = shouldAutoDispatchOnRecordTransition(
        prevById.get(syncedRec.id),
        syncedRec,
        targetForm
      );
      if (trigger.shouldDispatch && trigger.triggerSource) {
        void dispatchCertificateAutomated(targetForm, syncedRec, trigger.triggerSource, {
          silentToast: updatedList.length > 2,
        });
      }
    }
  };

  const handleDeleteRecords = (recordIds: string[]) => {
    const removed = records.filter((r) => recordIds.includes(r.id));
    setRecords((prev) => prev.filter((r) => !recordIds.includes(r.id)));
    if (isFirestoreConfigured && firebaseUser) {
      deleteAdminSubmissionsFromFirestore(recordIds).catch(reportFirestoreWriteError);
    }
    showToast(`Deleted ${removed.length} record(s).`, 'info', () => {
      setRecords((prev) => [...removed, ...prev]);
      if (isFirestoreConfigured && firebaseUser) {
        for (const rec of removed) {
          const targetForm = formsRef.current.find((f) => f.id === rec.formId);
          saveAdminSubmissionToFirestore(rec, firebaseUser.uid, {
            formTitle: targetForm?.title,
            departmentName: settings.departmentName,
            universityName: settings.universityName,
          }).catch(reportFirestoreWriteError);
        }
      }
      showToast(`Restored ${removed.length} record(s).`, 'success');
    });
  };

  const handleAddContact = (rawContact: DeptContact) => {
    const contact: DeptContact = {
      ...rawContact,
      id: makeWorkspaceScopedDocId(
        activeWorkspaceIdRef.current,
        rawContact.id,
        PRIMARY_WORKSPACE_ID
      ),
    };
    const normalizedPhone = normalizePhoneForWhatsApp(contact.whatsapp);
    updateDismissedAutoContactKeys([], [contact.id, normalizedPhone]);
    setContacts((prev) => [contact, ...prev]);
    if (isFirestoreConfigured && firebaseUser) {
      saveContactToFirestore(contact, firebaseUser.uid).catch(reportFirestoreWriteError);
    }
  };

  const handleUpdateContact = (updated: DeptContact) => {
    setContacts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    if (isFirestoreConfigured && firebaseUser) {
      saveContactToFirestore(updated, firebaseUser.uid).catch(reportFirestoreWriteError);
    }
  };

  const handleDeleteContact = (id: string) => {
    const existing = contacts.find((c) => c.id === id);
    const normalizedPhone = existing ? normalizePhoneForWhatsApp(existing.whatsapp) : '';
    updateDismissedAutoContactKeys([id, normalizedPhone]);
    setContacts((prev) => prev.filter((c) => c.id !== id));
    if (isFirestoreConfigured && firebaseUser) {
      deleteContactFromFirestore(id).catch(reportFirestoreWriteError);
    }
    showToast('Removed contact from directory.', 'info');
  };

  // Automatically save participant phone numbers & emails from form records into Tools -> Contacts & Share
  useEffect(() => {
    if (!session || hydratedWorkspaceIdRef.current !== session.workspaceId || records.length === 0) {
      return;
    }
    const formMap = new Map(forms.map((f) => [f.id, f]));
    const dismissed = readDismissedAutoContactKeys();
    const existingIds = new Set(contacts.map((c) => c.id));
    const existingPhones = new Set(
      contacts.map((c) => normalizePhoneForWhatsApp(c.whatsapp)).filter(Boolean)
    );

    const newContacts: DeptContact[] = [];
    for (const rec of records) {
      const candidate = buildContactFromRecord(rec, formMap.get(rec.formId) || null);
      if (!candidate) continue;
      const digits = normalizePhoneForWhatsApp(candidate.whatsapp);
      if (
        existingIds.has(candidate.id) ||
        (digits && existingPhones.has(digits)) ||
        dismissed.has(candidate.id) ||
        (digits && dismissed.has(digits))
      ) {
        continue;
      }
      existingIds.add(candidate.id);
      if (digits) existingPhones.add(digits);
      newContacts.push(candidate);
    }

    if (newContacts.length === 0) return;

    setContacts((prev) => {
      const prevIds = new Set(prev.map((c) => c.id));
      const prevPhones = new Set(
        prev.map((c) => normalizePhoneForWhatsApp(c.whatsapp)).filter(Boolean)
      );
      const uniqueAdditions = newContacts.filter((c) => {
        const digits = normalizePhoneForWhatsApp(c.whatsapp);
        return !prevIds.has(c.id) && (!digits || !prevPhones.has(digits));
      });
      return uniqueAdditions.length > 0 ? [...uniqueAdditions, ...prev] : prev;
    });

    if (isFirestoreConfigured && firebaseUser) {
      for (const c of newContacts) {
        if (syncedAutoContactIdsRef.current.has(c.id)) continue;
        syncedAutoContactIdsRef.current.add(c.id);
        saveContactToFirestore(c, firebaseUser.uid).catch(reportFirestoreWriteError);
      }
    }
  }, [records, forms, contacts, session, firebaseUser, reportFirestoreWriteError]);

  const handleAddNote = (rawNote: DeptNote) => {
    const note: DeptNote = {
      ...rawNote,
      id: makeWorkspaceScopedDocId(
        activeWorkspaceIdRef.current,
        rawNote.id,
        PRIMARY_WORKSPACE_ID
      ),
    };
    setNotes((prev) => [note, ...prev]);
    if (isFirestoreConfigured && firebaseUser) {
      saveNoteToFirestore(note, firebaseUser.uid).catch(reportFirestoreWriteError);
    }
  };

  const handleUpdateNote = (updated: DeptNote) => {
    const stamped = { ...updated, updatedAt: new Date().toISOString() };
    setNotes((prev) => prev.map((n) => (n.id === stamped.id ? stamped : n)));
    if (isFirestoreConfigured && firebaseUser) {
      saveNoteToFirestore(stamped, firebaseUser.uid).catch(reportFirestoreWriteError);
    }
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (isFirestoreConfigured && firebaseUser) {
      deleteNoteFromFirestore(id).catch(reportFirestoreWriteError);
    }
    showToast('Deleted note.', 'info');
  };

  // Backup Export / Import
  const handleExportBackup = () => {
    const backup: AppStateBackup = {
      version: 2,
      exportedAt: new Date().toISOString(),
      workspaceName: `${settings.universityName} - ${settings.departmentName}`,
      forms,
      records,
      contacts,
      notes,
      settings,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const fileName = `orgos_backup_${new Date().toISOString().slice(0, 10)}.json`;
    void saveOrShareBlob(blob, fileName, 'Workspace JSON Backup');
    showToast('Exported complete workspace JSON backup.', 'success');
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const parsed = parseBackupJson(jsonText);
      setForms(parsed.forms);
      setRecords(parsed.records);
      setContacts(parsed.contacts);
      setNotes(parsed.notes);
      setSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
      const nextId = resolveGlobalSelectedFormId({
        forms: parsed.forms,
        persistedFormId: readPersistedSelectedFormId(activeWorkspaceIdRef.current),
      });
      setSelectedFormId(nextId);
      showToast('Restored workspace data from JSON backup.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid backup file.', 'error');
    }
  };

  // === Global Persistent Selected Form Reconciliation Across All Views ===
  const currentWorkspaceScopeId = session?.workspaceId || PRIMARY_WORKSPACE_ID;

  useEffect(() => {
    if (forms.length === 0) return;
    const reconciled = resolveGlobalSelectedFormId({
      forms,
      currentSelectedFormId: selectedFormId,
      persistedFormId: readPersistedSelectedFormId(currentWorkspaceScopeId),
    });
    if (reconciled && reconciled !== selectedFormId) {
      savePersistedSelectedFormId(currentWorkspaceScopeId, reconciled);
      setSelectedFormIdState(reconciled);
    }
  }, [forms, currentWorkspaceScopeId, selectedFormId]);

  // === Lifted Student Queries & Form Email Threads + Live Notifications + Offline Sync ===
  const [formEmailThreads, setFormEmailThreads] = useState<FormEmailThread[]>(() =>
    loadLocalFormEmails(PRIMARY_WORKSPACE_ID)
  );
  const [focusedQueryThreadId, setFocusedQueryThreadId] = useState<string>('');
  const [brevoStatusSummary, setBrevoStatusSummary] = useState<BrevoStatusResponse | null>(null);
  const [notificationReadState, setNotificationReadState] = useState<NotificationReadState>(() =>
    loadNotificationState(PRIMARY_WORKSPACE_ID)
  );
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.localStorage.getItem('deptos_browser_alerts_v1') === '1' &&
        typeof window.Notification !== 'undefined' &&
        window.Notification.permission === 'granted'
      );
    } catch {
      return false;
    }
  });
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(
    () => loadOfflineCheckInQueue().length + loadOfflineQueryQueue().length
  );
  const seenOpenQueryIdsRef = useRef<Set<string>>(new Set());
  const queriesHydratedOnceRef = useRef<boolean>(false);

  const formIdSetForInbox = useMemo(() => new Set(forms.map((f) => f.id)), [forms]);

  useEffect(() => {
    setFormEmailThreads(loadLocalFormEmails(currentWorkspaceScopeId));
    setNotificationReadState(loadNotificationState(currentWorkspaceScopeId));
    queriesHydratedOnceRef.current = false;
  }, [currentWorkspaceScopeId]);

  useEffect(() => {
    if (!session || staffSession) return;
    const unsub = subscribeToFormEmails(
      formIdSetForInbox,
      currentWorkspaceScopeId,
      (cloudThreads) => {
        setFormEmailThreads((prevLocal) => {
          const mergedMap = new Map<string, FormEmailThread>();
          for (const t of prevLocal) mergedMap.set(t.id, t);
          for (const t of cloudThreads) mergedMap.set(t.id, t);
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt)
          );
          saveLocalFormEmails(merged, currentWorkspaceScopeId);
          return merged;
        });
      }
    );
    return () => unsub();
  }, [session, staffSession, formIdSetForInbox, currentWorkspaceScopeId]);

  // Fetch Brevo mail status once per admin session so Queries Inbox & Notifications reflect live sender status
  const isAdminSessionActive = Boolean(session) && !staffSession;
  useEffect(() => {
    if (!isAdminSessionActive) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let cancelled = false;
    void fetchBrevoStatus(false)
      .then((st) => {
        if (!cancelled) setBrevoStatusSummary(st);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAdminSessionActive, session?.workspaceId]);

  // Auto-flush offline student queries when coming online & track pending offline queue count
  useEffect(() => {
    const refreshPending = () => {
      setPendingOfflineCount(loadOfflineCheckInQueue().length + loadOfflineQueryQueue().length);
    };
    const flushNow = async () => {
      const res = await flushOfflineStudentQueriesToCloud();
      refreshPending();
      if (res.syncedCount > 0) {
        showToast(
          `Synced ${res.syncedCount} offline student quer${res.syncedCount === 1 ? 'y' : 'ies'} to cloud.`,
          'success'
        );
      }
    };
    refreshPending();
    void flushNow();
    window.addEventListener('online', flushNow);
    window.addEventListener('focus', refreshPending);
    const interval = window.setInterval(refreshPending, 15000);
    return () => {
      window.removeEventListener('online', flushNow);
      window.removeEventListener('focus', refreshPending);
      window.clearInterval(interval);
    };
  }, [showToast]);

  const handleUpsertFormEmailThread = useCallback(
    async (thread: FormEmailThread, isNew = false) => {
      setFormEmailThreads((prev) => {
        const next = [thread, ...prev.filter((t) => t.id !== thread.id)].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt)
        );
        saveLocalFormEmails(next, currentWorkspaceScopeId);
        return next;
      });
      if (isNew) {
        await saveFormEmailThreadToCloud(thread, firebaseUser?.uid);
      } else {
        const updated = await updateFormEmailThreadInCloud(thread);
        if (!updated) {
          await saveFormEmailThreadToCloud(thread, firebaseUser?.uid);
        }
      }
    },
    [currentWorkspaceScopeId, firebaseUser?.uid]
  );

  const handleDeleteFormEmailThread = useCallback(
    async (threadId: string) => {
      setFormEmailThreads((prev) => {
        const next = prev.filter((t) => t.id !== threadId);
        saveLocalFormEmails(next, currentWorkspaceScopeId);
        return next;
      });
      await deleteFormEmailThreadFromCloud(threadId);
    },
    [currentWorkspaceScopeId]
  );

  const handleClearFormEmailThreads = useCallback(
    async (scope: 'sent' | 'resolved' | 'all'): Promise<number> => {
      let removedThreads: FormEmailThread[] = [];
      setFormEmailThreads((prev) => {
        const toRemove = prev.filter((t) => {
          if (scope === 'all') return true;
          if (scope === 'sent') return t.direction === 'outbound';
          return t.direction === 'inbound' && t.status === 'resolved';
        });
        removedThreads = toRemove;
        const removeIds = new Set(toRemove.map((t) => t.id));
        const remaining = prev.filter((t) => !removeIds.has(t.id));
        saveLocalFormEmails(remaining, currentWorkspaceScopeId);
        return remaining;
      });
      if (removedThreads.length > 0) {
        await Promise.allSettled(
          removedThreads.map((t) => deleteFormEmailThreadFromCloud(t.id))
        );
      }
      return removedThreads.length;
    },
    [currentWorkspaceScopeId]
  );

  const openStudentQueries = useMemo(
    () =>
      formEmailThreads
        .filter((t) => t.direction === 'inbound' && t.status !== 'resolved')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [formEmailThreads]
  );

  const sentEmailCount = useMemo(
    () => formEmailThreads.filter((t) => t.direction === 'outbound').length,
    [formEmailThreads]
  );

  const resolvedQueryCount = useMemo(
    () =>
      formEmailThreads.filter((t) => t.direction === 'inbound' && t.status === 'resolved').length,
    [formEmailThreads]
  );

  // Fire native browser alert when a brand-new student query arrives
  useEffect(() => {
    const currentOpenIds = new Set(openStudentQueries.map((q) => q.id));
    if (!queriesHydratedOnceRef.current) {
      seenOpenQueryIdsRef.current = currentOpenIds;
      queriesHydratedOnceRef.current = true;
      return;
    }
    const newlyArrived = openStudentQueries.filter((q) => !seenOpenQueryIdsRef.current.has(q.id));
    seenOpenQueryIdsRef.current = currentOpenIds;
    if (newlyArrived.length > 0 && !staffSession) {
      const latest = newlyArrived[0];
      showToast(
        `New student query from ${latest.senderName || 'Student'} (${latest.formTitle})`,
        'info'
      );
      if (
        browserAlertsEnabled &&
        typeof window !== 'undefined' &&
        typeof window.Notification !== 'undefined' &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(`New Query — ${latest.formTitle}`, {
            body: `${latest.senderName || 'Student'}: ${latest.bodyText.slice(0, 120)}`,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // Ignore notification sandbox errors
        }
      }
    }
  }, [openStudentQueries, browserAlertsEnabled, staffSession, showToast]);

  const workspaceNotifications = useMemo(
    () =>
      buildWorkspaceNotifications({
        forms,
        records,
        emailThreads: formEmailThreads,
        readState: notificationReadState,
        offlineQueueCount: pendingOfflineCount,
        senderWarning: brevoStatusSummary?.senderWarning || '',
        senderAccountMismatch: Boolean(brevoStatusSummary?.accountMismatch),
      }),
    [
      forms,
      records,
      formEmailThreads,
      notificationReadState,
      pendingOfflineCount,
      brevoStatusSummary?.senderWarning,
      brevoStatusSummary?.accountMismatch,
    ]
  );

  const handleMarkNotificationRead = useCallback(
    (id: string) => {
      setNotificationReadState((prev) => {
        if (prev.readIds.includes(id)) return prev;
        const next: NotificationReadState = {
          ...prev,
          readIds: [...prev.readIds, id].slice(-300),
        };
        saveNotificationState(currentWorkspaceScopeId, next);
        return next;
      });
    },
    [currentWorkspaceScopeId]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotificationReadState((prev) => {
      const allIds = Array.from(
        new Set([...prev.readIds, ...workspaceNotifications.map((n) => n.id)])
      ).slice(-300);
      const next: NotificationReadState = { ...prev, readIds: allIds };
      saveNotificationState(currentWorkspaceScopeId, next);
      return next;
    });
  }, [currentWorkspaceScopeId, workspaceNotifications]);

  const handleDismissNotification = useCallback(
    (id: string) => {
      setNotificationReadState((prev) => {
        const next: NotificationReadState = {
          readIds: Array.from(new Set([...prev.readIds, id])).slice(-300),
          dismissedIds: Array.from(new Set([...prev.dismissedIds, id])).slice(-300),
        };
        saveNotificationState(currentWorkspaceScopeId, next);
        return next;
      });
    },
    [currentWorkspaceScopeId]
  );

  const handleDismissAllNotifications = useCallback(() => {
    setNotificationReadState((prev) => {
      const allIds = workspaceNotifications.map((n) => n.id);
      const next: NotificationReadState = {
        readIds: Array.from(new Set([...prev.readIds, ...allIds])).slice(-300),
        dismissedIds: Array.from(new Set([...prev.dismissedIds, ...allIds])).slice(-300),
      };
      saveNotificationState(currentWorkspaceScopeId, next);
      return next;
    });
    showToast('Cleared notification alerts.', 'info');
  }, [currentWorkspaceScopeId, workspaceNotifications, showToast]);

  const handleToggleBrowserAlerts = useCallback(async () => {
    if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
      showToast('Browser notifications are not supported on this device.', 'warning');
      return;
    }
    if (browserAlertsEnabled) {
      setBrowserAlertsEnabled(false);
      try {
        window.localStorage.setItem('deptos_browser_alerts_v1', '0');
      } catch {}
      showToast('Paused device notifications.', 'info');
      return;
    }
    try {
      const perm =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission();
      if (perm === 'granted') {
        setBrowserAlertsEnabled(true);
        try {
          window.localStorage.setItem('deptos_browser_alerts_v1', '1');
        } catch {}
        showToast('Device notifications enabled for incoming student queries!', 'success');
      } else {
        showToast('Notification permission was declined by your browser.', 'warning');
      }
    } catch {
      showToast('Could not enable device notifications in this browser.', 'warning');
    }
  }, [browserAlertsEnabled, showToast]);

  const handleSelectNotification = useCallback(
    (item: WorkspaceNotificationItem) => {
      if (item.formId && forms.some((f) => f.id === item.formId)) {
        setSelectedFormId(item.formId);
      }
      if (item.target === 'query_inbox') {
        if (item.threadId) setFocusedQueryThreadId(item.threadId);
        navigateTab('queries');
        return;
      }
      if (item.target === 'records_review') {
        setExternalRecordFilter({
          formId: item.formId,
          statusFilter: item.title.toLowerCase().includes('flagged') ? 'Flagged' : 'Pending',
          explanation: item.title,
        });
        navigateTab('records');
        return;
      }
      if (item.target === 'records_duplicates') {
        setExternalRecordFilter({
          formId: item.formId,
          duplicatesOnly: true,
          explanation: item.title,
        });
        navigateTab('records');
        return;
      }
      if (item.target === 'attendance') {
        navigateTab('attendance');
        return;
      }
      if (item.target === 'forms') {
        setFormsLaunchTab('preview');
        setFormsLaunchTrigger((n) => n + 1);
        navigateTab('forms');
        return;
      }
      if (item.target === 'bulk_email') {
        setQueriesSubTab('broadcast');
        navigateTab('queries');
        return;
      }
      if (item.target === 'settings') {
        navigateTab('settings');
      }
    },
    [forms, navigateTab, setSelectedFormId]
  );

  // Smoothly scroll and momentarily highlight any navigated feature or setting section
  const scrollToSearchTarget = useCallback((targetKey: string) => {
    const attemptScroll = (retriesLeft: number) => {
      const el = document.querySelector<HTMLElement>(`[data-search-target="${targetKey}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('ring-2', 'ring-[var(--brand-primary)]', 'ring-offset-2', 'transition-shadow');
        window.setTimeout(() => {
          el.classList.remove('ring-2', 'ring-[var(--brand-primary)]', 'ring-offset-2');
        }, 1800);
        return;
      }
      if (retriesLeft > 0) {
        window.setTimeout(() => attemptScroll(retriesLeft - 1), 120);
      }
    };
    window.setTimeout(() => attemptScroll(6), 140);
  }, []);

  // Searchable catalog of every app feature, tool, action button, and Settings section
  const workspaceSearchFeatures = useMemo<WorkspaceFeatureItem[]>(() => {
    const items: WorkspaceFeatureItem[] = [
      {
        id: 'feature-payment-manager',
        title: 'Payment Manager & Quick Pay',
        subtitle: 'Set event fee, 1-tap Mark Paid checklist, EasyPaisa/JazzCash/Cash, proof review & export',
        category: 'Feature',
        locationLabel: 'Records → Payment Manager',
        keywords: [
          'payment',
          'fee',
          'fees',
          'paid',
          'unpaid',
          'refund',
          'easypaisa',
          'jazzcash',
          'cash',
          'bank',
          'slip',
          'receipt',
          'quick pay',
          'pkr',
          'money',
          'collection',
        ],
      },
      {
        id: 'feature-create-form',
        title: 'Form Builder & Field Editor',
        subtitle: 'Create or customize registration forms, fields, payment fee settings, and quotas',
        category: 'Feature',
        locationLabel: 'Forms → Editor',
        keywords: ['create form', 'new form', 'builder', 'fields', 'editor', 'registration form', 'quota'],
      },
      {
        id: 'feature-certificates',
        title: 'Certificate Studio & Verification',
        subtitle: 'Design event certificates, upload templates, and batch export or dispatch PDFs',
        category: 'Feature',
        locationLabel: 'Forms → Certificates',
        keywords: ['certificate', 'certificates', 'pdf', 'template', 'award', 'badge', 'diploma', 'verify'],
      },
      {
        id: 'feature-import-file',
        title: 'Import Excel, CSV, PDF or Google Form',
        subtitle: 'Auto-detect columns and timestamps from Excel spreadsheets, CSV files, or Google Forms',
        category: 'Action',
        locationLabel: 'Universal File Importer',
        keywords: [
          'import',
          'upload',
          'excel',
          'xlsx',
          'csv',
          'google form',
          'sheet',
          'spreadsheet',
          'timestamp',
          'migrate',
        ],
      },
      {
        id: 'feature-export-report',
        title: 'Export Sheet, PDF Report & Attendance List',
        subtitle: 'Download participant records as Excel, CSV, printable PDF, or payment sheet',
        category: 'Action',
        locationLabel: 'Export Center',
        keywords: ['export', 'download', 'pdf', 'excel', 'report', 'sheet', 'print', 'csv'],
      },
      {
        id: 'feature-attendance',
        title: 'Attendance Sessions & Check-In',
        subtitle: 'Create sessions, mark Present/Absent/Late, and scan QR codes at the gate',
        category: 'Feature',
        locationLabel: 'Attendance Tab',
        keywords: ['attendance', 'present', 'absent', 'late', 'check in', 'checkin', 'session', 'roll call'],
      },
      {
        id: 'feature-queries-inbox',
        title: 'Student Queries & Support Inbox',
        subtitle: 'Read and reply to student messages submitted via ?query= links',
        category: 'Feature',
        locationLabel: 'Queries Tab',
        keywords: ['query', 'queries', 'inbox', 'messages', 'student question', 'support', 'reply', 'helpdesk'],
      },
      {
        id: 'feature-email-broadcast',
        title: 'Email Broadcast & Participant Announcements',
        subtitle: 'Send announcements, QR passes, certificates, or reminders to form participants',
        category: 'Feature',
        locationLabel: 'Queries → Email Broadcast',
        keywords: ['email', 'broadcast', 'send email', 'mail', 'newsletter', 'announcement', 'bulk email'],
      },
      {
        id: 'feature-automation',
        title: 'Hands-Free Event Automation (Autopilot)',
        subtitle: 'Auto-close expired or full forms, auto-email registration passes, auto-verify check-ins, and send reminders',
        category: 'Tool',
        locationLabel: 'Tools → Automation',
        keywords: ['automation', 'autopilot', 'auto', 'schedule', 'auto close', 'auto verify', 'reminder', 'workflow'],
      },
      {
        id: 'feature-qr-scanner',
        title: 'QR Verification Scanner',
        subtitle: 'Scan participant QR entry passes with live camera for instant verification',
        category: 'Tool',
        locationLabel: 'Tools → QR Scanner',
        keywords: ['qr', 'scan', 'scanner', 'camera', 'verify', 'pass', 'ticket', 'gate'],
      },
      {
        id: 'feature-page-scanner',
        title: 'Camera Page-to-Table Scanner',
        subtitle: 'Capture printed attendance or registration sheets with camera OCR',
        category: 'Tool',
        locationLabel: 'Tools → Page Scanner',
        keywords: ['ocr', 'page scanner', 'paper', 'sheet scanner', 'photo', 'camera table'],
      },
      {
        id: 'feature-contacts',
        title: 'Contacts & Share Directory',
        subtitle: 'Manage department contacts, phone numbers, WhatsApp links, and share cards',
        category: 'Tool',
        locationLabel: 'Tools → Contacts & Share',
        keywords: ['contacts', 'phone', 'whatsapp', 'directory', 'share', 'faculty', 'staff numbers'],
      },
      {
        id: 'feature-notes',
        title: 'Quick Admin Notes & Checklists',
        subtitle: 'Pinned department notes, event checklists, and quick reminders',
        category: 'Tool',
        locationLabel: 'Tools → Quick Notes',
        keywords: ['notes', 'checklist', 'memo', 'todo', 'reminder', 'scratchpad'],
      },
      {
        id: 'feature-logs',
        title: 'Activity Logs, Audit Trail & Devices',
        subtitle: 'Inspect login history, active devices, and staff actions across the portal',
        category: 'Feature',
        locationLabel: 'Logs Tab',
        keywords: ['logs', 'audit', 'activity', 'history', 'devices', 'sessions', 'security log'],
      },
      {
        id: 'setting-branding',
        title: 'University & Department Branding, Logo & Theme',
        subtitle: 'Customize university name, department title, official logo, and accent color',
        category: 'Setting',
        locationLabel: 'Settings → Branding',
        keywords: ['branding', 'logo', 'theme', 'color', 'accent', 'university name', 'department name', 'appearance'],
      },
      {
        id: 'setting-cloud-session',
        title: 'Cloud Sync & Account Session',
        subtitle: 'Check Firestore cloud sync status, force refresh, or sign out',
        category: 'Setting',
        locationLabel: 'Settings → Cloud & Session',
        keywords: ['cloud', 'sync', 'firestore', 'account', 'session', 'sign out', 'logout'],
      },
      {
        id: 'setting-app-lock',
        title: 'App Lock, Security PIN & Biometrics',
        subtitle: 'Enable 4-digit PIN lock or fingerprint/face unlock for admin privacy',
        category: 'Setting',
        locationLabel: 'Settings → App Lock',
        keywords: ['pin', 'lock', 'password', 'security', 'fingerprint', 'biometric', 'privacy'],
      },
      {
        id: 'setting-staff-access',
        title: 'Delegated Staff Access & Roles',
        subtitle: 'Create Attendance, Form Creator, or Coordinator staff accounts and access codes',
        category: 'Setting',
        locationLabel: 'Settings → Staff Access',
        keywords: ['staff', 'roles', 'delegate', 'permissions', 'team', 'coordinator', 'sub admin'],
      },
      {
        id: 'setting-announcements',
        title: 'Global Department Announcements',
        subtitle: 'Post pinned notices and updates visible on department dashboards',
        category: 'Setting',
        locationLabel: 'Settings → Announcements',
        keywords: ['announcement', 'notice', 'banner', 'bulletin'],
      },
      {
        id: 'setting-backup',
        title: 'JSON Backup & Workspace Restore',
        subtitle: 'Download complete JSON backup or restore all forms and records from file',
        category: 'Setting',
        locationLabel: 'Settings → Backup & Restore',
        keywords: ['backup', 'restore', 'json', 'export data', 'recovery', 'archive'],
      },
      {
        id: 'setting-storage-logs',
        title: 'Storage Manager, Clear Logs & Offline Cache',
        subtitle: 'View device storage usage, clear old logs or email inbox threads, and save offline snapshot',
        category: 'Setting',
        locationLabel: 'Settings → Storage & Offline',
        keywords: ['storage', 'clear logs', 'clear inbox', 'cleanup', 'cache', 'offline', 'quota', 'delete logs', 'memory'],
      },
      {
        id: 'setting-install-app',
        title: 'Install Mobile App & Offline Mode (PWA)',
        subtitle: 'Install UETMEvents on phone or desktop home screen for full offline data access',
        category: 'Setting',
        locationLabel: 'Settings → Mobile App Install',
        keywords: ['install', 'pwa', 'mobile app', 'phone', 'android', 'ios', 'home screen', 'offline app'],
      },
    ];

    if (!staffSession && !departmentSession) {
      items.push({
        id: 'feature-university-portals',
        title: 'University Department Portals & Executive Hub',
        subtitle: 'Create, inspect, and switch across all university department portals',
        category: 'Feature',
        locationLabel: 'University Tab',
        keywords: ['university', 'departments', 'portals', 'super admin', 'campus', 'executive'],
      });
    }

    return items;
  }, [departmentSession, staffSession]);

  const handleSelectSearchFeature = useCallback(
    (feature: WorkspaceFeatureItem) => {
      switch (feature.id) {
        case 'feature-payment-manager':
          if (!selectedFormId && forms[0]) setSelectedFormId(forms[0].id);
          setExternalRecordFilter(null);
          navigateTab('records');
          scrollToSearchTarget('payment-manager');
          break;
        case 'feature-create-form':
          setFormsLaunchTab('editor');
          setFormsLaunchTrigger((n) => n + 1);
          navigateTab('forms');
          break;
        case 'feature-certificates':
          setFormsLaunchTab('certificates');
          setFormsLaunchTrigger((n) => n + 1);
          navigateTab('forms');
          break;
        case 'feature-import-file':
          setFileImporterOpen(true);
          break;
        case 'feature-export-report': {
          const targetFormId = selectedFormId || forms[0]?.id || null;
          if (targetFormId) {
            setExportFormId(targetFormId);
          } else {
            showToast('Create or import a form first to export reports.', 'info');
            navigateTab('forms');
          }
          break;
        }
        case 'feature-attendance':
          navigateTab('attendance');
          break;
        case 'feature-queries-inbox':
          setQueriesSubTab('inbox');
          navigateTab('queries');
          break;
        case 'feature-email-broadcast':
          setQueriesSubTab('broadcast');
          navigateTab('queries');
          break;
        case 'feature-automation':
          setToolsSubTab('automation');
          navigateTab('tools');
          break;
        case 'feature-qr-scanner':
          setToolsSubTab('qr-scanner');
          navigateTab('tools');
          break;
        case 'feature-page-scanner':
          setToolsSubTab('page-scanner');
          navigateTab('tools');
          break;
        case 'feature-contacts':
          setToolsSubTab('contacts');
          navigateTab('tools');
          break;
        case 'feature-notes':
          setToolsSubTab('notes');
          navigateTab('tools');
          break;
        case 'feature-logs':
          navigateTab('logs');
          break;
        case 'feature-university-portals':
          navigateTab('university');
          break;
        case 'setting-branding':
          navigateTab('settings');
          scrollToSearchTarget('settings-branding');
          break;
        case 'setting-cloud-session':
          navigateTab('settings');
          scrollToSearchTarget('settings-cloud-session');
          break;
        case 'setting-app-lock':
          navigateTab('settings');
          scrollToSearchTarget('settings-app-lock');
          break;
        case 'setting-staff-access':
          navigateTab('settings');
          scrollToSearchTarget('settings-staff-access');
          break;
        case 'setting-announcements':
          navigateTab('settings');
          scrollToSearchTarget('settings-announcements');
          break;
        case 'setting-backup':
          navigateTab('settings');
          scrollToSearchTarget('settings-backup');
          break;
        case 'setting-storage-logs':
          navigateTab('settings');
          scrollToSearchTarget('settings-storage-logs');
          break;
        case 'setting-install-app':
          navigateTab('settings');
          scrollToSearchTarget('settings-install-app');
          break;
        default:
          navigateTab('home');
          break;
      }
    },
    [forms, navigateTab, scrollToSearchTarget, selectedFormId, setSelectedFormId, showToast]
  );

  const handleSaveOfflineSnapshotNow = useCallback(async () => {
    try {
      await OrgDB.saveWorkspaceData({
        workspaceId: currentWorkspaceScopeId,
        forms: formsRef.current,
        records: recordsRef.current,
        contacts: contactsRef.current,
        notes: notesRef.current,
        settings: settingsRef.current,
        updatedAt: new Date().toISOString(),
      });
      saveLocalFormEmails(formEmailThreads, currentWorkspaceScopeId);
      recordLastOfflineBackup();
      showToast('Full workspace copy saved locally for 100% offline access.', 'success');
    } catch {
      showToast('Could not save offline copy to device storage.', 'error');
    }
  }, [currentWorkspaceScopeId, formEmailThreads, showToast]);

  const handleSyncOfflineQueuesNow = useCallback(async () => {
    const qRes = await flushOfflineStudentQueriesToCloud();
    setPendingOfflineCount(loadOfflineCheckInQueue().length + loadOfflineQueryQueue().length);
    if (isFirestoreConfigured && firebaseUser) {
      await handleSyncFirestoreNow();
    } else if (qRes.syncedCount > 0) {
      showToast(`Synced ${qRes.syncedCount} offline item(s) to cloud.`, 'success');
    } else {
      showToast('Offline queues checked.', 'info');
    }
  }, [firebaseUser, handleSyncFirestoreNow, showToast]);

  // === Boot Loader ===
  if (booting) {
    const bootMode = resolveBootLoadingMode({
      hasPublicForm: Boolean(publicParams),
      hasVerifyPass: Boolean(verifyParams),
      hasQueryDesk: Boolean(queryParams),
    });
    const bootSettings: DeptSettings =
      bootMode === 'workspace' || bootMode === 'auth'
        ? { ...settings, departmentName: '' }
        : settings;
    return (
      <BrandingProvider settings={bootSettings} onUpdateSettings={() => {}}>
        <SystemLoadingScreen mode={bootMode} settings={bootSettings} />
      </BrandingProvider>
    );
  }

  // === Public Student Query Desk (?query=<formId>&org=<wsId>) ===
  if (queryParams) {
    return (
      <Suspense
        fallback={
          <BrandingProvider settings={settings} onUpdateSettings={() => {}}>
            <SystemLoadingScreen mode="query" settings={settings} />
          </BrandingProvider>
        }
      >
        <PublicQueryPortal
          formId={queryParams.formId}
          orgId={queryParams.orgId}
          initialName={queryParams.name}
          initialEmail={queryParams.email}
        />
      </Suspense>
    );
  }

  // === Dedicated One-Tap Student Self-Service Portal (?portal=student) ===
  if (studentPortalOpen) {
    const portalUniName =
      universityRegistry.universityBranding.universityName || settings.universityName;
    const portalUniLogo =
      universityRegistry.universityBranding.universityLogoDataUrl ||
      settings.universityLogoDataUrl ||
      settings.logoDataUrl;
    const portalShortName = computeUniversityShortName(
      portalUniName,
      universityRegistry.universityBranding.universityShortName || settings.universityShortName
    );
    const portalBrandSettings: DeptSettings = {
      ...settings,
      universityName: portalUniName,
      universityShortName: portalShortName,
      universityLogoDataUrl: portalUniLogo,
      departmentName: '',
    };
    return (
      <BrandingProvider settings={portalBrandSettings} onUpdateSettings={() => {}}>
        <StudentSelfServicePortal
          universityName={portalUniName}
          universityLogoUrl={portalUniLogo}
          appShortName={portalShortName}
          sources={studentPortalSources}
          isLoadingSources={loadingCrossWorkspaces}
          firebaseAuthReady={firebaseAuthReady}
          firebaseUserId={firebaseUser?.uid || null}
          initialQuery={studentPortalInitialQuery}
          onExitToLogin={handleCloseStudentPortal}
          onToast={showToast}
        />
      </BrandingProvider>
    );
  }

  // === Public QR Verification Pass Screen (?verify=<recordId>&code=<code>&org=<wsId>) ===
  if (verifyParams) {
    const wsData = verifyResolved?.workspaceData;
    const matchedRecord = verifyResolved?.record || null;
    const matchedForm = verifyResolved?.form || null;
    const verifySettings = wsData ? { ...DEFAULT_SETTINGS, ...wsData.settings } : settings;
    const expectedCode = matchedRecord
      ? getRecordVerificationCode(matchedRecord, verifySettings.refPrefix)
      : '';
    const codeValid =
      Boolean(matchedRecord) &&
      (!verifyParams.code || verifyParams.code.toUpperCase() === expectedCode.toUpperCase());

    return (
      <BrandingProvider settings={verifySettings} onUpdateSettings={() => {}}>
        <div className="min-h-screen bg-[#F8FAFC] py-8 px-4">
          <div className="max-w-xl mx-auto rounded-[28px] bg-white border border-slate-200 shadow-lg overflow-hidden">
            <div className="h-2 bg-[var(--brand-primary)]" />
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-12 h-12 rounded-2xl border border-[var(--brand-border)] bg-[var(--brand-soft-bg)] p-1 flex items-center justify-center shrink-0">
                    {(verifySettings.universityLogoDataUrl || verifySettings.logoDataUrl) ? (
                      <img
                        src={verifySettings.universityLogoDataUrl || verifySettings.logoDataUrl}
                        alt={`${verifySettings.universityName} logo`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <ShieldCheck className="w-6 h-6 text-[var(--brand-primary)]" />
                    )}
                    {verifySettings.logoDataUrl &&
                      verifySettings.universityLogoDataUrl &&
                      verifySettings.logoDataUrl !== verifySettings.universityLogoDataUrl && (
                        <img
                          src={verifySettings.logoDataUrl}
                          alt={`${verifySettings.departmentName} crest`}
                          className="w-5 h-5 rounded-full bg-white border border-slate-200 p-0.5 object-contain absolute -bottom-1 -right-1 shadow-xs"
                        />
                      )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[var(--brand-text-on-soft)] truncate">
                      {verifySettings.universityName}
                    </p>
                    <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                      {verifySettings.departmentName}
                    </h1>
                  </div>
                </div>
              </div>

              {matchedRecord && matchedForm && codeValid ? (
                (() => {
                  const verifyCertMode = resolveCertificateFormMode(matchedForm);
                  const isDedicatedCertForm = verifyCertMode !== 'standard';
                  const hasCertTemplate = hasUploadedCertificateTemplate(
                    matchedForm.certificateConfig,
                    matchedForm.id
                  );
                  const showCertificateClaimPanel =
                    isDedicatedCertForm ||
                    (Boolean(matchedForm.certificateConfig?.enabled) && hasCertTemplate);
                  const autoDownloadCertOnScan =
                    verifyCertMode === 'registered_qr' ||
                    (showCertificateClaimPanel &&
                      matchedForm.certificateConfig?.autoDownloadOnPersonalQr !== false);
                  const verifyQueryUrl = `/?query=${encodeURIComponent(matchedForm.id)}${verifyParams.orgId ? `&org=${encodeURIComponent(verifyParams.orgId)}` : ''}`;

                  return (
                    <div className="space-y-4">
                      <div className="rounded-2xl bg-[var(--brand-soft-bg)] border border-[var(--brand-border)] p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] text-white flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">
                            Official Entry Verified ({matchedRecord.status})
                          </p>
                          <p className="text-xs font-mono-tabular text-[var(--brand-text-on-soft)] truncate">
                            {expectedCode}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-slate-500">Event / Form</p>
                        <p className="text-base font-bold text-slate-900">{matchedForm.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {matchedForm.venue}
                          {matchedForm.deadline ? ` · ${matchedForm.deadline}` : ''}
                        </p>
                      </div>

                      {/* Direct Type 1 Personal QR Certificate Delivery (PDF, PNG, ZIP & Email) */}
                      {showCertificateClaimPanel && (
                        <PersonalQrCertificatePanel
                          form={matchedForm}
                          record={matchedRecord}
                          settings={verifySettings}
                          autoDownload={autoDownloadCertOnScan}
                          queryUrl={verifyQueryUrl}
                        />
                      )}

                      {matchedRecord.certificateId && !showCertificateClaimPanel && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                            <Award className="w-4 h-4 text-[var(--brand-primary)]" />
                            Certificate ID
                          </span>
                          <span className="font-mono-tabular font-bold text-slate-900">
                            {matchedRecord.certificateId}
                          </span>
                        </div>
                      )}

                      {matchedRecord.attachments && matchedRecord.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {matchedRecord.attachments.map((att) => (
                            <img
                              key={att.id}
                              src={att.dataUrl}
                              alt={att.name}
                              className="w-20 h-20 rounded-2xl object-cover border border-slate-200"
                            />
                          ))}
                        </div>
                      )}

                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {matchedForm.fields
                          .filter(
                            (f) => !isPrivateStudentDisplayField(f, matchedRecord.data[f.id])
                          )
                          .map((f) => (
                            <div key={f.id} className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2">
                              <dt className="text-[11px] text-slate-500">{f.label}</dt>
                              <dd className="text-xs font-semibold text-slate-900 mt-0.5">
                                {matchedRecord.data[f.id] || '—'}
                              </dd>
                            </div>
                          ))}
                      </dl>

                      {/* Entry Pass Download Buttons — NEVER rendered on dedicated Certificate Forms */}
                      {!isDedicatedCertForm && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              void downloadEntryVerificationPng(
                                matchedForm,
                                matchedRecord,
                                verifySettings,
                                window.location.origin
                              )
                            }
                            className="w-full min-h-[46px] rounded-2xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            Download Badge (PNG)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void downloadEntryVerificationPdf(
                                matchedForm,
                                matchedRecord,
                                verifySettings,
                                window.location.origin
                              )
                            }
                            className="w-full min-h-[46px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            Download Pass (PDF)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="rounded-2xl bg-red-50 border border-red-200 p-5 text-center space-y-2">
                  <p className="text-sm font-bold text-red-800">Verification Entry Not Found</p>
                  <p className="text-xs text-red-700">
                    This QR verification code could not be matched to an active entry on this device.
                  </p>
                </div>
              )}
              <footer className="pt-3 border-t border-slate-100">
                <StudioCreditBadge context="badge" align="center" />
              </footer>
            </div>
          </div>
        </div>
      </BrandingProvider>
    );
  }

  // === Public Standalone Fillable Form Screen (?form=<id>&org=<wsId>) ===
  if (publicParams) {
    const publicWs = publicResolved?.workspaceData;
    const publicForm = publicResolved?.form || null;
    const publicSettings = publicWs ? { ...DEFAULT_SETTINGS, ...publicWs.settings } : settings;
    const publicFormRecords =
      publicWs && publicForm ? publicWs.records.filter((r) => r.formId === publicForm.id) : [];
    const publicQuotaCounts = publicForm
      ? computeQuotaCounts(publicForm, publicFormRecords, publicForm.liveQuotaCounts)
      : null;
    const effectivePublicCount = publicResolved?.fromServer
      ? Math.max(
          publicResolved.serverSubmissionCount ?? 0,
          publicQuotaCounts?.total ?? 0,
          publicFormRecords.length
        )
      : Math.max(publicQuotaCounts?.total ?? 0, publicFormRecords.length);
    const availability = publicForm
      ? evaluateFormAvailability(
          publicForm,
          publicResolved?.fromServer && effectivePublicCount > publicFormRecords.length
            ? Array.from({ length: effectivePublicCount }, (_, i) => ({
                id: `cnt-${i}`,
                formId: publicForm.id,
                submittedAt: '',
                status: 'Pending' as const,
                syncState: 'Synced' as const,
                data: {},
              }))
            : publicFormRecords,
          publicNowMs,
          publicQuotaCounts
        )
      : null;
    const claimBehavior = resolveInstantClaimBehavior(publicForm);
    const claimCountdown = formatClaimCountdown(publicForm?.closeAt, publicNowMs);
    const existingDeviceClaimReceipt =
      publicForm && claimBehavior.instantClaim && publicForm.preventDuplicates
        ? readDeviceClaimReceipt(publicForm.id)
        : null;
    const publicQuotaEval = publicForm
      ? evaluateQuotaForSubmission(publicForm, publicValues, publicFormRecords, publicQuotaCounts)
      : null;
    const publicQuotaActive = Boolean(publicForm && hasAnyActiveQuota(publicForm));
    const publicQuotaFieldIds = publicForm
      ? resolveQuotaFieldIds(publicForm)
      : { departmentFieldId: null, universityFieldId: null };
    const publicQuotaCfg = publicForm ? normalizeFormQuotaConfig(publicForm.quotaConfig) : null;
    const publicDeptQuotaRows =
      publicForm && publicQuotaActive
        ? buildQuotaSummaryRows(publicForm, publicFormRecords, 'department', publicQuotaCounts)
        : [];
    const publicUniQuotaRows =
      publicForm && publicQuotaActive
        ? buildQuotaSummaryRows(publicForm, publicFormRecords, 'university', publicQuotaCounts)
        : [];

    const handlePublicSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (publicSubmittingRef.current || publicSubmitting) return;
      if (!publicWs || !publicForm || !availability?.canAccept) return;

      const errs = validateRecordInput(publicForm, publicValues);
      if (Object.keys(errs).length > 0) {
        setPublicErrors(errs);
        return;
      }
      setPublicErrors({});

      // Validate Seminar Hall PIN before any submission or certificate generation
      const initialPinCheck = validateSeminarAccessPin(publicForm, publicSeminarPin);
      if (!initialPinCheck.valid) {
        setPublicSeminarPinError(
          initialPinCheck.error || 'Please enter the seminar hall PIN announced at the venue.'
        );
        return;
      }
      setPublicSeminarPinError('');

      // Validate authorized Seminar Roster match when Roster Verification mode is enabled
      const initialRosterCheck = validateSeminarRosterMatch(publicForm, publicValues);
      if (!initialRosterCheck.valid) {
        setPublicDuplicateError(
          initialRosterCheck.error ||
            'Your email or registration number was not found on the authorized seminar roster.'
        );
        return;
      }

      // Device-level duplicate claim lock for seminar certificate forms when preventDuplicates is active
      if (claimBehavior.instantClaim && publicForm.preventDuplicates && existingDeviceClaimReceipt) {
        setPublicDuplicateError(
          `A seminar certificate (${existingDeviceClaimReceipt.certificateId}) has already been claimed on this device for ${existingDeviceClaimReceipt.participantName || 'this attendee'}. Contact the seminar coordinator if you need a replacement.`
        );
        return;
      }

      const latestQuotaCheck = evaluateQuotaForSubmission(
        publicForm,
        publicValues,
        publicFormRecords,
        publicQuotaCounts
      );
      if (!latestQuotaCheck.allowed) {
        setPublicDuplicateError(
          latestQuotaCheck.message ||
            'Seat limit reached for your selected department or university (first-come, first-served).'
        );
        return;
      }

      if (!publicResolved?.fromServer) {
        const dupCheck = checkDuplicateSubmission(publicForm, publicValues, publicFormRecords);
        if (dupCheck.isDuplicate) {
          setPublicDuplicateError(
            `A submission with the same ${dupCheck.fieldLabel || 'identifier'} (${dupCheck.matchedValue}) already exists for this form.`
          );
          return;
        }
      }
      setPublicDuplicateError('');
      publicSubmittingRef.current = true;
      setPublicSubmitting(true);
      if (!publicSubmissionIdemKeyRef.current) {
        publicSubmissionIdemKeyRef.current = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const clientSubmissionId = publicSubmissionIdemKeyRef.current;
      setPublicSubmitStage(
        claimBehavior.instantClaim
          ? 'Verifying live seminar claim window…'
          : 'Submitting response…'
      );

      try {
        // Fresh pre-submit live availability, PIN & quota check: immediately blocks latecomers if the admin closed the form or timer expired while the page was open
        let latestFormForCheck: DeptForm = publicForm;
        let freshSnapshot = publicQuotaCounts;
        let latestServerCount = effectivePublicCount;

        if (isFirestoreConfigured) {
          try {
            const latestDoc = await fetchPublicFormFromFirestore(publicForm.id);
            if (latestDoc?.form) {
              latestFormForCheck = latestDoc.form;
              if (latestDoc.form.liveQuotaCounts) {
                freshSnapshot = computeQuotaCounts(
                  latestDoc.form,
                  publicFormRecords,
                  latestDoc.form.liveQuotaCounts
                );
              }
            }
          } catch {
            // Continue to server check
          }
        }
        try {
          const freshSrvRes = await fetch(
            `/api/public-forms/${encodeURIComponent(publicForm.id)}?optional=1${
              publicWs.workspaceId ? `&orgId=${encodeURIComponent(publicWs.workspaceId)}` : ''
            }`
          );
          if (freshSrvRes.ok) {
            const srvJson = (await freshSrvRes.json()) as {
              form?: DeptForm;
              submissionCount?: number;
              quotaCounts?: DeptForm['liveQuotaCounts'];
            };
            if (
              srvJson.form &&
              (!isFirestoreConfigured ||
                latestFormForCheck === publicForm ||
                srvJson.form.status !== 'Active')
            ) {
              latestFormForCheck = srvJson.form;
            }
            if (typeof srvJson.submissionCount === 'number') {
              latestServerCount = Math.max(latestServerCount, srvJson.submissionCount);
            }
            if (srvJson.quotaCounts) {
              freshSnapshot = computeQuotaCounts(
                { ...latestFormForCheck, liveQuotaCounts: freshSnapshot || undefined },
                publicFormRecords,
                srvJson.quotaCounts
              );
              latestServerCount = Math.max(latestServerCount, freshSnapshot.total);
            }
          }
        } catch {
          // Non-blocking
        }

        const freshAvailability = evaluateFormAvailability(
          latestFormForCheck,
          latestServerCount > publicFormRecords.length
            ? Array.from({ length: latestServerCount }, (_, i) => ({
                id: `cnt-live-${i}`,
                formId: latestFormForCheck.id,
                submittedAt: '',
                status: 'Pending' as const,
                syncState: 'Synced' as const,
                data: {},
              }))
            : publicFormRecords,
          Date.now(),
          freshSnapshot
        );

        if (!freshAvailability.canAccept) {
          setPublicNowMs(Date.now());
          setPublicResolved({
            workspaceData: publicWs,
            form: freshSnapshot
              ? { ...latestFormForCheck, liveQuotaCounts: freshSnapshot }
              : latestFormForCheck,
            fromServer: publicResolved?.fromServer,
            serverSubmissionCount: latestServerCount,
          });
          return;
        }

        // Re-verify Seminar Hall PIN against the freshly fetched form (catches rotated PINs)
        const freshPinCheck = validateSeminarAccessPin(latestFormForCheck, publicSeminarPin);
        if (!freshPinCheck.valid) {
          setPublicResolved({
            workspaceData: publicWs,
            form: latestFormForCheck,
            fromServer: publicResolved?.fromServer,
            serverSubmissionCount: latestServerCount,
          });
          setPublicSeminarPinError(
            freshPinCheck.error || 'The seminar hall PIN has changed. Please enter the current PIN.'
          );
          return;
        }

        // Re-verify Seminar Roster Match against the freshly fetched form
        const freshRosterCheck = validateSeminarRosterMatch(latestFormForCheck, publicValues);
        if (!freshRosterCheck.valid) {
          setPublicResolved({
            workspaceData: publicWs,
            form: latestFormForCheck,
            fromServer: publicResolved?.fromServer,
            serverSubmissionCount: latestServerCount,
          });
          setPublicDuplicateError(
            freshRosterCheck.error ||
              'Your email or registration number is not on the authorized seminar roster.'
          );
          return;
        }

        if (publicQuotaActive) {
          const freshQuotaEval = evaluateQuotaForSubmission(
            latestFormForCheck,
            publicValues,
            publicFormRecords,
            freshSnapshot
          );
          if (!freshQuotaEval.allowed) {
            if (freshSnapshot) {
              setPublicResolved({
                workspaceData: publicWs,
                form: { ...latestFormForCheck, liveQuotaCounts: freshSnapshot },
                fromServer: publicResolved?.fromServer,
                serverSubmissionCount: Math.max(latestServerCount, freshSnapshot.total),
              });
            }
            setPublicDuplicateError(
              freshQuotaEval.message ||
                'Seat limit reached for your selected department or university (first-come, first-served).'
            );
            return;
          }
        }

        let createdRecord: FormRecord | null = null;
        const nextServerCount = effectivePublicCount + 1;
        let firestoreSubmitError: string | null = null;
        let alreadyPostedToServer = false;

        const combinedAttachments: RecordAttachment[] = [
          ...Object.values(publicFieldAttachments),
          ...publicAttachments,
        ];
        // Automatically record submission timestamp (Google Forms style) so responders never enter it
        const stampedPublicData = injectAutoSubmissionTimestamps(
          latestFormForCheck,
          publicValues
        ).data;

        // Submit directly LIVE to Firebase Firestore when this form is hosted in Firestore
        if (isFirestoreConfigured && publicResolved?.fromFirestore !== false) {
          try {
            createdRecord = await submitPublicFormToFirestore({
              form: latestFormForCheck,
              data: stampedPublicData,
              attachments: combinedAttachments.length > 0 ? combinedAttachments : undefined,
              refPrefix: publicSettings.refPrefix,
              branding: extractPublicBranding(publicSettings),
            });
          } catch (err) {
            const rawMsg = err instanceof Error ? err.message : '';
            firestoreSubmitError = /permission|insufficient/i.test(rawMsg)
              ? 'This form cannot accept live submissions until the admin publishes the cloud access rules.'
              : rawMsg || 'Unable to save submission to live cloud storage.';
          }
        } else if (!isFirestoreConfigured) {
          firestoreSubmitError = 'Live cloud storage is not configured for submissions.';
        }

        // Fall back to the live app server endpoint if Firestore did not host this form (enforces server-side PIN, close-state & duplicate lock)
        if (!createdRecord && publicResolved?.fromServer) {
          const postToServer = () =>
            fetch(
              `/api/public-forms/${encodeURIComponent(latestFormForCheck.id)}/submissions`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orgId: publicWs.workspaceId,
                  data: stampedPublicData,
                  attachments: combinedAttachments.length > 0 ? combinedAttachments : undefined,
                  accessPin: publicSeminarPin,
                  clientSubmissionId,
                }),
              }
            );
          try {
            let srvSubmitRes: Response;
            try {
              srvSubmitRes = await postToServer();
            } catch {
              // Single automatic retry for transient mobile/Wi-Fi drops using same idempotency key
              await new Promise((r) => setTimeout(r, 450));
              srvSubmitRes = await postToServer();
            }
            const srvBody = (await srvSubmitRes.json().catch(() => ({}))) as {
              record?: FormRecord;
              error?: string;
            };
            if (srvSubmitRes.ok && srvBody.record) {
              createdRecord = srvBody.record;
              alreadyPostedToServer = true;
              publicSubmissionIdemKeyRef.current = '';
            } else if (srvSubmitRes.status === 403) {
              setPublicSeminarPinError(
                srvBody.error || 'Incorrect seminar hall PIN. Please check the code on screen.'
              );
              return;
            } else if (srvSubmitRes.status === 409) {
              setPublicDuplicateError(
                srvBody.error || 'This form is no longer accepting submissions or you already submitted.'
              );
              return;
            } else if (srvBody.error) {
              firestoreSubmitError = srvBody.error;
            }
          } catch {
            // Retain firestoreSubmitError below
          }
        }
        if (createdRecord && !alreadyPostedToServer) {
          publicSubmissionIdemKeyRef.current = '';
        }

        // Never silently fake a local-only save when live submission failed
        if (!createdRecord) {
          setPublicDuplicateError(
            firestoreSubmitError ||
              'Could not submit your response live to the department cloud workspace. Please check your internet connection and try again.'
          );
          return;
        }

        // Non-blocking mirror to app server so live quota counters & server duplicate registry stay in sync
        if (!alreadyPostedToServer) {
          void fetch(`/api/public-forms/${encodeURIComponent(latestFormForCheck.id)}/submissions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orgId: publicWs.workspaceId,
              data: stampedPublicData,
              accessPin: publicSeminarPin,
            }),
          }).catch(() => {});
        }

        const verificationCode =
          createdRecord.verificationCode ||
          getRecordVerificationCode(
            { id: createdRecord.id, formId: latestFormForCheck.id },
            publicSettings.refPrefix
          );

        // === UNATTENDED PUBLIC REGISTRATION AUTOMATION (AUTOPILOT) ===
        const publicAutomationCfg = normalizeAutomationConfig(publicSettings.automation);
        const autoVerifyDecision = shouldAutoVerifyPublicSubmission(
          latestFormForCheck,
          publicValues,
          publicAutomationCfg
        );
        if (autoVerifyDecision.shouldVerify && createdRecord.status !== 'Verified') {
          createdRecord = {
            ...createdRecord,
            status: 'Verified',
          };
          if (isFirestoreConfigured && firebaseUser) {
            saveAdminSubmissionToFirestore(createdRecord, firebaseUser.uid, {
              formTitle: latestFormForCheck.title,
              departmentName: publicSettings.departmentName,
              universityName: publicSettings.universityName,
            }).catch(() => {});
          }
          recordAutomationEvent(
            {
              ruleId: 'autoVerifyCleanRegistrations',
              ruleLabel: 'Auto-Verify Clean Registration',
              trigger: 'public_submit',
              formId: latestFormForCheck.id,
              formTitle: latestFormForCheck.title,
              affectedCount: 1,
              status: 'success',
              summary: `Auto-verified ${extractParticipantName(createdRecord, latestFormForCheck) || 'participant'} on public submission.`,
            },
            publicWs.workspaceId
          );
        }

        const activeClaimBehavior = resolveInstantClaimBehavior(latestFormForCheck);
        let certNote = '';
        let certRecipientEmail = '';
        let certErrorDetail: string | undefined;
        let renderedCertBundle: RenderedCertificateBundle | null = null;

        if (activeClaimBehavior.certificateReady) {
          // === INSTANT SEMINAR CERTIFICATE CLAIM MODE ===
          // Render the personalized certificate ONCE and reuse across preview, PDF+PNG auto-download, and email
          setPublicSubmitStage('Generating Seminar Certificate (PDF & PNG)…');
          try {
            const certCfg = normalizeCertificateConfig(
              latestFormForCheck.certificateConfig ||
                createDefaultCertificateConfig(latestFormForCheck, publicSettings)
            );
            renderedCertBundle = await generateCertificateBundle({
              form: latestFormForCheck,
              record: createdRecord,
              settings: publicSettings,
              config: certCfg,
              origin: window.location.origin,
            });
            publicCertBundleRef.current = renderedCertBundle;
            setPublicCertPreviewUrl(renderedCertBundle.pngDataUrl);

            // Auto-download Certificate ONLY (mobile-safe PDF & PNG) — ZERO Entry Pass download
            const bundleForDownload = renderedCertBundle;
            const autoPdf = activeClaimBehavior.autoDownloadPdf;
            const autoPng = activeClaimBehavior.autoDownloadPng;
            void (async () => {
              try {
                await deliverCertificateAutoDownloads(bundleForDownload, {
                  autoPdf,
                  autoPng,
                });
              } catch {
                // Non-blocking: manual Download PDF / PNG / ZIP buttons remain available on receipt
              }
            })();

            // Automatically email the personalized seminar certificate using the same rendered bundle
            if (activeClaimBehavior.autoEmailCertificate) {
              setPublicSubmitStage('Emailing Certificate to Participant…');
              const dispatchRes = await dispatchParticipantCertificate({
                form: latestFormForCheck,
                record: createdRecord,
                settings: publicSettings,
                origin: window.location.origin,
                preGeneratedBundle: renderedCertBundle,
              });
              certRecipientEmail = dispatchRes.recipientEmail;
              certErrorDetail = dispatchRes.error;
              createdRecord = {
                ...createdRecord,
                certificateStatus: dispatchRes.status,
                certificateId: dispatchRes.certificateId,
                certificateSentAt:
                  dispatchRes.status === 'Sent' ? new Date().toISOString() : undefined,
                certificateError: dispatchRes.error,
              };
              certNote =
                dispatchRes.status === 'Sent'
                  ? `Certificate (${dispatchRes.certificateId}) emailed automatically to ${dispatchRes.recipientEmail}.`
                  : dispatchRes.recipientEmail
                    ? `Certificate downloaded locally. Automatic email to ${dispatchRes.recipientEmail} could not complete right now — use Retry Email below or keep your downloaded PDF & PNG.`
                    : `Certificate (${dispatchRes.certificateId}) downloaded locally. No email address was provided for automatic email delivery.`;
            } else {
              createdRecord = {
                ...createdRecord,
                certificateId: renderedCertBundle.certificateId,
              };
              certNote = `Certificate (${renderedCertBundle.certificateId}) generated and downloaded in PDF & PNG.`;
            }

            // Record device claim receipt so duplicate claims on the same device are prevented when preventDuplicates is ON
            const nameField = latestFormForCheck.fields.find((f) =>
              /name/i.test(f.label)
            );
            saveDeviceClaimReceipt({
              formId: latestFormForCheck.id,
              recordId: createdRecord.id,
              certificateId: renderedCertBundle.certificateId,
              participantName: (nameField ? publicValues[nameField.id] : '') || '',
              recipientEmail: certRecipientEmail || '',
              claimedAt: new Date().toISOString(),
            });
          } catch (certErr) {
            certErrorDetail =
              certErr instanceof Error
                ? certErr.message
                : 'Could not render the certificate template automatically.';
            certNote =
              'Your seminar attendance was recorded, but automatic certificate generation encountered an issue. Use the download buttons below to retry.';
          }
        } else if (
          latestFormForCheck.certificateConfig?.enabled &&
          latestFormForCheck.certificateConfig?.autoSendOnSubmit &&
          hasUploadedCertificateTemplate(
            latestFormForCheck.certificateConfig,
            latestFormForCheck.id
          )
        ) {
          const dispatchRes = await dispatchParticipantCertificate({
            form: latestFormForCheck,
            record: createdRecord,
            settings: publicSettings,
            origin: window.location.origin,
          });
          certRecipientEmail = dispatchRes.recipientEmail;
          certErrorDetail = dispatchRes.error;
          createdRecord = {
            ...createdRecord,
            certificateStatus: dispatchRes.status,
            certificateId: dispatchRes.certificateId,
            certificateSentAt:
              dispatchRes.status === 'Sent' ? new Date().toISOString() : undefined,
            certificateError: dispatchRes.error,
          };
          certNote =
            dispatchRes.status === 'Sent'
              ? `Your personalized certificate (${dispatchRes.certificateId}) has been emailed to ${dispatchRes.recipientEmail}.`
              : `Your registration is recorded! Certificate (${dispatchRes.certificateId}) is queued for coordinator dispatch.`;
        } else if (
          publicAutomationCfg.enabled &&
          publicAutomationCfg.autoEmailRegistrationPass
        ) {
          // Unattended Registration Confirmation & Digital Entry Pass Email
          const passDedupeKey = buildAutomationDedupeKey(
            latestFormForCheck.id,
            createdRecord.id
          );
          const sentPassLedger = loadSentPassLedger(publicWs.workspaceId);
          if (!sentPassLedger.has(passDedupeKey)) {
            const passPayload = buildRegistrationPassEmailPayload({
              form: latestFormForCheck,
              record: { ...createdRecord, verificationCode },
              settings: publicSettings,
              workspaceId: publicWs.workspaceId,
              origin: window.location.origin,
              replyToEmail: DEFAULT_UNIVERSITY_SENDER_EMAIL,
            });
            if (passPayload) {
              setPublicSubmitStage('Emailing Registration Confirmation & Pass…');
              const senderName =
                publicSettings.departmentName ||
                publicSettings.universityName ||
                'UETMEvents Portal';
              const mailRes = await sendBrevoSingleEmail({
                to: {
                  email: passPayload.recipientEmail,
                  name: passPayload.participantName,
                },
                sender: { name: senderName, email: DEFAULT_UNIVERSITY_SENDER_EMAIL },
                replyTo: { name: senderName, email: DEFAULT_UNIVERSITY_SENDER_EMAIL },
                subject: passPayload.subject,
                htmlContent: passPayload.htmlContent,
                textContent: passPayload.textContent,
                tags: ['autopilot-pass', latestFormForCheck.id],
                formReferenceId: latestFormForCheck.id,
                maxRetries: 1,
              });
              if (mailRes.ok) {
                markPassSentInLedger(publicWs.workspaceId, passDedupeKey);
                createdRecord = {
                  ...createdRecord,
                  lastEmailSentAt: new Date().toISOString(),
                  lastEmailRecipient: passPayload.recipientEmail,
                };
                certRecipientEmail = passPayload.recipientEmail;
                certNote = `Confirmation & digital entry pass emailed automatically to ${passPayload.recipientEmail}.`;
                recordAutomationEvent(
                  {
                    ruleId: 'autoEmailRegistrationPass',
                    ruleLabel: 'Auto-Email Registration Pass',
                    trigger: 'public_submit',
                    formId: latestFormForCheck.id,
                    formTitle: latestFormForCheck.title,
                    affectedCount: 1,
                    status: 'success',
                    summary: `Emailed confirmation & entry pass to ${passPayload.recipientEmail}.`,
                  },
                  publicWs.workspaceId
                );
              }
            }
          }
        }

        // Also update local IndexedDB workspace only if it already exists on this device (avoids clobbering on visitor browser)
        const existingLocalWs = await OrgDB.getWorkspaceData(publicWs.workspaceId).catch(
          () => null
        );
        if (existingLocalWs) {
          const { merged } = mergeIncomingRecords(existingLocalWs.records || [], [createdRecord]);
          const existingContacts = existingLocalWs.contacts || [];
          const autoContact = buildContactFromRecord(createdRecord, latestFormForCheck);
          const autoPhone = autoContact ? normalizePhoneForWhatsApp(autoContact.whatsapp) : '';
          const alreadyHasContact =
            !autoContact ||
            existingContacts.some(
              (c) =>
                c.id === autoContact.id ||
                (autoPhone && normalizePhoneForWhatsApp(c.whatsapp) === autoPhone)
            );
          const mergedContacts =
            autoContact && !alreadyHasContact
              ? [autoContact, ...existingContacts]
              : existingContacts;
          const updatedLocalWs: WorkspacePersistedData = {
            ...existingLocalWs,
            records: merged,
            contacts: mergedContacts,
            updatedAt: new Date().toISOString(),
          };
          await OrgDB.saveWorkspaceData(updatedLocalWs).catch(() => {});
          if (session && session.workspaceId === publicWs.workspaceId) {
            setRecords(merged);
            setContacts(mergedContacts);
          }
        }

        const updatedPublicWs: WorkspacePersistedData = {
          ...publicWs,
          records: [createdRecord, ...publicWs.records],
          updatedAt: new Date().toISOString(),
        };
        const updatedPublicQuotaCounts = computeQuotaCounts(
          latestFormForCheck,
          [createdRecord, ...publicFormRecords],
          publicQuotaCounts
        );
        setPublicResolved({
          workspaceData: updatedPublicWs,
          form: { ...latestFormForCheck, liveQuotaCounts: updatedPublicQuotaCounts },
          fromServer: publicResolved?.fromServer,
          serverSubmissionCount: nextServerCount,
        });

        setPublicSubmitOutcome({
          recordId: createdRecord.id,
          record: createdRecord,
          verificationCode,
          certificateStatus: createdRecord.certificateStatus,
          certificateNote: certNote,
          certificateId: createdRecord.certificateId || renderedCertBundle?.certificateId,
          recipientEmail: certRecipientEmail || undefined,
          certificateError: certErrorDetail,
          instantCertificateClaim: activeClaimBehavior.instantClaim,
        });

        // Student Portal lookups always run fresh with zero device-cached student profiles.

        // For standard (non-instant-certificate-claim) forms, auto-download the official Verification Badge in PNG & PDF
        if (!activeClaimBehavior.suppressVerificationBadge) {
          const finalRecordForBadge = createdRecord;
          void (async () => {
            try {
              const pngBadge = await buildEntryVerificationPng(
                latestFormForCheck,
                finalRecordForBadge,
                publicSettings,
                window.location.origin
              );
              setPublicBadgePreviewUrl(pngBadge.dataUrl);
              await saveOrShareBlob(
                pngBadge.blob,
                pngBadge.fileName,
                `${latestFormForCheck.title} Verification Badge`
              );
            } catch {
              // Non-blocking: manual download buttons remain available
            }
            window.setTimeout(() => {
              void downloadEntryVerificationPdf(
                latestFormForCheck,
                finalRecordForBadge,
                publicSettings,
                window.location.origin
              ).catch(() => {
                // Non-blocking: manual download buttons remain available
              });
            }, 450);
          })();
        }
      } finally {
        publicSubmittingRef.current = false;
        setPublicSubmitting(false);
        setPublicSubmitStage('');
      }
    };

    const metaSegments = [
      publicForm?.venue ? `Venue: ${publicForm.venue}` : null,
      publicForm?.deadline ? `Deadline: ${publicForm.deadline}` : null,
      publicForm?.maxResponses
        ? `Seats: ${effectivePublicCount} / ${publicForm.maxResponses}`
        : null,
    ].filter(Boolean) as string[];

    // When the participant form is closed, paused, full, not yet open, or draft,
    // render ONLY the standalone institutional closed screen with ZERO participant form in the background.
    if (
      publicForm &&
      availability &&
      !shouldRenderPublicFormShell({
        hasForm: Boolean(publicForm),
        hasSubmittedReceipt: Boolean(publicSubmitOutcome),
        availability,
      })
    ) {
      return (
        <BrandingProvider settings={publicSettings} onUpdateSettings={() => {}}>
          <PublicFormClosedNotice
            form={publicForm}
            settings={publicSettings}
            availability={availability}
            queryUrl={`/?query=${encodeURIComponent(publicForm.id)}${publicParams?.orgId ? `&org=${encodeURIComponent(publicParams.orgId)}` : ''}`}
          />
        </BrandingProvider>
      );
    }

    return (
      <BrandingProvider settings={publicSettings} onUpdateSettings={() => {}}>
        <div className="min-h-screen bg-[#F4F7FB] py-8 sm:py-12 px-4">
          <div className="max-w-2xl mx-auto rounded-[28px] bg-white border border-slate-200/90 shadow-sm overflow-hidden">
            <div className="h-2 bg-[var(--brand-primary)]" />

            {/* Clean Institutional Header (Admin Suite button removed) */}
            <div className="px-6 sm:px-8 pt-6 pb-5 border-b border-slate-100 flex items-center gap-3.5">
              <div className="relative w-12 h-12 rounded-2xl border border-[var(--brand-border)] bg-[var(--brand-soft-bg)] p-1.5 flex items-center justify-center shrink-0">
                {(publicSettings.universityLogoDataUrl || publicSettings.logoDataUrl) ? (
                  <img
                    src={publicSettings.universityLogoDataUrl || publicSettings.logoDataUrl}
                    alt={`${publicSettings.universityName} logo`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <ShieldCheck className="w-6 h-6 text-[var(--brand-primary)]" />
                )}
                {publicSettings.logoDataUrl &&
                  publicSettings.universityLogoDataUrl &&
                  publicSettings.logoDataUrl !== publicSettings.universityLogoDataUrl && (
                    <img
                      src={publicSettings.logoDataUrl}
                      alt={`${publicSettings.departmentName} crest`}
                      className="w-5 h-5 rounded-full bg-white border border-slate-200 p-0.5 object-contain absolute -bottom-1 -right-1 shadow-xs"
                    />
                  )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wide uppercase text-[var(--brand-text-on-soft)] truncate">
                  {publicSettings.universityName}
                </p>
                <p className="text-sm font-semibold text-slate-700 truncate mt-0.5">
                  {publicSettings.departmentName}
                </p>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              {publicFormLoading ? (
                <div
                  data-testid="public-form-loading"
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-8 text-center space-y-3"
                >
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--brand-primary)] mx-auto" />
                  <p className="text-sm font-bold text-slate-900">Loading registration form…</p>
                  <p className="text-xs text-slate-500">
                    Fetching live form details from the department cloud workspace.
                  </p>
                </div>
              ) : !publicForm ? (
                <div
                  data-testid="public-form-not-found"
                  className="rounded-2xl bg-red-50 border border-red-200 p-6 text-center space-y-3"
                >
                  <p className="text-sm font-bold text-red-800">
                    {publicFormLoadError ? 'Could Not Load Form' : 'Form Not Found'}
                  </p>
                  <p className="text-xs text-red-700 leading-relaxed max-w-md mx-auto">
                    {publicFormLoadError ||
                      'This registration form link is unavailable, was deleted, or has not finished syncing yet.'}
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      data-testid="retry-public-form-btn"
                      onClick={() => setPublicFormRetryNonce((n) => n + 1)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-red-50/60 border border-red-300 text-red-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Loading Form
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <header className="space-y-2">
                    <h1 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-slate-900 leading-snug">
                      {publicForm.title}
                    </h1>
                    {publicForm.description && (
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {publicForm.description}
                      </p>
                    )}
                    {metaSegments.length > 0 && (
                      <p className="pt-1 text-xs font-medium text-slate-500 font-mono-tabular flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {metaSegments.map((seg, i) => (
                          <React.Fragment key={seg}>
                            {i > 0 && (
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                            )}
                            <span>{seg}</span>
                          </React.Fragment>
                        ))}
                      </p>
                    )}
                    {availability?.canAccept && claimBehavior.isWalkInCertificateMode && !publicSubmitOutcome && (
                      <div
                        data-testid="public-seminar-claim-banner"
                        className={`mt-2 rounded-2xl border px-4 py-3 text-xs space-y-1.5 ${
                          claimCountdown.hasDeadline && claimCountdown.urgent
                            ? 'border-amber-300 bg-amber-50/80 text-amber-950'
                            : 'border-[var(--brand-border)] bg-[var(--brand-soft-bg)]/70 text-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                            <Award className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                            Instant Seminar Certificate Claim
                          </span>
                          {claimBehavior.showCountdown && claimCountdown.hasDeadline && (
                            <span
                              data-testid="public-seminar-countdown"
                              className={`inline-flex items-center gap-1.5 font-mono-tabular font-bold text-xs ${
                                claimCountdown.urgent ? 'text-amber-800' : 'text-[var(--brand-text-on-soft)]'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              Closes in {claimCountdown.formatted}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-slate-600 leading-relaxed">
                          {claimBehavior.certificateReady ? (
                            <>
                              Submit your attendance details to automatically download your personalized seminar certificate
                              {claimBehavior.autoDownloadPdf && claimBehavior.autoDownloadPng
                                ? ' in PDF and PNG'
                                : claimBehavior.autoDownloadPdf
                                  ? ' in PDF'
                                  : claimBehavior.autoDownloadPng
                                    ? ' in PNG'
                                    : ''}
                              {claimBehavior.autoEmailCertificate
                                ? ' and receive a personalized PDF + verification link by email'
                                : ''}
                              .
                            </>
                          ) : (
                            'Submit your attendance details to record your seminar participation. Your organizer is finalizing the certificate template for instant download.'
                          )}
                        </p>
                        {claimBehavior.requireRosterMatch && (
                          <p
                            data-testid="public-seminar-roster-note"
                            className="text-[11.5px] font-semibold text-emerald-800 pt-0.5"
                          >
                            Roster Verification Active: Enter the exact Email or Registration / Roll Number from the authorized seminar attendee list.
                          </p>
                        )}
                      </div>
                    )}
                    {availability?.canAccept && publicForm.paymentConfig?.enabled && (
                      <div
                        data-testid="public-form-fee-banner"
                        className="mt-2 rounded-2xl border border-emerald-200/90 bg-emerald-50/75 px-4 py-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-emerald-950">
                            Event Participation Fee:{' '}
                            <span className="font-mono-tabular">
                              {publicForm.paymentConfig.amount > 0
                                ? `${publicForm.paymentConfig.currency || 'PKR'} ${publicForm.paymentConfig.amount.toLocaleString('en-US')}`
                                : 'Confirmed by Coordinator'}
                            </span>
                          </span>
                          {publicForm.paymentConfig.refundable && (
                            <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 font-semibold text-[11px]">
                              Refundable via University Fund
                            </span>
                          )}
                        </div>
                        {publicForm.paymentConfig.instructions && (
                          <p className="text-[11.5px] text-emerald-900/90 leading-relaxed">
                            {publicForm.paymentConfig.instructions}
                          </p>
                        )}
                      </div>
                    )}
                    {availability?.canAccept && publicQuotaActive && publicQuotaCfg && (
                      <div
                        data-testid="public-form-quota-banner"
                        className="mt-2 rounded-2xl border border-[var(--brand-border)] bg-[var(--brand-soft-bg)]/60 px-4 py-3 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            First-Come, First-Served Seat Quotas
                          </span>
                          <span className="text-[11px] font-medium text-slate-600">
                            {[
                              publicQuotaCfg.enforceDepartment &&
                              publicQuotaCfg.defaultDepartmentLimit
                                ? `Max ${publicQuotaCfg.defaultDepartmentLimit} / Dept`
                                : publicQuotaCfg.enforceDepartment
                                  ? 'Per-Department Caps'
                                  : null,
                              publicQuotaCfg.enforceUniversity &&
                              publicQuotaCfg.defaultUniversityLimit
                                ? `Max ${publicQuotaCfg.defaultUniversityLimit} / Univ`
                                : publicQuotaCfg.enforceUniversity
                                  ? 'Per-University Caps'
                                  : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </div>
                        {(publicDeptQuotaRows.length > 0 || publicUniQuotaRows.length > 0) && (
                          <div className="flex flex-wrap gap-1.5">
                            {[...publicDeptQuotaRows, ...publicUniQuotaRows]
                              .slice(0, 10)
                              .map((row) => (
                                <span
                                  key={`${row.dimension}-${row.normalizedKey}`}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                                    row.full
                                      ? 'border-red-200 bg-red-50 text-red-700'
                                      : 'border-slate-200 bg-white text-slate-700'
                                  }`}
                                >
                                  <span className="truncate max-w-[160px]">{row.name}</span>
                                  <span className="font-mono-tabular font-bold">
                                    {row.full
                                      ? 'FULL'
                                      : `${row.used}/${row.limit ?? '∞'}`}
                                  </span>
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </header>

                  {resolveCertificateFormMode(publicForm) === 'registered_qr' ? (
                    <RegisteredQrHallLookupView
                      form={publicForm}
                      settings={publicSettings}
                      localRecords={publicWs?.records || []}
                      orgId={publicParams?.orgId}
                      queryUrl={`/?query=${encodeURIComponent(publicForm.id)}${publicParams?.orgId ? `&org=${encodeURIComponent(publicParams.orgId)}` : ''}`}
                    />
                  ) : publicSubmitOutcome ? (
                    publicSubmitOutcome.instantCertificateClaim ? (
                      <div
                        data-testid="public-submit-receipt"
                        className="rounded-2xl bg-[var(--brand-soft-bg)]/60 border border-[var(--brand-border)] p-5 sm:p-6 space-y-5"
                      >
                        <div className="text-center space-y-1.5">
                          <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
                          <p className="text-lg font-bold text-slate-900">
                            {claimBehavior.certificateReady
                              ? 'Official Certificate Issued'
                              : 'Attendance Recorded · Certificate Pending'}
                          </p>
                          <p className="text-xs text-slate-700">
                            Issued by <strong>{publicSettings.departmentName}</strong> ·{' '}
                            {publicSettings.universityName}
                          </p>
                          <p className="text-xs font-mono-tabular font-bold text-[var(--brand-text-on-soft)] pt-0.5">
                            Certificate ID:{' '}
                            {publicSubmitOutcome.certificateId || publicSubmitOutcome.verificationCode}
                          </p>
                          <p className="text-[11.5px] font-medium text-emerald-700 pt-1">
                            {claimBehavior.certificateReady
                              ? 'Your personalized certificate (PDF & PNG) has started downloading automatically.'
                              : 'Your organizer is uploading the final certificate artwork. Entry passes are disabled for certificate forms.'}
                          </p>
                        </div>

                        {/* Live Rendered Certificate Preview */}
                        {publicCertPreviewUrl && (
                          <div className="rounded-2xl bg-white border border-slate-200 p-3">
                            <img
                              data-testid="public-certificate-preview-img"
                              src={publicCertPreviewUrl}
                              alt={`Official certificate ${publicSubmitOutcome.certificateId || publicSubmitOutcome.verificationCode}`}
                              className="w-full rounded-xl border border-slate-100"
                            />
                          </div>
                        )}

                        {/* Primary Re-Download Controls: Certificate PDF + PNG + ZIP ONLY (Zero Entry Pass) */}
                        {claimBehavior.certificateReady && (
                          <div
                            className={`grid grid-cols-1 ${
                              publicForm.certificateConfig?.enableZipDownload !== false
                                ? 'sm:grid-cols-3'
                                : 'sm:grid-cols-2'
                            } gap-2.5`}
                          >
                            <button
                              type="button"
                              data-testid="public-redownload-cert-pdf"
                              disabled={publicCertDownloading !== null}
                              onClick={async () => {
                                setPublicCertDownloading('pdf');
                                try {
                                  const cachedBundle = publicCertBundleRef.current;
                                  if (cachedBundle) {
                                    await saveOrShareBlob(
                                      cachedBundle.pdfDoc.output('blob'),
                                      `${cachedBundle.fileNameBase}.pdf`,
                                      `${publicForm.title} Certificate (PDF)`
                                    );
                                  } else {
                                    const certCfg = normalizeCertificateConfig(
                                      publicForm.certificateConfig ||
                                        createDefaultCertificateConfig(publicForm, publicSettings)
                                    );
                                    await downloadCertificatePdf({
                                      form: publicForm,
                                      record: publicSubmitOutcome.record,
                                      settings: publicSettings,
                                      config: certCfg,
                                      origin: window.location.origin,
                                    });
                                  }
                                } finally {
                                  setPublicCertDownloading(null);
                                }
                              }}
                              className="min-h-[46px] px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                            >
                              <Download className="w-4 h-4" />
                              {publicCertDownloading === 'pdf'
                                ? 'Preparing PDF…'
                                : 'Download PDF'}
                            </button>
                            <button
                              type="button"
                              data-testid="public-redownload-cert-png"
                              disabled={publicCertDownloading !== null}
                              onClick={async () => {
                                setPublicCertDownloading('png');
                                try {
                                  const cachedBundle = publicCertBundleRef.current;
                                  if (cachedBundle) {
                                    await saveOrShareDataUrl(
                                      cachedBundle.pngDataUrl,
                                      `${cachedBundle.fileNameBase}.png`,
                                      `${publicForm.title} Certificate (PNG)`
                                    );
                                  } else {
                                    const certCfg = normalizeCertificateConfig(
                                      publicForm.certificateConfig ||
                                        createDefaultCertificateConfig(publicForm, publicSettings)
                                    );
                                    await downloadCertificatePng({
                                      form: publicForm,
                                      record: publicSubmitOutcome.record,
                                      settings: publicSettings,
                                      config: certCfg,
                                      origin: window.location.origin,
                                    });
                                  }
                                } finally {
                                  setPublicCertDownloading(null);
                                }
                              }}
                              className="min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                            >
                              <Download className="w-4 h-4" />
                              {publicCertDownloading === 'png'
                                ? 'Preparing PNG…'
                                : 'Download PNG'}
                            </button>
                            {publicForm.certificateConfig?.enableZipDownload !== false && (
                              <button
                                type="button"
                                data-testid="public-redownload-cert-zip"
                                disabled={publicCertDownloading !== null}
                                onClick={async () => {
                                  setPublicCertDownloading('zip');
                                  try {
                                    let bundle = publicCertBundleRef.current;
                                    if (!bundle) {
                                      const certCfg = normalizeCertificateConfig(
                                        publicForm.certificateConfig ||
                                          createDefaultCertificateConfig(publicForm, publicSettings)
                                      );
                                      bundle = await generateCertificateBundle({
                                        form: publicForm,
                                        record: publicSubmitOutcome.record,
                                        settings: publicSettings,
                                        config: certCfg,
                                        origin: window.location.origin,
                                      });
                                      publicCertBundleRef.current = bundle;
                                      setPublicCertPreviewUrl(bundle.pngDataUrl);
                                    }
                                    await downloadCertificateZipBundle(bundle, publicForm.title);
                                  } finally {
                                    setPublicCertDownloading(null);
                                  }
                                }}
                                className="min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                              >
                                <FileArchive className="w-4 h-4 text-[var(--brand-primary)]" />
                                {publicCertDownloading === 'zip'
                                  ? 'Packing ZIP…'
                                  : 'Both (ZIP)'}
                              </button>
                            )}
                          </div>
                        )}

                        {/* Email Delivery Status Card with Retry */}
                        {publicSubmitOutcome.certificateNote && (
                          <div
                            data-testid="public-cert-email-status"
                            className={`rounded-xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                              publicSubmitOutcome.certificateStatus === 'Sent'
                                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                                : publicSubmitOutcome.certificateStatus === 'Failed'
                                  ? 'bg-amber-50/85 border-amber-200 text-amber-950'
                                  : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <Mail className="w-4 h-4 shrink-0 mt-0.5" />
                              <div className="space-y-0.5 min-w-0">
                                <p className="font-semibold leading-snug">
                                  {publicSubmitOutcome.certificateNote}
                                </p>
                                {publicSubmitOutcome.certificateError &&
                                  publicSubmitOutcome.certificateStatus === 'Failed' && (
                                    <p className="text-[11px] opacity-80 break-words">
                                      {publicSubmitOutcome.certificateError}
                                    </p>
                                  )}
                              </div>
                            </div>
                            {publicSubmitOutcome.certificateStatus === 'Failed' &&
                              publicSubmitOutcome.recipientEmail && (
                                <button
                                  type="button"
                                  disabled={publicCertEmailRetrying}
                                  onClick={async () => {
                                    setPublicCertEmailRetrying(true);
                                    try {
                                      const retryRes = await dispatchParticipantCertificate({
                                        form: publicForm,
                                        record: publicSubmitOutcome.record,
                                        settings: publicSettings,
                                        origin: window.location.origin,
                                        preGeneratedBundle:
                                          publicCertBundleRef.current || undefined,
                                      });
                                      setPublicSubmitOutcome((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              certificateStatus: retryRes.status,
                                              certificateError: retryRes.error,
                                              certificateNote:
                                                retryRes.status === 'Sent'
                                                  ? `Certificate (${retryRes.certificateId}) emailed to ${retryRes.recipientEmail}.`
                                                  : `Email delivery to ${retryRes.recipientEmail} is still unavailable — please keep your downloaded PDF & PNG copies.`,
                                            }
                                          : prev
                                      );
                                    } finally {
                                      setPublicCertEmailRetrying(false);
                                    }
                                  }}
                                  className="min-h-[38px] px-3 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/60 text-amber-950 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${publicCertEmailRetrying ? 'animate-spin' : ''}`}
                                  />
                                  {publicCertEmailRetrying ? 'Retrying…' : 'Retry Email'}
                                </button>
                              )}
                          </div>
                        )}

                        {/* Attendee Record Summary */}
                        <div className="rounded-xl bg-white border border-slate-200 p-4 text-left space-y-2.5">
                          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <span className="text-xs font-bold text-slate-900">
                              Recorded Seminar Details
                            </span>
                            <span className="text-[11px] font-mono-tabular text-slate-500">
                              {new Date(publicSubmitOutcome.record.submittedAt).toLocaleString()}
                            </span>
                          </div>
                          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            {publicForm.fields.map((field) => (
                              <div key={field.id} className="rounded-lg bg-slate-50 px-3 py-2">
                                <dt className="text-[11px] text-slate-500 font-medium">
                                  {field.label}
                                </dt>
                                <dd className="text-slate-900 font-semibold mt-0.5 break-words">
                                  {publicSubmitOutcome.record.data[field.id] || '—'}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>

                        {availability?.canAccept && !publicForm.preventDuplicates && (
                          <div className="flex justify-center pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPublicSubmitOutcome(null);
                                setPublicCertPreviewUrl(null);
                                publicCertBundleRef.current = null;
                                setPublicValues({});
                                setPublicAttachments([]);
                                setPublicFieldAttachments({});
                              }}
                              className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap"
                            >
                              Claim Another Certificate
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        data-testid="public-submit-receipt"
                        className="rounded-2xl bg-[var(--brand-soft-bg)]/70 border border-[var(--brand-border)] p-5 sm:p-6 space-y-5"
                      >
                        <div className="text-center space-y-1.5">
                          <CheckCircle2 className="w-11 h-11 text-[var(--brand-primary)] mx-auto" />
                          <p className="text-lg font-bold text-slate-900">Registration Confirmed</p>
                          <p className="text-xs text-slate-700">
                            Your entry has been saved live by{' '}
                            <strong>{publicSettings.departmentName}</strong>.
                          </p>
                          <p className="text-xs font-mono-tabular font-bold text-[var(--brand-text-on-soft)] pt-0.5">
                            Verification Reference: {publicSubmitOutcome.verificationCode}
                          </p>
                          <p className="text-[11px] font-medium text-emerald-700 pt-1">
                            Your official Verification Badge (PNG &amp; PDF) has been downloaded automatically.
                          </p>
                        </div>

                        {/* Official Verification Badge Live Preview */}
                        {publicBadgePreviewUrl && (
                          <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs">
                            <img
                              src={publicBadgePreviewUrl}
                              alt={`Verification badge ${publicSubmitOutcome.verificationCode}`}
                              className="w-full max-w-sm mx-auto rounded-xl border border-slate-100"
                            />
                          </div>
                        )}

                        {/* Primary Verification Badge Re-Download Controls (PNG + PDF) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={publicBadgeDownloading !== null}
                            onClick={async () => {
                              setPublicBadgeDownloading('png');
                              try {
                                const res = await downloadEntryVerificationPng(
                                  publicForm,
                                  publicSubmitOutcome.record,
                                  publicSettings,
                                  window.location.origin
                                );
                                setPublicBadgePreviewUrl(res.dataUrl);
                              } finally {
                                setPublicBadgeDownloading(null);
                              }
                            }}
                            className="min-h-[44px] px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            {publicBadgeDownloading === 'png'
                              ? 'Preparing PNG…'
                              : 'Download Verification Badge (PNG)'}
                          </button>
                          <button
                            type="button"
                            disabled={publicBadgeDownloading !== null}
                            onClick={async () => {
                              setPublicBadgeDownloading('pdf');
                              try {
                                await downloadEntryVerificationPdf(
                                  publicForm,
                                  publicSubmitOutcome.record,
                                  publicSettings,
                                  window.location.origin
                                );
                              } finally {
                                setPublicBadgeDownloading(null);
                              }
                            }}
                            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            {publicBadgeDownloading === 'pdf'
                              ? 'Preparing PDF…'
                              : 'Download Verification Pass (PDF)'}
                          </button>
                        </div>

                        {/* Candidate Submitted Record Summary */}
                        <div className="rounded-xl bg-white border border-slate-200 p-4 text-left space-y-2.5">
                          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <span className="text-xs font-bold text-slate-900">Your Submitted Record</span>
                            <span className="text-[11px] font-mono-tabular text-slate-500">
                              {new Date(publicSubmitOutcome.record.submittedAt).toLocaleString()}
                            </span>
                          </div>
                          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            {publicForm.fields.map((field) => (
                              <div key={field.id} className="rounded-lg bg-slate-50 px-3 py-2">
                                <dt className="text-[11px] text-slate-500 font-medium">{field.label}</dt>
                                <dd className="text-slate-900 font-semibold mt-0.5 break-words">
                                  {publicSubmitOutcome.record.data[field.id] || '—'}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>

                        {publicSubmitOutcome.certificateNote && (
                          <p className="text-xs text-slate-700 bg-white/90 rounded-xl px-3.5 py-2.5 border border-[var(--brand-border)] text-center">
                            {publicSubmitOutcome.certificateNote}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          {publicForm.certificateConfig?.enabled &&
                            hasUploadedCertificateTemplate(publicForm.certificateConfig, publicForm.id) && (
                            <>
                              <button
                                type="button"
                                disabled={publicCertDownloading !== null}
                                onClick={async () => {
                                  setPublicCertDownloading('pdf');
                                  try {
                                    const certCfg = normalizeCertificateConfig(
                                      publicForm.certificateConfig ||
                                        createDefaultCertificateConfig(publicForm, publicSettings)
                                    );
                                    await downloadCertificatePdf({
                                      form: publicForm,
                                      record: publicSubmitOutcome.record,
                                      settings: publicSettings,
                                      config: certCfg,
                                      origin: window.location.origin,
                                    });
                                  } finally {
                                    setPublicCertDownloading(null);
                                  }
                                }}
                                className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Award className="w-4 h-4 text-[var(--brand-primary)]" />
                                {publicCertDownloading === 'pdf'
                                  ? 'Preparing PDF…'
                                  : 'Certificate (PDF)'}
                              </button>
                              <button
                                type="button"
                                disabled={publicCertDownloading !== null}
                                onClick={async () => {
                                  setPublicCertDownloading('png');
                                  try {
                                    const certCfg = normalizeCertificateConfig(
                                      publicForm.certificateConfig ||
                                        createDefaultCertificateConfig(publicForm, publicSettings)
                                    );
                                    await downloadCertificatePng({
                                      form: publicForm,
                                      record: publicSubmitOutcome.record,
                                      settings: publicSettings,
                                      config: certCfg,
                                      origin: window.location.origin,
                                    });
                                  } finally {
                                    setPublicCertDownloading(null);
                                  }
                                }}
                                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Download className="w-4 h-4" />
                                {publicCertDownloading === 'png' ? 'Preparing PNG…' : 'Certificate (PNG)'}
                              </button>
                            </>
                          )}
                          {availability?.canAccept && (
                            <button
                              type="button"
                              onClick={() => {
                                setPublicSubmitOutcome(null);
                                setPublicBadgePreviewUrl(null);
                                setPublicValues({});
                                setPublicAttachments([]);
                                setPublicFieldAttachments({});
                              }}
                              className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap"
                            >
                              Submit Another Response
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  ) : (
                    <form onSubmit={handlePublicSubmit} className="space-y-5">
                      {existingDeviceClaimReceipt && (
                        <div
                          data-testid="public-device-claim-notice"
                          className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-medium text-amber-900"
                        >
                          A certificate ({existingDeviceClaimReceipt.certificateId}) was already claimed on this device. Duplicate claims are locked for this seminar.
                        </div>
                      )}
                      {publicDuplicateError && (
                        <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                          {publicDuplicateError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {(() => {
                          const visiblePublicFields = getResponderVisibleFields(publicForm.fields);
                          return visiblePublicFields.map((field) => {
                          const publicInputId = `public-field-${field.id}`;
                          const isFullWidth =
                            field.type === 'file' ||
                            field.type === 'radio' ||
                            field.type === 'checkbox' ||
                            field.type === 'textarea' ||
                            field.type === 'datetime' ||
                            field.type === 'rating' ||
                            field.type === 'location' ||
                            visiblePublicFields.length <= 3;
                          const isGroupInput =
                            field.type === 'radio' ||
                            field.type === 'checkbox' ||
                            field.type === 'rating';
                          const attachedFieldFile = publicFieldAttachments[field.id];

                          return (
                            <div key={field.id} className={isFullWidth ? 'sm:col-span-2' : ''}>
                              <label
                                htmlFor={isGroupInput ? undefined : publicInputId}
                                className="block text-xs font-semibold text-slate-700 mb-1.5"
                              >
                                {field.label || 'Field'}
                                {field.required && <span className="text-red-600 ml-0.5">*</span>}
                              </label>

                              <DynamicFormFieldInput
                                field={field}
                                inputId={publicInputId}
                                value={publicValues[field.id] ?? ''}
                                error={publicErrors[field.id]}
                                defaultVenue={publicForm.venue}
                                attachment={attachedFieldFile}
                                optionStatuses={getFieldQuotaOptionStatuses(
                                  publicForm,
                                  field,
                                  publicFormRecords,
                                  publicQuotaCounts
                                )}
                                onChange={(nextValue) => {
                                  setPublicValues((p) => ({ ...p, [field.id]: nextValue }));
                                  setPublicDuplicateError('');
                                  setPublicErrors((prev) => {
                                    if (!prev[field.id]) return prev;
                                    const next = { ...prev };
                                    delete next[field.id];
                                    return next;
                                  });
                                }}
                                onAttachmentChange={(att) => {
                                  setPublicFieldAttachments((prev) => {
                                    const next = { ...prev };
                                    if (att) {
                                      next[field.id] = att;
                                    } else {
                                      delete next[field.id];
                                    }
                                    return next;
                                  });
                                }}
                                onError={(msg) =>
                                  setPublicErrors((prev) => ({ ...prev, [field.id]: msg }))
                                }
                              />

                              {publicQuotaActive &&
                                field.id === publicQuotaFieldIds.departmentFieldId &&
                                publicQuotaEval?.departmentStatus && (
                                  <p
                                    data-testid="public-dept-quota-status"
                                    className={`text-[11.5px] font-semibold mt-1 ${
                                      publicQuotaEval.departmentStatus.full
                                        ? 'text-red-600'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {publicQuotaEval.departmentStatus.full
                                      ? `Seats Full: All ${publicQuotaEval.departmentStatus.limit} first-come, first-served seats for ${publicQuotaEval.departmentStatus.label} have been filled.`
                                      : `${publicQuotaEval.departmentStatus.label}: ${publicQuotaEval.departmentStatus.remaining} of ${publicQuotaEval.departmentStatus.limit} seats remaining`}
                                  </p>
                                )}

                              {publicQuotaActive &&
                                field.id === publicQuotaFieldIds.universityFieldId &&
                                publicQuotaEval?.universityStatus && (
                                  <p
                                    data-testid="public-uni-quota-status"
                                    className={`text-[11.5px] font-semibold mt-1 ${
                                      publicQuotaEval.universityStatus.full
                                        ? 'text-red-600'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {publicQuotaEval.universityStatus.full
                                      ? `Seats Full: All ${publicQuotaEval.universityStatus.limit} first-come, first-served seats for ${publicQuotaEval.universityStatus.label} have been filled.`
                                      : `${publicQuotaEval.universityStatus.label}: ${publicQuotaEval.universityStatus.remaining} of ${publicQuotaEval.universityStatus.limit} seats remaining`}
                                  </p>
                                )}

                              {publicErrors[field.id] && (
                                <p className="text-xs text-red-600 font-medium mt-1">
                                  {publicErrors[field.id]}
                                </p>
                              )}
                            </div>
                          );
                          });
                        })()}
                      </div>

                      {/* Seminar Hall PIN verification field (when enabled by coordinator) */}
                      {claimBehavior.requireAccessPin && (
                        <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 space-y-2">
                          <label
                            htmlFor="public-seminar-pin-input"
                            className="flex items-center gap-1.5 text-xs font-bold text-slate-900"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                            Seminar Hall PIN <span className="text-red-600">*</span>
                          </label>
                          <p className="text-[11px] text-slate-500">
                            Enter the verification PIN displayed on the auditorium screen or announced by the organizer.
                          </p>
                          <input
                            id="public-seminar-pin-input"
                            data-testid="public-seminar-pin-input"
                            type="text"
                            inputMode="text"
                            autoComplete="one-time-code"
                            value={publicSeminarPin}
                            onChange={(e) => {
                              setPublicSeminarPin(normalizeSeminarPin(e.target.value));
                              setPublicSeminarPinError('');
                            }}
                            placeholder="Enter Hall PIN"
                            maxLength={12}
                            className={`w-full sm:max-w-xs min-h-[44px] px-3.5 rounded-xl bg-white border font-mono-tabular text-base font-bold tracking-[0.18em] text-slate-900 uppercase outline-none focus:ring-2 ${
                              publicSeminarPinError
                                ? 'border-red-400 focus:ring-red-200'
                                : 'border-slate-300 focus:border-[var(--brand-primary)] focus:ring-[var(--brand-primary)]/15'
                            }`}
                          />
                          {publicSeminarPinError && (
                            <p
                              data-testid="public-seminar-pin-error"
                              role="alert"
                              className="text-xs font-semibold text-red-600"
                            >
                              {publicSeminarPinError}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Optional Portrait / Verification Photo Upload (shown for standard badge forms; hidden on fast Instant Certificate Claim forms) */}
                      {!claimBehavior.instantClaim && (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-slate-800">
                                Participant Photo / ID Screenshot (Optional)
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Included on your auto-downloaded Verification Badge
                              </p>
                            </div>
                            <label className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[var(--brand-primary)] text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                              <ImagePlus className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                              Add Image
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={async (e) => {
                                  const files = e.target.files;
                                  if (!files) return;
                                  const added: RecordAttachment[] = [];
                                  for (const file of Array.from(files).slice(0, 3)) {
                                    try {
                                      added.push(await readAndCompressImage(file, 'photo'));
                                    } catch {
                                      // skip non-image files
                                    }
                                  }
                                  if (added.length > 0) {
                                    setPublicAttachments((prev) => [...prev, ...added]);
                                  }
                                }}
                              />
                            </label>
                          </div>
                          {publicAttachments.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {publicAttachments.map((att) => (
                                <div
                                  key={att.id}
                                  className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200"
                                >
                                  <img
                                    src={att.dataUrl}
                                    alt={att.name}
                                    className="w-full h-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPublicAttachments((prev) =>
                                        prev.filter((item) => item.id !== att.id)
                                      )
                                    }
                                    aria-label={`Remove ${att.name}`}
                                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/75 text-white flex items-center justify-center"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="pt-1 space-y-2">
                        {publicQuotaEval && !publicQuotaEval.allowed && (
                          <div
                            role="alert"
                            data-testid="public-quota-blocked-alert"
                            className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                          >
                            {publicQuotaEval.message}
                          </div>
                        )}
                        <button
                          type="submit"
                          data-testid="public-form-submit-btn"
                          disabled={
                            publicSubmitting ||
                            Boolean(publicQuotaEval && !publicQuotaEval.allowed) ||
                            Boolean(existingDeviceClaimReceipt)
                          }
                          className="w-full min-h-[48px] rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] disabled:opacity-60 text-white text-sm font-semibold shadow-xs transition-colors inline-flex items-center justify-center gap-2"
                        >
                          {publicSubmitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              {publicSubmitStage ||
                                (claimBehavior.certificateReady
                                  ? 'Generating Seminar Certificate (PDF & PNG)…'
                                  : claimBehavior.instantClaim
                                    ? 'Recording Seminar Attendance…'
                                    : 'Submitting & Preparing Verification Badge…')}
                            </>
                          ) : existingDeviceClaimReceipt ? (
                            'Certificate Already Claimed on This Device'
                          ) : publicQuotaEval && !publicQuotaEval.allowed ? (
                            'Seats Full for Selected Department / University'
                          ) : claimBehavior.certificateReady ? (
                            <>
                              <Award className="w-4 h-4" />
                              Claim &amp; Download Seminar Certificate
                            </>
                          ) : claimBehavior.instantClaim ? (
                            <>
                              <Award className="w-4 h-4" />
                              Submit Seminar Attendance
                            </>
                          ) : (
                            'Submit & Download Verification Badge'
                          )}
                        </button>
                        <p className="text-[11px] text-slate-500 text-center">
                          {claimBehavior.certificateReady
                            ? 'Your personalized seminar certificate will download automatically in PDF and PNG and be emailed to your address.'
                            : claimBehavior.instantClaim
                              ? 'Your seminar attendance will be verified and recorded immediately; certificate delivery activates once the organizer uploads the template.'
                              : 'Your official Verification Badge will download automatically in PNG and PDF upon submission.'}
                        </p>
                      </div>
                    </form>
                  )}
                </>
              )}
              <footer className="pt-3 border-t border-slate-100 space-y-2.5">
                {publicForm && (availability?.canAccept || publicSubmitOutcome) && (
                  <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-center">
                    <a
                      href={`/?query=${encodeURIComponent(publicForm.id)}${publicParams?.orgId ? `&org=${encodeURIComponent(publicParams.orgId)}` : ''}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                    >
                      Have a question? Ask Organizer →
                    </a>
                    <a
                      href="/?portal=student"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[var(--brand-primary)] hover:underline"
                    >
                      Check Registration / Student Portal →
                    </a>
                  </div>
                )}
                <StudioCreditBadge
                  context={publicSubmitOutcome ? 'badge' : 'form'}
                  align="center"
                />
              </footer>
            </div>
          </div>
        </div>
      </BrandingProvider>
    );
  }

  const activeWorkspaceId = session?.workspaceId || PRIMARY_WORKSPACE_ID;
  const exportForm = exportFormId ? forms.find((f) => f.id === exportFormId) || null : null;
  const exportFormRecords = exportForm ? records.filter((r) => r.formId === exportForm.id) : [];
  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Home';
  const searchShortcutLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '')
      ? '⌘K'
      : 'Ctrl K';
  const appShortName = computeUniversityShortName(
    settings.universityName,
    settings.universityShortName
  );
  const universityLogoUrl = settings.universityLogoDataUrl || settings.logoDataUrl;
  const departmentLogoUrl = settings.logoDataUrl || settings.universityLogoDataUrl;
  const appLockEnabled = isAppLockConfigured(settings);

  // === Self-Configured PIN & Fingerprint Biometric Lock Screen ===
  if (locked && appLockEnabled) {
    return (
      <BrandingProvider settings={settings} onUpdateSettings={handleUpdateSettings}>
        <PinLockOverlay
          settings={settings}
          appShortName={appShortName}
          universityLogoUrl={universityLogoUrl}
          departmentLogoUrl={departmentLogoUrl}
          onUnlock={() => setLocked(false)}
        />
      </BrandingProvider>
    );
  }

  // === Wait for Firebase Auth check before revealing admin workspace ===
  const neutralLoginSettings: DeptSettings = { ...settings, departmentName: '' };
  if (!firebaseAuthReady) {
    return (
      <BrandingProvider settings={neutralLoginSettings} onUpdateSettings={() => {}}>
        <SystemLoadingScreen mode="auth" settings={neutralLoginSettings} />
      </BrandingProvider>
    );
  }

  // === Protected 3-Tier Login Gate (University Admin | Department Portal | Delegated Staff) ===
  const showLoginGate =
    !staffSession &&
    !departmentSession &&
    ((!firebaseUser && !isLocalAutostart) || loginOverlaySection !== null);

  if (showLoginGate) {
    return (
      <BrandingProvider settings={neutralLoginSettings} onUpdateSettings={handleUpdateSettings}>
        <SignInGate
          settings={neutralLoginSettings}
          appShortName={appShortName}
          universityLogoUrl={universityLogoUrl}
          isSigningIn={isFirebaseSigningIn || isSigningIn}
          authError={firebaseAuthError}
          initialSection={loginOverlaySection || 'university'}
          departmentNotice={departmentForcedLogoutNotice}
          onClearDepartmentNotice={() => setDepartmentForcedLogoutNotice(null)}
          staffNotice={staffForcedLogoutNotice}
          onClearStaffNotice={() => setStaffForcedLogoutNotice(null)}
          onLogin={async (emailVal, passVal) => {
            if (isLocalAutostart && loginOverlaySection !== null) {
              // In local autostart preview, first check if the entered email belongs to a Department Portal
              const deptAttempt = await handleDepartmentLogin(emailVal, passVal);
              if (deptAttempt.ok) return;
              if (deptAttempt.error && /paused/i.test(deptAttempt.error)) {
                throw new Error(deptAttempt.error);
              }
              setLoginOverlaySection(null);
              setActiveTab('university');
              return;
            }
            const signedInAsUni = await handleEmailPasswordLogin(emailVal, passVal);
            if (signedInAsUni) {
              setLoginOverlaySection(null);
              return;
            }
            // Smart fallback: if the email/password belongs to a University-created Department Portal,
            // open that exact Department Portal automatically even from the default login tab!
            const deptAttempt = await handleDepartmentLogin(emailVal, passVal);
            if (deptAttempt.ok) {
              clearFirebaseAuthError();
              return;
            }
            if (deptAttempt.error && /paused/i.test(deptAttempt.error)) {
              clearFirebaseAuthError();
              throw new Error(deptAttempt.error);
            }
          }}
          onDepartmentLogin={handleDepartmentLogin}
          onStaffLogin={handleStaffLogin}
          onOpenStudentPortal={handleOpenStudentPortal}
          onClearError={clearFirebaseAuthError}
        />
      </BrandingProvider>
    );
  }

  const isStaffPortal = Boolean(staffSession);
  const isDepartmentPortal = !isStaffPortal && Boolean(departmentSession);
  const isUniversityAdmin = !isStaffPortal && !isDepartmentPortal;
  const activePortalRole = resolveActivePortalRole({
    isStaffPortal,
    staffRole: staffSession?.role,
    isDepartmentPortal,
  });
  const activeWorkspaceUserDisplay = isDepartmentPortal && departmentSession
    ? {
        displayName: departmentSession.coordinatorName || departmentSession.departmentName,
        email: departmentSession.email,
        photoURL: null as string | null,
      }
    : firebaseUser
      ? {
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL,
        }
      : null;
  const activeStaffRoleDef = staffSession ? STAFF_ROLE_DEFINITIONS[staffSession.role] : null;
  const staffScopedForms = staffSession
    ? forms.filter((f) => canStaffAccessForm(staffSession.assignedFormIds, f.id))
    : forms;
  const staffScopedAttendanceRecords = staffSession
    ? records
        .filter((r) => canStaffAccessForm(staffSession.assignedFormIds, r.formId))
        .map((r) =>
          sanitizeRecordForAttendanceRole(
            r,
            forms.find((f) => f.id === r.formId),
            settings.departmentName,
            settings.refPrefix
          )
        )
    : records;

  const handleStaffAttendanceRecordUpdate = (updatedMinimal: FormRecord) => {
    const realRecord = recordsRef.current.find((r) => r.id === updatedMinimal.id);
    if (!realRecord) return;
    const nextAttendance = getRecordAttendance(updatedMinimal);
    const updatedRealRecord = applyRecordAttendance(
      realRecord,
      nextAttendance.status,
      nextAttendance.method || 'manual',
      nextAttendance.checkedInAt || new Date().toISOString()
    );
    handleUpdateRecord(updatedRealRecord);
    const activeStaff = staffSessionRef.current;
    if (activeStaff?.accessId && isFirestoreConfigured) {
      void writeStaffActionToFirestore({
        accessId: activeStaff.accessId,
        actorId: activeStaff.staffId,
        actorUsername: activeStaff.username,
        actionType: 'attendance_mark',
        recordId: realRecord.id,
        formId: realRecord.formId,
        attendanceStatus: nextAttendance.status,
        attendanceMethod: nextAttendance.method || 'manual',
        checkedInAt: nextAttendance.checkedInAt || new Date().toISOString(),
      });
    }
    const staffToken = activeStaff?.token;
    if (staffToken && !staffToken.startsWith('local-') && !staffToken.startsWith('cloud-')) {
      void fetch('/api/staff/attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({
          recordId: realRecord.id,
          formId: realRecord.formId,
          status: nextAttendance.status,
          method: nextAttendance.method || 'manual',
          checkedInAt: nextAttendance.checkedInAt,
        }),
      }).catch(() => {});
    }
  };

  const handleAttendanceMarkedAudit = (evt: AttendanceMarkedEvent) => {
    if (!staffSessionRef.current) return;
    const methodLabel = evt.method === 'qr' ? 'QR Scan' : 'Manual';
    logCurrentStaffActivity({
      action: 'attendance_mark',
      summary: `Marked ${evt.studentName}${evt.regNo ? ` (${evt.regNo})` : ''} ${evt.status} via ${methodLabel} in "${evt.formTitle}"`,
      targetId: evt.recordId,
      targetName: evt.studentName,
      meta: {
        status: evt.status,
        method: evt.method,
        form: evt.formTitle,
      },
    });
  };

  return (
    <BrandingProvider settings={settings} onUpdateSettings={handleUpdateSettings}>
      <a href="#main-workspace" className="skip-link">
        Skip to main content
      </a>
      <div
        className={`min-h-screen text-[#0F172A] app-shell-layout${
          desktopSidebarCollapsed ? ' desktop-sidebar-collapsed' : ''
        }`}
      >
        {/* Sleek Full-Height Hover-Expand Desktop Left Sidebar (Auto-opens on cursor enter, auto-closes on leave) */}
        <aside
          data-testid="desktop-sidebar"
          data-collapsed={desktopSidebarCollapsed ? 'true' : 'false'}
          onMouseEnter={() => setDesktopSidebarHovered(true)}
          onMouseMove={() => {
            if (!desktopSidebarHovered) setDesktopSidebarHovered(true);
          }}
          onMouseLeave={() => setDesktopSidebarHovered(false)}
          onFocus={() => setDesktopSidebarHovered(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDesktopSidebarHovered(false);
            }
          }}
          className="desktop-left-nav"
        >
          <div className="desktop-left-nav-inner">
            {/* Sidebar Brand Header — Locked Icon Position Across Collapsed & Expanded States */}
            <div className="desktop-sidebar-header min-h-[60px] border-b border-slate-100 flex items-center px-4 py-2.5 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => navigateTab(visibleNavItems[0]?.id || 'home')}
                  title={appShortName}
                  className="w-8 h-8 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-soft-bg)]/70 p-1 flex items-center justify-center shrink-0 hover:border-[var(--brand-primary)]/40 transition-colors"
                >
                  <img
                    data-testid="sidebar-university-logo"
                    src={universityLogoUrl}
                    alt={`${settings.universityName} logo`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </button>
                {!desktopSidebarCollapsed && (
                  <div className="min-w-0 flex-1">
                    <span
                      data-testid="sidebar-app-name"
                      className="font-display text-[14px] font-extrabold tracking-tight text-slate-900 block leading-tight truncate"
                    >
                      {appShortName}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 block truncate mt-0.5 leading-tight">
                      {activeStaffRoleDef ? activeStaffRoleDef.label : settings.departmentName}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Scrollable Primary Navigation — Zero Vertical/Horizontal Shift on Hover */}
            <nav
              aria-label="Primary desktop navigation"
              className="desktop-left-nav-scroll desktop-sidebar-nav flex flex-col gap-1 px-2.5 py-3"
            >
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    aria-label={item.label}
                    title={desktopSidebarCollapsed ? item.label : undefined}
                    className={`desktop-sidebar-nav-btn group w-full h-[38px] px-[13px] rounded-xl text-[13px] flex items-center gap-3 justify-start transition-colors duration-150 whitespace-nowrap shrink-0 overflow-hidden ${
                      active
                        ? 'bg-[var(--brand-primary)] text-white font-semibold shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <span className="relative inline-flex shrink-0">
                      <Icon
                        className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                          active
                            ? 'text-white'
                            : 'text-slate-500 group-hover:text-[var(--brand-primary)]'
                        }`}
                      />
                      {desktopSidebarCollapsed &&
                        item.id === 'queries' &&
                        openStudentQueries.length > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-600 ring-2 ring-white"
                          />
                        )}
                    </span>
                    {!desktopSidebarCollapsed && (
                      <span className="truncate flex-1 text-left">{item.label}</span>
                    )}
                    {!desktopSidebarCollapsed &&
                      item.id === 'queries' &&
                      openStudentQueries.length > 0 && (
                        <span
                          data-testid="sidebar-queries-badge"
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-bold ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {openStudentQueries.length > 99 ? '99+' : openStudentQueries.length}
                        </span>
                      )}
                    {!desktopSidebarCollapsed &&
                      item.id === 'logs' &&
                      activeStaffDevices.length > 0 && (
                        <span
                          className={`text-[11px] font-mono-tabular font-semibold ${
                            active ? 'text-white/90' : 'text-[var(--brand-primary)]'
                          }`}
                        >
                          {activeStaffDevices.length}
                        </span>
                      )}
                  </button>
                );
              })}
            </nav>

            {/* Bottom Anchored Compact Utility Footer */}
            <div className="desktop-sidebar-footer border-t border-slate-100 shrink-0 p-2.5 space-y-1.5">
              {isStaffPortal && staffSession ? (
                desktopSidebarCollapsed ? (
                  <button
                    type="button"
                    data-testid="staff-close-portal-btn"
                    onClick={() => void handleStaffSignOut()}
                    aria-label="Close Portal & Sign Out"
                    title={`Sign out (${staffSession.name})`}
                    className="w-10 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center justify-center transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="space-y-2">
                    <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                      <p className="text-xs font-semibold text-slate-900 truncate">{staffSession.name}</p>
                      <p className="text-[11px] font-mono-tabular text-slate-500 truncate">
                        @{staffSession.username}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="staff-close-portal-btn"
                      onClick={() => void handleStaffSignOut()}
                      className="desktop-sidebar-footer-btn w-full min-h-[34px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Close Portal</span>
                    </button>
                  </div>
                )
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="sidebar-logout-btn"
                    onClick={() => void handleWorkspaceSignOut()}
                    aria-label="Log Out"
                    title={desktopSidebarCollapsed ? 'Log Out' : undefined}
                    className={`desktop-sidebar-footer-btn rounded-xl border border-slate-200/90 bg-white hover:bg-red-50 hover:border-red-200 text-xs font-semibold text-slate-700 hover:text-red-700 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                      desktopSidebarCollapsed ? 'w-10 h-8 px-0' : 'w-full min-h-[34px] px-3'
                    }`}
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    {!desktopSidebarCollapsed && <span className="truncate">Log Out</span>}
                  </button>

                  {appLockEnabled ? (
                    <button
                      type="button"
                      onClick={() => setLocked(true)}
                      data-testid="sidebar-lock-app-btn"
                      aria-label="Lock App"
                      title={desktopSidebarCollapsed ? 'Lock App' : undefined}
                      className={`desktop-sidebar-footer-btn rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                        desktopSidebarCollapsed ? 'w-10 h-8 px-0' : 'w-full min-h-[34px] px-3'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      {!desktopSidebarCollapsed && <span>Lock App</span>}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigateTab('settings')}
                      data-testid="sidebar-set-pin-btn"
                      aria-label="Set PIN or Fingerprint"
                      title={desktopSidebarCollapsed ? 'Set PIN / Fingerprint' : undefined}
                      className={`desktop-sidebar-footer-btn rounded-xl border border-slate-200/90 bg-slate-50/90 hover:bg-[var(--brand-soft-bg)] hover:border-[var(--brand-border)] text-xs font-semibold text-slate-700 hover:text-[var(--brand-text-on-soft)] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                        desktopSidebarCollapsed ? 'w-10 h-8 px-0' : 'w-full min-h-[34px] px-3'
                      }`}
                    >
                      <Fingerprint className="w-3.5 h-3.5 text-[var(--brand-primary)] shrink-0" />
                      {!desktopSidebarCollapsed && <span className="truncate">Set PIN / Lock</span>}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex-1 flex flex-col min-w-0 desktop-main-column">
          {/* Sticky Brand-Tinted Banner Header (3-zone single-row contract) */}
          <header
            className={`sticky top-0 ${searchOpen ? 'z-40' : 'z-30'} pt-safe bg-brand-header-banner`}
          >
            <div className="relative desktop-top-header-inner w-full max-w-[1360px] mx-auto min-h-[58px] sm:min-h-[60px] py-2 px-4 sm:px-7 lg:px-8 flex items-center justify-between gap-4 lg:gap-6">
              {/* Zone 1: Clean Page Title + Department / Staff Role Subtitle */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="header-brand-compact w-9 h-9 rounded-xl border border-[var(--brand-border)] bg-white/90 p-1 items-center justify-center shrink-0 shadow-2xs">
                  <img
                    data-testid="header-university-logo"
                    src={universityLogoUrl}
                    alt={`${settings.universityName} logo`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-base sm:text-[19px] font-extrabold tracking-tight text-slate-900 leading-tight truncate">
                    {activeStaffRoleDef ? activeStaffRoleDef.portalName : activeNavLabel}
                  </div>
                  <p
                    data-testid="header-app-name"
                    className="text-[11px] sm:text-xs font-medium text-[var(--brand-text-on-soft)] truncate leading-snug mt-0.5"
                  >
                    {isStaffPortal && staffSession ? (
                      <span>
                        {staffSession.name} · {activeStaffRoleDef?.label}
                      </span>
                    ) : isUniversityAdmin && activeTab === 'university' ? (
                      <span>
                        University Super Administration · {universityRegistry.departments.length}{' '}
                        {universityRegistry.departments.length === 1 ? 'Department' : 'Departments'}
                      </span>
                    ) : (
                      <>
                        <span className="header-brand-compact-text">
                          {appShortName} · {settings.departmentName}
                        </span>
                        <span className="header-brand-desktop-text">
                          {isDepartmentPortal && departmentSession
                            ? `${settings.departmentName} · Department Portal`
                            : settings.departmentName}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Zone 2: Live Inline Header Search Bar + Anchored Results Dropdown (No Separate Modal) */}
              {!isStaffPortal && (
                <InlineHeaderSearch
                  open={searchOpen}
                  onOpenChange={setSearchOpen}
                  query={globalSearch}
                  onQueryChange={setGlobalSearch}
                  shortcutLabel={searchShortcutLabel}
                  workspaceId={activeWorkspaceId}
                  portalLabel={settings.departmentName}
                  forms={forms}
                  records={records}
                  contacts={contacts}
                  notes={notes}
                  departments={isUniversityAdmin ? universityRegistry.departments : []}
                  features={workspaceSearchFeatures}
                  isUniversityAdmin={isUniversityAdmin}
                  onSelectForm={(formId, targetTab = 'forms') => {
                    setSelectedFormId(formId);
                    navigateTab(targetTab);
                  }}
                  onSelectRecord={(rec) => {
                    setSelectedFormId(rec.formId);
                    setExternalRecordFilter(null);
                    setFocusedRecordId(rec.id);
                    navigateTab('records');
                  }}
                  onSelectContact={() => {
                    setToolsSubTab('contacts');
                    navigateTab('tools');
                  }}
                  onSelectNote={() => {
                    setToolsSubTab('notes');
                    navigateTab('tools');
                  }}
                  onSelectDepartment={(dept) => {
                    void handleOpenDepartmentPortal(dept.id, 'home');
                  }}
                  onSelectFeature={handleSelectSearchFeature}
                  onNavigateTab={navigateTab}
                  onOpenQrScanner={() => {
                    setToolsSubTab('qr-scanner');
                    navigateTab('tools');
                  }}
                  onOpenFileImporter={isStaffPortal ? undefined : () => setFileImporterOpen(true)}
                  onToast={showToast}
                />
              )}

              {/* Zone 3: Primary Action (Admin: Mobile Search + Scan QR; Staff: Close Portal) */}
              <div className="flex items-center gap-2 shrink-0">
                {isStaffPortal ? (
                  <button
                    type="button"
                    data-testid="header-staff-signout-btn"
                    onClick={() => void handleStaffSignOut()}
                    className="min-h-[40px] px-3.5 sm:px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Close Portal</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="header-search-icon-btn"
                      onClick={() => setSearchOpen(true)}
                      aria-label="Open quick search"
                      className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[var(--brand-border)] bg-white/90 hover:bg-white text-slate-700 shadow-2xs transition-colors"
                    >
                      <Search className="w-4 h-4 text-[var(--brand-primary)]" />
                    </button>

                    <NotificationCenter
                      notifications={workspaceNotifications}
                      onSelectNotification={handleSelectNotification}
                      onMarkRead={handleMarkNotificationRead}
                      onMarkAllRead={handleMarkAllNotificationsRead}
                      onDismiss={handleDismissNotification}
                      onDismissAll={handleDismissAllNotifications}
                      onOpenQueriesInbox={() => navigateTab('queries')}
                      browserAlertsEnabled={browserAlertsEnabled}
                      onToggleBrowserAlerts={() => void handleToggleBrowserAlerts()}
                    />

                    <button
                      type="button"
                      data-testid="header-qr-scanner-btn"
                      onClick={() => {
                        setToolsSubTab('qr-scanner');
                        navigateTab('tools');
                      }}
                      aria-label="Open QR Verification Scanner"
                      className="min-h-[40px] px-3.5 sm:px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
                    >
                      <QrCode className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">Scan QR</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </header>

          {/* Main Workspace Content (Supports Left/Right Touch Swipe Page Switching) */}
          <main
            id="main-workspace"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="flex-1 w-full max-w-[1360px] mx-auto px-3.5 sm:px-8 lg:px-10 py-4 sm:py-7 lg:py-8 main-workspace-pad touch-pan-y"
          >
            {!isStaffPortal && quotaGuardState.paused && (
              <div
                role="status"
                className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="font-semibold">Cloud Sync Paused:</strong>{' '}
                    {quotaGuardState.reason}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearFirestoreQuotaGuard();
                    cloudSnapshotBootstrappedUidRef.current = '';
                    showToast('Cloud sync resumed — refreshing live data...', 'success');
                  }}
                  className="min-h-[32px] px-3 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-semibold shrink-0"
                >
                  Resume Cloud Sync
                </button>
              </div>
            )}

            {!isStaffPortal && firestorePermissionError && (
              <div
                role="alert"
                className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 space-y-2.5 text-xs text-amber-950"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong className="font-semibold">Cloud Access Rules Needed:</strong>{' '}
                      {firestorePermissionError}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFirestorePermissionError(null)}
                    aria-label="Dismiss cloud access rules warning"
                    className="w-7 h-7 rounded-lg text-amber-700 hover:bg-amber-100 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(firestoreRulesRaw);
                        setRulesCopiedFromBanner(true);
                        showToast(
                          'Copied access rules! Paste into Cloud Console → Rules and click Publish.',
                          'success'
                        );
                        setTimeout(() => setRulesCopiedFromBanner(false), 2500);
                      } catch {
                        showToast('Clipboard unavailable — open the rules file in the project.', 'warning');
                      }
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-950 text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    {rulesCopiedFromBanner ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {rulesCopiedFromBanner ? 'Rules Copied' : 'Copy Access Rules'}
                  </button>
                  <a
                    href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/rules`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-3 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Cloud Console Rules
                  </a>
                </div>
              </div>
            )}

            {/* University Super Admin Active Portal Context Switcher (University Level OR any Department Portal) */}
            {isUniversityAdmin && activeTab !== 'university' && (
              <div
                data-testid="uni-active-dept-bar"
                className="mb-5 rounded-xl border border-slate-200 bg-white p-3 sm:px-4 sm:py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:items-center sm:justify-between gap-x-2.5 gap-y-2 overflow-hidden"
              >
                <div className="flex items-center gap-1.5 min-w-0 sm:shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary)] truncate">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">University Admin</span>
                  </span>
                  <span className="text-slate-300 hidden sm:inline">·</span>
                  <label
                    htmlFor="uni-dept-switcher-select"
                    className="text-xs font-medium text-slate-600 shrink-0 hidden sm:inline"
                  >
                    Active Portal:
                  </label>
                </div>

                <button
                  type="button"
                  data-testid="return-to-university-btn"
                  onClick={() => navigateTab('university')}
                  className="sm:order-3 min-h-[32px] sm:min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-[var(--brand-soft-bg)] hover:bg-[var(--brand-primary)] border border-[var(--brand-border)] text-[var(--brand-text-on-soft)] hover:text-white text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap justify-self-end"
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  University Portal
                </button>

                <div className="col-span-2 sm:order-2 w-full sm:flex-1 sm:max-w-[380px] sm:mr-auto min-w-0">
                  <select
                    id="uni-dept-switcher-select"
                    data-testid="uni-dept-switcher"
                    aria-label="Active Portal"
                    value={activeDepartmentId}
                    onChange={(e) => {
                      const nextPortalId = e.target.value;
                      const target = isUniversityLevelPortalId(nextPortalId)
                        ? createUniversityLevelPortalDescriptor(universityRegistry.universityBranding)
                        : universityRegistry.departments.find((d) => d.id === nextPortalId);
                      if (target) {
                        void loadAndEnterDepartmentWorkspace(
                          target,
                          universityRegistry.universityBranding,
                          { preferredTab: activeTab }
                        );
                      }
                    }}
                    className="block w-full max-w-full min-w-0 min-h-[38px] sm:min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 truncate focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white transition-colors"
                  >
                    <optgroup label="University Portal">
                      <option value={UNIVERSITY_LEVEL_PORTAL_ID}>
                        {resolveUniversityPortalName(universityRegistry.universityBranding)}
                      </option>
                    </optgroup>
                    <optgroup label="Department Portals">
                      {universityRegistry.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.departmentName} ({d.shortCode})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>
            )}

            {/* Global Persistent Active Form Bar — synced across Home, Forms, Records, Attendance, Queries & Tools */}
            {!isStaffPortal &&
              forms.length > 0 &&
              ['home', 'forms', 'records', 'attendance', 'queries', 'tools'].includes(activeTab) && (
                <div
                  data-testid="global-active-form-bar"
                  className="mb-4 rounded-xl border border-[var(--brand-border)]/80 bg-white px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary)] shrink-0">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      Active Form
                    </span>
                    <span className="text-[11px] text-slate-400 hidden md:inline">
                      · Auto-synced across all pages
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-1 sm:max-w-[440px] min-w-0">
                    <select
                      id="global-active-form-select"
                      data-testid="global-active-form-select"
                      aria-label="Global Active Form"
                      value={selectedFormId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedFormId(nextId);
                      }}
                      className="block w-full min-w-0 min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 truncate focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white transition-colors"
                    >
                      {forms.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.title} ({f.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

            <div
              key={`${activeWorkspaceId}:${activeTab}`}
              className={
                swipeDir > 0
                  ? 'animate-page-slide-next'
                  : swipeDir < 0
                    ? 'animate-page-slide-prev'
                    : ''
              }
            >
              <Suspense fallback={<ViewLoadingFallback />}>
              {isUniversityAdmin && activeTab === 'university' && (
                <UniversityAdminView
                  registry={universityRegistry}
                  activeDepartmentId={activeDepartmentId}
                  workspaceStats={workspaceStatsMap}
                  portalDevices={combinedPortalDevices}
                  universityAdminEmail={firebaseUser?.email || null}
                  isSyncingCloud={isSyncingFirestore}
                  onCreateDepartment={handleCreateDepartmentPortal}
                  onUpdateDepartment={handleUpdateDepartmentPortal}
                  onToggleDepartmentActive={handleToggleDepartmentActive}
                  onRevokeDepartmentSessions={handleRevokeDepartmentSessions}
                  onDeleteDepartment={handleDeleteDepartmentPortal}
                  onOpenDepartmentPortal={handleOpenDepartmentPortal}
                  onUpdateUniversityBranding={handleUpdateUniversityBranding}
                  onOpenDepartmentLoginPreview={() => setLoginOverlaySection('department')}
                  onOpenStudentPortal={handleOpenStudentPortal}
                  onOpenLogs={() => navigateTab('logs')}
                  executiveWorkspaces={executiveDigestWorkspaces}
                  isLoadingDigest={loadingCrossWorkspaces}
                  onRefreshExecutiveDigest={() => void refreshCrossWorkspaceSnapshots()}
                  onToast={showToast}
                />
              )}

              {!isStaffPortal && activeTab === 'home' && (
                <HomeView
                  forms={forms}
                  records={records}
                  contacts={contacts}
                  notes={notes}
                  settings={settings}
                  selectedFormId={selectedFormId}
                  onSelectForm={setSelectedFormId}
                  openStudentQueries={openStudentQueries}
                  onOpenQueriesInbox={(thread) => {
                    if (thread?.formId && forms.some((f) => f.id === thread.formId)) {
                      setSelectedFormId(thread.formId);
                    }
                    if (thread?.id) setFocusedQueryThreadId(thread.id);
                    navigateTab('queries');
                  }}
                  role="Admin"
                  workspaceUser={activeWorkspaceUserDisplay}
                  isSyncingCloud={isSyncingFirestore}
                  lastCloudSyncLabel={lastFirestoreSyncLabel}
                  onSignOut={handleWorkspaceSignOut}
                  onSyncCloud={handleSyncFirestoreNow}
                  onNavigate={navigateTab}
                  onSelectFormForRecords={(formId) => {
                    setSelectedFormId(formId);
                    navigateTab('records');
                  }}
                  onSelectFormForBuilder={(formId) => {
                    setSelectedFormId(formId);
                    setFormsLaunchTab('preview');
                    setFormsLaunchTrigger((n) => n + 1);
                    navigateTab('forms');
                  }}
                  onOpenExport={(formId) => {
                    setExportFilteredRecords(undefined);
                    setExportFormId(formId);
                  }}
                  onDeleteForm={handleDeleteForm}
                  onOpenQrScannerTool={() => {
                    setToolsSubTab('qr-scanner');
                    navigateTab('tools');
                  }}
                  onOpenCertificatesTool={() => {
                    if (!selectedFormId && forms[0]) {
                      setSelectedFormId(forms[0].id);
                    }
                    setFormsLaunchTab('certificates');
                    setFormsLaunchTrigger((n) => n + 1);
                    navigateTab('forms');
                  }}
                  onOpenContactsTool={() => {
                    setToolsSubTab('contacts');
                    navigateTab('tools');
                  }}
                  onOpenNotesTool={() => {
                    setToolsSubTab('notes');
                    navigateTab('tools');
                  }}
                  onOpenActiveForms={() => {
                    if (!selectedFormId || !forms.some((f) => f.id === selectedFormId)) {
                      const targetFormId = resolveFirstActiveFormId(forms);
                      if (targetFormId) setSelectedFormId(targetFormId);
                    }
                    setFormsLaunchTab('preview');
                    setFormsLaunchTrigger((n) => n + 1);
                    navigateTab('forms');
                  }}
                  onOpenSubmissions={() => {
                    if (!selectedFormId || !forms.some((f) => f.id === selectedFormId)) {
                      const resolved = buildDashboardRecordsFilter({}, forms, records);
                      if (resolved.formId) setSelectedFormId(resolved.formId);
                    }
                    setExternalRecordFilter(null);
                    navigateTab('records');
                  }}
                  onOpenRecentRecord={(record) => {
                    setSelectedFormId(record.formId);
                    setExternalRecordFilter(null);
                    setFocusedRecordId(record.id);
                    navigateTab('records');
                  }}
                  onOpenDepartmentRecords={(formId, departmentKey, options) => {
                    const filter = buildDashboardRecordsFilter(
                      {
                        formId,
                        departmentKey,
                        departmentName: options?.departmentName,
                        attendanceFilter: options?.attendanceFilter,
                        groupByDepartment: options?.groupByDepartment,
                        explanation: options?.explanation,
                      },
                      forms,
                      records
                    );
                    if (filter.formId) setSelectedFormId(filter.formId);
                    const hasConstraint =
                      Boolean(filter.departmentKey) ||
                      (filter.attendanceFilter && filter.attendanceFilter !== 'All') ||
                      (filter.statusFilter && filter.statusFilter !== 'All') ||
                      (filter.paymentFilter && filter.paymentFilter !== 'All') ||
                      Boolean(filter.groupByDepartment) ||
                      Boolean(filter.duplicatesOnly);
                    setExternalRecordFilter(hasConstraint ? filter : null);
                    navigateTab('records');
                  }}
                  onOpenDepartmentAttendance={(formId, departmentKey, options) => {
                    const filter = buildDashboardAttendanceFilter(
                      {
                        formId,
                        departmentKey,
                        departmentName: options?.departmentName,
                        attendanceFilter: options?.attendanceFilter,
                        groupByDepartment: options?.groupByDepartment,
                        explanation: options?.explanation,
                      },
                      forms,
                      records
                    );
                    if (filter.formId) setSelectedFormId(filter.formId);
                    const hasConstraint =
                      Boolean(filter.departmentKey) ||
                      (filter.attendanceFilter && filter.attendanceFilter !== 'all') ||
                      Boolean(filter.groupByDepartment);
                    setExternalAttendanceFilter(hasConstraint ? filter : null);
                    navigateTab('attendance');
                  }}
                  portalRoleLabel={activePortalRole.title}
                  departments={isUniversityAdmin ? universityRegistry.departments : undefined}
                  isUniversityAdmin={isUniversityAdmin}
                  onOpenNeedsReview={() => {
                    const resolved = resolveNeedsReviewRecordFilter(forms, records);
                    if (resolved?.formId) {
                      setSelectedFormId(resolved.formId);
                    }
                    setExternalRecordFilter(resolved);
                    navigateTab('records');
                  }}
                  onExecuteSmartAction={(action: SmartOperationAction) => {
                    if (action.target === 'records_duplicates') {
                      if (action.formId) setSelectedFormId(action.formId);
                      setExternalRecordFilter({
                        formId: action.formId,
                        duplicatesOnly: true,
                        explanation: action.title,
                      });
                      navigateTab('records');
                      return;
                    }
                    if (action.target === 'records_review') {
                      const flaggedRec = records.find(
                        (r) =>
                          (!action.formId || r.formId === action.formId) &&
                          r.status === 'Flagged'
                      );
                      const pendingRec = records.find(
                        (r) =>
                          (!action.formId || r.formId === action.formId) &&
                          r.status === 'Pending'
                      );
                      const targetRec = flaggedRec || pendingRec;
                      const targetFormId = targetRec?.formId || action.formId;
                      if (targetFormId) setSelectedFormId(targetFormId);
                      setExternalRecordFilter({
                        formId: targetFormId,
                        statusFilter: targetRec ? targetRec.status : 'Pending',
                        explanation: action.title,
                      });
                      navigateTab('records');
                      return;
                    }
                    if (action.target === 'form_builder') {
                      if (action.formId) setSelectedFormId(action.formId);
                      setFormsLaunchTab('editor');
                      setFormsLaunchTrigger((n) => n + 1);
                      navigateTab('forms');
                      return;
                    }
                    if (action.target === 'certificates') {
                      if (action.formId) setSelectedFormId(action.formId);
                      else if (!selectedFormId && forms[0]) setSelectedFormId(forms[0].id);
                      setFormsLaunchTab('certificates');
                      setFormsLaunchTrigger((n) => n + 1);
                      navigateTab('forms');
                      return;
                    }
                    if (action.target === 'attendance') {
                      if (action.formId) setSelectedFormId(action.formId);
                      setExternalAttendanceFilter(null);
                      navigateTab('attendance');
                      return;
                    }
                    if (action.target === 'university_portals') {
                      navigateTab('university');
                    }
                  }}
                />
              )}

              {activeTab === 'forms' && (!isStaffPortal || Boolean(activeStaffRoleDef?.canManageForms)) && (
                <div className="space-y-4">
                  {!isStaffPortal && certRetryJobs.length > 0 && (
                    <CertificateRetryQueueBar
                      jobs={certRetryJobs}
                      retryingIds={certRetryingIds}
                      retryingAll={certRetryingAll}
                      onRetryJob={(id) => void handleRetryCertJob(id)}
                      onRetryAll={() => void handleRetryAllCertJobs()}
                      onDismissJob={handleDismissCertJob}
                      onClearAll={handleClearCertRetryQueue}
                      compact
                    />
                  )}
                  <FormsView
                    forms={isStaffPortal ? staffScopedForms : forms}
                    records={isStaffPortal ? [] : records}
                    selectedFormId={selectedFormId}
                    settings={settings}
                    workspaceId={activeWorkspaceId}
                    role="Admin"
                    restrictedCreatorMode={isStaffPortal}
                    initialLaunchTab={isStaffPortal ? 'editor' : formsLaunchTab}
                    launchTabTrigger={formsLaunchTrigger}
                    isSyncingCloud={isSyncingFirestore}
                    onSyncCloud={isStaffPortal ? undefined : handleSyncFirestoreNow}
                    onSelectForm={setSelectedFormId}
                    onAddForm={handleAddForm}
                    onUpdateForm={handleUpdateForm}
                    onPersistCertificateOnline={
                      isStaffPortal ? undefined : handlePersistCertificateOnline
                    }
                    onDeleteForm={handleDeleteForm}
                    onSubmitRecord={(formId, data, attachments) =>
                      isStaffPortal
                        ? undefined
                        : handleAddRecord(formId, data, 'Pending', undefined, attachments)
                    }
                    onUpdateRecord={isStaffPortal ? () => {} : handleUpdateRecord}
                    onOpenRecordsForForm={(formId) => {
                      if (isStaffPortal) return;
                      setSelectedFormId(formId);
                      navigateTab('records');
                    }}
                    onOpenFileImporter={isStaffPortal ? undefined : () => setFileImporterOpen(true)}
                    onOpenPageScanner={
                      isStaffPortal
                        ? undefined
                        : () => {
                            setToolsSubTab('page-scanner');
                            navigateTab('tools');
                          }
                    }
                    onToast={showToast}
                  />
                </div>
              )}

              {!isStaffPortal && activeTab === 'records' && (
                <div className="space-y-4">
                  {certRetryJobs.length > 0 && (
                    <CertificateRetryQueueBar
                      jobs={certRetryJobs}
                      retryingIds={certRetryingIds}
                      retryingAll={certRetryingAll}
                      onRetryJob={(id) => void handleRetryCertJob(id)}
                      onRetryAll={() => void handleRetryAllCertJobs()}
                      onDismissJob={handleDismissCertJob}
                      onClearAll={handleClearCertRetryQueue}
                    />
                  )}
                  <RecordsView
                    forms={forms}
                    records={records}
                    selectedFormId={selectedFormId}
                    settings={settings}
                    role="Admin"
                    isSyncingCloud={isSyncingFirestore}
                    onSyncCloud={handleSyncFirestoreNow}
                  externalFilter={externalRecordFilter}
                  onClearExternalFilter={() => setExternalRecordFilter(null)}
                  focusRecordId={focusedRecordId}
                  onConsumeFocusRecord={() => setFocusedRecordId(null)}
                  onSelectForm={setSelectedFormId}
                  onUpdateForm={handleUpdateForm}
                  onAddRecord={handleAddRecord}
                  onUpdateRecord={handleUpdateRecord}
                  onDeleteRecords={handleDeleteRecords}
                  onOpenExport={(formId, filteredRecords) => {
                    setExportFilteredRecords(filteredRecords);
                    setExportFormId(formId);
                  }}
                  onOpenBulkEmail={({ formId, selectedRecordIds }) => {
                    setBulkEmailScope({
                      mode: 'specific_form',
                      formId,
                      selectedRecordIds,
                      nonce: Date.now(),
                    });
                    setQueriesSubTab('broadcast');
                    navigateTab('queries');
                  }}
                  onOpenFileImporter={() => setFileImporterOpen(true)}
                  onOpenPageScanner={() => {
                    setToolsSubTab('page-scanner');
                    navigateTab('tools');
                  }}
                    onToast={showToast}
                  />
                </div>
              )}

              {activeTab === 'attendance' && (!isStaffPortal || Boolean(activeStaffRoleDef?.canTakeAttendance)) && (
                <AttendanceView
                  forms={isStaffPortal ? staffScopedForms : forms}
                  records={isStaffPortal ? staffScopedAttendanceRecords : records}
                  selectedFormId={selectedFormId}
                  settings={settings}
                  restrictedMode={isStaffPortal}
                  isSyncingCloud={isSyncingFirestore}
                  onSyncCloud={isStaffPortal ? undefined : handleSyncFirestoreNow}
                  onSelectForm={setSelectedFormId}
                  onUpdateRecord={
                    isStaffPortal ? handleStaffAttendanceRecordUpdate : handleUpdateRecord
                  }
                  onUpdateForm={isStaffPortal ? undefined : handleUpdateForm}
                  onBulkUpdateRecords={
                    isStaffPortal ? () => {} : handleBulkUpdateRecords
                  }
                  onAttendanceMarked={handleAttendanceMarkedAudit}
                  externalFilter={externalAttendanceFilter}
                  onClearExternalFilter={() => setExternalAttendanceFilter(null)}
                  onToast={showToast}
                />
              )}

              {!isStaffPortal && activeTab === 'queries' && (
                <div data-testid="queries-inbox-view" className="space-y-5">
                  <section className="rounded-[24px] bg-luminous-banner border border-sky-200/80 p-4 sm:p-6 text-slate-900 shadow-[0_14px_34px_-24px_rgba(14,116,144,0.28)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
                        <span>Student Queries &amp; Email Inbox</span>
                        {openStudentQueries.length > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-xs font-bold font-mono-tabular">
                            {openStudentQueries.length} open
                          </span>
                        )}
                      </h1>
                      <p className="text-xs text-slate-600 mt-1">
                        View and reply directly to student queries submitted via <span className="font-mono-tabular">?query=...</span> links, send participant announcements, or clear old inbox logs.
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl bg-white/90 border border-slate-200 p-1 shrink-0 self-start sm:self-center shadow-2xs">
                      <button
                        type="button"
                        data-testid="queries-tab-inbox-btn"
                        onClick={() => setQueriesSubTab('inbox')}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          queriesSubTab === 'inbox'
                            ? 'bg-[var(--brand-primary)] text-white shadow-2xs'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Inbox className="w-3.5 h-3.5" />
                        Queries Inbox
                      </button>
                      <button
                        type="button"
                        data-testid="queries-tab-broadcast-btn"
                        onClick={() => setQueriesSubTab('broadcast')}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          queriesSubTab === 'broadcast'
                            ? 'bg-[var(--brand-primary)] text-white shadow-2xs'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Compose Email
                      </button>
                    </div>
                  </section>

                  {queriesSubTab === 'inbox' ? (
                    <FormEmailInboxPanel
                      forms={forms}
                      settings={settings}
                      threads={formEmailThreads}
                      defaultFormId={selectedFormId || 'ALL'}
                      initialThreadId={focusedQueryThreadId}
                      onSelectForm={(fid) => {
                        if (fid && fid !== 'ALL') setSelectedFormId(fid);
                      }}
                      senderName={
                        brevoStatusSummary?.defaultSenderName ||
                        settings.departmentName ||
                        'Department Portal'
                      }
                      senderEmail={
                        brevoStatusSummary?.defaultSenderEmail || DEFAULT_UNIVERSITY_SENDER_EMAIL
                      }
                      replyToEmail={
                        brevoStatusSummary?.suggestedReplyTo ||
                        DEFAULT_UNIVERSITY_SENDER_EMAIL
                      }
                      mailConnected={Boolean(brevoStatusSummary?.configured)}
                      onUpsertThread={handleUpsertFormEmailThread}
                      onDeleteThread={handleDeleteFormEmailThread}
                      onClearThreads={handleClearFormEmailThreads}
                      onToast={showToast}
                    />
                  ) : (
                    <BrevoEmailBroadcastHub
                      forms={forms}
                      records={records}
                      contacts={contacts}
                      settings={settings}
                      selectedFormId={selectedFormId}
                      onSelectForm={setSelectedFormId}
                      initialScope={bulkEmailScope}
                      externalThreads={formEmailThreads}
                      onUpsertExternalThread={handleUpsertFormEmailThread}
                      onDeleteExternalThread={handleDeleteFormEmailThread}
                      onClearExternalThreads={handleClearFormEmailThreads}
                      onBrevoStatusChange={setBrevoStatusSummary}
                      onUpdateRecord={(recordId, patch) => {
                        const existing = records.find((r) => r.id === recordId);
                        if (existing) {
                          handleUpdateRecord({ ...existing, ...patch });
                        }
                      }}
                      onToast={showToast}
                    />
                  )}
                </div>
              )}

              {!isStaffPortal && activeTab === 'tools' && (
                <ToolsView
                  activeSubTab={toolsSubTab}
                  onChangeSubTab={setToolsSubTab}
                  workspaceId={session?.workspaceId || PRIMARY_WORKSPACE_ID}
                  forms={forms}
                  records={records}
                  contacts={contacts}
                  notes={notes}
                  settings={settings}
                  selectedFormId={selectedFormId}
                  onSelectForm={setSelectedFormId}
                  automationLogs={automationLogs}
                  isRunningAutomationSweep={isRunningAutomationSweep}
                  onUpdateAutomationConfig={handleUpdateAutomationConfig}
                  onRunAutomationSweepNow={() => void runAutomationSweep('manual')}
                  onClearAutomationLogs={handleClearAutomationLogs}
                  onOpenScannedRecord={(record) => {
                    setSelectedFormId(record.formId);
                    setExternalRecordFilter(null);
                    setFocusedRecordId(record.id);
                    navigateTab('records');
                  }}
                  onCommitNewTable={handleCommitNewTable}
                  onAppendToExistingForm={handleAppendToExistingForm}
                  onAddContact={handleAddContact}
                  onUpdateContact={handleUpdateContact}
                  onDeleteContact={handleDeleteContact}
                  onAddNote={handleAddNote}
                  onUpdateNote={handleUpdateNote}
                  onDeleteNote={handleDeleteNote}
                  onToast={showToast}
                />
              )}

              {!isStaffPortal && activeTab === 'logs' && (
                <LogsView
                  activeStaffDevices={activeStaffDevices}
                  portalDevices={combinedPortalDevices}
                  portalScopeLabel={
                    isUniversityAdmin && isUniversityLevelPortalId(activeDepartmentId)
                      ? 'All University & Department Portals'
                      : settings.departmentName
                  }
                  isUniversityAdmin={isUniversityAdmin}
                  isRefreshingDevices={isRefreshingDevices || isRefreshingAuditLogs}
                  staffAuditLogs={combinedStaffAuditLogs}
                  staffAccounts={staffAccounts}
                  currentUser={{
                    displayName:
                      settings.adminName?.trim() ||
                      activeWorkspaceUserDisplay?.displayName ||
                      (isUniversityAdmin ? 'University Administrator' : 'Department Administrator'),
                    email: activeWorkspaceUserDisplay?.email || null,
                    roleLabel: isUniversityAdmin
                      ? 'University Super Admin'
                      : 'Department Portal Admin',
                    signedInAt:
                      departmentSession?.signedInAt || adminSessionStartedAtRef.current,
                    portalTier: isUniversityAdmin ? 'university' : 'department',
                    sessionId:
                      departmentSession?.sessionId || universityDeviceSessionIdRef.current,
                    workspaceId: activeWorkspaceId,
                    departmentName: isUniversityLevelPortalId(activeDepartmentId)
                      ? resolveUniversityPortalShortLabel(universityRegistry.universityBranding)
                      : settings.departmentName,
                  }}
                  departmentName={settings.departmentName}
                  onRefreshDevices={() => {
                    void handleRefreshStaffDevices();
                    void handleRefreshAuditLogs();
                    void fetchUniversityActiveDevices();
                  }}
                  onRevokeDevice={handleRevokeStaffDevice}
                  onRevokePortalDevice={handleRevokePortalDevice}
                  onClearLogs={handleClearAuditLogs}
                  onOpenStaffSettings={() => navigateTab('settings')}
                  onToast={showToast}
                />
              )}

              {!isStaffPortal && activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  forms={forms}
                  staffAccounts={staffAccounts}
                  activeStaffDevices={activeStaffDevices}
                  isRefreshingDevices={isRefreshingDevices}
                  workspaceUser={
                    activeWorkspaceUserDisplay
                      ? {
                          displayName: activeWorkspaceUserDisplay.displayName,
                          email: activeWorkspaceUserDisplay.email,
                        }
                      : null
                  }
                  isDepartmentPortalManaged={
                    isDepartmentPortal && Boolean(settings.universityBrandingLocked)
                  }
                  activePortalRole={activePortalRole}
                  portalContextName={
                    isUniversityLevelPortalId(activeDepartmentId)
                      ? resolveUniversityPortalName(universityRegistry.universityBranding)
                      : settings.departmentName
                  }
                  lastCloudSyncLabel={lastFirestoreSyncLabel}
                  onUpdateSettings={handleUpdateSettings}
                  onSyncPortalNameToCloud={handleSyncPortalNameToCloudNow}
                  onSaveStaffAccounts={handleSaveStaffAccounts}
                  onRefreshStaffDevices={handleRefreshStaffDevices}
                  onRevokeStaffDevice={handleRevokeStaffDevice}
                  onRevokeAllStaffDevices={handleRevokeAllStaffDevices}
                  onOpenStaffLoginPreview={() => setLoginOverlaySection('staff')}
                  onSignOut={handleWorkspaceSignOut}
                  onSyncCloudSnapshot={handleSyncFirestoreNow}
                  onExportBackup={handleExportBackup}
                  onImportBackup={handleImportBackup}
                  onLockNow={() => setLocked(true)}
                  activityLogsCount={combinedStaffAuditLogs.length}
                  emailThreadsCount={formEmailThreads.length}
                  sentEmailCount={sentEmailCount}
                  resolvedQueryCount={resolvedQueryCount}
                  recordsCount={records.length}
                  onClearActivityLogs={handleClearAuditLogs}
                  onClearEmailThreads={handleClearFormEmailThreads}
                  onSaveOfflineSnapshotNow={handleSaveOfflineSnapshotNow}
                  onSyncOfflineQueuesNow={handleSyncOfflineQueuesNow}
                  onToast={showToast}
                />
              )}
              </Suspense>
              <footer
                data-testid={isStaffPortal ? 'staff-portal-footer' : 'workspace-footer'}
                className="mt-8 pt-4 border-t border-slate-200/80"
              >
                <StudioCreditBadge context="system" align="center" />
              </footer>
            </div>
          </main>
        </div>

        {/* Floating Icon-Only Bottom Navigation Dock with Movable Orbit Border (Tablet & Mobile Only) */}
        <nav
          aria-label="Primary mobile and tablet navigation"
          data-dock-visible="true"
          data-testid="mobile-bottom-nav"
          className="mobile-tablet-bottom-nav mobile-dock-shell fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#F3F5F9]/95 via-[#F3F5F9]/75 to-transparent pointer-events-none"
        >
          <div className="dock-orbit-frame mobile-dock-frame pointer-events-auto">
            <div className="dock-orbit-surface mobile-dock-row">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.id)}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={active ? 'page' : undefined}
                    className={`relative mobile-dock-btn ${
                      active ? 'mobile-dock-btn-active' : 'mobile-dock-btn-idle'
                    }`}
                  >
                    <Icon className="mobile-dock-icon" />
                    {item.id === 'queries' && openStudentQueries.length > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center ring-2 ring-white"
                      >
                        {openStudentQueries.length > 9 ? '9+' : openStudentQueries.length}
                      </span>
                    )}
                    <span className="sr-only">{item.label}</span>
                  </button>
                );
              })}
              {isStaffPortal && (
                <button
                  type="button"
                  onClick={() => void handleStaffSignOut()}
                  aria-label="Close Portal"
                  title="Close Portal"
                  className="mobile-dock-btn mobile-dock-btn-exit"
                >
                  <LogOut className="mobile-dock-icon" strokeWidth={2.1} aria-hidden="true" />
                  <span className="sr-only">Close Portal</span>
                </button>
              )}
            </div>
          </div>
        </nav>

        {/* Export Bottom Sheet (lazy-mounted only when opened) */}
        {exportForm !== null && (
          <Suspense fallback={null}>
            <ExportSheet
              open
              form={exportForm}
              records={exportFormRecords}
              filteredRecords={exportFilteredRecords}
              settings={settings}
              onClose={() => {
                setExportFormId(null);
                setExportFilteredRecords(undefined);
              }}
              onToast={showToast}
            />
          </Suspense>
        )}

        {/* Enterprise Universal File Importer (lazy-mounted only when opened) */}
        {fileImporterOpen && (
          <Suspense fallback={null}>
            <FileDataImporterModal
              open
              forms={forms}
              settings={settings}
              onClose={() => setFileImporterOpen(false)}
              onCommitNewTable={handleCommitNewTable}
              onAppendToExistingForm={handleAppendToExistingForm}
              onToast={showToast}
            />
          </Suspense>
        )}

        {/* Toast Notifications (with Undo support) */}
        <div
          aria-live="polite"
          className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-md bg-white flex items-center justify-between gap-3 text-xs font-medium ${
                t.type === 'error'
                  ? 'border-red-200 text-red-800'
                  : t.type === 'warning'
                    ? 'border-amber-200 text-amber-900'
                    : t.type === 'success'
                      ? 'border-[var(--brand-border)] text-slate-900'
                      : 'border-slate-200 text-slate-800'
              }`}
            >
              <span>{t.message}</span>
              {t.undoAction && (
                <button
                  type="button"
                  onClick={() => {
                    t.undoAction?.();
                    setToasts((prev) => prev.filter((item) => item.id !== t.id));
                  }}
                  className="font-bold text-[var(--brand-primary)] hover:underline whitespace-nowrap shrink-0"
                >
                  Undo
                </button>
              )}
            </div>
          ))}
        </div>
        {/* Offline Mode Status Banner */}
        <OfflineIndicator
          pendingCount={pendingOfflineCount}
          onSyncNow={() => void handleSyncOfflineQueuesNow()}
        />
      </div>
    </BrandingProvider>
  );
}
