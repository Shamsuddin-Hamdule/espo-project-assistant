import { useEffect, useMemo, useState } from 'react';
import { Check, Download } from 'lucide-react';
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
  ExtensionConfig,
  ProjectDoc,
  ProjectRecord,
  ProjectStreamEntry,
  ProjectTask,
  RelatedEntityType,
  TeamMember,
} from './types/espo';
import { buildEspoExtensionFiles, downloadEspoExtensionZip } from './utils/espoExtensionBuilder';
import { LiveWorkspace } from './components/LiveWorkspace';
import { ExtensionConfigPanel } from './components/ExtensionConfigPanel';
import { PackageInspector } from './components/PackageInspector';
import { InstallGuide } from './components/InstallGuide';
import { AssistantDrawer, StudioTab } from './components/AssistantDrawer';

type ActiveTab = StudioTab;

const STORAGE_KEY = 'espoproject_studio_state_v1';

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
        const migratedConfig: ExtensionConfig = {
          ...DEFAULT_EXTENSION_CONFIG,
          ...parsed.config,
          enableParentLink: parsed.config.enableParentLink ?? true,
          enableCrmAssistant: parsed.config.enableCrmAssistant ?? true,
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

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [config, setConfig] = useState<ExtensionConfig>(initial.config);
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
  };

  const handleUpdateTask = (id: string, patch: Partial<ProjectTask>) => {
    const existing = tasks.find((t) => t.id === id);
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));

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
    if (target) {
      showToast(`Removed "${target.name}"`);
    }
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

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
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
          <InstallGuide config={config} onDownloadZip={handleDownloadZip} />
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
      />
    </div>
  );
}
