import { useEffect, useMemo, useState } from 'react';
import { Check, Cloud, Download, MessageSquare, RefreshCw, Wand2 } from 'lucide-react';
import {
  DEFAULT_EXTENSION_CONFIG,
  INITIAL_CRM_RECORDS,
  INITIAL_PROJECT_DOCS,
  INITIAL_PROJECT_STREAM,
  INITIAL_PROJECTS,
  INITIAL_TASKS,
  INITIAL_TEAM_MEMBERS,
} from './data/initialWorkspace';
import {
  CrmRecord,
  EspoConnectionConfig,
  ExtensionConfig,
  ProjectDoc,
  ProjectRecord,
  ProjectStreamEntry,
  ProjectTask,
  ProjectTemplate,
  RelatedEntityType,
  TeamMember,
} from './types/espo';
import { buildEspoExtensionFiles, downloadEspoExtensionZip } from './utils/espoExtensionBuilder';
import { LiveWorkspace } from './components/LiveWorkspace';
import { ExtensionConfigPanel } from './components/ExtensionConfigPanel';
import { PackageInspector } from './components/PackageInspector';
import { InstallGuide } from './components/InstallGuide';
import { AssistantDrawer, StudioTab } from './components/AssistantDrawer';
import { SetupWizardModal } from './components/SetupWizardModal';
import { WhatsAppConnectModal } from './components/WhatsAppConnectModal';
import { TeamChatDrawer } from './components/TeamChatDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type ActiveTab = StudioTab;

const STORAGE_KEY = 'espoproject_studio_state_v1';
const CONNECTION_STORAGE_KEY = 'espoproject_crm_connection_v1';

interface StoredState {
  config: ExtensionConfig;
  projects: ProjectRecord[];
  tasks: ProjectTask[];
  teamMembers: TeamMember[];
  docs?: ProjectDoc[];
  streamEntries?: ProjectStreamEntry[];
  crmRecords?: CrmRecord[];
}

function hydrateProjectCollaborators(
  projects: ProjectRecord[],
  tasks: ProjectTask[]
): ProjectRecord[] {
  const seedById = new Map(INITIAL_PROJECTS.map((p) => [p.id, p]));
  return projects.map((project) => {
    const ids = new Set<string>(project.collaboratorIds ?? []);
    if (project.assignedUserId) ids.add(project.assignedUserId);
    for (const task of tasks) {
      if (task.projectId === project.id && task.assignedUserId) {
        ids.add(task.assignedUserId);
      }
    }
    const seed = seedById.get(project.id);
    const shouldBackfillParent = !project.parentType && !project.parentName && seed?.parentType;
    return {
      ...project,
      ...(shouldBackfillParent
        ? {
            parentType: seed.parentType,
            parentId: seed.parentId,
            parentName: seed.parentName,
          }
        : {}),
      collaboratorIds: Array.from(ids),
    };
  });
}

