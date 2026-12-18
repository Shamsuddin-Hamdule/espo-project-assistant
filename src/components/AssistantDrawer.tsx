import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CrmRecord,
  ExtensionConfig,
  PriorityLevel,
  ProjectDoc,
  ProjectRecord,
  ProjectStatus,
  ProjectStreamEntry,
  ProjectTask,
  RelatedEntityType,
  TeamMember,
} from '../types/espo';

export type StudioTab = 'workspace' | 'config' | 'files' | 'guide';

type RolePreset = 'Admin' | 'ProjectLead' | 'Member' | 'Viewer';

interface AssistantDrawerProps {
  activeTab: StudioTab;
  selectedProjectId: string;
  config: ExtensionConfig;
  projects: ProjectRecord[];
  tasks: ProjectTask[];
  teamMembers: TeamMember[];
  docs: ProjectDoc[];
  streamEntries: ProjectStreamEntry[];
  crmRecords: CrmRecord[];
  onNavigateTab: (tab: StudioTab, projectId?: string) => void;
  onCreateProject: (project: Omit<ProjectRecord, 'id' | 'createdAt'>) => string;
  onUpdateProject: (id: string, patch: Partial<ProjectRecord>) => void;
  onDeleteProject: (id: string) => void;
  onToggleCollaborator: (projectId: string, userId: string) => void;
  onCreateTask: (task: Omit<ProjectTask, 'id' | 'createdAt'>) => void;
  onUpdateTask: (id: string, patch: Partial<ProjectTask>) => void;
  onDeleteTask: (id: string) => void;
  onAddMember: (member: Omit<TeamMember, 'id'>) => void;
  onAddDoc: (doc: Omit<ProjectDoc, 'id' | 'uploadedAt'>) => void;
  onDeleteDoc: (docId: string) => void;
  onAddStreamPost: (
    projectId: string,
    authorId: string,
    message: string,
    relatedTaskId?: string
  ) => void;
  onAddCrmRecord: (
    entityType: RelatedEntityType,
    name: string,
    subtitle?: string
  ) => CrmRecord;
  onUpdateConfig: (next: ExtensionConfig) => void;
  onExportZip: () => Promise<void> | void;
  onOpenWhatsApp?: () => void;
}

interface ActionLog {
  name: string;
  summary: string;
  ok: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  viaVoice?: boolean;
  actions?: ActionLog[];
}

