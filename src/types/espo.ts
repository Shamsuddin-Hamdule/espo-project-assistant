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
  dueDate: string;
  estimatedHours: number;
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
  taskStatuses: string[];
  completedStatus: string;
}

export interface GeneratedExtensionFile {
  path: string;
  language: 'json' | 'php' | 'javascript' | 'markdown';
  content: string;
  summary: string;
}