function loadInitialState(): Required<StoredState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredState>;
      if (parsed.config && parsed.projects && parsed.tasks && parsed.teamMembers) {
        const reservedBuiltIns = new Set([
          'Task',
          'Meeting',
          'Call',
          'Email',
          'Note',
          'Account',
          'Lead',
          'Opportunity',
          'Contact',
          'Case',
          'Document',
          'User',
          'Team',
        ]);
        const minCurrentVersion = '1.12.0';
        const parseVer = (v?: string) =>
          String(v || '0.0.0')
            .split('.')
            .slice(0, 3)
            .map((n) => Number.parseInt(n, 10) || 0);
        const savedParts = parseVer(parsed.config.version);
        const targetParts = parseVer(minCurrentVersion);
        const isOlderVersion =
          savedParts[0] < targetParts[0] ||
          (savedParts[0] === targetParts[0] && savedParts[1] < targetParts[1]) ||
          (savedParts[0] === targetParts[0] &&
            savedParts[1] === targetParts[1] &&
            savedParts[2] < targetParts[2]);
        const migratedConfig: ExtensionConfig = {
          ...DEFAULT_EXTENSION_CONFIG,
          ...parsed.config,
          version: isOlderVersion ? minCurrentVersion : parsed.config.version || minCurrentVersion,
          projectEntityName: reservedBuiltIns.has(parsed.config.projectEntityName)
            ? 'Project'
            : parsed.config.projectEntityName || 'Project',
          taskEntityName: reservedBuiltIns.has(parsed.config.taskEntityName)
            ? 'ProjectTask'
            : parsed.config.taskEntityName || 'ProjectTask',
          enableParentLink: parsed.config.enableParentLink ?? true,
          enableCrmAssistant: parsed.config.enableCrmAssistant ?? true,
          enablePersonalApiKeys: parsed.config.enablePersonalApiKeys ?? true,
          enableTeamChat: parsed.config.enableTeamChat ?? true,
          enablePwaInstall: parsed.config.enablePwaInstall ?? true,
          pwaAppName: parsed.config.pwaAppName ?? 'Parkers CRM',
          enableWebPush: parsed.config.enableWebPush ?? true,
          parentEntityTypes:
            Array.isArray(parsed.config.parentEntityTypes) &&
            parsed.config.parentEntityTypes.length > 0
              ? parsed.config.parentEntityTypes
              : DEFAULT_EXTENSION_CONFIG.parentEntityTypes,
          minEspoVersion:
            parsed.config.minEspoVersion === '>=8.0.0'
              ? '>=10.0.0'
              : parsed.config.minEspoVersion || '>=10.0.0',
        };
        return {
          config: migratedConfig,
          projects: hydrateProjectCollaborators(parsed.projects, parsed.tasks),
          tasks: parsed.tasks,
          teamMembers: parsed.teamMembers,
          docs: parsed.docs ?? INITIAL_PROJECT_DOCS,
          streamEntries: parsed.streamEntries ?? INITIAL_PROJECT_STREAM,
          crmRecords: parsed.crmRecords ?? INITIAL_CRM_RECORDS,
        };
      }
    }
  } catch {
    // Fallback to initial seed state if localStorage is unavailable or malformed
  }
  return {
    config: DEFAULT_EXTENSION_CONFIG,
    projects: hydrateProjectCollaborators(INITIAL_PROJECTS, INITIAL_TASKS),
    tasks: INITIAL_TASKS,
    teamMembers: INITIAL_TEAM_MEMBERS,
    docs: INITIAL_PROJECT_DOCS,
    streamEntries: INITIAL_PROJECT_STREAM,
    crmRecords: INITIAL_CRM_RECORDS,
  };
}

