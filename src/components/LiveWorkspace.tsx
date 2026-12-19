import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  DollarSign,
  FileText,
  Flag,
  FolderOpen,
  GripVertical,
  Layers,
  LayoutGrid,
  Link2,
  List,
  ListPlus,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  Pencil,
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
  ProjectTemplate,
  RelatedEntityType,
  TeamMember,
} from '../types/espo';
import { PROJECT_TEMPLATES } from '../data/initialWorkspace';
import { Avatar } from './Avatar';

interface LiveWorkspaceProps {
  config: ExtensionConfig;
  projects: ProjectRecord[];
  tasks: ProjectTask[];
  teamMembers: TeamMember[];
  docs: ProjectDoc[];
  streamEntries: ProjectStreamEntry[];
  crmRecords: CrmRecord[];
  selectedProjectId?: string;
  onSelectProjectId?: (id: string) => void;
  onCreateProject: (project: Omit<ProjectRecord, 'id' | 'createdAt'>) => string;
  onApplyTemplate?: (template: ProjectTemplate, customName?: string) => void;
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
}

type TaskViewMode = 'list' | 'cards' | 'calendar' | 'kanban' | 'timeline' | 'member';
type ProjectSectionTab = 'tasks' | 'stream' | 'docs';
type TaskModalTab = 'details' | 'stream' | 'docs';
type QuickPreset = 'all' | 'open' | 'dueSoon' | 'completed' | 'overdue';
type SortField = 'name' | 'status' | 'priority' | 'dueDate' | 'estimatedHours';
type SortDir = 'asc' | 'desc';

const TODAY_ISO = new Date().toISOString().slice(0, 10);

const PRIORITY_WEIGHT: Record<PriorityLevel, number> = {
  Low: 1,
  Normal: 2,
  High: 3,
  Urgent: 4,
};

const PROJECT_STATUSES: ProjectStatus[] = [
  'Planning',
  'Active',
  'On Hold',
  'Completed',
  'Cancelled',
];
const PRIORITIES: PriorityLevel[] = ['Low', 'Normal', 'High', 'Urgent'];

function getStatusTextClass(status: string, completedStatus: string): string {
  const lower = status.toLowerCase();
  if (status === completedStatus || lower.includes('complete')) {
    return 'text-emerald-700 font-medium';
  }
  if (lower.includes('progress') || lower.includes('active')) {
    return 'text-blue-700 font-medium';
  }
  if (lower.includes('review') || lower.includes('hold')) {
    return 'text-amber-700 font-medium';
  }
  if (lower.includes('defer') || lower.includes('cancel')) {
    return 'text-rose-700 font-medium';
  }
  return 'text-slate-600 font-medium';
}

const WEEK_AHEAD_ISO = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

interface ParsedBulkTask {
  name: string;
  priority: PriorityLevel;
  estimatedHours: number;
  isMilestone: boolean;
  dueDate: string;
}

