export type ProjectStatus = 'Planning' | 'Active' | 'On Hold' | 'Completed' | 'Cancelled';
export type PriorityLevel = 'Low' | 'Normal' | 'High' | 'Urgent';
export type RelatedEntityType = 'Account' | 'Lead' | 'Opportunity' | 'Contact' | 'Case';

export interface CrmRecord {
  id: string;
  entityType: RelatedEntityType;
  name: string;
  subtitle: string;
}

export interface TeamMember {
  id: string;
  name: string;
  userName: string;
  role: string;
  team: string;
  email: string;
  avatarUrl?: string;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  name: string;
  status: string;
  priority: PriorityLevel;
  assignedUserId: string;
  startDate?: string;
  dueDate: string;
  estimatedHours: number;
  loggedHours?: number;
  isBillable?: boolean;
  hourlyRate?: number;
  isMilestone?: boolean;
  description: string;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  status: ProjectStatus;
  priority: PriorityLevel;
  startDate: string;
  targetEndDate: string;
  launchDate?: string;
  parentType?: RelatedEntityType;
  parentId?: string;
  parentName?: string;
  assignedUserId: string;
  collaboratorIds?: string[];
  team: string;
  description: string;
  createdAt: string;
}

export interface ProjectTemplateTask {
  name: string;
  priority: PriorityLevel;
  offsetDays: number;
  durationDays: number;
  estimatedHours: number;
  isMilestone?: boolean;
  isBillable?: boolean;
  hourlyRate?: number;
  description: string;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  defaultStatus: ProjectStatus;
  defaultPriority: PriorityLevel;
  durationDays: number;
  tasks: ProjectTemplateTask[];
}

export interface EspoConnectionConfig {
  baseUrl: string;
  apiKey: string;
  authMode: 'apiKey' | 'basic';
  username?: string;
  password?: string;
  autoSyncEdits: boolean;
  lastSyncedAt?: string;
  connectedUser?: string;
  detectedEntities?: string[];
}

export interface ProjectDoc {
  id: string;
  projectId: string;
  name: string;
  folder: 'Specification' | 'Design' | 'Runbook' | 'Contract' | 'Other';
  fileName: string;
  fileType: string;
  uploadedById: string;
  uploadedAt: string;
  notes: string;
}

export interface ProjectStreamEntry {
  id: string;
  projectId: string;
  authorId: string;
  type: 'post' | 'system';
  message: string;
  relatedTaskId?: string;
  createdAt: string;
}

export interface ExtensionConfig {
  extensionName: string;
  moduleName: string;
  projectEntityName: string;
  projectLabelSingular: string;
  projectLabelPlural: string;
  taskEntityName: string;
  taskLabelSingular: string;
  taskLabelPlural: string;
  version: string;
  author: string;
  minEspoVersion: string;
  description: string;
  enableProgressHook: boolean;
  enableCollaboratorSync: boolean;
  enableTaskStreamPanels: boolean;
  enableActivityPosts: boolean;
  enableKanban: boolean;
  addToNavigationTabs: boolean;
  enableStream: boolean;
  enableParentLink: boolean;
  parentEntityTypes: RelatedEntityType[];
  enableCrmAssistant: boolean;
  enablePersonalApiKeys?: boolean;
  enableTeamChat?: boolean;
  enablePwaInstall?: boolean;
  pwaAppName?: string;
  enableWebPush?: boolean;
  enableMilestones?: boolean;
  enableTimeTracking?: boolean;
  defaultHourlyRate?: number;
  assistantAiProxyUrl?: string;
  assistantAllowUserOverride?: boolean;
  whatsappBotNumber?: string;
  taskStatuses: string[];
  completedStatus: string;
}

export type WhatsAppProvider = 'meta' | 'twilio';

export interface WhatsAppActivityEntry {
  id: string;
  direction: 'inbound' | 'outbound';
  from: string;
  text: string;
  reply?: string;
  provider: WhatsAppProvider | 'simulator';
  crmConnected: boolean;
  actions?: string[];
  timestamp: string;
  error?: string;
}

export interface WhatsAppBridgeStatus {
  configured: boolean;
  configuredViaEnv: boolean;
  provider: WhatsAppProvider;
  displayNumber: string;
  phoneNumberId: string;
  verifyToken: string;
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  twilioAccountSidPreview: string;
  hasTwilioAuthToken: boolean;
  twilioFromNumber: string;
  allowedNumbers: string[];
  roleType: 'Admin' | 'ProjectLead' | 'Member' | 'Viewer';
  assistantName: string;
  crmLinked: boolean;
  crmBaseUrl: string;
  recentMessages: WhatsAppActivityEntry[];
}

export interface GeneratedExtensionFile {
  path: string;
  language: 'json' | 'php' | 'javascript' | 'markdown';
  content: string;
  summary: string;
}