function loadInitialConnection(): EspoConnectionConfig {
  try {
    const raw = localStorage.getItem(CONNECTION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EspoConnectionConfig>;
      return {
        baseUrl: parsed.baseUrl || '',
        apiKey: parsed.apiKey || '',
        authMode: parsed.authMode === 'basic' ? 'basic' : 'apiKey',
        username: parsed.username || '',
        password: '',
        autoSyncEdits: Boolean(parsed.autoSyncEdits),
        lastSyncedAt: parsed.lastSyncedAt,
        connectedUser: parsed.connectedUser,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    baseUrl: '',
    apiKey: '',
    authMode: 'apiKey',
    autoSyncEdits: false,
  };
}

function addDaysIso(startIso: string, offsetDays: number): string {
  const base = new Date(startIso ? `${startIso}T00:00:00Z` : Date.now());
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const initialConnection = useMemo(() => loadInitialConnection(), []);
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [config, setConfig] = useState<ExtensionConfig>(initial.config);
  const [connection, setConnection] = useState<EspoConnectionConfig>(initialConnection);
  const [projects, setProjects] = useState<ProjectRecord[]>(initial.projects);
  const [tasks, setTasks] = useState<ProjectTask[]>(initial.tasks);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(initial.teamMembers);
  const [docs, setDocs] = useState<ProjectDoc[]>(initial.docs);
  const [streamEntries, setStreamEntries] = useState<ProjectStreamEntry[]>(initial.streamEntries);
  const [crmRecords, setCrmRecords] = useState<CrmRecord[]>(initial.crmRecords);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initial.projects[0]?.id ?? ''
  );
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [teamChatOpen, setTeamChatOpen] = useState(false);
  const [teamChatUnread, setTeamChatUnread] = useState(2);
  const [syncingQuick, setSyncingQuick] = useState(false);

  const showToast = (message: string) => {
    setToastMessage(message);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    try {
      const payload: StoredState = {
        config,
        projects,
        tasks,
        teamMembers,
        docs,
        streamEntries,
        crmRecords,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [config, projects, tasks, teamMembers, docs, streamEntries, crmRecords]);

  useEffect(() => {
    try {
      const toStore: EspoConnectionConfig = {
        ...connection,
        password: '',
      };
      localStorage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(toStore));
    } catch {
      // ignore storage errors
    }
  }, [connection]);

  const isLiveConnected = Boolean(connection.baseUrl && (connection.apiKey || (connection.username && connection.password)));

  const handleTestEspoConnection = async (conn: EspoConnectionConfig) => {
    const res = await fetch('/api/espocrm/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(conn),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Connection test failed.');
    }
    return data as {
      ok: boolean;
      user?: { name?: string };
      detectedProjectEntity?: string;
      detectedTaskEntity?: string;
      entityCount?: number;
    };
  };

  const handleTestConnectionNormalized = async (conn: EspoConnectionConfig) => {
    const data = await handleTestEspoConnection(conn);
    return {
      ok: data.ok,
      userName: data.user?.name,
      detectedProjectEntity: data.detectedProjectEntity,
      detectedTaskEntity: data.detectedTaskEntity,
      entityCount: data.entityCount,
    };
  };

  const handlePullFromEspo = async (
    conn: EspoConnectionConfig,
    overrideConfig?: ExtensionConfig
  ) => {
    const activeCfg = overrideConfig ?? config;
    const res = await fetch('/api/espocrm/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connection: conn,
        projectEntity: activeCfg.projectEntityName || 'Project',
        taskEntity: activeCfg.taskEntityName || 'ProjectTask',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to pull data from EspoCRM.');
    }
    if (Array.isArray(data.teamMembers) && data.teamMembers.length > 0) {
      setTeamMembers(data.teamMembers);
    }
    if (Array.isArray(data.crmRecords)) {
      setCrmRecords(data.crmRecords);
    }
    if (Array.isArray(data.projects)) {
      const nextProjects = hydrateProjectCollaborators(data.projects, data.tasks || []);
      setProjects(nextProjects);
      if (nextProjects[0]?.id) {
        setSelectedProjectId(nextProjects[0].id);
      }
    }
    if (Array.isArray(data.tasks)) {
      setTasks(data.tasks);
    }
    if (Array.isArray(data.streamEntries) && data.streamEntries.length > 0) {
      setStreamEntries(data.streamEntries);
    }
    setDocs([]);
    showToast(`Synced ${data.counts?.projects ?? 0} projects from live EspoCRM`);
    return {
      projects: data.counts?.projects ?? 0,
      tasks: data.counts?.tasks ?? 0,
      teamMembers: data.counts?.teamMembers ?? 0,
      crmRecords: data.counts?.crmRecords ?? 0,
      warnings: data.warnings ?? [],
    };
  };

  const pushToEspoBackground = async (
    operation: 'create' | 'update' | 'delete',
    entityType: string,
    recordId?: string,
    payload?: Record<string, unknown>,
    onCreatedId?: (remoteId: string) => void
  ) => {
    if (!isLiveConnected || !connection.autoSyncEdits) return;
    try {
      const res = await fetch('/api/espocrm/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connection,
          operation,
          entityType,
          recordId,
          payload,
        }),
      });
      const data = await res.json();
      if (res.ok && operation === 'create' && data.record?.id && onCreatedId) {
        onCreatedId(String(data.record.id));
      } else if (!res.ok) {
        showToast(`EspoCRM sync warning: ${data.error || 'Push failed'}`);
      }
    } catch {
      // Keep local workspace smooth even if transient network error occurs
    }
  };

  const generatedFiles = useMemo(() => buildEspoExtensionFiles(config), [config]);

  const handleDownloadZip = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const fileName = await downloadEspoExtensionZip(config);
      setDownloadedFile(fileName);
      showToast(`Exported ${fileName}`);
      setTimeout(() => setDownloadedFile(null), 4000);
    } finally {
      setDownloading(false);
    }
  };

  const promoteCollaborator = (projectId: string, userId: string): boolean => {
    if (!userId) return false;
    const targetProject = projects.find((p) => p.id === projectId);
    if (!targetProject) return false;
    const existing = targetProject.collaboratorIds ?? [];
    if (existing.includes(userId)) return false;

    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const curr = p.collaboratorIds ?? [];
        if (curr.includes(userId)) return p;
        return { ...p, collaboratorIds: [...curr, userId] };
      })
    );
    return true;
  };

  const appendStreamEntry = (
    projectId: string,
    authorId: string,
    type: ProjectStreamEntry['type'],
    message: string,
    relatedTaskId?: string
  ) => {
    const entry: ProjectStreamEntry = {
      id: `stm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      authorId,
      type,
      message,
      relatedTaskId,
      createdAt: new Date().toISOString(),
    };
    setStreamEntries((prev) => [entry, ...prev]);
  };

  const handleCreateProject = (project: Omit<ProjectRecord, 'id' | 'createdAt'>): string => {
    const id = `prj-${Date.now().toString(36)}`;
    const collaboratorIds = Array.from(
      new Set([...(project.collaboratorIds ?? []), project.assignedUserId].filter(Boolean))
    );
    const next: ProjectRecord = {
      ...project,
      collaboratorIds,
      id,
      createdAt: new Date().toISOString(),
    };
    setProjects((prev) => [next, ...prev]);
    appendStreamEntry(
      id,
      project.assignedUserId || teamMembers[0]?.id || '',
      'system',
      `Created ${config.projectLabelSingular.toLowerCase()} "${next.name}".`
    );
    showToast(`Created ${config.projectLabelSingular.toLowerCase()} "${next.name}"`);
    void pushToEspoBackground(
      'create',
      config.projectEntityName || 'Project',
      undefined,
      {
        name: next.name,
        status: next.status,
        priority: next.priority,
        startDate: next.startDate,
        targetEndDate: next.targetEndDate,
        launchDate: next.launchDate,
        description: next.description,
        assignedUserId: next.assignedUserId || undefined,
        parentType: next.parentType,
        parentId: next.parentId,
      },
      (remoteId) => {
        setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, id: remoteId } : p)));
        setTasks((prev) => prev.map((t) => (t.projectId === id ? { ...t, projectId: remoteId } : t)));
        setSelectedProjectId((curr) => (curr === id ? remoteId : curr));
      }
    );
    return id;
  };

  const handleUpdateProject = (id: string, patch: Partial<ProjectRecord>) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const merged = { ...p, ...patch };
        if (patch.assignedUserId) {
          merged.collaboratorIds = Array.from(
            new Set([...(merged.collaboratorIds ?? []), patch.assignedUserId])
          );
        }
        return merged;
      })
    );
    if (patch.name) {
      showToast(`Updated "${patch.name}"`);
    }
    if (!id.startsWith('prj-')) {
      void pushToEspoBackground('update', config.projectEntityName || 'Project', id, {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.startDate !== undefined ? { startDate: patch.startDate } : {}),
        ...(patch.targetEndDate !== undefined ? { targetEndDate: patch.targetEndDate } : {}),
        ...(patch.launchDate !== undefined ? { launchDate: patch.launchDate } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.assignedUserId !== undefined ? { assignedUserId: patch.assignedUserId } : {}),
      });
    }
  };

  const handleToggleCollaborator = (projectId: string, userId: string) => {
    const project = projects.find((p) => p.id === projectId);
    const member = teamMembers.find((m) => m.id === userId);
    if (!project || !member) return;

    const current = project.collaboratorIds ?? [];
    const exists = current.includes(userId);
    if (exists && project.assignedUserId === userId) {
      showToast(`${member.name} is the Project Lead and stays a Collaborator`);
      return;
    }

    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const list = p.collaboratorIds ?? [];
        return {
          ...p,
          collaboratorIds: exists ? list.filter((id) => id !== userId) : [...list, userId],
        };
      })
    );
    showToast(
      exists
        ? `Removed ${member.name} from Collaborators`
        : `Added ${member.name} as Project Collaborator`
    );
  };

  const handleDeleteProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
    setTasks((prev) => prev.filter((t) => t.projectId !== id));
    setDocs((prev) => prev.filter((d) => d.projectId !== id));
    setStreamEntries((prev) => prev.filter((s) => s.projectId !== id));
    if (target) {
      showToast(`Deleted "${target.name}"`);
    }
  };

  const handleCreateTask = (task: Omit<ProjectTask, 'id' | 'createdAt'>) => {
    const id = `tsk-${Date.now().toString(36)}`;
    const next: ProjectTask = {
      ...task,
      id,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [...prev, next]);

    const promoted = config.enableCollaboratorSync
      ? promoteCollaborator(task.projectId, task.assignedUserId)
      : false;
    const assignee = teamMembers.find((m) => m.id === task.assignedUserId);

    if (config.enableActivityPosts) {
      const collabSuffix = promoted && assignee ? ' and promoted to Project Collaborator' : '';
      appendStreamEntry(
        task.projectId,
        task.assignedUserId || teamMembers[0]?.id || '',
        'system',
        `Added task "${next.name}"${assignee ? ` assigned to ${assignee.name}` : ''}${collabSuffix}.`,
        id
      );
    }

    if (promoted && assignee) {
      showToast(`Added "${next.name}" · ${assignee.name} promoted to Collaborator`);
    } else {
      showToast(`Added "${next.name}"`);
    }
    if (!next.projectId.startsWith('prj-')) {
      void pushToEspoBackground(
        'create',
        config.taskEntityName || 'ProjectTask',
        undefined,
        {
          name: next.name,
          status: next.status,
          priority: next.priority,
          projectId: next.projectId,
          assignedUserId: next.assignedUserId || undefined,
          dueDate: next.dueDate || undefined,
          startDate: next.startDate || undefined,
          estimatedHours: next.estimatedHours,
          loggedHours: next.loggedHours,
          isBillable: next.isBillable,
          hourlyRate: next.hourlyRate,
          isMilestone: next.isMilestone,
          description: next.description,
        },
        (remoteId) => {
          setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, id: remoteId } : t)));
        }
      );
    }
  };

  const handleUpdateTask = (id: string, patch: Partial<ProjectTask>) => {
    const existing = tasks.find((t) => t.id === id);
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    if (!id.startsWith('tsk-')) {
      void pushToEspoBackground('update', config.taskEntityName || 'ProjectTask', id, {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.assignedUserId !== undefined ? { assignedUserId: patch.assignedUserId } : {}),
        ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
        ...(patch.startDate !== undefined ? { startDate: patch.startDate } : {}),
        ...(patch.estimatedHours !== undefined ? { estimatedHours: patch.estimatedHours } : {}),
        ...(patch.loggedHours !== undefined ? { loggedHours: patch.loggedHours } : {}),
        ...(patch.isBillable !== undefined ? { isBillable: patch.isBillable } : {}),
        ...(patch.hourlyRate !== undefined ? { hourlyRate: patch.hourlyRate } : {}),
        ...(patch.isMilestone !== undefined ? { isMilestone: patch.isMilestone } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
      });
    }

    if (!existing) return;
    const targetProjectId = patch.projectId ?? existing.projectId;
    const nextAssigneeId = patch.assignedUserId ?? existing.assignedUserId;
    const taskTitle = patch.name ?? existing.name;

    let promoted = false;
    if (patch.assignedUserId && patch.assignedUserId !== existing.assignedUserId) {
      if (config.enableCollaboratorSync) {
        promoted = promoteCollaborator(targetProjectId, patch.assignedUserId);
      }
      const member = teamMembers.find((m) => m.id === patch.assignedUserId);
      if (member) {
        if (config.enableActivityPosts) {
          appendStreamEntry(
            targetProjectId,
            member.id,
            'system',
            `Assigned task "${taskTitle}" to ${member.name}${promoted ? ' (promoted to Collaborator)' : ''}.`,
            id
          );
        }
        showToast(
          promoted
            ? `Assigned to ${member.name} · Added as Project Collaborator`
            : `Reassigned "${taskTitle}" to ${member.name}`
        );
        return;
      }
    }

    if (patch.status && patch.status !== existing.status && patch.status === config.completedStatus) {
      if (config.enableActivityPosts) {
        appendStreamEntry(
          targetProjectId,
          nextAssigneeId || teamMembers[0]?.id || '',
          'system',
          `Completed task "${taskTitle}".`,
          id
        );
      }
      showToast(`Completed "${taskTitle}"`);
    }
  };

  const handleDeleteTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    if (!id.startsWith('tsk-')) {
      void pushToEspoBackground('delete', config.taskEntityName || 'ProjectTask', id);
    }
    if (target) {
      showToast(`Removed "${target.name}"`);
    }
  };

  const handleApplyTemplate = (template: ProjectTemplate, customName?: string) => {
    const startIso = new Date().toISOString().slice(0, 10);
    const endIso = addDaysIso(startIso, template.durationDays);
    const leadId = teamMembers[0]?.id || '';
    const lead = teamMembers[0];
    const projectName = (customName || '').trim() || `${template.name} (${startIso.slice(5)})`;

    const newProjectId = handleCreateProject({
      name: projectName,
      status: template.defaultStatus,
      priority: template.defaultPriority,
      startDate: startIso,
      targetEndDate: endIso,
      launchDate: addDaysIso(endIso, 2),
      assignedUserId: leadId,
      team: lead?.team || 'Product Delivery',
      description: template.description,
    });

    template.tasks.forEach((tplTask, idx) => {
      const assignee = teamMembers[idx % Math.max(1, teamMembers.length)]?.id || leadId;
      const tStart = addDaysIso(startIso, tplTask.offsetDays);
      const tDue = addDaysIso(tStart, Math.max(1, tplTask.durationDays));
      handleCreateTask({
        projectId: newProjectId,
        name: tplTask.name,
        status: config.taskStatuses[0] || 'Not Started',
        priority: tplTask.priority,
        assignedUserId: assignee,
        startDate: tStart,
        dueDate: tDue,
        estimatedHours: tplTask.estimatedHours,
        loggedHours: 0,
        isBillable: tplTask.isBillable ?? true,
        hourlyRate: tplTask.hourlyRate ?? config.defaultHourlyRate ?? 150,
        isMilestone: Boolean(tplTask.isMilestone),
        description: tplTask.description,
      });
    });

    setActiveTab('workspace');
    setSelectedProjectId(newProjectId);
    showToast(`Created "${projectName}" from template (${template.tasks.length} tasks)`);
  };

  const handleAddMember = (member: Omit<TeamMember, 'id'>) => {
    const id = `usr-${Date.now().toString(36)}`;
    setTeamMembers((prev) => [...prev, { ...member, id }]);
    showToast(`Added ${member.name} to team`);
  };

  const handleAddDoc = (doc: Omit<ProjectDoc, 'id' | 'uploadedAt'>) => {
    const next: ProjectDoc = {
      ...doc,
      id: `doc-${Date.now().toString(36)}`,
      uploadedAt: new Date().toISOString().slice(0, 10),
    };
    setDocs((prev) => [next, ...prev]);
    const uploader = teamMembers.find((m) => m.id === doc.uploadedById);
    appendStreamEntry(
      doc.projectId,
      doc.uploadedById,
      'system',
      `${uploader?.name ?? 'Team member'} uploaded document "${next.name}" (${next.fileName}).`
    );
    showToast(`Attached "${next.name}" to Project Docs`);
  };

  const handleDeleteDoc = (docId: string) => {
    const target = docs.find((d) => d.id === docId);
    setDocs((prev) => prev.filter((d) => d.id !== docId));
    if (target) {
      showToast(`Removed "${target.name}"`);
    }
  };

  const handleAddStreamPost = (
    projectId: string,
    authorId: string,
    message: string,
    relatedTaskId?: string
  ) => {
    appendStreamEntry(projectId, authorId, 'post', message, relatedTaskId);
    showToast('Posted update to Project Stream');
  };

  const handleAddCrmRecord = (
    entityType: RelatedEntityType,
    name: string,
    subtitle = 'Custom CRM Record'
  ): CrmRecord => {
    const record: CrmRecord = {
      id: `${entityType.toLowerCase().slice(0, 3)}-${Date.now().toString(36)}`,
      entityType,
      name: name.trim(),
      subtitle,
    };
    setCrmRecords((prev) => [record, ...prev]);
    showToast(`Created ${entityType} "${record.name}"`);
    return record;
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'workspace', label: 'Live Workspace' },
    { id: 'config', label: 'Extension Builder' },
    { id: 'files', label: 'Package Files' },
    { id: 'guide', label: 'Install Guide' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element wordmark */}
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('workspace');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            EspoProject Studio
          </a>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Primary navigation">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Live Sync / Wizard + Export */}
          <div className="shrink-0 flex items-center gap-2">
            {isLiveConnected && (
              <button
                type="button"
                disabled={syncingQuick}
                onClick={async () => {
                  setSyncingQuick(true);
                  try {
                    await handlePullFromEspo(connection);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Sync failed');
                  } finally {
                    setSyncingQuick(false);
                  }
                }}
                title={`Sync now with ${connection.baseUrl}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQuick ? 'animate-spin' : ''}`} />
                Sync CRM
              </button>
            )}
            <PWAInstallButton />
            {(config.enableTeamChat ?? true) && (
              <button
                type="button"
                onClick={() => setTeamChatOpen(true)}
                title="Open Team Chat & Groups preview"
                className="relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                Team Chat
                {teamChatUnread > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
                    {teamChatUnread}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isLiveConnected ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 text-blue-600" />
              )}
              {isLiveConnected ? 'Live CRM' : 'Setup Wizard'}
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {downloadedFile ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Exported .zip
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  {downloading ? 'Building...' : 'Download .zip'}
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1">
        {activeTab === 'workspace' && (
          <LiveWorkspace
            config={config}
            projects={projects}
            tasks={tasks}
            teamMembers={teamMembers}
            docs={docs}
            streamEntries={streamEntries}
            crmRecords={crmRecords}
            selectedProjectId={selectedProjectId}
            onSelectProjectId={setSelectedProjectId}
            onCreateProject={handleCreateProject}
            onUpdateProject={handleUpdateProject}
            onDeleteProject={handleDeleteProject}
            onToggleCollaborator={handleToggleCollaborator}
            onCreateTask={handleCreateTask}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onAddMember={handleAddMember}
            onAddDoc={handleAddDoc}
            onDeleteDoc={handleDeleteDoc}
            onAddStreamPost={handleAddStreamPost}
            onAddCrmRecord={handleAddCrmRecord}
            onApplyTemplate={handleApplyTemplate}
          />
        )}

        {activeTab === 'config' && (
          <ExtensionConfigPanel
            config={config}
            onChange={setConfig}
            onDownloadZip={handleDownloadZip}
            fileCount={generatedFiles.length}
          />
        )}

        {activeTab === 'files' && <PackageInspector files={generatedFiles} />}

        {activeTab === 'guide' && (
          <InstallGuide
            config={config}
            onDownloadZip={handleDownloadZip}
            onOpenWizard={() => setWizardOpen(true)}
          />
        )}
      </div>

      {/* Subtle Action Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-md flex items-center gap-2 border border-slate-800"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Setup Wizard & Live EspoCRM Sync */}
      <SetupWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        config={config}
        onUpdateConfig={setConfig}
        connection={connection}
        onUpdateConnection={setConnection}
        onTestConnection={handleTestConnectionNormalized}
        onPullFromEspo={handlePullFromEspo}
        onDisconnect={() => {
          setConnection({
            baseUrl: '',
            apiKey: '',
            authMode: 'apiKey',
            autoSyncEdits: false,
          });
          localStorage.removeItem(CONNECTION_STORAGE_KEY);
          showToast('Disconnected live EspoCRM session');
        }}
        onApplyTemplate={handleApplyTemplate}
        onDownloadZip={handleDownloadZip}
        onOpenWhatsApp={() => setWhatsappOpen(true)}
      />

      {/* Connect My WhatsApp Bridge */}
      <WhatsAppConnectModal
        open={whatsappOpen}
        onClose={() => setWhatsappOpen(false)}
        assistantName={(() => {
          try {
            return localStorage.getItem('espoproject_assistant_name')?.trim() || 'Atlas';
          } catch {
            return 'Atlas';
          }
        })()}
        config={config}
        onUpdateConfig={setConfig}
        connection={connection}
        workspaceSnapshot={{
          activeTab,
          selectedProjectId,
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
            priority: p.priority,
            startDate: p.startDate,
            targetEndDate: p.targetEndDate,
            launchDate: p.launchDate,
            parentType: p.parentType,
            parentName: p.parentName,
          })),
          tasks: tasks.map((t) => ({
            id: t.id,
            projectId: t.projectId,
            name: t.name,
            status: t.status,
            priority: t.priority,
            dueDate: t.dueDate,
            estimatedHours: t.estimatedHours,
            loggedHours: t.loggedHours,
          })),
          crmRecords,
        }}
      />

      {/* Chat & Voice Assistant */}
      <AssistantDrawer
        activeTab={activeTab}
        selectedProjectId={selectedProjectId}
        config={config}
        projects={projects}
        tasks={tasks}
        teamMembers={teamMembers}
        docs={docs}
        streamEntries={streamEntries}
        crmRecords={crmRecords}
        onNavigateTab={(tab, projectId) => {
          setActiveTab(tab);
          if (projectId) {
            setSelectedProjectId(projectId);
          }
        }}
        onCreateProject={handleCreateProject}
        onUpdateProject={handleUpdateProject}
        onDeleteProject={handleDeleteProject}
        onToggleCollaborator={handleToggleCollaborator}
        onCreateTask={handleCreateTask}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
        onAddMember={handleAddMember}
        onAddDoc={handleAddDoc}
        onDeleteDoc={handleDeleteDoc}
        onAddStreamPost={handleAddStreamPost}
        onAddCrmRecord={handleAddCrmRecord}
        onUpdateConfig={setConfig}
        onExportZip={handleDownloadZip}
        onOpenWhatsApp={() => setWhatsappOpen(true)}
      />

      {/* Floating Team Chat Trigger (stacked cleanly above the bot FAB) */}
      {(config.enableTeamChat ?? true) && !teamChatOpen && (
        <button
          type="button"
          onClick={() => setTeamChatOpen(true)}
          aria-label="Open Team Chat and Groups"
          className="fixed bottom-[68px] right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-md shadow-lg hover:bg-blue-700 border border-blue-500 transition-colors cursor-pointer"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Team Chat</span>
          {teamChatUnread > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
              {teamChatUnread > 99 ? '99+' : teamChatUnread}
            </span>
          )}
        </button>
      )}

      {/* Internal Team Chat & Groups Preview */}
      <TeamChatDrawer
        open={teamChatOpen}
        onClose={() => setTeamChatOpen(false)}
        teamMembers={teamMembers}
        projects={projects}
        tasks={tasks}
        crmRecords={crmRecords}
        onUnreadChange={setTeamChatUnread}
        onJumpToProject={(projectId) => {
          setActiveTab('workspace');
          setSelectedProjectId(projectId);
        }}
      />

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />
    </div>
  );
}