function parseBulkChecklist(raw: string, defaultDueDate: string): ParsedBulkTask[] {
  const results: ParsedBulkTask[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;
    // Strip leading bullets, checkboxes, or numbers
    line = line.replace(/^(?:[-*•]|\d+[.)])\s*/, '').replace(/^\[[ xX]?\]\s*/, '').trim();
    if (!line) continue;

    let priority: PriorityLevel = 'Normal';
    if (/\!(?:urgent|p0|critical)\b/i.test(line)) {
      priority = 'Urgent';
      line = line.replace(/\!(?:urgent|p0|critical)\b/ig, '');
    } else if (/\!(?:high|p1)\b/i.test(line)) {
      priority = 'High';
      line = line.replace(/\!(?:high|p1)\b/ig, '');
    } else if (/\!(?:low|p3)\b/i.test(line)) {
      priority = 'Low';
      line = line.replace(/\!(?:low|p3)\b/ig, '');
    } else if (/\!(?:normal|med|medium|p2)\b/i.test(line)) {
      priority = 'Normal';
      line = line.replace(/\!(?:normal|med|medium|p2)\b/ig, '');
    }

    let isMilestone = false;
    if (/#milestone\b/i.test(line)) {
      isMilestone = true;
      line = line.replace(/#milestone\b/ig, '');
    }

    let dueDate = defaultDueDate;
    const dateMatch = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (dateMatch) {
      dueDate = dateMatch[1];
      line = line.replace(dateMatch[0], '');
    }

    let estimatedHours = isMilestone ? 2 : 4;
    const hoursMatch = line.match(/\b(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?\b/i);
    if (hoursMatch) {
      estimatedHours = Math.max(0, Number.parseFloat(hoursMatch[1]) || 0);
      line = line.replace(hoursMatch[0], '');
    }

    const name = line.replace(/\s+/g, ' ').trim();
    if (!name) continue;
    results.push({ name, priority, estimatedHours, isMilestone, dueDate });
  }
  return results;
}

function getPriorityTextClass(priority: PriorityLevel): string {
  switch (priority) {
    case 'Urgent':
      return 'text-rose-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-medium';
    case 'Normal':
      return 'text-slate-700';
    case 'Low':
      return 'text-slate-500';
  }
}

export const LiveWorkspace: React.FC<LiveWorkspaceProps> = ({
  config,
  projects,
  tasks,
  teamMembers,
  docs,
  streamEntries,
  crmRecords,
  selectedProjectId: controlledSelectedProjectId,
  onSelectProjectId,
  onCreateProject,
  onApplyTemplate,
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
}) => {
  const [internalSelectedProjectId, setInternalSelectedProjectId] = useState<string>(
    projects[0]?.id ?? ''
  );
  const selectedProjectId = controlledSelectedProjectId ?? internalSelectedProjectId;
  const setSelectedProjectId = (id: string) => {
    setInternalSelectedProjectId(id);
    onSelectProjectId?.(id);
  };
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(null);
  const [projectTab, setProjectTab] = useState<ProjectSectionTab>('tasks');
  const [taskModalTab, setTaskModalTab] = useState<TaskModalTab>('details');
  const [viewMode, setViewMode] = useState<TaskViewMode>('list');
  const [calendarCursor, setCalendarCursor] = useState<{ year: number; month: number }>(() => {
    const [y, m] = TODAY_ISO.split('-').map((n) => Number.parseInt(n, 10));
    return { year: y || new Date().getFullYear(), month: (m || 1) - 1 };
  });
  const [quickPreset, setQuickPreset] = useState<QuickPreset>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('dueDate');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  // Inline quick-add task state
  const [quickTaskName, setQuickTaskName] = useState('');
  const [quickAssigneeId, setQuickAssigneeId] = useState(teamMembers[0]?.id ?? '');
  const [quickPriority, setQuickPriority] = useState<PriorityLevel>('Normal');
  const [quickDueDate, setQuickDueDate] = useState('2026-12-28');
  const [quickIsMilestone, setQuickIsMilestone] = useState(false);

  // Project Stream & Docs composers
  const [streamMessage, setStreamMessage] = useState('');
  const [streamAuthorId, setStreamAuthorId] = useState(teamMembers[0]?.id ?? '');
  const [streamRelatedTaskId, setStreamRelatedTaskId] = useState('');
  const [docName, setDocName] = useState('');
  const [docFolder, setDocFolder] = useState<ProjectDoc['folder']>('Specification');
  const [docFileName, setDocFileName] = useState('');
  const [docFileType, setDocFileType] = useState('PDF · 512 KB');
  const [docUploaderId, setDocUploaderId] = useState(teamMembers[0]?.id ?? '');
  const [docNotes, setDocNotes] = useState('');
  const [taskStreamInput, setTaskStreamInput] = useState('');

  // Drag and drop state for Kanban
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  // Two-step delete confirmation
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  // Modals
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState(PROJECT_TEMPLATES[0]?.id ?? '');
  const [templateProjectName, setTemplateProjectName] = useState('');
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkAssigneeId, setBulkAssigneeId] = useState(teamMembers[0]?.id ?? '');
  const [bulkDefaultDueDate, setBulkDefaultDueDate] = useState(WEEK_AHEAD_ISO);

  // Project form state
  const [prjName, setPrjName] = useState('');
  const [prjStatus, setPrjStatus] = useState<ProjectStatus>('Active');
  const [prjPriority, setPrjPriority] = useState<PriorityLevel>('Normal');
  const [prjStartDate, setPrjStartDate] = useState('2026-12-15');
  const [prjEndDate, setPrjEndDate] = useState('2027-01-30');
  const [prjLaunchDate, setPrjLaunchDate] = useState('2027-02-02');
  const [prjParentType, setPrjParentType] = useState<RelatedEntityType | ''>('');
  const [prjParentId, setPrjParentId] = useState('');
  const [addingInlineCrm, setAddingInlineCrm] = useState(false);
  const [inlineCrmName, setInlineCrmName] = useState('');
  const [inlineCrmSubtitle, setInlineCrmSubtitle] = useState('');
  const [crmPreviewRecord, setCrmPreviewRecord] = useState<CrmRecord | null>(null);
  const [prjLeadId, setPrjLeadId] = useState(teamMembers[0]?.id ?? '');
  const [prjDescription, setPrjDescription] = useState('');

  // Task form state
  const [tskProjectId, setTskProjectId] = useState('');
  const [tskName, setTskName] = useState('');
  const [tskStatus, setTskStatus] = useState(config.taskStatuses[0] ?? 'Not Started');
  const [tskPriority, setTskPriority] = useState<PriorityLevel>('Normal');
  const [tskAssigneeId, setTskAssigneeId] = useState(teamMembers[0]?.id ?? '');
  const [tskStartDate, setTskStartDate] = useState('2026-12-18');
  const [tskDueDate, setTskDueDate] = useState('2026-12-28');
  const [tskHours, setTskHours] = useState('4');
  const [tskLoggedHours, setTskLoggedHours] = useState('0');
  const [tskIsBillable, setTskIsBillable] = useState(true);
  const [tskHourlyRate, setTskHourlyRate] = useState(String(config.defaultHourlyRate ?? 150));
  const [tskIsMilestone, setTskIsMilestone] = useState(false);
  const [tskDescription, setTskDescription] = useState('');

  // Member form state
  const [memName, setMemName] = useState('');
  const [memRole, setMemRole] = useState('');
  const [memTeam, setMemTeam] = useState('Product Delivery');
  const [memEmail, setMemEmail] = useState('');

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null,
    [projects, selectedProjectId]
  );

  const memberMap = useMemo(() => {
    const map = new Map<string, TeamMember>();
    teamMembers.forEach((m) => map.set(m.id, m));
    return map;
  }, [teamMembers]);

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const projectStats = useMemo(() => {
    const stats = new Map<
      string,
      {
        total: number;
        completed: number;
        overdue: number;
        hours: number;
        loggedHours: number;
        billableAmount: number;
        milestonesTotal: number;
        milestonesDone: number;
        progress: number;
      }
    >();
    const fallbackRate = config.defaultHourlyRate ?? 150;
    for (const p of projects) {
      const pTasks = tasks.filter((t) => t.projectId === p.id);
      const completed = pTasks.filter((t) => t.status === config.completedStatus).length;
      const overdue = pTasks.filter(
        (t) =>
          t.status !== config.completedStatus &&
          Boolean(t.dueDate) &&
          t.dueDate < TODAY_ISO
      ).length;
      const hours = pTasks.reduce((sum, t) => sum + t.estimatedHours, 0);
      const loggedHours = pTasks.reduce((sum, t) => sum + (t.loggedHours ?? 0), 0);
      const billableAmount = pTasks.reduce(
        (sum, t) =>
          sum +
          (t.isBillable !== false
            ? (t.loggedHours ?? 0) * (t.hourlyRate ?? fallbackRate)
            : 0),
        0
      );
      const milestonesTotal = pTasks.filter((t) => Boolean(t.isMilestone)).length;
      const milestonesDone = pTasks.filter(
        (t) => Boolean(t.isMilestone) && t.status === config.completedStatus
      ).length;
      const progress = pTasks.length > 0 ? Math.round((completed / pTasks.length) * 100) : 0;
      stats.set(p.id, {
        total: pTasks.length,
        completed,
        overdue,
        hours,
        loggedHours: Math.round(loggedHours * 10) / 10,
        billableAmount: Math.round(billableAmount),
        milestonesTotal,
        milestonesDone,
        progress,
      });
    }
    return stats;
  }, [projects, tasks, config.completedStatus, config.defaultHourlyRate]);

  const memberOpenCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of teamMembers) {
      counts.set(
        m.id,
        tasks.filter((t) => t.assignedUserId === m.id && t.status !== config.completedStatus).length
      );
    }
    return counts;
  }, [teamMembers, tasks, config.completedStatus]);

  const isTaskOverdue = (task: ProjectTask) =>
    task.status !== config.completedStatus && Boolean(task.dueDate) && task.dueDate < TODAY_ISO;

  const toggleTaskComplete = (task: ProjectTask) => {
    if (task.status === config.completedStatus) {
      const fallbackStatus =
        config.taskStatuses.find((s) => s.toLowerCase().includes('progress')) ??
        config.taskStatuses[0] ??
        'Not Started';
      onUpdateTask(task.id, { status: fallbackStatus });
    } else {
      onUpdateTask(task.id, { status: config.completedStatus });
    }
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const scopedTasks = useMemo(() => {
    const base = focusedMemberId
      ? tasks.filter((t) => t.assignedUserId === focusedMemberId)
      : activeProject
      ? tasks.filter((t) => t.projectId === activeProject.id)
      : [];

    const filtered = base.filter((t) => {
      if (quickPreset === 'open' && t.status === config.completedStatus) return false;
      if (quickPreset === 'completed' && t.status !== config.completedStatus) return false;
      if (
        quickPreset === 'dueSoon' &&
        (t.status === config.completedStatus || !t.dueDate || t.dueDate < TODAY_ISO || t.dueDate > WEEK_AHEAD_ISO)
      ) {
        return false;
      }
      if (
        quickPreset === 'overdue' &&
        (t.status === config.completedStatus || !t.dueDate || t.dueDate >= TODAY_ISO)
      ) {
        return false;
      }
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!focusedMemberId && assigneeFilter !== 'all' && t.assignedUserId !== assigneeFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const assigneeName = memberMap.get(t.assignedUserId)?.name.toLowerCase() ?? '';
        const projectName = projectMap.get(t.projectId)?.name.toLowerCase() ?? '';
        return (
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          assigneeName.includes(q) ||
          projectName.includes(q)
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'priority':
          cmp = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
          break;
        case 'dueDate':
          cmp = (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
          break;
        case 'estimatedHours':
          cmp = a.estimatedHours - b.estimatedHours;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    focusedMemberId,
    activeProject,
    tasks,
    quickPreset,
    config.completedStatus,
    statusFilter,
    assigneeFilter,
    searchQuery,
    memberMap,
    projectMap,
    sortField,
    sortDir,
  ]);

  const allowedParentEntities: RelatedEntityType[] =
    config.parentEntityTypes && config.parentEntityTypes.length > 0
      ? config.parentEntityTypes
      : ['Account', 'Lead', 'Opportunity', 'Contact', 'Case'];

  const openNewProjectModal = (presetParent?: CrmRecord) => {
    setEditingProject(null);
    setPrjName('');
    setPrjStatus('Active');
    setPrjPriority('Normal');
    setPrjStartDate('2026-12-15');
    setPrjEndDate('2027-01-30');
    setPrjLaunchDate('2027-02-02');
    setPrjParentType(presetParent?.entityType ?? '');
    setPrjParentId(presetParent?.id ?? '');
    setAddingInlineCrm(false);
    setInlineCrmName('');
    setInlineCrmSubtitle('');
    setPrjLeadId(teamMembers[0]?.id ?? '');
    setPrjDescription('');
    setProjectModalOpen(true);
  };

  const openEditProjectModal = (project: ProjectRecord) => {
    setEditingProject(project);
    setPrjName(project.name);
    setPrjStatus(project.status);
    setPrjPriority(project.priority);
    setPrjStartDate(project.startDate);
    setPrjEndDate(project.targetEndDate);
    setPrjLaunchDate(project.launchDate ?? '');
    setPrjParentType(project.parentType ?? '');
    setPrjParentId(project.parentId ?? '');
    setAddingInlineCrm(false);
    setInlineCrmName('');
    setInlineCrmSubtitle('');
    setPrjLeadId(project.assignedUserId);
    setPrjDescription(project.description);
    setProjectModalOpen(true);
  };

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prjName.trim()) return;
    const lead = memberMap.get(prjLeadId);
    const matchedCrm =
      prjParentType && prjParentId
        ? crmRecords.find((r) => r.id === prjParentId && r.entityType === prjParentType)
        : undefined;

    const parentFields = matchedCrm
      ? {
          parentType: matchedCrm.entityType,
          parentId: matchedCrm.id,
          parentName: matchedCrm.name,
        }
      : {
          parentType: undefined,
          parentId: undefined,
          parentName: undefined,
        };

    if (editingProject) {
      onUpdateProject(editingProject.id, {
        name: prjName.trim(),
        status: prjStatus,
        priority: prjPriority,
        startDate: prjStartDate,
        targetEndDate: prjEndDate,
        launchDate: prjLaunchDate,
        ...parentFields,
        assignedUserId: prjLeadId,
        team: lead?.team ?? 'Product Delivery',
        description: prjDescription.trim(),
      });
    } else {
      const newId = onCreateProject({
        name: prjName.trim(),
        status: prjStatus,
        priority: prjPriority,
        startDate: prjStartDate,
        targetEndDate: prjEndDate,
        launchDate: prjLaunchDate,
        ...parentFields,
        assignedUserId: prjLeadId,
        team: lead?.team ?? 'Product Delivery',
        description: prjDescription.trim(),
      });
      setFocusedMemberId(null);
      setSelectedProjectId(newId);
    }
    setProjectModalOpen(false);
  };

  const openNewTaskModal = (defaultStatus?: string, defaultDueDate?: string) => {
    setEditingTask(null);
    setTaskModalTab('details');
    setTaskStreamInput('');
    setTskProjectId(activeProject?.id ?? projects[0]?.id ?? '');
    setTskName('');
    setTskStatus(defaultStatus ?? config.taskStatuses[0] ?? 'Not Started');
    setTskPriority('Normal');
    setTskAssigneeId(focusedMemberId ?? teamMembers[0]?.id ?? '');
    setTskStartDate(defaultDueDate || activeProject?.startDate || TODAY_ISO);
    setTskDueDate(defaultDueDate || '2026-12-28');
    setTskHours('4');
    setTskLoggedHours('0');
    setTskIsBillable(true);
    setTskHourlyRate(String(config.defaultHourlyRate ?? 150));
    setTskIsMilestone(false);
    setTskDescription('');
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (task: ProjectTask, initialTab: TaskModalTab = 'details') => {
    setEditingTask(task);
    setTaskModalTab(initialTab);
    setTaskStreamInput('');
    setTskProjectId(task.projectId);
    setTskName(task.name);
    setTskStatus(task.status);
    setTskPriority(task.priority);
    setTskAssigneeId(task.assignedUserId);
    setTskStartDate(task.startDate || activeProject?.startDate || TODAY_ISO);
    setTskDueDate(task.dueDate);
    setTskHours(String(task.estimatedHours));
    setTskLoggedHours(String(task.loggedHours ?? 0));
    setTskIsBillable(task.isBillable !== false);
    setTskHourlyRate(String(task.hourlyRate ?? config.defaultHourlyRate ?? 150));
    setTskIsMilestone(Boolean(task.isMilestone));
    setTskDescription(task.description);
    setTaskModalOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tskName.trim() || !tskProjectId) return;
    const parsedHours = Math.max(0, Number.parseFloat(tskHours) || 0);
    const parsedLogged = Math.max(0, Number.parseFloat(tskLoggedHours) || 0);
    const parsedRate = Math.max(0, Number.parseFloat(tskHourlyRate) || 0);
    const payload = {
      projectId: tskProjectId,
      name: tskName.trim(),
      status: tskStatus,
      priority: tskPriority,
      assignedUserId: tskAssigneeId,
      startDate: tskStartDate || undefined,
      dueDate: tskDueDate,
      estimatedHours: parsedHours,
      loggedHours: parsedLogged,
      isBillable: tskIsBillable,
      hourlyRate: parsedRate,
      isMilestone: tskIsMilestone,
      description: tskDescription.trim(),
    };
    if (editingTask) {
      onUpdateTask(editingTask.id, payload);
    } else {
      onCreateTask(payload);
    }
    setTaskModalOpen(false);
  };

  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memName.trim()) return;
    const parts = memName.trim().toLowerCase().split(/\s+/);
    const userName =
      parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1]}` : parts[0];
    onAddMember({
      name: memName.trim(),
      userName,
      role: memRole.trim() || 'Team Member',
      team: memTeam.trim() || 'Product Delivery',
      email: memEmail.trim() || `${userName}@company.example`,
    });
    setMemName('');
    setMemRole('');
    setMemEmail('');
    setMemberModalOpen(false);
  };

  const handleQuickAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjectId = activeProject?.id ?? projects[0]?.id ?? '';
    if (!quickTaskName.trim() || !targetProjectId) return;
    onCreateTask({
      projectId: targetProjectId,
      name: quickTaskName.trim(),
      status: config.taskStatuses[0] ?? 'Not Started',
      priority: quickPriority,
      assignedUserId: focusedMemberId ?? (quickAssigneeId || teamMembers[0]?.id || ''),
      startDate: TODAY_ISO,
      dueDate: quickDueDate,
      estimatedHours: quickIsMilestone ? 2 : 4,
      loggedHours: 0,
      isBillable: true,
      hourlyRate: config.defaultHourlyRate ?? 150,
      isMilestone: quickIsMilestone,
      description: '',
    });
    setQuickTaskName('');
    setQuickIsMilestone(false);
  };

  const activeStats = activeProject
    ? projectStats.get(activeProject.id) ?? {
        total: 0,
        completed: 0,
        overdue: 0,
        hours: 0,
        loggedHours: 0,
        billableAmount: 0,
        milestonesTotal: 0,
        milestonesDone: 0,
        progress: 0,
      }
    : {
        total: 0,
        completed: 0,
        overdue: 0,
        hours: 0,
        loggedHours: 0,
        billableAmount: 0,
        milestonesTotal: 0,
        milestonesDone: 0,
        progress: 0,
      };

  const activeLead = activeProject ? memberMap.get(activeProject.assignedUserId) : undefined;
  const focusedMember = focusedMemberId ? memberMap.get(focusedMemberId) : undefined;

  const activeCollaborators = useMemo(() => {
    if (!activeProject) return [];
    const ids = new Set<string>(activeProject.collaboratorIds ?? []);
    if (activeProject.assignedUserId) ids.add(activeProject.assignedUserId);
    return Array.from(ids)
      .map((id) => memberMap.get(id))
      .filter((m): m is TeamMember => Boolean(m));
  }, [activeProject, memberMap]);

  const nonCollaborators = useMemo(() => {
    if (!activeProject) return [];
    const activeIds = new Set(activeCollaborators.map((m) => m.id));
    return teamMembers.filter((m) => !activeIds.has(m.id));
  }, [activeProject, activeCollaborators, teamMembers]);

  const activeProjectDocs = useMemo(
    () => (activeProject ? docs.filter((d) => d.projectId === activeProject.id) : []),
    [activeProject, docs]
  );

  const activeProjectStream = useMemo(
    () => (activeProject ? streamEntries.filter((s) => s.projectId === activeProject.id) : []),
    [activeProject, streamEntries]
  );

  const activeProjectAllTasks = useMemo(
    () => (activeProject ? tasks.filter((t) => t.projectId === activeProject.id) : []),
    [activeProject, tasks]
  );

  const modalProjectDocs = useMemo(
    () => (tskProjectId ? docs.filter((d) => d.projectId === tskProjectId) : []),
    [tskProjectId, docs]
  );

  const modalProjectStream = useMemo(
    () => (tskProjectId ? streamEntries.filter((s) => s.projectId === tskProjectId) : []),
    [tskProjectId, streamEntries]
  );

  const taskMap = useMemo(() => {
    const map = new Map<string, ProjectTask>();
    tasks.forEach((t) => map.set(t.id, t));
    return map;
  }, [tasks]);

  const handleProjectStreamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !streamMessage.trim()) return;
    onAddStreamPost(
      activeProject.id,
      streamAuthorId || teamMembers[0]?.id || '',
      streamMessage.trim(),
      streamRelatedTaskId || undefined
    );
    setStreamMessage('');
    setStreamRelatedTaskId('');
  };

  const handleProjectDocSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !docName.trim()) return;
    onAddDoc({
      projectId: activeProject.id,
      name: docName.trim(),
      folder: docFolder,
      fileName: docFileName.trim() || `${docName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`,
      fileType: docFileType.trim() || 'Document',
      uploadedById: docUploaderId || teamMembers[0]?.id || '',
      notes: docNotes.trim(),
    });
    setDocName('');
    setDocFileName('');
    setDocNotes('');
  };

  const handleDocFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocFileName(file.name);
    if (!docName.trim()) {
      setDocName(file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '));
    }
    const kb = Math.max(1, Math.round(file.size / 1024));
    const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
    setDocFileType(kb >= 1024 ? `${ext} · ${(kb / 1024).toFixed(1)} MB` : `${ext} · ${kb} KB`);
  };

  const formatTimestamp = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)] gap-6 items-start">
      {/* Left Sidebar: Projects & Team Members */}
      <aside className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {/* Projects Section */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-xs font-semibold text-slate-500 tracking-wide truncate">
              {config.projectLabelPlural}
            </h2>
            <div className="flex items-center gap-2 shrink-0">
              {onApplyTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    setTemplateProjectName('');
                    setTemplateModalOpen(true);
                  }}
                  title="Launch project from template"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Template
                </button>
              )}
              <button
                type="button"
                onClick={() => openNewProjectModal()}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>
          </div>

          {projects.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No projects yet. Create one to start adding tasks.
            </p>
          ) : (
            <ul className="space-y-1">
              {projects.map((prj) => {
                const stats = projectStats.get(prj.id) ?? { total: 0, completed: 0, progress: 0 };
                const isSelected = !focusedMemberId && activeProject?.id === prj.id;
                return (
                  <li key={prj.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedMemberId(null);
                        setConfirmDeleteProjectId(null);
                        setSelectedProjectId(prj.id);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-md transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                        isSelected
                          ? 'bg-blue-50 text-blue-900 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-start gap-2 min-w-0">
                        <FolderOpen
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            isSelected ? 'text-blue-600' : 'text-slate-400'
                          }`}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm">{prj.name}</span>
                          {config.enableParentLink !== false && prj.parentType && prj.parentName && (
                            <span className="block truncate text-[11px] font-normal text-slate-500">
                              {prj.parentType} · {prj.parentName}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0 mt-0.5">
                        {stats.completed}/{stats.total}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Team Members Section */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-slate-500 tracking-wide">
              Team Members
            </h2>
            <button
              type="button"
              onClick={() => setMemberModalOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Member
            </button>
          </div>

          <ul className="space-y-1">
            {teamMembers.map((member) => {
              const openCount = memberOpenCounts.get(member.id) ?? 0;
              const isSelected = focusedMemberId === member.id;
              return (
                <li key={member.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setFocusedMemberId((prev) => (prev === member.id ? null : member.id))
                    }
                    className={`w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-blue-50 text-blue-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={member.name} src={member.avatarUrl} size="sm" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">
                          {member.name}
                        </span>
                        <span className="block text-xs text-slate-500 truncate">
                          {member.role}
                        </span>
                      </span>
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">
                      {openCount} open
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="bg-white border border-slate-200 rounded-lg min-w-0">
        {focusedMember ? (
          /* Member Workload View across all projects */
          <div className="p-6 border-b border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={focusedMember.name} src={focusedMember.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                    <button
                      type="button"
                      onClick={() => setFocusedMemberId(null)}
                      className="hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer"
                    >
                      {config.projectLabelPlural}
                    </button>
                    <span aria-hidden="true">/</span>
                    <span>Assigned Tasks</span>
                  </div>
                  <h1 className="text-xl font-semibold text-slate-900 truncate">
                    {focusedMember.name}
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {focusedMember.role}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {focusedMember.team}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="tabular-nums">{scopedTasks.length} tasks shown</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setFocusedMemberId(null)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Back to Project
                </button>
                <button
                  type="button"
                  onClick={() => openNewTaskModal()}
                  disabled={projects.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Assign Task
                </button>
              </div>
            </div>
          </div>
        ) : activeProject ? (
          /* Selected Project Header */
          <div className="p-6 border-b border-slate-200">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 max-w-3xl">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                  <span>{config.projectLabelPlural}</span>
                  <span aria-hidden="true">/</span>
                  <span className="text-slate-700 font-medium truncate">{activeProject.name}</span>
                </div>
                <h1 className="text-2xl font-semibold text-slate-900 tracking-tight text-balance">
                  {activeProject.name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-2">
                  <span className={getStatusTextClass(activeProject.status, 'Completed')}>
                    {activeProject.status}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={getPriorityTextClass(activeProject.priority)}>
                    {activeProject.priority} Priority
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Lead: <strong className="font-medium text-slate-700">{activeLead?.name ?? 'Unassigned'}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Timeline: {activeProject.startDate || '—'} to {activeProject.targetEndDate || '—'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Launch: <strong className="font-medium text-slate-700">{activeProject.launchDate || '—'}</strong>
                  </span>
                  {config.enableParentLink !== false && (
                    <>
                      <span aria-hidden="true">·</span>
                      {activeProject.parentType && activeProject.parentName ? (
                        <button
                          type="button"
                          onClick={() => {
                            const matched =
                              crmRecords.find((r) => r.id === activeProject.parentId) ?? {
                                id: activeProject.parentId || 'custom',
                                entityType: activeProject.parentType!,
                                name: activeProject.parentName!,
                                subtitle: 'Linked EspoCRM Record',
                              };
                            setCrmPreviewRecord(matched);
                          }}
                          className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800 hover:underline font-medium cursor-pointer"
                          title="Inspect related CRM record and linked projects"
                        >
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span>
                            {activeProject.parentType}: {activeProject.parentName}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEditProjectModal(activeProject)}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span>Link Account / Lead</span>
                        </button>
                      )}
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-slate-700 font-medium">
                    {activeStats.completed} of {activeStats.total} tasks completed ({activeStats.progress}%)
                  </span>
                </div>
                {activeProject.description && (
                  <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                    {activeProject.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditProjectModal(activeProject)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                {confirmDeleteProjectId === activeProject.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteProject(activeProject.id);
                        const next = projects.find((p) => p.id !== activeProject.id);
                        setSelectedProjectId(next?.id ?? '');
                        setConfirmDeleteProjectId(null);
                      }}
                      className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProjectId(null)}
                      className="px-2.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteProjectId(activeProject.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-slate-200 rounded-md hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBulkText('');
                    setBulkAssigneeId(activeProject.assignedUserId || teamMembers[0]?.id || '');
                    setBulkDefaultDueDate(WEEK_AHEAD_ISO);
                    setBulkModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Bulk Add
                </button>
                <button
                  type="button"
                  onClick={() => openNewTaskModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create {config.taskLabelSingular}
                </button>
              </div>
            </div>

            {/* Collaborators Strip (auto-synced from Project Lead + Task Assignees) */}
            <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <span className="text-xs font-medium text-slate-600 tabular-nums shrink-0">
                  Collaborators ({activeCollaborators.length})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {activeCollaborators.map((member) => {
                    const isLead = activeProject.assignedUserId === member.id;
                    return (
                      <div
                        key={member.id}
                        className="inline-flex items-center gap-1.5 pr-2 py-0.5 text-xs text-slate-700"
                      >
                        <Avatar name={member.name} src={member.avatarUrl} size="sm" />
                        <span className="font-medium">{member.name}</span>
                        {isLead ? (
                          <span className="text-[11px] text-slate-400">(Lead)</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleCollaborator(activeProject.id, member.id)}
                            title={`Remove ${member.name} from Collaborators`}
                            aria-label={`Remove ${member.name} from Collaborators`}
                            className="text-slate-300 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {nonCollaborators.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) {
                        onToggleCollaborator(activeProject.id, e.target.value);
                      }
                    }}
                    aria-label="Add collaborator to project"
                    className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 hover:border-slate-300 focus:outline-none cursor-pointer"
                  >
                    <option value="">+ Add Collaborator</option>
                    {nonCollaborators.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Summary Strip & Progress Bar */}
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-4">
              <div>
                <span className="block text-xs text-slate-500">Total Tasks</span>
                <span className="text-lg font-semibold text-slate-900 tabular-nums">
                  {activeStats.total}
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">Completed</span>
                <span className="text-lg font-semibold text-emerald-700 tabular-nums">
                  {activeStats.completed} ({activeStats.progress}%)
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">Milestones</span>
                <span className="text-lg font-semibold text-amber-700 tabular-nums inline-flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5" />
                  {activeStats.milestonesDone}/{activeStats.milestonesTotal}
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">Hours Logged</span>
                <span className="text-lg font-semibold text-slate-900 tabular-nums">
                  {activeStats.loggedHours}h{' '}
                  <span className="text-xs font-normal text-slate-500">/ {activeStats.hours}h est</span>
                </span>
              </div>
              <div>
                <span className="block text-xs text-slate-500">Billable Value</span>
                <span className="text-lg font-semibold text-slate-900 tabular-nums">
                  ${activeStats.billableAmount.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="mt-4">
              <div className="w-full h-2 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${activeStats.progress}%` }}
                />
              </div>
            </div>

            {/* Project Section Tabs: Tasks | Project Stream | Project Docs */}
            <div className="mt-5 -mb-6 flex items-center gap-6 border-t border-slate-100">
              {(
                [
                  { id: 'tasks', label: `${config.taskLabelPlural} (${activeStats.total})` },
                  { id: 'stream', label: `Project Stream (${activeProjectStream.length})` },
                  { id: 'docs', label: `Project Docs (${activeProjectDocs.length})` },
                ] as { id: ProjectSectionTab; label: string }[]
              ).map((tab) => {
                const isActive = projectTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProjectTab(tab.id)}
                    className={`py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                      isActive
                        ? 'border-blue-600 text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* Empty State when no projects exist */
          <div className="p-12 text-center">
            <FolderOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-slate-900">No projects created yet</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Create your first project or launch from a structured delivery template with pre-built milestones.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {onApplyTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    setTemplateProjectName('');
                    setTemplateModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Launch from Template
                </button>
              )}
              <button
                type="button"
                onClick={() => openNewProjectModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First {config.projectLabelSingular}
              </button>
            </div>
          </div>
        )}

        {/* Project Stream Section (when Stream tab active on a Project) */}
        {!focusedMember && activeProject && projectTab === 'stream' && (
          <div className="p-6 space-y-6">
            <form
              onSubmit={handleProjectStreamSubmit}
              className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                  Post to {activeProject.name} Stream
                </span>
                <span className="text-[11px] text-slate-500">
                  Visible on this {config.projectLabelSingular} and inside every linked {config.taskLabelSingular}
                </span>
              </div>
              <textarea
                rows={2}
                value={streamMessage}
                onChange={(e) => setStreamMessage(e.target.value)}
                placeholder="Share an update, decision, or blocker with all project collaborators..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={streamAuthorId}
                    onChange={(e) => setStreamAuthorId(e.target.value)}
                    aria-label="Post author"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
                  >
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        As {m.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={streamRelatedTaskId}
                    onChange={(e) => setStreamRelatedTaskId(e.target.value)}
                    aria-label="Reference a task"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 max-w-[260px]"
                  >
                    <option value="">Reference task (optional)</option>
                    {activeProjectAllTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={!streamMessage.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Post Update
                </button>
              </div>
            </form>

            {activeProjectStream.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">
                No stream posts yet. Updates posted here also appear inside all {config.taskLabelPlural}.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                {activeProjectStream.map((entry) => {
                  const author = memberMap.get(entry.authorId);
                  const linkedTask = entry.relatedTaskId ? taskMap.get(entry.relatedTaskId) : undefined;
                  return (
                    <li key={entry.id} className="p-4 flex items-start gap-3">
                      <Avatar
                        name={author?.name ?? 'System'}
                        src={author?.avatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            {author?.name ?? 'Workflow Automation'}
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {formatTimestamp(entry.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                          {entry.message}
                        </p>
                        {linkedTask && (
                          <button
                            type="button"
                            onClick={() => openEditTaskModal(linkedTask, 'details')}
                            className="mt-1.5 text-xs text-blue-600 hover:underline cursor-pointer"
                          >
                            Open task: {linkedTask.name}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Project Docs Section (when Docs tab active on a Project) */}
        {!focusedMember && activeProject && projectTab === 'docs' && (
          <div className="p-6 space-y-6">
            <form
              onSubmit={handleProjectDocSubmit}
              className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                  Attach Document to {activeProject.name}
                </span>
                <label className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer">
                  Choose local file
                  <input
                    type="file"
                    onChange={handleDocFileSelect}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  placeholder="Document title (e.g., API Architecture Spec)"
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <input
                  type="text"
                  value={docFileName}
                  onChange={(e) => setDocFileName(e.target.value)}
                  placeholder="Filename (e.g., api-spec-v2.pdf)"
                  className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={docFolder}
                    onChange={(e) => setDocFolder(e.target.value as ProjectDoc['folder'])}
                    aria-label="Document category"
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  >
                    <option value="Specification">Specification</option>
                    <option value="Design">Design</option>
                    <option value="Runbook">Runbook</option>
                    <option value="Contract">Contract</option>
                    <option value="Other">Other</option>
                  </select>
                  <select
                    value={docUploaderId}
                    onChange={(e) => setDocUploaderId(e.target.value)}
                    aria-label="Uploaded by"
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  >
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  placeholder="Short summary for collaborators and task assignees..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <button
                  type="submit"
                  disabled={!docName.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Attach Document
                </button>
              </div>
            </form>

            {activeProjectDocs.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">
                No documents attached yet. Project Documents are immediately accessible from every {config.taskLabelSingular}.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Document</th>
                      <th className="py-2.5 px-4">Folder</th>
                      <th className="py-2.5 px-4">Uploaded By</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {activeProjectDocs.map((doc) => {
                      const uploader = memberMap.get(doc.uploadedById);
                      return (
                        <tr key={doc.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="flex items-start gap-2.5">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-semibold text-slate-900">{doc.name}</p>
                                <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                                  {doc.fileName} · {doc.fileType}
                                </p>
                                {doc.notes && (
                                  <p className="text-slate-600 mt-1">{doc.notes}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{doc.folder}</td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                            {uploader?.name ?? 'Team Member'}
                          </td>
                          <td className="py-3 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                            {doc.uploadedAt}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onDeleteDoc(doc.id)}
                              aria-label={`Remove ${doc.name}`}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tasks Sub-Panel inside the Project (or Member View) */}
        {(focusedMember || (activeProject && projectTab === 'tasks')) && (
          <div>
            {/* Inline Quick-Add Task Bar */}
            {projects.length > 0 && (
              <form
                onSubmit={handleQuickAddTask}
                className="px-6 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={quickTaskName}
                  onChange={(e) => setQuickTaskName(e.target.value)}
                  placeholder={
                    focusedMember
                      ? `Assign task to ${focusedMember.name} in ${activeProject?.name ?? 'project'} (press Enter)...`
                      : `Add and assign task directly in ${activeProject?.name ?? 'project'} (press Enter)...`
                  }
                  aria-label="Quick add task name"
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {!focusedMember && (
                  <select
                    value={quickAssigneeId}
                    onChange={(e) => setQuickAssigneeId(e.target.value)}
                    aria-label="Quick add assignee"
                    className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:bg-white focus:outline-none cursor-pointer"
                  >
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={quickPriority}
                  onChange={(e) => setQuickPriority(e.target.value as PriorityLevel)}
                  aria-label="Quick add priority"
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:bg-white focus:outline-none cursor-pointer"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p} Priority
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={quickDueDate}
                  onChange={(e) => setQuickDueDate(e.target.value)}
                  aria-label="Quick add due date"
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 tabular-nums focus:bg-white focus:outline-none"
                />
                {config.enableMilestones !== false && (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={quickIsMilestone}
                      onChange={(e) => setQuickIsMilestone(e.target.checked)}
                      className="rounded border-slate-300 text-amber-600"
                    />
                    <Flag className="w-3 h-3 text-amber-600" />
                    Milestone
                  </label>
                )}
                <button
                  type="submit"
                  disabled={!quickTaskName.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create {config.taskLabelSingular}
                </button>
              </form>
            )}

            {/* Toolbar */}
            <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Segmented View Switcher */}
                <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'cards'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('calendar')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'calendar'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    Calendar
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('kanban')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'kanban'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Columns3 className="w-3.5 h-3.5" />
                    Kanban
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('timeline')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'timeline'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CalendarRange className="w-3.5 h-3.5" />
                    Timeline
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('member')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'member'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    By Member
                  </button>
                </div>

                {/* Quick Preset Filter Tabs */}
                <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'open', label: 'Open' },
                      { id: 'dueSoon', label: 'Due 7d' },
                      { id: 'completed', label: 'Completed' },
                      { id: 'overdue', label: 'Overdue' },
                    ] as { id: QuickPreset; label: string }[]
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setQuickPreset(preset.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        quickPreset === preset.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search & Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks..."
                    aria-label="Search tasks"
                    className="pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 w-44"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  <option value="all">All Statuses</option>
                  {config.taskStatuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                {!focusedMember && (
                  <select
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                    aria-label="Filter by team member"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="all">All Team Members</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Tasks Content */}
            {scopedTasks.length === 0 && viewMode !== 'kanban' && viewMode !== 'calendar' ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-slate-800">
                  No tasks match this view
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Add a task inside this project and assign it to a team member.
                </p>
                <button
                  type="button"
                  onClick={() => openNewTaskModal()}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Task
                </button>
              </div>
            ) : viewMode === 'list' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/40">
                      <th className="py-2.5 pl-6 pr-3">
                        <button
                          type="button"
                          onClick={() => handleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Task
                          {sortField === 'name' ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3" />
                            ) : (
                              <ArrowDown className="w-3 h-3" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      {focusedMember && <th className="py-2.5 px-3">Project</th>}
                      <th className="py-2.5 px-3">Assigned Member</th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleSort('status')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Status
                          {sortField === 'status' ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3" />
                            ) : (
                              <ArrowDown className="w-3 h-3" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleSort('priority')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Priority
                          {sortField === 'priority' ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3" />
                            ) : (
                              <ArrowDown className="w-3 h-3" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => handleSort('dueDate')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Due Date
                          {sortField === 'dueDate' ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3" />
                            ) : (
                              <ArrowDown className="w-3 h-3" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleSort('estimatedHours')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          Time (Logged / Est)
                          {sortField === 'estimatedHours' ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3" />
                            ) : (
                              <ArrowDown className="w-3 h-3" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-2.5 pl-3 pr-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {scopedTasks.map((task) => {
                      const assignee = memberMap.get(task.assignedUserId);
                      const parentProject = projectMap.get(task.projectId);
                      const isDone = task.status === config.completedStatus;
                      const overdue = isTaskOverdue(task);
                      const logged = task.loggedHours ?? 0;
                      const rate = task.hourlyRate ?? config.defaultHourlyRate ?? 150;
                      return (
                        <tr
                          key={task.id}
                          className="hover:bg-slate-50/80 transition-colors group"
                        >
                          <td className="py-2.5 pl-6 pr-3 min-w-[260px]">
                            <div className="flex items-start gap-2.5">
                              <button
                                type="button"
                                onClick={() => toggleTaskComplete(task)}
                                aria-label={
                                  isDone
                                    ? `Mark ${task.name} incomplete`
                                    : `Mark ${task.name} completed`
                                }
                                className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                  isDone
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 bg-white hover:border-blue-500'
                                }`}
                              >
                                {isDone && <Check className="w-3 h-3" />}
                              </button>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {task.isMilestone && (
                                    <span
                                      title="Project Milestone"
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold"
                                    >
                                      <Flag className="w-2.5 h-2.5" />
                                      Milestone
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskModal(task)}
                                    className={`text-left font-medium transition-colors cursor-pointer ${
                                      isDone
                                        ? 'line-through text-slate-400 hover:text-slate-600'
                                        : 'text-slate-900 hover:text-blue-600'
                                    }`}
                                  >
                                    {task.name}
                                  </button>
                                </div>
                                {task.description && (
                                  <p className="text-xs text-slate-500 truncate max-w-md mt-0.5">
                                    {task.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>

                          {focusedMember && (
                            <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setFocusedMemberId(null);
                                  setSelectedProjectId(task.projectId);
                                }}
                                className="hover:text-blue-600 hover:underline cursor-pointer"
                              >
                                {parentProject?.name ?? 'Unknown Project'}
                              </button>
                            </td>
                          )}

                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <Avatar
                                name={assignee?.name ?? 'Unassigned'}
                                src={assignee?.avatarUrl}
                                size="sm"
                              />
                              <select
                                value={task.assignedUserId}
                                onChange={(e) =>
                                  onUpdateTask(task.id, { assignedUserId: e.target.value })
                                }
                                aria-label={`Reassign ${task.name}`}
                                className="text-xs font-medium text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 focus:outline-none cursor-pointer"
                              >
                                {teamMembers.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <select
                              value={task.status}
                              onChange={(e) =>
                                onUpdateTask(task.id, { status: e.target.value })
                              }
                              aria-label={`Change status for ${task.name}`}
                              className={`text-xs bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 focus:outline-none cursor-pointer ${getStatusTextClass(
                                task.status,
                                config.completedStatus
                              )}`}
                            >
                              {config.taskStatuses.map((s) => (
                                <option key={s} value={s} className="text-slate-800">
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap text-xs">
                            <span className={getPriorityTextClass(task.priority)}>
                              {task.priority}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap text-xs tabular-nums">
                            <span className={overdue ? 'text-rose-600 font-medium' : 'text-slate-600'}>
                              {task.dueDate || '—'}
                            </span>
                            {overdue && (
                              <span className="ml-1.5 text-[11px] text-rose-600 font-medium">
                                Overdue
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap text-xs text-slate-600 text-right tabular-nums">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span>
                                <strong className="font-medium text-slate-800">{logged}h</strong> / {task.estimatedHours}h
                              </span>
                              {task.isBillable !== false && config.enableTimeTracking !== false && (
                                <span
                                  title={`Billable at $${rate}/hr`}
                                  className="inline-flex items-center text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1"
                                >
                                  <DollarSign className="w-2.5 h-2.5" />
                                </span>
                              )}
                              {config.enableTimeTracking !== false && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateTask(task.id, {
                                      loggedHours: Math.round((logged + 0.5) * 10) / 10,
                                    })
                                  }
                                  title="Quick log +0.5h"
                                  className="px-1.5 py-0.5 text-[10px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                                >
                                  +0.5h
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 pl-3 pr-6 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditTaskModal(task)}
                                aria-label={`Edit ${task.name}`}
                                className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTask(task.id)}
                                aria-label={`Delete ${task.name}`}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : viewMode === 'kanban' ? (
              <div className="p-6 overflow-x-auto">
                <div className="flex gap-4 min-w-[720px] items-stretch">
                  {config.taskStatuses.map((statusCol) => {
                    const colTasks = scopedTasks.filter((t) => t.status === statusCol);
                    const isDropActive = dragOverCol === statusCol;
                    return (
                      <div
                        key={statusCol}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverCol !== statusCol) setDragOverCol(statusCol);
                        }}
                        onDragLeave={(e) => {
                          if (
                            !e.currentTarget.contains(e.relatedTarget as Node) &&
                            dragOverCol === statusCol
                          ) {
                            setDragOverCol(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;
                          if (taskId) {
                            onUpdateTask(taskId, { status: statusCol });
                          }
                          setDraggedTaskId(null);
                          setDragOverCol(null);
                        }}
                        className={`flex-1 min-w-[210px] border rounded-md flex flex-col min-h-[280px] transition-colors ${
                          isDropActive
                            ? 'bg-blue-50/60 border-blue-400 ring-2 ring-blue-500/20'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold truncate ${getStatusTextClass(
                              statusCol,
                              config.completedStatus
                            )}`}
                          >
                            {statusCol}
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {colTasks.length}
                          </span>
                        </div>

                        <div className="p-2.5 space-y-2.5 flex-1">
                          {colTasks.map((task) => {
                            const assignee = memberMap.get(task.assignedUserId);
                            const isDone = task.status === config.completedStatus;
                            const overdue = isTaskOverdue(task);
                            return (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => {
                                  const target = e.target as HTMLElement | null;
                                  if (target && target.closest('select, button, input, textarea, a')) {
                                    e.preventDefault();
                                    return;
                                  }
                                  setDraggedTaskId(task.id);
                                  e.dataTransfer.setData('text/plain', task.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDraggedTaskId(null);
                                  setDragOverCol(null);
                                }}
                                className={`bg-white border border-slate-200 rounded p-3 space-y-2 cursor-grab active:cursor-grabbing transition-opacity ${
                                  draggedTaskId === task.id ? 'opacity-50' : 'opacity-100'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskModal(task)}
                                    className={`text-left text-xs font-semibold leading-snug block flex-1 cursor-pointer ${
                                      isDone
                                        ? 'line-through text-slate-400 hover:text-slate-600'
                                        : 'text-slate-900 hover:text-blue-600'
                                    }`}
                                  >
                                    {task.name}
                                  </button>
                                  <GripVertical className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5" />
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                  {task.isMilestone && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold">
                                      <Flag className="w-2.5 h-2.5" />
                                      Milestone
                                    </span>
                                  )}
                                  <span className={getPriorityTextClass(task.priority)}>
                                    {task.priority}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`tabular-nums ${
                                      overdue ? 'text-rose-600 font-medium' : ''
                                    }`}
                                  >
                                    {task.dueDate || 'No date'}
                                    {overdue ? ' (Overdue)' : ''}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {task.loggedHours ?? 0}/{task.estimatedHours}h
                                  </span>
                                </div>

                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <Avatar
                                      name={assignee?.name ?? 'Unassigned'}
                                      src={assignee?.avatarUrl}
                                      size="sm"
                                    />
                                    <select
                                      value={task.assignedUserId}
                                      onMouseDown={(e) => e.stopPropagation()}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        onUpdateTask(task.id, { assignedUserId: e.target.value })
                                      }
                                      aria-label={`Assign ${task.name} to team member`}
                                      className="text-[11px] font-medium text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1 py-0.5 truncate max-w-[115px] focus:outline-none cursor-pointer"
                                    >
                                      {!memberMap.has(task.assignedUserId) && (
                                        <option value={task.assignedUserId || ''}>Unassigned</option>
                                      )}
                                      {teamMembers.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <select
                                    value={task.status}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onChange={(e) =>
                                      onUpdateTask(task.id, { status: e.target.value })
                                    }
                                    aria-label={`Move ${task.name} to status`}
                                    className="text-[11px] text-slate-600 border border-slate-200 rounded px-1 py-0.5 bg-white cursor-pointer"
                                  >
                                    {config.taskStatuses.map((s) => (
                                      <option key={s} value={s}>
                                        {s}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => openNewTaskModal(statusCol)}
                          className="m-2 mt-0 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-200/50 rounded flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Task
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : viewMode === 'cards' ? (
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {scopedTasks.map((task) => {
                    const assignee = memberMap.get(task.assignedUserId);
                    const done = task.status === config.completedStatus;
                    const overdue = isTaskOverdue(task);
                    const prj = focusedMember ? projectMap.get(task.projectId) : undefined;
                    return (
                      <div
                        key={task.id}
                        className={`group rounded-lg border bg-white p-4 transition-colors flex flex-col justify-between gap-3 hover:border-blue-300 ${
                          overdue ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleTaskComplete(task)}
                              title={done ? 'Mark incomplete' : 'Mark complete'}
                              aria-label={done ? `Mark ${task.name} incomplete` : `Mark ${task.name} complete`}
                              className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                done
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 hover:border-blue-500 text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditTaskModal(task)}
                              className={`flex-1 text-left text-sm font-medium leading-snug hover:text-blue-700 cursor-pointer ${
                                done ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {task.isMilestone && (
                                <Flag className="w-3.5 h-3.5 inline-block mr-1.5 -mt-0.5 text-amber-600" />
                              )}
                              {task.name}
                            </button>
                          </div>

                          {prj && (
                            <p className="text-[11px] text-slate-500 truncate pl-6">
                              {prj.name}
                            </p>
                          )}

                          {task.description && (
                            <p className="text-xs text-slate-500 line-clamp-2 pl-6">
                              {task.description}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-100 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <select
                              value={task.status}
                              onChange={(e) => onUpdateTask(task.id, { status: e.target.value })}
                              aria-label={`Change status for ${task.name}`}
                              className={`text-[11px] bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:outline-none focus:border-blue-500 cursor-pointer ${getStatusTextClass(
                                task.status,
                                config.completedStatus
                              )}`}
                            >
                              {config.taskStatuses.map((s) => (
                                <option key={s} value={s} className="text-slate-900 font-normal">
                                  {s}
                                </option>
                              ))}
                            </select>
                            <span className={`text-[11px] ${getPriorityTextClass(task.priority)}`}>
                              {task.priority}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {assignee ? (
                                <>
                                  <Avatar name={assignee.name} src={assignee.avatarUrl} size="sm" />
                                  <span className="truncate text-slate-700">{assignee.name}</span>
                                </>
                              ) : (
                                <span className="text-slate-400">Unassigned</span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-2 shrink-0 tabular-nums text-[11px]">
                              {config.enableTimeTracking !== false && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateTask(task.id, {
                                      loggedHours: Math.round(((task.loggedHours ?? 0) + 1) * 10) / 10,
                                    })
                                  }
                                  title="Log +1 hour"
                                  className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 transition-colors cursor-pointer"
                                >
                                  +1h
                                </button>
                              )}
                              {task.estimatedHours > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-slate-500">
                                  <Clock className="w-3 h-3" />
                                  {task.estimatedHours}h
                                </span>
                              )}
                              <span
                                className={
                                  overdue ? 'text-rose-700 font-semibold' : 'text-slate-600'
                                }
                              >
                                {task.dueDate || 'No date'}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : viewMode === 'calendar' ? (
              (() => {
                const { year, month } = calendarCursor;
                const firstDay = new Date(Date.UTC(year, month, 1));
                const startWeekday = firstDay.getUTCDay();
                const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
                const monthLabel = firstDay.toLocaleDateString(undefined, {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                });
                const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

                const tasksByDay = new Map<string, ProjectTask[]>();
                const unscheduled: ProjectTask[] = [];
                for (const t of scopedTasks) {
                  if (!t.dueDate || !/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) {
                    unscheduled.push(t);
                    continue;
                  }
                  const key = t.dueDate.slice(0, 10);
                  const arr = tasksByDay.get(key) ?? [];
                  arr.push(t);
                  tasksByDay.set(key, arr);
                }

                const monthTaskCount = scopedTasks.filter(
                  (t) => t.dueDate && t.dueDate.startsWith(monthPrefix)
                ).length;

                const nearestDated = scopedTasks
                  .filter((t) => Boolean(t.dueDate && /^\d{4}-\d{2}-\d{2}/.test(t.dueDate)))
                  .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))[0];

                const cells: Array<{ iso: string; day: number } | null> = [];
                for (let i = 0; i < startWeekday; i++) cells.push(null);
                for (let d = 1; d <= daysInMonth; d++) {
                  const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
                  cells.push({ iso, day: d });
                }
                while (cells.length % 7 !== 0) cells.push(null);

                const goMonth = (delta: number) => {
                  const next = new Date(Date.UTC(year, month + delta, 1));
                  setCalendarCursor({ year: next.getUTCFullYear(), month: next.getUTCMonth() });
                };

                const goToday = () => {
                  const [y, m] = TODAY_ISO.split('-').map((n) => Number.parseInt(n, 10));
                  setCalendarCursor({ year: y, month: m - 1 });
                };

                return (
                  <div className="p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <h3 className="text-sm font-semibold text-slate-900">{monthLabel}</h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {monthTaskCount} {monthTaskCount === 1 ? 'task' : 'tasks'} due
                        </span>
                        {monthTaskCount === 0 && nearestDated?.dueDate && (
                          <button
                            type="button"
                            onClick={() => {
                              const [y, m] = nearestDated.dueDate
                                .slice(0, 7)
                                .split('-')
                                .map((n) => Number.parseInt(n, 10));
                              if (y && m) setCalendarCursor({ year: y, month: m - 1 });
                            }}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                          >
                            Jump to {nearestDated.dueDate.slice(0, 7)}
                          </button>
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => goMonth(-1)}
                          aria-label="Previous month"
                          className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={goToday}
                          className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => goMonth(1)}
                          aria-label="Next month"
                          className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                          <div key={d} className="px-2.5 py-2 border-r last:border-r-0 border-slate-200">
                            {d}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7">
                        {cells.map((cell, idx) => {
                          if (!cell) {
                            return (
                              <div
                                key={`empty-${idx}`}
                                className="min-h-[104px] bg-slate-50/50 border-b border-r border-slate-100"
                              />
                            );
                          }
                          const isToday = cell.iso === TODAY_ISO;
                          const dayTasks = tasksByDay.get(cell.iso) ?? [];
                          return (
                            <div
                              key={cell.iso}
                              className={`group min-h-[104px] p-1.5 border-b border-r border-slate-100 flex flex-col gap-1 min-w-0 ${
                                isToday ? 'bg-blue-50/30' : 'bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`inline-flex items-center justify-center w-6 h-6 text-[11px] font-medium rounded-full tabular-nums ${
                                    isToday
                                      ? 'bg-blue-600 text-white'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {cell.day}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openNewTaskModal(undefined, cell.iso)}
                                  title={`Add task due ${cell.iso}`}
                                  aria-label={`Add task due ${cell.iso}`}
                                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-opacity cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="space-y-1">
                                {dayTasks.map((t) => {
                                  const done = t.status === config.completedStatus;
                                  const overdue = isTaskOverdue(t);
                                  const tone = done
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 line-through opacity-80'
                                    : overdue
                                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                                    : t.isMilestone
                                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                                    : 'bg-blue-50 border-blue-200 text-blue-900';
                                  return (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onClick={() => openEditTaskModal(t)}
                                      title={`${t.name} · ${t.status}`}
                                      className={`w-full text-left px-1.5 py-1 rounded border text-[11px] leading-tight truncate hover:brightness-95 transition cursor-pointer ${tone}`}
                                    >
                                      {t.isMilestone && (
                                        <Flag className="w-2.5 h-2.5 inline-block mr-1 -mt-0.5" />
                                      )}
                                      {t.name}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {unscheduled.length > 0 && (
                      <div className="pt-2">
                        <p className="text-[11px] font-semibold text-slate-500 mb-2">
                          Unscheduled ({unscheduled.length})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {unscheduled.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => openEditTaskModal(t)}
                              className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/40 cursor-pointer"
                            >
                              {t.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : viewMode === 'timeline' ? (
              (() => {
                const DAY_MS = 86400000;
                const parseDay = (iso?: string): number | null => {
                  if (!iso) return null;
                  const t = Date.parse(`${iso}T00:00:00Z`);
                  return Number.isNaN(t) ? null : t;
                };
                const formatShort = (ms: number) =>
                  new Date(ms).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'UTC',
                  });

                const ranges = scopedTasks.map((t) => {
                  const endMs = parseDay(t.dueDate) ?? parseDay(activeProject?.targetEndDate) ?? Date.parse(`${TODAY_ISO}T00:00:00Z`) + 5 * DAY_MS;
                  const startMs = parseDay(t.startDate) ?? Math.min(endMs - 4 * DAY_MS, parseDay(activeProject?.startDate) ?? endMs - 4 * DAY_MS);
                  return {
                    task: t,
                    startMs: Math.min(startMs, endMs),
                    endMs: Math.max(startMs + DAY_MS, endMs),
                  };
                });

                const allPoints: number[] = [];
                if (activeProject?.startDate) {
                  const pStart = parseDay(activeProject.startDate);
                  if (pStart !== null) allPoints.push(pStart);
                }
                if (activeProject?.targetEndDate) {
                  const pEnd = parseDay(activeProject.targetEndDate);
                  if (pEnd !== null) allPoints.push(pEnd);
                }
                if (activeProject?.launchDate) {
                  const pLaunch = parseDay(activeProject.launchDate);
                  if (pLaunch !== null) allPoints.push(pLaunch);
                }
                ranges.forEach((r) => {
                  allPoints.push(r.startMs, r.endMs);
                });

                const rawMin = allPoints.length > 0 ? Math.min(...allPoints) : Date.parse(`${TODAY_ISO}T00:00:00Z`);
                const rawMax = allPoints.length > 0 ? Math.max(...allPoints) : rawMin + 14 * DAY_MS;
                const minMs = rawMin - 2 * DAY_MS;
                const maxMs = Math.max(rawMax + 2 * DAY_MS, minMs + 14 * DAY_MS);
                const spanMs = maxMs - minMs;
                const pctOf = (ms: number) => Math.max(0, Math.min(100, ((ms - minMs) / spanMs) * 100));

                const tickCount = 6;
                const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
                  const ms = minMs + (spanMs * i) / tickCount;
                  return { ms, left: (i / tickCount) * 100, label: formatShort(ms) };
                });
                const todayMs = Date.parse(`${TODAY_ISO}T00:00:00Z`);
                const todayPct = todayMs >= minMs && todayMs <= maxMs ? pctOf(todayMs) : null;
                const launchMs = parseDay(activeProject?.launchDate);
                const launchPct = launchMs !== null && launchMs >= minMs && launchMs <= maxMs ? pctOf(launchMs) : null;

                return (
                  <div className="p-6 overflow-x-auto">
                    <div className="min-w-[760px] border border-slate-200 rounded-lg bg-white overflow-hidden">
                      {/* Timeline Header */}
                      <div className="flex border-b border-slate-200 bg-slate-50/80 text-[11px] font-medium text-slate-500">
                        <div className="w-64 shrink-0 px-4 py-2.5 border-r border-slate-200">
                          Deliverable / Assignee
                        </div>
                        <div className="flex-1 relative h-9">
                          {ticks.map((tk, idx) => (
                            <span
                              key={idx}
                              style={{ left: `${tk.left}%` }}
                              className={`absolute top-2.5 whitespace-nowrap tabular-nums ${
                                idx === ticks.length - 1
                                  ? '-translate-x-full pr-2'
                                  : idx === 0
                                  ? 'pl-2'
                                  : '-translate-x-1/2'
                              }`}
                            >
                              {tk.label}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Timeline Rows */}
                      <div className="divide-y divide-slate-100 relative">
                        {ranges.map(({ task, startMs, endMs }) => {
                          const assignee = memberMap.get(task.assignedUserId);
                          const isDone = task.status === config.completedStatus;
                          const overdue = isTaskOverdue(task);
                          const leftPct = pctOf(startMs);
                          const widthPct = Math.max(3, pctOf(endMs) - leftPct);
                          const barColor = isDone
                            ? 'bg-emerald-500 hover:bg-emerald-600'
                            : overdue
                            ? 'bg-rose-500 hover:bg-rose-600'
                            : task.status.toLowerCase().includes('progress')
                            ? 'bg-blue-600 hover:bg-blue-700'
                            : 'bg-slate-400 hover:bg-slate-500';

                          return (
                            <div key={task.id} className="flex items-center hover:bg-slate-50/60">
                              <div className="w-64 shrink-0 px-4 py-2.5 border-r border-slate-200 flex items-center justify-between gap-2 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openEditTaskModal(task)}
                                  className="text-left min-w-0 flex-1 cursor-pointer group"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    {task.isMilestone && (
                                      <Flag className="w-3 h-3 text-amber-600 shrink-0" />
                                    )}
                                    <span
                                      className={`block truncate text-xs font-medium group-hover:text-blue-600 ${
                                        isDone ? 'line-through text-slate-400' : 'text-slate-900'
                                      }`}
                                    >
                                      {task.name}
                                    </span>
                                  </span>
                                  <span className="block truncate text-[11px] text-slate-500 tabular-nums">
                                    {assignee?.name ?? 'Unassigned'} · {task.loggedHours ?? 0}/{task.estimatedHours}h
                                  </span>
                                </button>
                              </div>

                              <div className="flex-1 relative h-11 px-1">
                                {/* Grid background ticks */}
                                {ticks.slice(1, -1).map((tk, i) => (
                                  <div
                                    key={i}
                                    style={{ left: `${tk.left}%` }}
                                    className="absolute inset-y-0 border-l border-slate-100 pointer-events-none"
                                  />
                                ))}
                                {todayPct !== null && (
                                  <div
                                    style={{ left: `${todayPct}%` }}
                                    title="Today"
                                    className="absolute inset-y-0 border-l border-dashed border-blue-400/70 pointer-events-none"
                                  />
                                )}
                                {launchPct !== null && (
                                  <div
                                    style={{ left: `${launchPct}%` }}
                                    title={`Project Launch: ${activeProject?.launchDate}`}
                                    className="absolute inset-y-0 border-l border-dashed border-emerald-500/70 pointer-events-none"
                                  />
                                )}

                                {task.isMilestone ? (
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskModal(task)}
                                    style={{ left: `${pctOf(endMs)}%` }}
                                    title={`${task.name} (Milestone · ${task.dueDate})`}
                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex items-center gap-1.5 group cursor-pointer"
                                  >
                                    <span
                                      className={`w-3.5 h-3.5 rotate-45 border-2 border-white shadow-xs block ${
                                        isDone ? 'bg-emerald-500' : 'bg-amber-500'
                                      }`}
                                    />
                                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-50/90 border border-amber-200 px-1.5 py-0.5 rounded whitespace-nowrap">
                                      {formatShort(endMs)}
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskModal(task)}
                                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                    title={`${task.name} (${formatShort(startMs)} – ${formatShort(endMs)})`}
                                    className={`absolute top-1/2 -translate-y-1/2 h-6 rounded px-2 text-left text-[11px] font-medium text-white shadow-xs transition-colors flex items-center justify-between gap-1 overflow-hidden cursor-pointer ${barColor}`}
                                  >
                                    <span className="truncate">{task.name}</span>
                                    <span className="text-[10px] opacity-85 shrink-0 tabular-nums">
                                      {task.status === config.completedStatus ? 'Done' : `${task.estimatedHours}h`}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Timeline Legend */}
                      <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
                        <div className="flex flex-wrap items-center gap-4">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                            Completed
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                            In Progress
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />
                            Planned
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                            Overdue
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rotate-45 bg-amber-500 inline-block" />
                            Milestone
                          </span>
                        </div>
                        {activeProject?.launchDate && (
                          <span className="text-emerald-700 font-medium tabular-nums">
                            Launch Target: {activeProject.launchDate}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* By Member Workload Breakdown */
              <div className="divide-y divide-slate-200">
                {teamMembers.map((member) => {
                  const memberTasks = scopedTasks.filter((t) => t.assignedUserId === member.id);
                  if (memberTasks.length === 0 && focusedMemberId) return null;
                  const totalHours = memberTasks.reduce((sum, t) => sum + t.estimatedHours, 0);
                  const loggedHours = memberTasks.reduce((sum, t) => sum + (t.loggedHours ?? 0), 0);
                  const doneCount = memberTasks.filter(
                    (t) => t.status === config.completedStatus
                  ).length;

                  return (
                    <div key={member.id} className="p-6">
                      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={member.name} src={member.avatarUrl} size="md" />
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900">
                              {member.name}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {member.role}
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {doneCount}/{memberTasks.length} completed
                              </span>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="tabular-nums">{loggedHours}h logged / {totalHours}h est</span>
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(null);
                            setTskProjectId(activeProject?.id ?? projects[0]?.id ?? '');
                            setTskName('');
                            setTskStatus(config.taskStatuses[0] ?? 'Not Started');
                            setTskPriority('Normal');
                            setTskAssigneeId(member.id);
                            setTskDueDate('2026-12-28');
                            setTskHours('4');
                            setTskDescription('');
                            setTaskModalOpen(true);
                          }}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Assign Task to {member.name.split(' ')[0]}
                        </button>
                      </div>

                      {memberTasks.length === 0 ? (
                        <p className="text-xs text-slate-400 pl-11">
                          No tasks assigned to {member.name} in this project yet.
                        </p>
                      ) : (
                        <div className="pl-11 divide-y divide-slate-100 border-t border-slate-100">
                          {memberTasks.map((task) => {
                            const isDone = task.status === config.completedStatus;
                            const overdue = isTaskOverdue(task);
                            return (
                              <div
                                key={task.id}
                                className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0 flex-1 flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleTaskComplete(task)}
                                    aria-label={
                                      isDone
                                        ? `Mark ${task.name} incomplete`
                                        : `Mark ${task.name} completed`
                                    }
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                      isDone
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'border-slate-300 bg-white hover:border-blue-500'
                                    }`}
                                  >
                                    {isDone && <Check className="w-3 h-3" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskModal(task)}
                                    className={`font-medium text-left cursor-pointer ${
                                      isDone
                                        ? 'line-through text-slate-400 hover:text-slate-600'
                                        : 'text-slate-800 hover:text-blue-600'
                                    }`}
                                  >
                                    {task.name}
                                  </button>
                                </div>
                                <div className="flex items-center gap-4 shrink-0">
                                  <span className={getPriorityTextClass(task.priority)}>
                                    {task.priority}
                                  </span>
                                  <span className="text-slate-500 tabular-nums inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {task.estimatedHours}h
                                  </span>
                                  <span
                                    className={`tabular-nums ${
                                      overdue ? 'text-rose-600 font-medium' : 'text-slate-500'
                                    }`}
                                  >
                                    {task.dueDate || '—'}
                                    {overdue ? ' (Overdue)' : ''}
                                  </span>
                                  <select
                                    value={task.status}
                                    onChange={(e) =>
                                      onUpdateTask(task.id, { status: e.target.value })
                                    }
                                    aria-label={`Status for ${task.name}`}
                                    className={`border border-slate-200 rounded px-2 py-1 bg-white cursor-pointer ${getStatusTextClass(
                                      task.status,
                                      config.completedStatus
                                    )}`}
                                  >
                                    {config.taskStatuses.map((s) => (
                                      <option key={s} value={s} className="text-slate-800">
                                        {s}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Create / Edit Project Modal */}
      {projectModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="project-modal-title" className="text-base font-semibold text-slate-900">
                {editingProject
                  ? `Edit ${config.projectLabelSingular}`
                  : `Create ${config.projectLabelSingular}`}
              </h2>
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  value={prjName}
                  onChange={(e) => setPrjName(e.target.value)}
                  placeholder="e.g., Q1 Customer Migration"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={prjStatus}
                    onChange={(e) => setPrjStatus(e.target.value as ProjectStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={prjPriority}
                    onChange={(e) => setPrjPriority(e.target.value as PriorityLevel)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={prjStartDate}
                    onChange={(e) => setPrjStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target End Date
                  </label>
                  <input
                    type="date"
                    value={prjEndDate}
                    onChange={(e) => setPrjEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Launch Date
                  </label>
                  <input
                    type="date"
                    value={prjLaunchDate}
                    onChange={(e) => setPrjLaunchDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Lead
                </label>
                <select
                  value={prjLeadId}
                  onChange={(e) => setPrjLeadId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                >
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>

              {config.enableParentLink !== false && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-slate-500" />
                      Related To (CRM Entity)
                    </label>
                    {prjParentType && (
                      <button
                        type="button"
                        onClick={() => setAddingInlineCrm((v) => !v)}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        {addingInlineCrm ? 'Choose Existing' : `+ New ${prjParentType}`}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[140px_minmax(0,1fr)] gap-2">
                    <select
                      value={prjParentType}
                      onChange={(e) => {
                        const nextType = e.target.value as RelatedEntityType | '';
                        setPrjParentType(nextType);
                        setAddingInlineCrm(false);
                        if (!nextType) {
                          setPrjParentId('');
                        } else {
                          const firstMatch = crmRecords.find((r) => r.entityType === nextType);
                          setPrjParentId(firstMatch?.id ?? '');
                        }
                      }}
                      aria-label="Related entity type"
                      className="px-2.5 py-2 text-sm border border-slate-200 rounded-md bg-white"
                    >
                      <option value="">None</option>
                      {allowedParentEntities.map((entityType) => (
                        <option key={entityType} value={entityType}>
                          {entityType}
                        </option>
                      ))}
                    </select>

                    {prjParentType ? (
                      addingInlineCrm ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={inlineCrmName}
                            onChange={(e) => setInlineCrmName(e.target.value)}
                            placeholder={`New ${prjParentType} name...`}
                            className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!inlineCrmName.trim() || !prjParentType) return;
                              const created = onAddCrmRecord(
                                prjParentType,
                                inlineCrmName.trim(),
                                inlineCrmSubtitle.trim() || `New ${prjParentType}`
                              );
                              setPrjParentId(created.id);
                              setInlineCrmName('');
                              setInlineCrmSubtitle('');
                              setAddingInlineCrm(false);
                            }}
                            disabled={!inlineCrmName.trim()}
                            className="px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            Save {prjParentType}
                          </button>
                        </div>
                      ) : (
                        <select
                          value={prjParentId}
                          onChange={(e) => setPrjParentId(e.target.value)}
                          aria-label="Related record"
                          className="px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                        >
                          <option value="">Select {prjParentType}...</option>
                          {crmRecords
                            .filter((r) => r.entityType === prjParentType)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.subtitle})
                              </option>
                            ))}
                        </select>
                      )
                    ) : (
                      <div className="px-3 py-2 text-xs text-slate-500 border border-dashed border-slate-200 rounded-md bg-white flex items-center">
                        Link this project to an Account, Lead, Opportunity, Contact, or Case.
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={prjDescription}
                  onChange={(e) => setPrjDescription(e.target.value)}
                  placeholder="Scope, milestones, and deliverables..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                >
                  {editingProject ? 'Save Changes' : `Create ${config.projectLabelSingular}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Task Modal (with parent Project Stream & Project Docs tabs) */}
      {taskModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-lg max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h2 id="task-modal-title" className="text-base font-semibold text-slate-900 truncate">
                  {editingTask
                    ? `Edit ${config.taskLabelSingular}`
                    : `Add ${config.taskLabelSingular}`}
                </h2>
                {tskProjectId && (
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {config.projectLabelSingular}: {projectMap.get(tskProjectId)?.name ?? 'Selected Project'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {tskProjectId && (
              <div className="px-5 border-b border-slate-200 flex items-center gap-6 bg-slate-50/70 shrink-0">
                {(
                  [
                    { id: 'details', label: 'Task Details' },
                    { id: 'stream', label: `Project Stream (${modalProjectStream.length})` },
                    { id: 'docs', label: `Project Docs (${modalProjectDocs.length})` },
                  ] as { id: TaskModalTab; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTaskModalTab(tab.id)}
                    className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer tabular-nums ${
                      taskModalTab === tab.id
                        ? 'border-blue-600 text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className="overflow-y-auto flex-1">
              {taskModalTab === 'details' && (
                <form onSubmit={handleSaveTask} className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Task Name
                    </label>
                    <input
                      type="text"
                      required
                      value={tskName}
                      onChange={(e) => setTskName(e.target.value)}
                      placeholder="e.g., Configure CRM email templates"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {config.projectLabelSingular}
                      </label>
                      <select
                        value={tskProjectId}
                        onChange={(e) => setTskProjectId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Assigned Team Member
                      </label>
                      <select
                        value={tskAssigneeId}
                        onChange={(e) => setTskAssigneeId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                      >
                        {teamMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} — {m.role}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Status
                      </label>
                      <select
                        value={tskStatus}
                        onChange={(e) => setTskStatus(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                      >
                        {config.taskStatuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Priority
                      </label>
                      <select
                        value={tskPriority}
                        onChange={(e) => setTskPriority(e.target.value as PriorityLevel)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={tskStartDate}
                        onChange={(e) => setTskStartDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={tskDueDate}
                        onChange={(e) => setTskDueDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Est. Hours
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={tskHours}
                        onChange={(e) => setTskHours(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-slate-700">
                          Logged Hours
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setTskLoggedHours((prev) =>
                              String(Math.round(((Number.parseFloat(prev) || 0) + 1) * 10) / 10)
                            )
                          }
                          className="text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                        >
                          +1h
                        </button>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="0.25"
                        value={tskLoggedHours}
                        onChange={(e) => setTskLoggedHours(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center bg-slate-50 border border-slate-200 rounded-md p-3">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tskIsMilestone}
                        onChange={(e) => setTskIsMilestone(e.target.checked)}
                        className="rounded border-slate-300 text-amber-600"
                      />
                      <Flag className="w-3.5 h-3.5 text-amber-600" />
                      Mark as Milestone
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tskIsBillable}
                        onChange={(e) => setTskIsBillable(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      Billable Task
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 whitespace-nowrap">Rate ($/hr)</span>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        disabled={!tskIsBillable}
                        value={tskHourlyRate}
                        onChange={(e) => setTskHourlyRate(e.target.value)}
                        className="w-24 px-2.5 py-1 text-xs border border-slate-200 rounded bg-white disabled:opacity-50 tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      value={tskDescription}
                      onChange={(e) => setTskDescription(e.target.value)}
                      placeholder="Acceptance criteria and implementation notes..."
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setTaskModalOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                    >
                      {editingTask ? 'Save Task' : 'Add Task to Project'}
                    </button>
                  </div>
                </form>
              )}

              {taskModalTab === 'stream' && (
                <div className="p-5 space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!tskProjectId || !taskStreamInput.trim()) return;
                      onAddStreamPost(
                        tskProjectId,
                        tskAssigneeId || teamMembers[0]?.id || '',
                        taskStreamInput.trim(),
                        editingTask?.id
                      );
                      setTaskStreamInput('');
                    }}
                    className="space-y-2 border border-slate-200 rounded-md p-3 bg-slate-50/70"
                  >
                    <label className="block text-xs font-medium text-slate-700">
                      Reply directly to {projectMap.get(tskProjectId)?.name ?? 'Project'} Stream
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={taskStreamInput}
                        onChange={(e) => setTaskStreamInput(e.target.value)}
                        placeholder="Post an update visible to all project collaborators..."
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                      <button
                        type="submit"
                        disabled={!taskStreamInput.trim()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Post
                      </button>
                    </div>
                  </form>

                  {modalProjectStream.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      No stream posts on the parent {config.projectLabelSingular} yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                      {modalProjectStream.map((entry) => {
                        const author = memberMap.get(entry.authorId);
                        return (
                          <li key={entry.id} className="p-3 flex items-start gap-2.5 text-xs">
                            <Avatar
                              name={author?.name ?? 'System'}
                              src={author?.avatarUrl}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">
                                  {author?.name ?? 'Workflow Automation'}
                                </span>
                                <span className="text-slate-400 tabular-nums">
                                  {formatTimestamp(entry.createdAt)}
                                </span>
                              </div>
                              <p className="text-slate-700 mt-1 leading-relaxed">{entry.message}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {taskModalTab === 'docs' && (
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-600">
                      Documents linked to{' '}
                      <strong className="font-semibold text-slate-900">
                        {projectMap.get(tskProjectId)?.name ?? 'Parent Project'}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setTaskModalOpen(false);
                        setFocusedMemberId(null);
                        setSelectedProjectId(tskProjectId);
                        setProjectTab('docs');
                      }}
                      className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                    >
                      Manage in Project Docs
                    </button>
                  </div>

                  {modalProjectDocs.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8 border border-dashed border-slate-200 rounded-md">
                      No documents uploaded to this {config.projectLabelSingular} yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                      {modalProjectDocs.map((doc) => {
                        const uploader = memberMap.get(doc.uploadedById);
                        return (
                          <li key={doc.id} className="p-3 flex items-start justify-between gap-3 text-xs">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900">{doc.name}</p>
                                <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                                  {doc.fileName} · {doc.fileType}
                                </p>
                                {doc.notes && (
                                  <p className="text-slate-600 mt-1">{doc.notes}</p>
                                )}
                              </div>
                            </div>
                            <div className="text-right text-slate-500 shrink-0">
                              <span className="block font-medium text-slate-700">{doc.folder}</span>
                              <span className="block text-[11px] tabular-nums">
                                {uploader?.name ?? 'Team'} · {doc.uploadedAt}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Team Member Modal */}
      {memberModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="member-modal-title" className="text-base font-semibold text-slate-900">
                Add Team Member
              </h2>
              <button
                type="button"
                onClick={() => setMemberModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={memName}
                  onChange={(e) => setMemName(e.target.value)}
                  placeholder="e.g., Alex Rivera"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Role
                  </label>
                  <input
                    type="text"
                    value={memRole}
                    onChange={(e) => setMemRole(e.target.value)}
                    placeholder="e.g., Account Executive"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Team
                  </label>
                  <input
                    type="text"
                    value={memTeam}
                    onChange={(e) => setMemTeam(e.target.value)}
                    placeholder="Product Delivery"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={memEmail}
                  onChange={(e) => setMemEmail(e.target.value)}
                  placeholder="alex.rivera@company.example"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMemberModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                >
                  Add Member
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Related CRM Entity Quick-View Modal */}
      {crmPreviewRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crm-preview-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                    {crmPreviewRecord.entityType}
                  </p>
                  <h2
                    id="crm-preview-title"
                    className="text-base font-semibold text-slate-900 truncate"
                  >
                    {crmPreviewRecord.name}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCrmPreviewRecord(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-500">{crmPreviewRecord.subtitle}</p>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Linked {config.projectLabelPlural}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const target = crmPreviewRecord;
                      setCrmPreviewRecord(null);
                      openNewProjectModal(target);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Project for {crmPreviewRecord.entityType}
                  </button>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {projects
                    .filter(
                      (p) =>
                        p.parentId === crmPreviewRecord.id ||
                        (p.parentType === crmPreviewRecord.entityType &&
                          p.parentName === crmPreviewRecord.name)
                    )
                    .map((p) => {
                      const stats = projectStats.get(p.id) ?? {
                        total: 0,
                        completed: 0,
                        progress: 0,
                      };
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setFocusedMemberId(null);
                            setSelectedProjectId(p.id);
                            setCrmPreviewRecord(null);
                          }}
                          className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="block text-sm font-medium text-slate-900 truncate">
                              {p.name}
                            </span>
                            <span className="block text-xs text-slate-500">
                              {p.status} · Launch {p.launchDate || '—'}
                            </span>
                          </div>
                          <span className="text-xs font-medium text-slate-600 tabular-nums shrink-0">
                            {stats.completed}/{stats.total} tasks ({stats.progress}%)
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>

              {activeProject && (
                <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateProject(activeProject.id, {
                        parentType: undefined,
                        parentId: undefined,
                        parentName: undefined,
                      });
                      setCrmPreviewRecord(null);
                    }}
                    className="text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Unlink from {activeProject.name}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const targetProject = activeProject;
                        setCrmPreviewRecord(null);
                        openEditProjectModal(targetProject);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      Change Relation
                    </button>
                    <button
                      type="button"
                      onClick={() => setCrmPreviewRecord(null)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Launch Project from Template Modal */}
      {templateModalOpen && onApplyTemplate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-lg max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600" />
                <h2 id="template-modal-title" className="text-base font-semibold text-slate-900">
                  Launch {config.projectLabelSingular} from Template
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New {config.projectLabelSingular} Name (optional)
                </label>
                <input
                  type="text"
                  value={templateProjectName}
                  onChange={(e) => setTemplateProjectName(e.target.value)}
                  placeholder="Leave blank to use template title..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="space-y-2.5">
                {PROJECT_TEMPLATES.map((tpl) => {
                  const isChosen = selectedTemplateId === tpl.id;
                  const milestoneCount = tpl.tasks.filter((t) => t.isMilestone).length;
                  const estHours = tpl.tasks.reduce((s, t) => s + t.estimatedHours, 0);
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                        isChosen
                          ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-semibold text-slate-900">{tpl.name}</span>
                          <span className="ml-2 text-[11px] font-medium text-slate-500">
                            {tpl.category}
                          </span>
                        </div>
                        <span className="text-xs text-slate-600 tabular-nums">
                          {tpl.tasks.length} tasks · {milestoneCount} milestones · {estHours}h est
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{tpl.description}</p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {tpl.tasks.map((t, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                              t.isMilestone
                                ? 'bg-amber-50 border-amber-200 text-amber-800 font-medium'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            {t.isMilestone && <Flag className="w-2.5 h-2.5" />}
                            {t.name}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50/70 shrink-0">
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen =
                    PROJECT_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
                    PROJECT_TEMPLATES[0];
                  if (chosen) {
                    onApplyTemplate(chosen, templateProjectName.trim() || undefined);
                    setTemplateModalOpen(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create from Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Checklist Add Modal */}
      {bulkModalOpen && activeProject && (() => {
        const parsedTasks = parseBulkChecklist(bulkText, bulkDefaultDueDate);
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-add-title"
          >
            <div className="bg-white border border-slate-200 rounded-lg w-full max-w-xl shadow-lg max-h-[90vh] flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                <div>
                  <h2 id="bulk-add-title" className="text-base font-semibold text-slate-900">
                    Bulk Add {config.taskLabelPlural}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adding directly to <strong className="text-slate-700">{activeProject.name}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  aria-label="Close modal"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Paste one task per line
                  </label>
                  <textarea
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    rows={6}
                    placeholder={'- Finalize sitemap !high 2h\n- Design homepage hero !urgent #milestone 2026-12-29\n- QA mobile layout 4h'}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Optional tags: <span className="font-mono">!urgent</span>, <span className="font-mono">!high</span>, <span className="font-mono">!low</span>, <span className="font-mono">#milestone</span>, <span className="font-mono">4h</span>, <span className="font-mono">YYYY-MM-DD</span>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Assignee
                    </label>
                    <select
                      value={bulkAssigneeId}
                      onChange={(e) => setBulkAssigneeId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none"
                    >
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Due Date
                    </label>
                    <input
                      type="date"
                      value={bulkDefaultDueDate}
                      onChange={(e) => setBulkDefaultDueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md tabular-nums focus:outline-none"
                    />
                  </div>
                </div>

                {parsedTasks.length > 0 && (
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 tabular-nums">
                      Preview ({parsedTasks.length} {parsedTasks.length === 1 ? 'task' : 'tasks'})
                    </div>
                    <ul className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
                      {parsedTasks.map((pt, i) => (
                        <li key={i} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-slate-800">
                            {pt.isMilestone && (
                              <Flag className="w-3 h-3 inline-block mr-1 -mt-0.5 text-amber-600" />
                            )}
                            {pt.name}
                          </span>
                          <span className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 tabular-nums">
                            <span className={getPriorityTextClass(pt.priority)}>{pt.priority}</span>
                            <span>{pt.estimatedHours}h</span>
                            <span>{pt.dueDate || '—'}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50/70 shrink-0">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={parsedTasks.length === 0}
                  onClick={() => {
                    for (const pt of parsedTasks) {
                      onCreateTask({
                        projectId: activeProject.id,
                        name: pt.name,
                        status: config.taskStatuses[0] ?? 'Not Started',
                        priority: pt.priority,
                        assignedUserId: bulkAssigneeId || teamMembers[0]?.id || '',
                        startDate: TODAY_ISO,
                        dueDate: pt.dueDate,
                        estimatedHours: pt.estimatedHours,
                        loggedHours: 0,
                        isBillable: true,
                        hourlyRate: config.defaultHourlyRate ?? 150,
                        isMilestone: pt.isMilestone,
                        description: '',
                      });
                    }
                    setBulkText('');
                    setBulkModalOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Create {parsedTasks.length || ''} {parsedTasks.length === 1 ? 'Task' : 'Tasks'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
