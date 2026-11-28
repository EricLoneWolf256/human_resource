import type {
  ApplicationStatus,
  AppraisalCycleStatus,
  AppraisalStatus,
  AppraisalTemplateType,
  AssetReturnStatus,
  AssignmentType,
  AttendanceExceptionStatus,
  AttendanceExceptionType,
  CareerCaseStatus,
  CareerCaseType,
  ChangeRequestStatus,
  CompensationStatus,
  CompensationType,
  ContractRenewalStatus,
  ContractStatus,
  ContractType,
  DeliveryStatus,
  DeprovisioningTrigger,
  DelegationStatus,
  DocumentCategory,
  DocumentStatus,
  EmploymentStatus,
  EmploymentType,
  ExitClearanceStatus,
  ExitTaskStatus,
  ExitTaskType,
  ExportFormat,
  ExportFrequency,
  HrRequestCategory,
  HrRequestStatus,
  LeaveRequestStatus,
  NotificationChannel,
  NotificationDigestFrequency,
  NotificationPriority,
  OnboardingStatus,
  OnboardingTaskStatus,
  OrgUnitType,
  PanelRole,
  PolicyStatus,
  PositionStatus,
  ProbationOutcome,
  ProfileStatus,
  RequisitionStatus,
  ReminderType,
  RetentionStatus,
  ScopeType,
  ScorecardRecommendation,
  SensitivityLevel,
  SsoConnectionStatus,
  SsoLinkStatus,
  SsoProvider,
  SuccessionReadiness,
  SuccessionRisk,
  TrainingCourseCategory,
  TrainingRequestStatus,
  UnitStatus,
  UserStatus,
  WorkflowStepStatus,
} from './enums.js';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface RoleAssignmentDto {
  id: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  scopeType: ScopeType;
  scopeUnitId: string | null;
  scopeUnitName: string | null;
  startDate: string;
  endDate: string | null;
  assignedByName: string | null;
  reason: string | null;
  effective: boolean;
}

export interface SessionUser {
  id: string;
  email: string;
  status: UserStatus;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  employeeId: string | null;
  employee: {
    id: string;
    staffNumber: string;
    firstName: string;
    lastName: string;
    preferredName: string | null;
  } | null;
  permissions: string[];
  roleAssignments: RoleAssignmentDto[];
  lastLoginAt: string | null;
}

export interface MfaSetupDto {
  secret: string;
  otpauthUrl: string;
}

export interface MfaEnabledDto {
  recoveryCodes: string[];
}

export interface MfaChallengeDto {
  mfaRequired: true;
  challengeToken: string;
}

export interface LoginSessionDto {
  mfaRequired?: false;
  accessToken: string;
  user: SessionUser;
}

export type LoginResultDto = LoginSessionDto | MfaChallengeDto;

export interface EmployeeListItem {
  id: string;
  staffNumber: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  fullName: string;
  employmentType: EmploymentType;
  employmentStatus: EmploymentStatus;
  profileStatus: ProfileStatus;
  contactEmail: string | null;
  hireDate: string | null;
  primaryUnit: { id: string; name: string } | null;
  positionTitle: string | null;
}

export interface AssignmentDto {
  id: string;
  employeeId: string;
  unitId: string;
  unitName: string;
  positionId: string | null;
  positionTitle: string | null;
  supervisorEmployeeId: string | null;
  supervisorName: string | null;
  startDate: string;
  endDate: string | null;
  assignmentType: AssignmentType;
  isActing: boolean;
  notes: string | null;
  current: boolean;
}

export interface StatusHistoryDto {
  id: string;
  fromStatus: EmploymentStatus | null;
  toStatus: EmploymentStatus;
  effectiveDate: string;
  reason: string | null;
  changedByName: string | null;
  createdAt: string;
}

export interface EmergencyContactDto {
  id: string;
  name: string;
  relationship: string;
  phone: string;
}

export interface QualificationDto {
  id: string;
  institution: string;
  award: string;
  fieldOfStudy: string | null;
  yearCompleted: number | null;
  verified: boolean;
}

export interface EmployeeDetail extends EmployeeListItem {
  middleName: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  nationalId: string | null;
  phone: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  emergencyContacts: EmergencyContactDto[];
  qualifications: QualificationDto[];
  assignments: AssignmentDto[];
  statusHistory: StatusHistoryDto[];
  completeness: { percent: number; missingFields: string[] };
  sensitiveVisible: boolean;
}