interface FunctionCallPayload {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

const VALID_PROJECT_STATUSES: ProjectStatus[] = [
  'Planning',
  'Active',
  'On Hold',
  'Completed',
  'Cancelled',
];
const VALID_PRIORITIES: PriorityLevel[] = ['Low', 'Normal', 'High', 'Urgent'];
const VALID_DOC_FOLDERS: ProjectDoc['folder'][] = [
  'Specification',
  'Design',
  'Runbook',
  'Contract',
  'Other',
];

function addDaysIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode audio recording.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function getPermissionsForRole(roleType: RolePreset) {
  switch (roleType) {
    case 'Admin':
      return {
        projects: { create: true, read: true, edit: true, delete: true },
        tasks: { create: true, read: true, edit: true, delete: true },
        crmRecords: { create: true, read: true, edit: true },
        docsAndStream: { create: true, read: true, delete: true },
        team: { manage: true },
        extensionBuilder: { edit: true, exportZip: true },
      };
    case 'ProjectLead':
      return {
        projects: { create: true, read: true, edit: true, delete: false },
        tasks: { create: true, read: true, edit: true, delete: true },
        crmRecords: { create: true, read: true, edit: true },
        docsAndStream: { create: true, read: true, delete: true },
        team: { manage: false },
        extensionBuilder: { edit: false, exportZip: true },
      };
    case 'Member':
      return {
        projects: { create: false, read: true, edit: false, delete: false },
        tasks: { create: true, read: true, edit: true, delete: false },
        crmRecords: { create: false, read: true, edit: false },
        docsAndStream: { create: true, read: true, delete: false },
        team: { manage: false },
        extensionBuilder: { edit: false, exportZip: false },
      };
    case 'Viewer':
      return {
        projects: { create: false, read: true, edit: false, delete: false },
        tasks: { create: false, read: true, edit: false, delete: false },
        crmRecords: { create: false, read: true, edit: false },
        docsAndStream: { create: false, read: true, delete: false },
        team: { manage: false },
        extensionBuilder: { edit: false, exportZip: false },
      };
  }
}

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  activeTab,
  selectedProjectId,
  config,
  projects,
  tasks,
  teamMembers,
  docs,
  streamEntries,
  crmRecords,
  onNavigateTab,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onToggleCollaborator,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onAddMember,
  onAddDoc,
  onDeleteDoc,
  onAddStreamPost,
  onAddCrmRecord,
  onUpdateConfig,
  onExportZip,
  onOpenWhatsApp,
}) => {
const DEFAULT_ASSISTANT_NAME = 'Atlas';
const ASSISTANT_NAME_KEY = 'espoproject_assistant_name';
const ASSISTANT_NAMED_KEY = 'espoproject_assistant_named';

  const [open, setOpen] = useState(false);
  const [assistantName, setAssistantName] = useState<string>(() => {
    try {
      return localStorage.getItem(ASSISTANT_NAME_KEY)?.trim() || DEFAULT_ASSISTANT_NAME;
    } catch {
      return DEFAULT_ASSISTANT_NAME;
    }
  });
  const [needsNamingPrompt, setNeedsNamingPrompt] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(ASSISTANT_NAMED_KEY);
    } catch {
      return false;
    }
  });
  const [nameDraft, setNameDraft] = useState<string>(() => {
    try {
      return localStorage.getItem(ASSISTANT_NAME_KEY)?.trim() || DEFAULT_ASSISTANT_NAME;
    } catch {
      return DEFAULT_ASSISTANT_NAME;
    }
  });
  const [editingName, setEditingName] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [interactionId, setInteractionId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [autoListen, setAutoListen] = useState(true);
  const [voiceSessionActive, setVoiceSessionActive] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actingIdentity, setActingIdentity] = useState<string>('admin');

  const saveAssistantName = (raw: string) => {
    const clean = raw.trim().slice(0, 32) || DEFAULT_ASSISTANT_NAME;
    setAssistantName(clean);
    setNameDraft(clean);
    setNeedsNamingPrompt(false);
    setEditingName(false);
    try {
      localStorage.setItem(ASSISTANT_NAME_KEY, clean);
      localStorage.setItem(ASSISTANT_NAMED_KEY, '1');
    } catch {
      // ignore storage errors
    }
    return clean;
  };

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const vadContextRef = useRef<AudioContext | null>(null);
  const relistenTimerRef = useRef<number | null>(null);
  const voiceSessionRef = useRef(false);
  const autoListenRef = useRef(autoListen);
  const openRef = useRef(open);
  const startRecordingRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    autoListenRef.current = autoListen;
  }, [autoListen]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const actingUser = useMemo(() => {
    if (actingIdentity === 'admin') {
      return {
        id: 'admin',
        name: 'Administrator',
        roleType: 'Admin' as RolePreset,
        roleLabel: 'Administrator (Full Access)',
        permissions: getPermissionsForRole('Admin'),
      };
    }
    if (actingIdentity === 'viewer') {
      return {
        id: 'viewer',
        name: 'Read-Only Guest',
        roleType: 'Viewer' as RolePreset,
        roleLabel: 'Viewer (Read-Only)',
        permissions: getPermissionsForRole('Viewer'),
      };
    }
    const member = teamMembers.find((m) => m.id === actingIdentity);
    if (member) {
      const isLead =
        member.role.toLowerCase().includes('lead') ||
        member.role.toLowerCase().includes('architect');
      const roleType: RolePreset = isLead ? 'ProjectLead' : 'Member';
      return {
        id: member.id,
        name: member.name,
        roleType,
        roleLabel: `${member.name} (${isLead ? 'Project Lead' : 'Team Member'})`,
        permissions: getPermissionsForRole(roleType),
      };
    }
    return {
      id: 'admin',
      name: 'Administrator',
      roleType: 'Admin' as RolePreset,
      roleLabel: 'Administrator (Full Access)',
      permissions: getPermissionsForRole('Admin'),
    };
  }, [actingIdentity, teamMembers]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, transcribing, open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (vadIntervalRef.current) window.clearInterval(vadIntervalRef.current);
      if (relistenTimerRef.current) window.clearTimeout(relistenTimerRef.current);
      if (vadContextRef.current) {
        void vadContextRef.current.close().catch(() => {});
        vadContextRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    };
  }, []);

  const buildSnapshot = () => ({
    assistantName,
    activeTab,
    selectedProjectId,
    actingUser,
    config: {
      extensionName: config.extensionName,
      moduleName: config.moduleName,
      projectEntityName: config.projectEntityName,
      projectLabelSingular: config.projectLabelSingular,
      projectLabelPlural: config.projectLabelPlural,
      taskEntityName: config.taskEntityName,
      taskLabelSingular: config.taskLabelSingular,
      taskLabelPlural: config.taskLabelPlural,
      minEspoVersion: config.minEspoVersion,
      taskStatuses: config.taskStatuses,
      completedStatus: config.completedStatus,
      enableKanban: config.enableKanban,
      enableCollaboratorSync: config.enableCollaboratorSync,
      enableTaskStreamPanels: config.enableTaskStreamPanels,
      enableProgressHook: config.enableProgressHook,
      enableParentLink: config.enableParentLink,
      enableCrmAssistant: config.enableCrmAssistant,
      parentEntityTypes: config.parentEntityTypes,
    },
    teamMembers: teamMembers.map((m) => ({
      id: m.id,
      name: m.name,
      userName: m.userName,
      role: m.role,
      team: m.team,
    })),
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      priority: p.priority,
      startDate: p.startDate,
      targetEndDate: p.targetEndDate,
      launchDate: p.launchDate,
      parentType: p.parentType,
      parentId: p.parentId,
      parentName: p.parentName,
      assignedUserId: p.assignedUserId,
      collaboratorIds: p.collaboratorIds,
      team: p.team,
    })),
    crmRecords,
    tasks: tasks.map((t) => ({
      id: t.id,
      projectId: t.projectId,
      name: t.name,
      status: t.status,
      priority: t.priority,
      assignedUserId: t.assignedUserId,
      dueDate: t.dueDate,
      estimatedHours: t.estimatedHours,
    })),
    docs: docs.map((d) => ({
      id: d.id,
      projectId: d.projectId,
      name: d.name,
      folder: d.folder,
      fileName: d.fileName,
    })),
    docsCount: docs.length,
    recentStream: streamEntries.slice(0, 8).map((s) => ({
      projectId: s.projectId,
      authorId: s.authorId,
      type: s.type,
      message: s.message,
      createdAt: s.createdAt,
    })),
  });

  const clearVadAndTimers = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (vadIntervalRef.current) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (vadContextRef.current) {
      void vadContextRef.current.close().catch(() => {});
      vadContextRef.current = null;
    }
  };

  const clearRelistenTimer = () => {
    if (relistenTimerRef.current) {
      window.clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
  };

  const stopPlayback = () => {
    clearRelistenTimer();
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    setSpeakingMessageId(null);
  };

  const stopVoiceConversation = () => {
    voiceSessionRef.current = false;
    setVoiceSessionActive(false);
    clearRelistenTimer();
    stopPlayback();
    clearVadAndTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const speakMessage = async (
    messageId: string,
    text: string,
    autoListenAfter = false
  ) => {
    if (!text.trim()) return;
    if (speakingMessageId === messageId && !autoListenAfter) {
      stopPlayback();
      return;
    }

    stopPlayback();
    setLoadingAudioId(messageId);
    setError(null);

    try {
      const response = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: 'Kore' }),
      });

      const data = (await response.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };

      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voice synthesis failed.');
      }

      const audio = new Audio(
        `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`
      );
      audioPlayerRef.current = audio;
      setSpeakingMessageId(messageId);

      audio.onended = () => {
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
          setSpeakingMessageId(null);
          if (
            autoListenAfter &&
            voiceSessionRef.current &&
            autoListenRef.current &&
            openRef.current
          ) {
            clearRelistenTimer();
            relistenTimerRef.current = window.setTimeout(() => {
              relistenTimerRef.current = null;
              if (
                voiceSessionRef.current &&
                autoListenRef.current &&
                openRef.current &&
                startRecordingRef.current
              ) {
                void startRecordingRef.current();
              }
            }, 300);
          }
        }
      };
      audio.onerror = () => {
        setSpeakingMessageId(null);
        voiceSessionRef.current = false;
        setVoiceSessionActive(false);
        setError('Unable to play generated voice audio.');
      };

      await audio.play();
    } catch (err) {
      setSpeakingMessageId(null);
      voiceSessionRef.current = false;
      setVoiceSessionActive(false);
      setError(err instanceof Error ? err.message : 'Unable to generate voice reply.');
    } finally {
      setLoadingAudioId(null);
    }
  };

  const executeToolCall = (
    call: FunctionCallPayload
  ): { resultJson: string; isError?: boolean; log: ActionLog } => {
    const args = call.arguments ?? {};
    const perms = actingUser.permissions;

    const deny = (reason: string) => ({
      resultJson: JSON.stringify({ error: reason }),
      isError: true,
      log: { name: call.name, summary: reason, ok: false },
    });

    const resolveMember = (idOrName?: unknown): TeamMember | undefined => {
      if (typeof idOrName !== 'string' || !idOrName.trim()) return undefined;
      const needle = idOrName.trim().toLowerCase();
      return teamMembers.find(
        (m) =>
          m.id.toLowerCase() === needle ||
          m.name.toLowerCase() === needle ||
          m.userName.toLowerCase() === needle ||
          m.name.toLowerCase().includes(needle)
      );
    };

    const resolveProject = (idOrName?: unknown): ProjectRecord | undefined => {
      if (typeof idOrName === 'string' && idOrName.trim()) {
        const needle = idOrName.trim().toLowerCase();
        const found = projects.find(
          (p) =>
            p.id.toLowerCase() === needle ||
            p.name.toLowerCase() === needle ||
            p.name.toLowerCase().includes(needle)
        );
        if (found) return found;
      }
      return projects.find((p) => p.id === selectedProjectId) ?? projects[0];
    };

    const resolveTask = (idOrName?: unknown): ProjectTask | undefined => {
      if (typeof idOrName !== 'string' || !idOrName.trim()) return undefined;
      const needle = idOrName.trim().toLowerCase();
      return tasks.find(
        (t) =>
          t.id.toLowerCase() === needle ||
          t.name.toLowerCase() === needle ||
          t.name.toLowerCase().includes(needle)
      );
    };

    const resolveDoc = (idOrName?: unknown): ProjectDoc | undefined => {
      if (typeof idOrName !== 'string' || !idOrName.trim()) return undefined;
      const needle = idOrName.trim().toLowerCase();
      return docs.find(
        (d) =>
          d.id.toLowerCase() === needle ||
          d.name.toLowerCase() === needle ||
          d.fileName.toLowerCase() === needle ||
          d.name.toLowerCase().includes(needle)
      );
    };

    const resolveOrCreateCrm = (
      typeArg?: unknown,
      nameOrId?: unknown
    ): { parentType: RelatedEntityType; parentId: string; parentName: string } | null => {
      const validTypes: RelatedEntityType[] = [
        'Account',
        'Lead',
        'Opportunity',
        'Contact',
        'Case',
      ];
      const requestedType =
        typeof typeArg === 'string' && validTypes.includes(typeArg as RelatedEntityType)
          ? (typeArg as RelatedEntityType)
          : undefined;
      const needle = typeof nameOrId === 'string' ? nameOrId.trim() : '';
      if (!needle) return null;

      const lower = needle.toLowerCase();
      const found = crmRecords.find(
        (r) =>
          (!requestedType || r.entityType === requestedType) &&
          (r.id.toLowerCase() === lower ||
            r.name.toLowerCase() === lower ||
            r.name.toLowerCase().includes(lower))
      );
      if (found) {
        return {
          parentType: found.entityType,
          parentId: found.id,
          parentName: found.name,
        };
      }
      if (requestedType && perms.crmRecords.create) {
        const created = onAddCrmRecord(requestedType, needle);
        return {
          parentType: created.entityType,
          parentId: created.id,
          parentName: created.name,
        };
      }
      return null;
    };

    switch (call.name) {
      case 'create_project': {
        if (!perms.projects.create) {
          return deny(`${actingUser.roleLabel} does not have permission to create projects.`);
        }
        const name = typeof args.name === 'string' ? args.name.trim() : '';
        if (!name) return deny('Project name is required.');
        const status = VALID_PROJECT_STATUSES.includes(args.status as ProjectStatus)
          ? (args.status as ProjectStatus)
          : 'Planning';
        const priority = VALID_PRIORITIES.includes(args.priority as PriorityLevel)
          ? (args.priority as PriorityLevel)
          : 'Normal';
        const lead = resolveMember(args.assignedUserId) ?? teamMembers[0];
        const parentRelation = resolveOrCreateCrm(args.parentType, args.parentNameOrId);
        const newId = onCreateProject({
          name,
          status,
          priority,
          startDate:
            typeof args.startDate === 'string' && args.startDate
              ? args.startDate
              : addDaysIso(0),
          targetEndDate:
            typeof args.targetEndDate === 'string' && args.targetEndDate
              ? args.targetEndDate
              : addDaysIso(14),
          launchDate: typeof args.launchDate === 'string' ? args.launchDate : '',
          ...(parentRelation ?? {}),
          assignedUserId: lead?.id ?? '',
          collaboratorIds: lead ? [lead.id] : [],
          team:
            typeof args.team === 'string' && args.team
              ? args.team
              : lead?.team || 'Product',
          description: typeof args.description === 'string' ? args.description : '',
        });
        onNavigateTab('workspace', newId);
        return {
          resultJson: JSON.stringify({
            ok: true,
            projectId: newId,
            name,
            status,
            priority,
            lead: lead?.name ?? null,
            relatedTo: parentRelation ?? null,
          }),
          log: {
            name: 'create_project',
            summary: `Created project "${name}"${
              parentRelation ? ` (${parentRelation.parentType}: ${parentRelation.parentName})` : ''
            }`,
            ok: true,
          },
        };
      }

      case 'update_project': {
        if (!perms.projects.edit) {
          return deny(`${actingUser.roleLabel} does not have permission to edit projects.`);
        }
        const project = resolveProject(args.projectId);
        if (!project) return deny('Project not found.');
        const patch: Partial<ProjectRecord> = {};
        if (typeof args.name === 'string' && args.name.trim()) patch.name = args.name.trim();
        if (VALID_PROJECT_STATUSES.includes(args.status as ProjectStatus)) {
          patch.status = args.status as ProjectStatus;
        }
        if (VALID_PRIORITIES.includes(args.priority as PriorityLevel)) {
          patch.priority = args.priority as PriorityLevel;
        }
        if (typeof args.startDate === 'string') patch.startDate = args.startDate;
        if (typeof args.targetEndDate === 'string') patch.targetEndDate = args.targetEndDate;
        if (typeof args.launchDate === 'string') patch.launchDate = args.launchDate;
        if (typeof args.description === 'string') patch.description = args.description;
        const nextLead = resolveMember(args.assignedUserId);
        if (nextLead) patch.assignedUserId = nextLead.id;
        if (args.clearParent === true) {
          patch.parentType = undefined;
          patch.parentId = undefined;
          patch.parentName = undefined;
        } else {
          const parentRelation = resolveOrCreateCrm(args.parentType, args.parentNameOrId);
          if (parentRelation) {
            patch.parentType = parentRelation.parentType;
            patch.parentId = parentRelation.parentId;
            patch.parentName = parentRelation.parentName;
          }
        }
        onUpdateProject(project.id, patch);
        return {
          resultJson: JSON.stringify({
            ok: true,
            projectId: project.id,
            projectName: patch.name ?? project.name,
            updated: patch,
          }),
          log: {
            name: 'update_project',
            summary: `Updated project "${project.name}"`,
            ok: true,
          },
        };
      }

      case 'delete_project': {
        if (!perms.projects.delete) {
          return deny(`${actingUser.roleLabel} does not have permission to delete projects.`);
        }
        const project = resolveProject(args.projectId);
        if (!project) return deny('Project not found.');
        onDeleteProject(project.id);
        return {
          resultJson: JSON.stringify({ ok: true, deletedProject: project.name }),
          log: {
            name: 'delete_project',
            summary: `Deleted project "${project.name}"`,
            ok: true,
          },
        };
      }

      case 'toggle_project_collaborator': {
        if (!perms.projects.edit) {
          return deny(`${actingUser.roleLabel} does not have permission to manage collaborators.`);
        }
        const project = resolveProject(args.projectId);
        const member = resolveMember(args.userId);
        if (!project || !member) return deny('Project or team member not found.');
        onToggleCollaborator(project.id, member.id);
        return {
          resultJson: JSON.stringify({
            ok: true,
            project: project.name,
            member: member.name,
          }),
          log: {
            name: 'toggle_project_collaborator',
            summary: `Updated collaborator ${member.name} on "${project.name}"`,
            ok: true,
          },
        };
      }

      case 'create_task': {
        if (!perms.tasks.create) {
          return deny(`${actingUser.roleLabel} does not have permission to create tasks.`);
        }
        const name = typeof args.name === 'string' ? args.name.trim() : '';
        const targetProject = resolveProject(args.projectId);
        if (!name || !targetProject) return deny('Valid project and task name required.');
        const assignee = resolveMember(args.assignedUserId) ?? teamMembers[0];
        const status =
          typeof args.status === 'string' && config.taskStatuses.includes(args.status)
            ? args.status
            : config.taskStatuses[0] || 'Not Started';
        const priority = VALID_PRIORITIES.includes(args.priority as PriorityLevel)
          ? (args.priority as PriorityLevel)
          : 'Normal';
        onCreateTask({
          projectId: targetProject.id,
          name,
          status,
          priority,
          assignedUserId: assignee?.id ?? '',
          dueDate:
            typeof args.dueDate === 'string' && args.dueDate ? args.dueDate : addDaysIso(7),
          estimatedHours:
            typeof args.estimatedHours === 'number' && args.estimatedHours > 0
              ? args.estimatedHours
              : 4,
          description: typeof args.description === 'string' ? args.description : '',
        });
        return {
          resultJson: JSON.stringify({
            ok: true,
            projectId: targetProject.id,
            projectName: targetProject.name,
            taskName: name,
            status,
            assignedTo: assignee?.name ?? 'Unassigned',
          }),
          log: {
            name: 'create_task',
            summary: `Added task "${name}" in ${targetProject.name}${assignee ? ` → ${assignee.name}` : ''}`,
            ok: true,
          },
        };
      }

      case 'assign_task': {
        if (!perms.tasks.edit) {
          return deny(`${actingUser.roleLabel} does not have permission to assign tasks.`);
        }
        const task = resolveTask(args.taskId);
        const member = resolveMember(args.assignedUserId);
        if (!task || !member) return deny('Could not find matching task or team member.');
        onUpdateTask(task.id, { assignedUserId: member.id });
        return {
          resultJson: JSON.stringify({
            ok: true,
            taskId: task.id,
            taskName: task.name,
            assignedTo: member.name,
          }),
          log: {
            name: 'assign_task',
            summary: `Assigned "${task.name}" to ${member.name}`,
            ok: true,
          },
        };
      }

      case 'update_task': {
        if (!perms.tasks.edit) {
          return deny(`${actingUser.roleLabel} does not have permission to edit tasks.`);
        }
        const task = resolveTask(args.taskId);
        if (!task) return deny('Task not found.');
        const patch: Partial<ProjectTask> = {};
        if (typeof args.name === 'string' && args.name.trim()) patch.name = args.name.trim();
        if (typeof args.status === 'string' && args.status.trim()) {
          patch.status =
            config.taskStatuses.find(
              (s) => s.toLowerCase() === String(args.status).trim().toLowerCase()
            ) ?? args.status.trim();
        }
        if (VALID_PRIORITIES.includes(args.priority as PriorityLevel)) {
          patch.priority = args.priority as PriorityLevel;
        }
        if (typeof args.dueDate === 'string' && args.dueDate.trim()) {
          patch.dueDate = args.dueDate.trim();
        }
        if (typeof args.estimatedHours === 'number' && args.estimatedHours >= 0) {
          patch.estimatedHours = args.estimatedHours;
        }
        if (typeof args.description === 'string') patch.description = args.description;
        if (typeof args.projectId === 'string') {
          const targetProject = resolveProject(args.projectId);
          if (targetProject) patch.projectId = targetProject.id;
        }
        const assignee = resolveMember(args.assignedUserId);
        if (assignee) patch.assignedUserId = assignee.id;

        onUpdateTask(task.id, patch);
        return {
          resultJson: JSON.stringify({
            ok: true,
            taskId: task.id,
            taskName: patch.name ?? task.name,
            updated: patch,
          }),
          log: {
            name: 'update_task',
            summary: `Updated "${task.name}"${patch.status ? ` → ${patch.status}` : ''}`,
            ok: true,
          },
        };
      }

      case 'delete_task': {
        if (!perms.tasks.delete) {
          return deny(`${actingUser.roleLabel} does not have permission to delete tasks.`);
        }
        const task = resolveTask(args.taskId);
        if (!task) return deny('Task not found.');
        onDeleteTask(task.id);
        return {
          resultJson: JSON.stringify({ ok: true, deletedTask: task.name }),
          log: {
            name: 'delete_task',
            summary: `Deleted task "${task.name}"`,
            ok: true,
          },
        };
      }

      case 'create_crm_record': {
        if (!perms.crmRecords.create) {
          return deny(`${actingUser.roleLabel} does not have permission to create CRM records.`);
        }
        const entityType = args.entityType as RelatedEntityType;
        const name = typeof args.name === 'string' ? args.name.trim() : '';
        if (!entityType || !name) return deny('entityType and name are required.');
        const subtitle =
          typeof args.subtitle === 'string' && args.subtitle.trim()
            ? args.subtitle.trim()
            : `CRM ${entityType}`;
        const record = onAddCrmRecord(entityType, name, subtitle);
        if (typeof args.linkToProjectId === 'string' && args.linkToProjectId.trim()) {
          const prj = resolveProject(args.linkToProjectId);
          if (prj && perms.projects.edit) {
            onUpdateProject(prj.id, {
              parentType: record.entityType,
              parentId: record.id,
              parentName: record.name,
            });
          }
        }
        return {
          resultJson: JSON.stringify({ ok: true, record }),
          log: {
            name: 'create_crm_record',
            summary: `Created ${entityType} "${record.name}"`,
            ok: true,
          },
        };
      }

      case 'post_stream_update': {
        if (!perms.docsAndStream.create) {
          return deny(`${actingUser.roleLabel} cannot post to Project Stream.`);
        }
        const project = resolveProject(args.projectId);
        const msg = typeof args.message === 'string' ? args.message.trim() : '';
        if (!project || !msg) return deny('Project and message are required.');
        const author =
          resolveMember(args.authorId) ??
          teamMembers.find((m) => m.id === actingUser.id) ??
          teamMembers[0];
        const relatedTask = resolveTask(args.relatedTaskId);
        onAddStreamPost(project.id, author?.id ?? '', msg, relatedTask?.id);
        return {
          resultJson: JSON.stringify({
            ok: true,
            projectId: project.id,
            projectName: project.name,
            postedBy: author?.name ?? actingUser.name,
          }),
          log: {
            name: 'post_stream_update',
            summary: `Posted stream update to ${project.name}`,
            ok: true,
          },
        };
      }

      case 'add_project_doc': {
        if (!perms.docsAndStream.create) {
          return deny(`${actingUser.roleLabel} cannot upload Project Documents.`);
        }
        const project = resolveProject(args.projectId);
        const name = typeof args.name === 'string' ? args.name.trim() : '';
        if (!project || !name) return deny('Project and document name are required.');
        const folder = VALID_DOC_FOLDERS.includes(args.folder as ProjectDoc['folder'])
          ? (args.folder as ProjectDoc['folder'])
          : 'Specification';
        const fileName =
          typeof args.fileName === 'string' && args.fileName.trim()
            ? args.fileName.trim()
            : `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
        const uploader =
          teamMembers.find((m) => m.id === actingUser.id) ?? teamMembers[0];
        onAddDoc({
          projectId: project.id,
          name,
          folder,
          fileName,
          fileType: 'PDF · 256 KB',
          uploadedById: uploader?.id ?? '',
          notes: typeof args.notes === 'string' ? args.notes : '',
        });
        return {
          resultJson: JSON.stringify({ ok: true, projectName: project.name, docName: name, folder }),
          log: {
            name: 'add_project_doc',
            summary: `Added document "${name}" to ${project.name}`,
            ok: true,
          },
        };
      }

      case 'delete_project_doc': {
        if (!perms.docsAndStream.delete) {
          return deny(`${actingUser.roleLabel} does not have permission to delete documents.`);
        }
        const doc = resolveDoc(args.docId);
        if (!doc) return deny('Document not found.');
        onDeleteDoc(doc.id);
        return {
          resultJson: JSON.stringify({ ok: true, deletedDoc: doc.name }),
          log: {
            name: 'delete_project_doc',
            summary: `Removed document "${doc.name}"`,
            ok: true,
          },
        };
      }

      case 'add_team_member': {
        if (!perms.team.manage) {
          return deny(`${actingUser.roleLabel} does not have permission to add team members.`);
        }
        const name = typeof args.name === 'string' ? args.name.trim() : '';
        if (!name) return deny('Member full name is required.');
        const parts = name.toLowerCase().split(/\s+/);
        const userName =
          parts.length >= 2
            ? `${parts[0][0]}${parts[parts.length - 1]}`.replace(/[^a-z0-9]/g, '')
            : name.toLowerCase().replace(/[^a-z0-9]/g, '');
        onAddMember({
          name,
          userName: userName || 'member',
          role: typeof args.role === 'string' && args.role.trim() ? args.role.trim() : 'Team Member',
          team:
            typeof args.team === 'string' && args.team.trim()
              ? args.team.trim()
              : 'Product Delivery',
          email:
            typeof args.email === 'string' && args.email.trim()
              ? args.email.trim()
              : `${userName || 'member'}@company.example`,
        });
        return {
          resultJson: JSON.stringify({ ok: true, name }),
          log: {
            name: 'add_team_member',
            summary: `Added team member ${name}`,
            ok: true,
          },
        };
      }

      case 'update_extension_config': {
        if (!perms.extensionBuilder.edit) {
          return deny(
            `${actingUser.roleLabel} does not have permission to edit Extension Builder settings.`
          );
        }
        const nextConfig: ExtensionConfig = { ...config };
        if (typeof args.extensionName === 'string') nextConfig.extensionName = args.extensionName;
        if (typeof args.moduleName === 'string') {
          nextConfig.moduleName = args.moduleName.replace(/[^a-zA-Z0-9]/g, '') || config.moduleName;
        }
        if (typeof args.projectLabelSingular === 'string') {
          nextConfig.projectLabelSingular = args.projectLabelSingular;
        }
        if (typeof args.projectLabelPlural === 'string') {
          nextConfig.projectLabelPlural = args.projectLabelPlural;
        }
        if (typeof args.taskLabelSingular === 'string') {
          nextConfig.taskLabelSingular = args.taskLabelSingular;
        }
        if (typeof args.taskLabelPlural === 'string') {
          nextConfig.taskLabelPlural = args.taskLabelPlural;
        }
        if (typeof args.version === 'string') nextConfig.version = args.version;
        if (typeof args.minEspoVersion === 'string') nextConfig.minEspoVersion = args.minEspoVersion;
        if (typeof args.enableKanban === 'boolean') nextConfig.enableKanban = args.enableKanban;
        if (typeof args.enableCollaboratorSync === 'boolean') {
          nextConfig.enableCollaboratorSync = args.enableCollaboratorSync;
        }
        if (typeof args.enableTaskStreamPanels === 'boolean') {
          nextConfig.enableTaskStreamPanels = args.enableTaskStreamPanels;
        }
        if (typeof args.enableActivityPosts === 'boolean') {
          nextConfig.enableActivityPosts = args.enableActivityPosts;
        }
        if (typeof args.enableParentLink === 'boolean') {
          nextConfig.enableParentLink = args.enableParentLink;
        }
        if (typeof args.enableCrmAssistant === 'boolean') {
          nextConfig.enableCrmAssistant = args.enableCrmAssistant;
        }
        if (Array.isArray(args.parentEntityTypes) && args.parentEntityTypes.length > 0) {
          nextConfig.parentEntityTypes = args.parentEntityTypes.filter((e): e is RelatedEntityType =>
            ['Account', 'Lead', 'Opportunity', 'Contact', 'Case'].includes(String(e))
          );
        }
        if (Array.isArray(args.taskStatuses) && args.taskStatuses.length >= 2) {
          nextConfig.taskStatuses = args.taskStatuses.map(String);
        }
        if (typeof args.completedStatus === 'string') {
          nextConfig.completedStatus = args.completedStatus;
        }
        onUpdateConfig(nextConfig);
        return {
          resultJson: JSON.stringify({ ok: true, config: nextConfig }),
          log: {
            name: 'update_extension_config',
            summary: 'Updated EspoCRM extension configuration',
            ok: true,
          },
        };
      }

      case 'export_extension_zip': {
        if (!perms.extensionBuilder.exportZip) {
          return deny(`${actingUser.roleLabel} does not have permission to export extension packages.`);
        }
        void onExportZip();
        return {
          resultJson: JSON.stringify({ ok: true, exported: true }),
          log: {
            name: 'export_extension_zip',
            summary: 'Triggered EspoCRM extension .zip download',
            ok: true,
          },
        };
      }

      case 'navigate_tab': {
        const tab = args.tab as StudioTab;
        const validTabs: StudioTab[] = ['workspace', 'config', 'files', 'guide'];
        if (!validTabs.includes(tab)) return deny('Invalid tab name.');
        const project = args.projectId ? resolveProject(args.projectId) : undefined;
        onNavigateTab(tab, project?.id);
        return {
          resultJson: JSON.stringify({ ok: true, tab, projectId: project?.id ?? null }),
          log: {
            name: 'navigate_tab',
            summary: `Opened ${tab}${project ? ` (${project.name})` : ''}`,
            ok: true,
          },
        };
      }

      case 'rename_assistant': {
        const next = typeof args.name === 'string' ? saveAssistantName(args.name) : DEFAULT_ASSISTANT_NAME;
        return {
          resultJson: JSON.stringify({ ok: true, assistantName: next }),
          log: {
            name: 'rename_assistant',
            summary: `Assistant named "${next}"`,
            ok: true,
          },
        };
      }

      default:
        return deny(`Unsupported action: ${call.name}`);
    }
  };

  const sendMessage = async (rawText: string, viaVoice = false) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `msg-${Date.now().toString(36)}-u`,
      role: 'user',
      text: trimmed,
      viaVoice,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!viaVoice) setInputText('');
    setLoading(true);

    try {
      let currentInteractionId = interactionId;
      let response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          previousInteractionId: currentInteractionId,
          workspaceSnapshot: buildSnapshot(),
        }),
      });

      let data = (await response.json()) as {
        interactionId?: string;
        reply?: string;
        functionCalls?: FunctionCallPayload[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Assistant request failed.');
      }

      currentInteractionId = data.interactionId ?? currentInteractionId;
      const executedLogs: ActionLog[] = [];
      let safetyHops = 0;

      while (
        Array.isArray(data.functionCalls) &&
        data.functionCalls.length > 0 &&
        safetyHops < 4
      ) {
        safetyHops += 1;
        const results = data.functionCalls.map((call) => {
          const outcome = executeToolCall(call);
          executedLogs.push(outcome.log);
          return {
            call_id: call.id,
            name: call.name,
            result: outcome.resultJson,
            is_error: outcome.isError,
          };
        });

        response = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            previousInteractionId: currentInteractionId,
            functionResults: results,
            workspaceSnapshot: buildSnapshot(),
          }),
        });

        data = (await response.json()) as typeof data;
        if (!response.ok) {
          throw new Error(data.error || 'Assistant follow-up failed.');
        }
        currentInteractionId = data.interactionId ?? currentInteractionId;
      }

      setInteractionId(currentInteractionId);
      const replyText =
        (data.reply ?? '').trim() ||
        (executedLogs.length > 0
          ? executedLogs.map((l) => l.summary).join('. ')
          : 'Done.');

      const assistantMsgId = `msg-${Date.now().toString(36)}-a`;
      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: replyText,
        actions: executedLogs.length > 0 ? executedLogs : undefined,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      const isExitPhrase =
        /^(?:stop listening|stop voice|end voice|bye|goodbye|that's all|thats all|nothing else|done talking)[.!?]*$/i.test(
          trimmed
        );
      if (isExitPhrase) {
        voiceSessionRef.current = false;
        setVoiceSessionActive(false);
      }

      const shouldRelisten =
        Boolean(
          viaVoice &&
            !isExitPhrase &&
            voiceSessionRef.current &&
            autoListenRef.current &&
            openRef.current
        );

      if (autoSpeak && viaVoice && replyText) {
        void speakMessage(assistantMsgId, replyText, shouldRelisten);
      } else if (shouldRelisten) {
        clearRelistenTimer();
        relistenTimerRef.current = window.setTimeout(() => {
          relistenTimerRef.current = null;
          if (
            voiceSessionRef.current &&
            autoListenRef.current &&
            openRef.current &&
            startRecordingRef.current
          ) {
            void startRecordingRef.current();
          }
        }, 350);
      }
    } catch (err) {
      voiceSessionRef.current = false;
      setVoiceSessionActive(false);
      setError(err instanceof Error ? err.message : 'Unable to reach assistant.');
    } finally {
      setLoading(false);
    }
  };

  const stopRecording = () => {
    clearVadAndTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (loading || transcribing) return;
    stopPlayback();
    setError(null);
    voiceSessionRef.current = true;
    setVoiceSessionActive(true);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      voiceSessionRef.current = false;
      setVoiceSessionActive(false);
      setError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const chosenMime =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      let hadSpeechInTurn = false;
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        clearVadAndTimers();
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;

        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (!voiceSessionRef.current && !hadSpeechInTurn) {
          return;
        }

        if (audioBlob.size < 400) {
          voiceSessionRef.current = false;
          setVoiceSessionActive(false);
          setError('Recording was too short. Please speak a bit longer.');
          return;
        }

        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const res = await fetch('/api/assistant/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Transcription failed.');
          }
          const transcript = (data.text ?? '').trim();
          if (!transcript) {
            voiceSessionRef.current = false;
            setVoiceSessionActive(false);
            setError('Could not detect speech in the recording.');
            return;
          }
          await sendMessage(transcript, true);
        } catch (err) {
          voiceSessionRef.current = false;
          setVoiceSessionActive(false);
          setError(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setTranscribing(false);
        }
      };

      // Setup automatic speech/silence detection so hands-free turns auto-send
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx && autoListenRef.current) {
          const ctx = new AudioCtx();
          vadContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.fftSize);

          const startTs = Date.now();
          let lastLoudTs = startTs;
          let speechFrames = 0;

          vadIntervalRef.current = window.setInterval(() => {
            if (recorder.state !== 'recording') return;
            analyser.getByteTimeDomainData(dataArray);
            let sumSquares = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const v = (dataArray[i] - 128) / 128;
              sumSquares += v * v;
            }
            const rms = Math.sqrt(sumSquares / dataArray.length);
            const now = Date.now();
            if (rms > 0.025) {
              speechFrames += 1;
              lastLoudTs = now;
              if (speechFrames >= 2) {
                hadSpeechInTurn = true;
              }
            }
            if (hadSpeechInTurn && now - lastLoudTs > 1500) {
              stopRecording();
            } else if (!hadSpeechInTurn && now - startTs > 9000) {
              voiceSessionRef.current = false;
              setVoiceSessionActive(false);
              stopRecording();
            }
          }, 120);
        }
      } catch {
        // Fallback to manual stop if AudioContext is unavailable
      }

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      voiceSessionRef.current = false;
      setVoiceSessionActive(false);
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow microphone permission or type your message below.'
          : 'Could not access microphone.';
      setError(msg);
      setRecording(false);
    }
  };

  startRecordingRef.current = startRecording;

  const handleMicToggle = () => {
    if (recording) {
      stopRecording();
    } else if (speakingMessageId && voiceSessionRef.current) {
      void startRecording();
    } else {
      void startRecording();
    }
  };

  const handleResetChat = () => {
    stopVoiceConversation();
    setMessages([]);
    setInteractionId(undefined);
    setError(null);
  };

  const starterPrompts = [
    'Create an Account "Horizon Bio" and link a new project to it',
    'Add task "Security pen-test" in this project assigned to Elena due 2026-12-30',
    'Add Alex Rivera to the team and make them a collaborator on this project',
    'Update extension version to 1.2.0 and export the .zip package',
  ];

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? projects[0];

  return (
    <>
      {/* Floating Assistant Trigger */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-md shadow-lg hover:bg-slate-800 border border-slate-700 transition-colors cursor-pointer"
          aria-label={`Open ${assistantName} Chat and Voice Assistant`}
        >
          <MessageSquare className="w-4 h-4 text-blue-400" />
          <span>{assistantName}</span>
          <Mic className="w-3.5 h-3.5 text-slate-300" />
        </button>
      )}

      {/* Slide-over Assistant Drawer */}
      {open && (
        <aside
          aria-label={`${assistantName} Chat and Voice Assistant`}
          className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col"
        >
          {/* Drawer Header */}
          <div className="px-4 py-3 border-b border-slate-200 space-y-2.5 bg-white">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm font-semibold text-slate-900 truncate">
                      {assistantName}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(assistantName);
                        setEditingName((v) => !v);
                      }}
                      title="Rename assistant"
                      className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 truncate">
                    {activeProject
                      ? `Context: ${activeProject.name}`
                      : `${projects.length} projects · ${tasks.length} tasks`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onOpenWhatsApp && (
                  <button
                    type="button"
                    onClick={onOpenWhatsApp}
                    title="Connect my WhatsApp to chat with assistant on WhatsApp"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (autoSpeak) stopPlayback();
                    setAutoSpeak((v) => !v);
                  }}
                  title={
                    autoSpeak
                      ? 'Auto-speak voice replies is on'
                      : 'Auto-speak voice replies is off'
                  }
                  className={`p-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    autoSpeak
                      ? 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (autoListen) clearRelistenTimer();
                    setAutoListen((v) => !v);
                  }}
                  title={
                    autoListen
                      ? 'Hands-free auto-listen after response is on'
                      : 'Hands-free auto-listen after response is off'
                  }
                  className={`p-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    autoListen
                      ? 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Start new conversation"
                  className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopVoiceConversation();
                    setOpen(false);
                  }}
                  aria-label="Close assistant"
                  className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Role & User Access Bar */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium shrink-0">
                <Shield className="w-3.5 h-3.5 text-blue-600" />
                Acting as
              </span>
              <select
                value={actingIdentity}
                onChange={(e) => {
                  setActingIdentity(e.target.value);
                  setInteractionId(undefined);
                }}
                aria-label="Active user and role permissions"
                className="flex-1 min-w-0 px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800 cursor-pointer"
              >
                <option value="admin">Administrator (Full Access)</option>
                {teamMembers.map((m) => {
                  const isLead =
                    m.role.toLowerCase().includes('lead') ||
                    m.role.toLowerCase().includes('architect');
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} ({isLead ? 'Project Lead' : 'Team Member'})
                    </option>
                  );
                })}
                <option value="viewer">Guest Viewer (Read-Only)</option>
              </select>
            </div>
          </div>

          {/* Conversation Feed */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-50">
            {(needsNamingPrompt || editingName) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveAssistantName(nameDraft);
                }}
                className="bg-blue-50/80 border border-blue-200 rounded-md p-3.5 space-y-2.5"
              >
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {needsNamingPrompt
                      ? `Hi, I'm ${DEFAULT_ASSISTANT_NAME} — what would you like to call me?`
                      : 'Rename your assistant'}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Choose a custom name or keep the default ({DEFAULT_ASSISTANT_NAME}).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder={DEFAULT_ASSISTANT_NAME}
                    maxLength={32}
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => saveAssistantName(DEFAULT_ASSISTANT_NAME)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Keep {DEFAULT_ASSISTANT_NAME}
                  </button>
                </div>
              </form>
            )}

            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {assistantName} · Full control via text or voice
                    </p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Acting as <strong className="text-slate-900">{actingUser.roleLabel}</strong>. Ask me
                      to manage projects, tasks, CRM Accounts/Leads, team members, documents,
                      stream updates, or Extension Builder settings and .zip exports.
                    </p>
                  </div>
                  {onOpenWhatsApp && (
                    <button
                      type="button"
                      onClick={onOpenWhatsApp}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Connect My WhatsApp
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                    Try asking
                  </p>
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="w-full text-left px-3 py-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-700 hover:border-blue-400 hover:text-slate-900 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-md px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-800'
                    }`}
                  >
                    {msg.viaVoice && msg.role === 'user' && (
                      <div className="flex items-center gap-1 text-[11px] text-blue-100 mb-1">
                        <Mic className="w-3 h-3" />
                        <span>Voice command</span>
                      </div>
                    )}

                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {msg.actions && msg.actions.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1">
                        {msg.actions.map((action, idx) => (
                          <div
                            key={`${msg.id}-act-${idx}`}
                            className="flex items-center gap-1.5 text-xs text-slate-600"
                          >
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 ${
                                action.ok ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            />
                            <span>{action.summary}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.role === 'assistant' && (
                      <div className="mt-2 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => void speakMessage(msg.id, msg.text)}
                          disabled={loadingAudioId === msg.id}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-blue-600 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {loadingAudioId === msg.id ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Preparing voice...</span>
                            </>
                          ) : speakingMessageId === msg.id ? (
                            <>
                              <Square className="w-3 h-3 fill-current text-blue-600" />
                              <span className="text-blue-600">Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {(loading || transcribing) && (
              <div className="flex items-start">
                <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 text-xs text-slate-600 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  <span>{transcribing ? 'Transcribing voice...' : 'Thinking...'}</span>
                </div>
              </div>
            )}

            {error && (
              <div className="bg-rose-50 border border-rose-200 rounded-md px-3 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="flex-1">{error}</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input & Voice Footer */}
          <div className="p-3 border-t border-slate-200 bg-white">
            {recording && (
              <div className="mb-2 px-3 py-2 bg-rose-50 border border-rose-200 rounded-md flex items-center justify-between text-xs text-rose-800">
                <div className="flex items-center gap-2 font-medium">
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                  <span>Listening... {recordingSeconds}s</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="font-semibold text-rose-700 hover:text-rose-900 cursor-pointer"
                  >
                    Send now
                  </button>
                  <button
                    type="button"
                    onClick={stopVoiceConversation}
                    className="font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    End voice
                  </button>
                </div>
              </div>
            )}

            {!recording && voiceSessionActive && autoListen && (speakingMessageId || loading || transcribing) && (
              <div className="mb-2 px-3 py-1.5 bg-blue-50 border border-blue-200 rounded-md flex items-center justify-between text-xs text-blue-800">
                <span>Hands-free voice active · will listen after response</span>
                <button
                  type="button"
                  onClick={stopVoiceConversation}
                  className="font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  Stop voice
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                stopVoiceConversation();
                void sendMessage(inputText, false);
              }}
              className="flex items-end gap-2"
            >
              <button
                type="button"
                onClick={handleMicToggle}
                disabled={loading || transcribing}
                title={recording ? 'Stop and send voice command' : 'Start voice input'}
                className={`p-2.5 rounded-md border transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                  recording
                    ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
              </button>

              <textarea
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(inputText, false);
                  }
                }}
                placeholder="Ask a question or give any command..."
                disabled={loading || transcribing || recording}
                className="flex-1 resize-none px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 max-h-28 disabled:bg-slate-50"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || loading || transcribing || recording}
                aria-label="Send message"
                className="p-2.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </aside>
      )}
    </>
  );
};