export interface OrgUnitDto {
  id: string;
  code: string;
  name: string;
  type: OrgUnitType;
  parentId: string | null;
  parentName: string | null;
  headEmployeeId: string | null;
  headName: string | null;
  status: UnitStatus;
  effectiveFrom: string;
  effectiveTo: string | null;
  employeeCount: number;
}

export interface OrgTreeNode extends OrgUnitDto {
  children: OrgTreeNode[];
}

export interface PositionDto {
  id: string;
  code: string;
  title: string;
  description: string | null;
  grade: string | null;
  unitId: string;
  unitName: string;
  approvedHeadcount: number;
  filledCount: number;
  status: PositionStatus;
}

export interface DocumentDto {
  id: string;
  employeeId: string;
  employeeName: string | null;
  category: DocumentCategory;
  title: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  sensitivity: SensitivityLevel;
  version: number;
  expiryDate: string | null;
  retentionStatus: RetentionStatus;
  uploadedByName: string | null;
  uploadedAt: string;
  verifiedByName: string | null;
  verifiedAt: string | null;
  verificationNote: string | null;
}

export interface NotificationDto {
  id: string;
  eventType: string;
  title: string;
  safeSummary: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  priority: NotificationPriority;
  createdAt: string;
  readAt: string | null;
}

export interface AuditEventDto {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface UserDto {
  id: string;
  email: string;
  status: UserStatus;
  mustChangePassword: boolean;
  employeeId: string | null;
  employeeName: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  roles: RoleAssignmentDto[];
}

export interface RoleDto {
  id: string;
  key: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface ChangeRequestDto {
  id: string;
  employeeId: string;
  employeeName: string | null;
  field: string;
  currentValue: string | null;
  requestedValue: string;
  reason: string | null;
  status: ChangeRequestStatus;
  requestedByName: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  createdAt: string;
}

export interface DashboardPayload {
  scopeLabel: string;
  unreadNotifications: number;
  headcount: {
    total: number;
    byStatus: Record<string, number>;
    byType: Record<string, number>;
  } | null;
  pendingChangeRequests: number | null;
  pendingDocuments: number | null;
  expiringContracts: {
    documentId: string;
    title: string;
    employeeName: string;
    expiryDate: string;
  }[];
  recentHires: {
    id: string;
    fullName: string;
    staffNumber: string;
    hireDate: string;
    unitName: string | null;
  }[];
  profile: {
    staffNumber: string;
    profileStatus: ProfileStatus;
    completenessPercent: number;
    pendingChangeRequests: number;
    documentCount: number;
  } | null;
  phase2: {
    pendingLeaveApprovals: number | null;
    openHrRequests: number | null;
    expiringContracts: number | null;
    probationReviewsDue: number | null;
    onboardingCompletion: { completed: number; total: number } | null;
  } | null;
  phase3: {
    openVacancies: number | null;
    applicationsInProgress: number | null;
    appraisalsInReview: number | null;
    pendingTrainingApprovals: number | null;
    pendingCareerCases: number | null;
  } | null;
  admin: {
    usersByStatus: Record<string, number>;
    activeRoleAssignments: number;
    expiringAssignments7d: number;
    recentAudit: AuditEventDto[];
  } | null;
}

export interface ReportPeriodDto {
  from: string;
  to: string;
  unitId: string | null;
  unitName: string | null;
  generatedAt: string;
  scopeLabel: string;
}

export interface ReportMetricDto {
  label: string;
  count: number;
}

export interface ReportCompletionDto {
  completed: number;
  total: number;
}

export interface WorkforceReportDto {
  total: number;
  byStatus: Record<string, number>;
  byEmploymentType: Record<string, number>;
  byUnit: ReportMetricDto[];
  byGrade: ReportMetricDto[];
  academic: { academic: number; nonAcademic: number };
  hires: number;
  exits: number;
}

export interface OperationsReportDto {
  leaveByStatus: Record<string, number>;
  leaveByType: ReportMetricDto[];
  leaveDaysApproved: number;
  pendingLeave: number;
  contractsExpiring30Days: number;
  contractsByRenewalStatus: Record<string, number>;
  requestsByCategory: ReportMetricDto[];
  requestsByStatus: Record<string, number>;
  openRequests: number;
  averageRequestResolutionDays: number | null;
  onboardingCompletion: ReportCompletionDto;
  probationPending: number;
  appraisalCompletion: ReportCompletionDto;
  overdueAppraisals: number;
  trainingCompletion: ReportCompletionDto;
  certificatesExpiring90Days: number;
  vacanciesPublished: number;
  applicationsReceived: number;
  applicationsByStatus: Record<string, number>;
  averageTimeToFillDays: number | null;
}

export interface GovernanceReportDto {
  activeRoleAssignments: number | null;
  expiringRoleAssignments30Days: number | null;
  activeDelegations: number | null;
  expiringDelegations30Days: number | null;
  auditEvents: number | null;
  reportExports: number | null;
}

export interface ReportPayload {
  period: ReportPeriodDto;
  workforce: WorkforceReportDto;
  operations: OperationsReportDto;
  governance: GovernanceReportDto;
}

export interface ReportPresetDto {
  id: string;
  name: string;
  query: { from?: string; to?: string; unitId?: string };
  createdAt: string;
  updatedAt: string;
}

export interface LeaveTypeDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  requiresReason: boolean;
  requiresEvidence: boolean;
  requiresHrReview: boolean;
  isActive: boolean;
  policies: LeavePolicyDto[];
}

export interface LeavePolicyDto {
  id: string;
  leaveTypeId: string;
  period: string;
  entitlementDays: number;
  carryoverCapDays: number;
  maxConsecutiveDays: number;
  minNoticeDays: number;
  allowNegativeBalance: boolean;
}

export interface LeaveBalanceDto {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  period: string;
  entitlementDays: number;
  carryoverDays: number;
  usedDays: number;
  adjustmentDays: number;
  availableDays: number;
}

export interface WorkflowStepDto {
  id: string;
  stepOrder: number;
  name: string;
  approverRoleKey: string | null;
  approverName: string | null;
  status: WorkflowStepStatus;
  decision: string | null;
  comment: string | null;
  actedAt: string | null;
  dueAt: string | null;
}

export interface LeaveRequestDto {
  id: string;
  employeeId: string;
  employeeName: string;
  staffNumber: string;
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysRequested: number;
  reason: string | null;
  isHalfDay: boolean;
  status: LeaveRequestStatus;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionComment: string | null;
  createdAt: string;
  steps: WorkflowStepDto[];
  documentIds: string[];
}

export interface HrRequestDto {
  id: string;
  reference: string;
  requesterEmployeeId: string;
  requesterName: string;
  requestedForEmployeeId: string | null;
  category: HrRequestCategory;
  subject: string;
  description: string;
  sensitivity: SensitivityLevel;
  status: HrRequestStatus;
  assignedToUserId: string | null;
  assignedToName: string | null;
  dueAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  feedbackRating: number | null;
  isRestricted: boolean;
  createdAt: string;
  events: {
    id: string;
    action: string;
    comment: string | null;
    actorName: string | null;
    createdAt: string;
  }[];
}

export interface ContractDto {
  id: string;
  employeeId: string;
  employeeName: string;
  type: ContractType;
  status: ContractStatus;
  renewalStatus: ContractRenewalStatus;
  startDate: string;
  endDate: string | null;
  documentId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ProbationRecordDto {
  id: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  reviewDate: string;
  outcome: ProbationOutcome;
  notes: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
}

export interface OnboardingTemplateDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  tasks: {
    id: string;
    title: string;
    description: string | null;
    ownerRoleKey: string;
    dueOffsetDays: number;
    isRequired: boolean;
    sortOrder: number;
  }[];
}

export interface OnboardingTaskDto {
  id: string;
  checklistId: string;
  templateTaskId: string | null;
  title: string;
  description: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  dueDate: string | null;
  status: OnboardingTaskStatus;
  comment: string | null;
  completedAt: string | null;
  sortOrder: number;
}

export interface OnboardingChecklistDto {
  id: string;
  employeeId: string;
  employeeName: string;
  templateId: string;
  templateName: string;
  status: OnboardingStatus;
  dueDate: string | null;
  startedAt: string | null;
  completedAt: string | null;
  tasks: OnboardingTaskDto[];
}

export interface ReminderDto {
  id: string;
  type: ReminderType;
  entityType: string;
  entityId: string;
  recipientUserId: string;
  recipientName: string;
  dueDate: string;
  status: 'PENDING' | 'SENT' | 'DISMISSED';
  message: string;
  createdAt: string;
  sentAt: string | null;
}

export interface DelegationDto {
  id: string;
  grantorUserId: string;
  grantorName: string;
  delegateUserId: string;
  delegateName: string;
  permissionKey: string;
  scopeType: ScopeType;
  scopeUnitId: string | null;
  scopeUnitName: string | null;
  startDate: string;
  endDate: string | null;
  reason: string;
  status: DelegationStatus;
  revokedAt: string | null;
}

export interface VacancyDto {
  id: string;
  code: string;
  title: string;
  description: string | null;
  requirements: string | null;
  unitId: string;
  unitName: string;
  positionId: string | null;
  positionTitle: string | null;
  employmentType: EmploymentType;
  openings: number;
  closingDate: string;
  salaryGrade: string | null;
  status: RequisitionStatus;
  publishedAt: string | null;
  approvedByName: string | null;
  createdAt: string;
}

export interface ApplicationEventDto {
  id: string;
  action: string;
  note: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface InterviewDto {
  id: string;
  applicationId: string;
  applicationReference: string;
  scheduledAt: string;
  location: string | null;
  note: string | null;
  panelMemberName: string | null;
  createdAt: string;
}

export interface ScorecardDto {
  id: string;
  applicationId: string;
  panelAssignmentId: string;
  panelMemberName: string | null;
  criteria: { name: string; score: number; comment?: string | null }[];
  averageScore: number;
  recommendation: ScorecardRecommendation;
  strengths: string | null;
  concerns: string | null;
  submittedAt: string;
}

export interface ApplicationDto {
  id: string;
  reference: string;
  vacancyId: string;
  vacancyTitle: string;
  applicantId: string;
  applicantName: string;
  email: string;
  phone: string | null;
  coverNote: string | null;
  qualifications: string | null;
  status: ApplicationStatus;
  submittedAt: string;
  screeningNote: string | null;
  decisionNote: string | null;
  decisionByName: string | null;
  decisionAt: string | null;
  offerDetails: string | null;
  offeredAt: string | null;
  offerRespondedAt: string | null;
  createdAt: string;
  events: ApplicationEventDto[];
  interviews: InterviewDto[];
  scorecards: ScorecardDto[];
}

export interface PanelAssignmentDto {
  id: string;
  vacancyId: string;
  vacancyTitle: string;
  userId: string;
  userName: string;
  role: PanelRole;
  createdAt: string;
}

export interface PublicVacancyDto {
  id: string;
  code: string;
  title: string;
  description: string | null;
  requirements: string | null;
  unitName: string;
  positionTitle: string | null;
  employmentType: EmploymentType;
  openings: number;
  closingDate: string;
  publishedAt: string | null;
}

export interface ApplicationTrackingDto {
  reference: string;
  vacancyTitle: string;
  status: ApplicationStatus;
  submittedAt: string;
  decisionAt: string | null;
  offerDetails: string | null;
}

export interface AppraisalCycleDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  templateType: AppraisalTemplateType;
  startDate: string;
  endDate: string;
  status: AppraisalCycleStatus;
  appraisalCount: number;
}

export interface AppraisalObjectiveDto {
  id: string;
  title: string;
  target: string;
  weight: number;
  selfRating: number | null;
  supervisorRating: number | null;
}

export interface AppraisalDto {
  id: string;
  cycleId: string;
  cycleName: string;
  employeeId: string;
  employeeName: string;
  staffNumber: string;
  templateType: AppraisalTemplateType;
  status: AppraisalStatus;
  objectives: AppraisalObjectiveDto[];
  selfRating: number | null;
  selfComment: string | null;
  supervisorRating: number | null;
  supervisorComment: string | null;
  hodRating: number | null;
  hodComment: string | null;
  hrComment: string | null;
  finalRating: number | null;
  finalComment: string | null;
  developmentPlan: string | null;
  submittedAt: string | null;
  finalizedAt: string | null;
  createdAt: string;
}

export interface TrainingCourseDto {
  id: string;
  code: string;
  title: string;
  description: string | null;
  category: TrainingCourseCategory;
  provider: string | null;
  durationHours: number;
  isActive: boolean;
}

export interface TrainingRequestDto {
  id: string;
  reference: string;
  employeeId: string;
  employeeName: string;
  courseId: string;
  courseTitle: string;
  reason: string;
  neededBy: string | null;
  status: TrainingRequestStatus;
  supervisorComment: string | null;
  hrComment: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TrainingRecordDto {
  id: string;
  employeeId: string;
  employeeName: string;
  courseId: string;
  courseTitle: string;
  requestId: string | null;
  completedAt: string;
  score: number | null;
  certificateNumber: string | null;
  expiryDate: string | null;
  createdAt: string;
}

export interface EmployeeSkillDto {
  id: string;
  employeeId: string;
  name: string;
  certificateNumber: string | null;
  issuedAt: string;
  expiryDate: string | null;
  isExpired: boolean;
}

export interface CareerCaseEventDto {
  id: string;
  action: string;
  note: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface CareerCaseDto {
  id: string;
  reference: string;
  employeeId: string;
  employeeName: string;
  type: CareerCaseType;
  status: CareerCaseStatus;
  currentUnitId: string;
  currentPositionId: string | null;
  proposedUnitId: string | null;
  proposedPositionId: string | null;
  effectiveDate: string;
  reason: string;
  eligibilityNote: string | null;
  documentsVerified: boolean;
  committeeNote: string | null;
  decisionNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  createdAt: string;
  events: CareerCaseEventDto[];
}

export interface NotificationPreferenceDto {
  userId: string;
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
  webhookEnabled: boolean;
  digestFrequency: NotificationDigestFrequency;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDeliveryDto {
  id: string;
  notificationId: string | null;
  channel: NotificationChannel;
  status: DeliveryStatus;
  recipient: string;
  subject: string;
  providerMessageId: string | null;
  error: string | null;
  attemptCount: number;
  createdAt: string;
  sentAt: string | null;
}

export interface CompensationRecordDto {
  id: string;
  employeeId: string;
  componentType: CompensationType;
  currency: string;
  amount: number;
  effectiveDate: string;
  endDate: string | null;
  status: CompensationStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceExceptionDto {
  id: string;
  employeeId: string;
  exceptionType: AttendanceExceptionType;
  occurredAt: string;
  reason: string;
  status: AttendanceExceptionStatus;
  decidedByUserId: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExitTaskDto {
  id: string;
  clearanceId: string;
  taskType: ExitTaskType;
  status: ExitTaskStatus;
  ownerUserId: string | null;
  note: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExitClearanceDto {
  id: string;
  employeeId: string;
  lastWorkingDay: string;
  status: ExitClearanceStatus;
  note: string | null;
  initiatedByUserId: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tasks: ExitTaskDto[];
}

export interface AssetReturnDto {
  id: string;
  employeeId: string;
  assetTag: string;
  assetName: string;
  status: AssetReturnStatus;
  note: string | null;
  returnedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkforceForecastDto {
  generatedAt: string;
  horizonMonths: number;
  unitId: string | null;
  unitName: string | null;
  currentHeadcount: number;
  projectedHeadcount: number;
  changePercent: number;
  snapshotId: string;
  byUnit: Array<{
    unitId: string;
    unitName: string;
    currentHeadcount: number;
    projectedHeadcount: number;
  }>;
}

export interface SuccessionPlanDto {
  id: string;
  positionId: string;
  employeeId: string;
  readiness: SuccessionReadiness;
  risk: SuccessionRisk;
  note: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyDocumentDto {
  id: string;
  title: string;
  category: string;
  version: string;
  status: PolicyStatus;
  publishedAt: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledExportDto {
  id: string;
  name: string;
  reportType: string;
  format: ExportFormat;
  frequency: ExportFrequency;
  nextRunAt: string;
  recipientEmails: string[];
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: 'PENDING' | 'SUCCESS' | 'FAILED';
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface SsoConnectionDto {
  id: string;
  provider: SsoProvider;
  displayName: string;
  metadataUrl: string;
  clientId: string;
  issuer: string;
  jwksUrl: string | null;
  scopes: string | null;
  secretConfigured: boolean;
  status: SsoConnectionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SsoIdentityLinkDto {
  id: string;
  userId: string;
  connectionId: string;
  externalSubject: string;
  status: SsoLinkStatus;
  linkedAt: string;
  revokedAt: string | null;
}

export interface DeprovisioningRuleDto {
  id: string;
  name: string;
  trigger: DeprovisioningTrigger;
  revokeSessions: boolean;
  revokeSsoLinks: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeprovisionResultDto {
  userId: string;
  sessionsRevoked: number;
  ssoLinksRevoked: number;
  notificationPreferencesDisabled: boolean;
  reason: string;
}

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  ACCOUNT_DEACTIVATED: 'ACCOUNT_DEACTIVATED',
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
  MFA_REQUIRED: 'MFA_REQUIRED',
  MFA_INVALID_CODE: 'MFA_INVALID_CODE',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_TRANSITION: 'INVALID_TRANSITION',
  INTEGRATION_ERROR: 'INTEGRATION_ERROR',
  INTERNAL: 'INTERNAL',
} as const;