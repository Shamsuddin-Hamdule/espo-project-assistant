import JSZip from 'jszip';
import { ExtensionConfig, GeneratedExtensionFile } from '../types/espo';
import { buildPersonalApiKeyFiles, getPersonalApiKeyRoutes } from './personalApiKeysBuilder';
import { buildTeamChatFiles, getTeamChatRoutes } from './teamChatBuilder';
import { buildPwaFiles, PWA_ICON_FILES } from './pwaBuilder';
import { buildWebPushFiles, getWebPushRoutes } from './webPushBuilder';

function sanitizeIdentifier(value: string, fallback: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9]/g, '');
  if (!cleaned) return fallback;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function prettyJson(obj: unknown): string {
  return JSON.stringify(obj, null, 4) + '\n';
}

function buildStatusStyleMap(statuses: string[], completedStatus: string): Record<string, string> {
  const styles: Record<string, string> = {};
  statuses.forEach((status) => {
    const lower = status.toLowerCase();
    if (status === completedStatus || lower.includes('complete') || lower.includes('done')) {
      styles[status] = 'success';
    } else if (lower.includes('progress') || lower.includes('active')) {
      styles[status] = 'primary';
    } else if (lower.includes('review') || lower.includes('hold') || lower.includes('wait')) {
      styles[status] = 'warning';
    } else if (lower.includes('defer') || lower.includes('cancel') || lower.includes('block')) {
      styles[status] = 'danger';
    } else {
      styles[status] = 'default';
    }
  });
  return styles;
}

export function buildEspoExtensionFiles(rawConfig: ExtensionConfig): GeneratedExtensionFile[] {
  const moduleName = sanitizeIdentifier(rawConfig.moduleName, 'ProjectManagement');
  const kebabModule = toKebabCase(moduleName) || 'project-management';
  const reservedBuiltInEntities = new Set([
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
  const rawProjectCandidate = sanitizeIdentifier(rawConfig.projectEntityName, 'Project');
  const projectEntity = reservedBuiltInEntities.has(rawProjectCandidate)
    ? 'Project'
    : rawProjectCandidate;
  const rawTaskCandidate = sanitizeIdentifier(rawConfig.taskEntityName, 'ProjectTask');
  const taskEntity = reservedBuiltInEntities.has(rawTaskCandidate)
    ? 'ProjectTask'
    : rawTaskCandidate;
  const taskPanelKebab = toKebabCase(taskEntity) || 'project-task';

  const statuses =
    rawConfig.taskStatuses.length > 0
      ? rawConfig.taskStatuses
      : ['Not Started', 'In Progress', 'In Review', 'Completed', 'Deferred'];
  const defaultStatus = statuses[0];
  const completedStatus = statuses.includes(rawConfig.completedStatus)
    ? rawConfig.completedStatus
    : statuses[statuses.length - 1];

  const enableCollaboratorSync = rawConfig.enableCollaboratorSync ?? true;
  const enableTaskStreamPanels = rawConfig.enableTaskStreamPanels ?? true;
  const enableActivityPosts = rawConfig.enableActivityPosts ?? true;
  const enableParentLink = rawConfig.enableParentLink ?? true;
  const enableCrmAssistant = rawConfig.enableCrmAssistant ?? true;
  const enablePersonalApiKeys = rawConfig.enablePersonalApiKeys ?? true;
  const enableTeamChat = rawConfig.enableTeamChat ?? true;
  const enablePwaInstall = rawConfig.enablePwaInstall ?? true;
  const enableWebPush = enablePwaInstall && (rawConfig.enableWebPush ?? true);
  const pwaAppName = (rawConfig.pwaAppName || 'Parkers CRM').trim() || 'Parkers CRM';
  const enableMilestones = rawConfig.enableMilestones ?? true;
  const enableTimeTracking = rawConfig.enableTimeTracking ?? true;
  const defaultHourlyRate = Number.isFinite(rawConfig.defaultHourlyRate)
    ? Math.max(0, Number(rawConfig.defaultHourlyRate))
    : 150;
  const assistantAiProxyUrl = (rawConfig.assistantAiProxyUrl || '').trim().replace(/\/+$/, '');
  const assistantAllowUserOverride = Boolean(rawConfig.assistantAllowUserOverride);
  const parentEntityTypes =
    Array.isArray(rawConfig.parentEntityTypes) && rawConfig.parentEntityTypes.length > 0
      ? rawConfig.parentEntityTypes
      : (['Account', 'Lead', 'Opportunity', 'Contact', 'Case'] as const);

  const basePath = `files/custom/Espo/Modules/${moduleName}`;
  const projectPanelKebab = toKebabCase(projectEntity) || 'project';
  const projectClientPanelBase = `files/client/custom/src/views/${kebabModule}/${projectPanelKebab}/panels`;
  const clientViewBase = `files/client/custom/src/views/${kebabModule}/${taskPanelKebab}/panels`;
  const files: GeneratedExtensionFile[] = [];

  const minEspo = rawConfig.minEspoVersion || '>=10.0.0';
  const minPhp = minEspo.includes('10.') ? '>=8.3' : '>=8.1';

  // 1. manifest.json
  files.push({
    path: 'manifest.json',
    language: 'json',
    summary: 'Extension package manifest read by EspoCRM Extension Manager during upload.',
    content: prettyJson({
      name: rawConfig.extensionName || 'Project & Task Management',
      version: rawConfig.version || '1.12.0',
      acceptableVersions: [minEspo],
      php: [minPhp],
      releaseDate: new Date().toISOString().slice(0, 10),
      author: rawConfig.author || 'EspoProject Studio',
      description: rawConfig.description,
      checkVersion: true,
    }),
  });

  // 2. module.json
  files.push({
    path: `${basePath}/Resources/module.json`,
    language: 'json',
    summary: 'Registers the custom module load order in EspoCRM.',
    content: prettyJson({
      order: 50,
    }),
  });

  // 3. Scopes metadata
  files.push({
    path: `${basePath}/Resources/metadata/scopes/${projectEntity}.json`,
    language: 'json',
    summary: `Defines ${projectEntity} with Stream, Collaborators, ACL, and Kanban support.`,
    content: prettyJson({
      entity: true,
      layouts: true,
      tab: true,
      acl: true,
      aclPortal: false,
      customizable: true,
      importable: true,
      notifications: true,
      object: true,
      disabled: false,
      stream: rawConfig.enableStream,
      collaborators: enableCollaboratorSync,
      type: 'Base',
      module: moduleName,
      statusField: 'status',
      kanbanOrderDisabled: false,
      kanbanStatusIgnoreList: ['Cancelled'],
    }),
  });

  files.push({
    path: `${basePath}/Resources/metadata/scopes/${taskEntity}.json`,
    language: 'json',
    summary: `Defines ${taskEntity} as an assignable CRM entity linked to ${projectEntity}.`,
    content: prettyJson({
      entity: true,
      layouts: true,
      tab: true,
      acl: true,
      aclPortal: false,
      customizable: true,
      importable: true,
      notifications: true,
      object: true,
      disabled: false,
      stream: rawConfig.enableStream,
      type: 'Base',
      module: moduleName,
      statusField: 'status',
      kanbanOrderDisabled: false,
      kanbanStatusIgnoreList: statuses.filter((s) => {
        const lower = s.toLowerCase();
        return lower.includes('defer') || lower.includes('cancel');
      }),
    }),
  });

  // 4. EntityDefs: Project
  const projectFields: Record<string, unknown> = {
    name: {
      type: 'varchar',
      required: true,
      trim: true,
      pattern: '$noBadCharacters',
    },
    status: {
      type: 'enum',
      options: ['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'],
      default: 'Planning',
      style: {
        Planning: 'default',
        Active: 'primary',
        'On Hold': 'warning',
        Completed: 'success',
        Cancelled: 'danger',
      },
      audited: true,
    },
    priority: {
      type: 'enum',
      options: ['Low', 'Normal', 'High', 'Urgent'],
      default: 'Normal',
      style: {
        Low: 'default',
        Normal: 'info',
        High: 'warning',
        Urgent: 'danger',
      },
    },
    startDate: {
      type: 'date',
    },
    targetEndDate: {
      type: 'date',
    },
    launchDate: {
      type: 'date',
      audited: true,
    },
    progress: {
      type: 'int',
      min: 0,
      max: 100,
      default: 0,
      readOnly: rawConfig.enableProgressHook,
    },
    totalTasks: {
      type: 'int',
      min: 0,
      default: 0,
      readOnly: rawConfig.enableProgressHook,
    },
    openTasks: {
      type: 'int',
      min: 0,
      default: 0,
      readOnly: rawConfig.enableProgressHook,
    },
    completedTasks: {
      type: 'int',
      min: 0,
      default: 0,
      readOnly: rawConfig.enableProgressHook,
    },
    overdueTasks: {
      type: 'int',
      min: 0,
      default: 0,
      readOnly: rawConfig.enableProgressHook,
    },
    totalEstimatedHours: {
      type: 'float',
      min: 0,
      default: 0,
      readOnly: rawConfig.enableProgressHook,
    },
    ...(enableMilestones
      ? {
          milestoneCount: {
            type: 'int',
            min: 0,
            default: 0,
            readOnly: rawConfig.enableProgressHook,
          },
          completedMilestones: {
            type: 'int',
            min: 0,
            default: 0,
            readOnly: rawConfig.enableProgressHook,
          },
        }
      : {}),
    ...(enableTimeTracking
      ? {
          totalLoggedHours: {
            type: 'float',
            min: 0,
            default: 0,
            readOnly: rawConfig.enableProgressHook,
          },
          totalBillableAmount: {
            type: 'float',
            min: 0,
            default: 0,
            readOnly: rawConfig.enableProgressHook,
          },
        }
      : {}),
    description: {
      type: 'text',
    },
    attachments: {
      type: 'attachmentMultiple',
      sourceList: ['Document'],
    },
    createdAt: {
      type: 'datetime',
      readOnly: true,
    },
    modifiedAt: {
      type: 'datetime',
      readOnly: true,
    },
    createdBy: {
      type: 'link',
      readOnly: true,
      view: 'views/fields/user',
    },
    modifiedBy: {
      type: 'link',
      readOnly: true,
      view: 'views/fields/user',
    },
    assignedUser: {
      type: 'link',
      view: 'views/fields/assigned-user',
    },
    teams: {
      type: 'linkMultiple',
      view: 'views/fields/teams',
    },
  };

  if (enableCollaboratorSync) {
    projectFields.collaborators = {
      type: 'linkMultiple',
      view: 'views/fields/collaborators',
      maxCount: 50,
    };
  }

  if (enableParentLink && parentEntityTypes.length > 0) {
    projectFields.parent = {
      type: 'linkParent',
      entityList: parentEntityTypes,
    };
  }

  const projectLinks: Record<string, unknown> = {
    projectTasks: {
      type: 'hasMany',
      entity: taskEntity,
      foreign: 'project',
      layoutRelationshipsDisabled: false,
    },
    documents: {
      type: 'hasMany',
      entity: 'Document',
      foreign: 'projects',
      layoutRelationshipsDisabled: false,
    },
    createdBy: {
      type: 'belongsTo',
      entity: 'User',
    },
    modifiedBy: {
      type: 'belongsTo',
      entity: 'User',
    },
    assignedUser: {
      type: 'belongsTo',
      entity: 'User',
      foreign: 'assignedProjects',
    },
    teams: {
      type: 'hasMany',
      entity: 'Team',
      relationName: 'entityTeam',
      layoutRelationshipsDisabled: true,
    },
  };

  if (enableCollaboratorSync) {
    projectLinks.collaborators = {
      type: 'hasMany',
      entity: 'User',
      relationName: 'entityCollaborator',
      layoutRelationshipsDisabled: true,
    };
  }

  if (enableParentLink && parentEntityTypes.length > 0) {
    projectLinks.parent = {
      type: 'belongsToParent',
      entityList: parentEntityTypes,
      foreign: 'projects',
    };
  }

  const projectIndexes: Record<string, unknown> = {
    name: {
      columns: ['name', 'deleted'],
    },
    status: {
      columns: ['status', 'deleted'],
    },
    assignedUser: {
      columns: ['assignedUserId', 'deleted'],
    },
  };

  if (enableParentLink && parentEntityTypes.length > 0) {
    projectIndexes.parent = {
      columns: ['parentId', 'parentType', 'deleted'],
    };
  }

  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/${projectEntity}.json`,
    language: 'json',
    summary: `Schema with task tracking rollups, Document attachments, Collaborators${enableParentLink ? ', Related To (linkParent)' : ''}, and ${taskEntity} links.`,
    content: prettyJson({
      fields: projectFields,
      links: projectLinks,
      collection: {
        orderBy: 'createdAt',
        order: 'desc',
        textFilterFields: ['name', 'description'],
      },
      indexes: projectIndexes,
    }),
  });

  // 5. EntityDefs: ProjectTask
  const taskStatusLabels = statuses.reduce<Record<string, string>>((acc, s) => {
    acc[s] = s;
    return acc;
  }, {});

  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/${taskEntity}.json`,
    language: 'json',
    summary: `Schema for ${taskEntity} with required parent Project link, Document attachments, and User assignment.`,
    content: prettyJson({
      fields: {
        name: {
          type: 'varchar',
          required: true,
          trim: true,
          pattern: '$noBadCharacters',
        },
        status: {
          type: 'enum',
          options: statuses,
          default: defaultStatus,
          style: buildStatusStyleMap(statuses, completedStatus),
          audited: true,
        },
        priority: {
          type: 'enum',
          options: ['Low', 'Normal', 'High', 'Urgent'],
          default: 'Normal',
          style: {
            Low: 'default',
            Normal: 'info',
            High: 'warning',
            Urgent: 'danger',
          },
        },
        startDate: {
          type: 'date',
        },
        dueDate: {
          type: 'date',
        },
        estimatedHours: {
          type: 'float',
          min: 0,
        },
        ...(enableMilestones
          ? {
              isMilestone: {
                type: 'bool',
                default: false,
              },
            }
          : {}),
        ...(enableTimeTracking
          ? {
              loggedHours: {
                type: 'float',
                min: 0,
                default: 0,
              },
              isBillable: {
                type: 'bool',
                default: true,
              },
              hourlyRate: {
                type: 'float',
                min: 0,
                default: defaultHourlyRate,
              },
            }
          : {}),
        description: {
          type: 'text',
        },
        attachments: {
          type: 'attachmentMultiple',
          sourceList: ['Document'],
        },
        project: {
          type: 'link',
          required: true,
        },
        assignedUser: {
          type: 'link',
          view: 'views/fields/assigned-user',
          audited: true,
        },
        teams: {
          type: 'linkMultiple',
          view: 'views/fields/teams',
        },
        createdAt: {
          type: 'datetime',
          readOnly: true,
        },
        modifiedAt: {
          type: 'datetime',
          readOnly: true,
        },
        createdBy: {
          type: 'link',
          readOnly: true,
          view: 'views/fields/user',
        },
        modifiedBy: {
          type: 'link',
          readOnly: true,
          view: 'views/fields/user',
        },
      },
      links: {
        project: {
          type: 'belongsTo',
          entity: projectEntity,
          foreign: 'projectTasks',
        },
        documents: {
          type: 'hasMany',
          entity: 'Document',
          foreign: 'projectTasks',
          layoutRelationshipsDisabled: false,
        },
        assignedUser: {
          type: 'belongsTo',
          entity: 'User',
          foreign: 'assignedProjectTasks',
        },
        teams: {
          type: 'hasMany',
          entity: 'Team',
          relationName: 'entityTeam',
          layoutRelationshipsDisabled: true,
        },
        createdBy: {
          type: 'belongsTo',
          entity: 'User',
        },
        modifiedBy: {
          type: 'belongsTo',
          entity: 'User',
        },
      },
      collection: {
        orderBy: 'dueDate',
        order: 'asc',
        textFilterFields: ['name', 'description'],
      },
      indexes: {
        project: {
          columns: ['projectId', 'deleted'],
        },
        assignedUserStatus: {
          columns: ['assignedUserId', 'status', 'deleted'],
        },
        dueDate: {
          columns: ['dueDate', 'deleted'],
        },
      },
    }),
  });

  // 6. EntityDefs: Document & User extension links
  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/Document.json`,
    language: 'json',
    summary: `Links EspoCRM Documents to ${projectEntity} and ${taskEntity} records.`,
    content: prettyJson({
      links: {
        projects: {
          type: 'hasMany',
          entity: projectEntity,
          foreign: 'documents',
          layoutRelationshipsDisabled: false,
        },
        projectTasks: {
          type: 'hasMany',
          entity: taskEntity,
          foreign: 'documents',
          layoutRelationshipsDisabled: false,
        },
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/User.json`,
    language: 'json',
    summary: 'Extends EspoCRM User entity with inverse links to assigned Projects and Project Tasks.',
    content: prettyJson({
      links: {
        assignedProjects: {
          type: 'hasMany',
          entity: projectEntity,
          foreign: 'assignedUser',
          layoutRelationshipsDisabled: true,
        },
        assignedProjectTasks: {
          type: 'hasMany',
          entity: taskEntity,
          foreign: 'assignedUser',
          layoutRelationshipsDisabled: false,
        },
      },
    }),
  });

  if (enableParentLink && parentEntityTypes.length > 0) {
    for (const parentEntity of parentEntityTypes) {
      files.push({
        path: `${basePath}/Resources/metadata/entityDefs/${parentEntity}.json`,
        language: 'json',
        summary: `Extends EspoCRM ${parentEntity} entity with an inverse hasMany link to ${projectEntity}.`,
        content: prettyJson({
          links: {
            projects: {
              type: 'hasMany',
              entity: projectEntity,
              foreign: 'parent',
              layoutRelationshipsDisabled: false,
            },
          },
        }),
      });

      files.push({
        path: `${basePath}/Resources/metadata/clientDefs/${parentEntity}.json`,
        language: 'json',
        summary: `Adds a ${rawConfig.projectLabelPlural || 'Projects'} sub-panel on ${parentEntity} detail pages.`,
        content: prettyJson({
          relationshipPanels: {
            projects: {
              create: true,
              select: true,
              layout: 'listSmall',
            },
          },
        }),
      });

      files.push({
        path: `${basePath}/Resources/i18n/en_US/${parentEntity}.json`,
        language: 'json',
        summary: `English label for the ${rawConfig.projectLabelPlural || 'Projects'} sub-panel on ${parentEntity}.`,
        content: prettyJson({
          links: {
            projects: rawConfig.projectLabelPlural || 'Projects',
          },
        }),
      });
    }
  }

  // 7. ClientDefs & SelectDefs: Project & ProjectTask
  files.push({
    path: `${basePath}/Resources/metadata/clientDefs/${projectEntity}.json`,
    language: 'json',
    summary: `Configures ${projectEntity} UI, Kanban board, Collaborators filter, Documents panel, and Task sub-panel.`,
    content: prettyJson({
      controller: 'controllers/record',
      views: {
        list: `custom:views/${kebabModule}/${projectPanelKebab}/list`,
      },
      iconClass: 'fas fa-folder-open',
      color: '#2563eb',
      kanbanViewMode: rawConfig.enableKanban,
      statusField: 'status',
      kanbanOrderDisabled: false,
      boolFilterList: enableCollaboratorSync ? ['onlyMy', 'shared'] : ['onlyMy'],
      filterList: [
        'all',
        {
          name: 'active',
          style: 'primary',
        },
      ],
      relationshipPanels: {
        projectTasks: {
          view: `custom:views/${kebabModule}/${projectPanelKebab}/panels/project-tasks`,
          create: true,
          select: true,
          layout: 'listSmall',
          orderBy: 'dueDate',
          order: 'asc',
          filterList: ['all', 'open', 'overdue', 'completed'],
          createAttributeMap: {
            id: 'projectId',
            name: 'projectName',
            teamsIds: 'teamsIds',
            teamsNames: 'teamsNames',
          },
        },
        documents: {
          create: true,
          select: true,
          layout: 'listSmall',
        },
      },
    }),
  });

  const taskBottomPanels: Array<string | Record<string, unknown>> = [];
  if (enableTaskStreamPanels) {
    taskBottomPanels.push('__APPEND__');
    if (rawConfig.enableStream) {
      taskBottomPanels.push({
        name: 'projectStream',
        label: 'Project Stream',
        view: `custom:views/${kebabModule}/${taskPanelKebab}/panels/project-stream`,
      });
    }
    taskBottomPanels.push({
      name: 'projectDocuments',
      label: 'Project Documents',
      view: `custom:views/${kebabModule}/${taskPanelKebab}/panels/project-documents`,
    });
  }

  const taskClientDefs: Record<string, unknown> = {
    controller: 'controllers/record',
    views: {
      list: `custom:views/${kebabModule}/${taskPanelKebab}/list`,
    },
    iconClass: 'fas fa-tasks',
    color: '#0284c7',
    kanbanViewMode: rawConfig.enableKanban,
    statusField: 'status',
    kanbanOrderDisabled: false,
    boolFilterList: ['onlyMy'],
    filterList: [
      'all',
      {
        name: 'open',
        style: 'primary',
      },
      {
        name: 'overdue',
        style: 'danger',
      },
      {
        name: 'completed',
        style: 'success',
      },
    ],
    relationshipPanels: {
      documents: {
        create: true,
        select: true,
        layout: 'listSmall',
      },
    },
  };

  if (enableTaskStreamPanels) {
    taskClientDefs.bottomPanels = {
      detail: taskBottomPanels,
    };
  }

  files.push({
    path: `${basePath}/Resources/metadata/clientDefs/${taskEntity}.json`,
    language: 'json',
    summary: `Configures ${taskEntity} list view, quick filters${enableTaskStreamPanels ? ', parent Project Stream & Docs panels' : ''}${rawConfig.enableKanban ? ', and Kanban board' : ''}.`,
    content: prettyJson(taskClientDefs),
  });

  files.push({
    path: `${basePath}/Resources/metadata/selectDefs/${projectEntity}.json`,
    language: 'json',
    summary: `Registers primary filters for ${projectEntity} list views.`,
    content: prettyJson({
      primaryFilterClassNameMap: {
        active: `Espo\\Modules\\${moduleName}\\Classes\\Select\\${projectEntity}\\PrimaryFilters\\Active`,
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/metadata/selectDefs/${taskEntity}.json`,
    language: 'json',
    summary: `Registers Open, Overdue, and Completed primary filters for ${taskEntity} list views and sub-panels.`,
    content: prettyJson({
      primaryFilterClassNameMap: {
        open: `Espo\\Modules\\${moduleName}\\Classes\\Select\\${taskEntity}\\PrimaryFilters\\Open`,
        overdue: `Espo\\Modules\\${moduleName}\\Classes\\Select\\${taskEntity}\\PrimaryFilters\\Overdue`,
        completed: `Espo\\Modules\\${moduleName}\\Classes\\Select\\${taskEntity}\\PrimaryFilters\\Completed`,
      },
    }),
  });

  // 8. Layouts for Project
  const overviewRows: Array<Array<{ name: string; fullWidth?: boolean } | false>> = [
    [{ name: 'name', fullWidth: true }],
    [{ name: 'status' }, { name: 'priority' }],
    [{ name: 'startDate' }, { name: 'targetEndDate' }],
    [{ name: 'launchDate' }, { name: 'assignedUser' }],
    enableParentLink && parentEntityTypes.length > 0
      ? [{ name: 'parent' }, { name: 'teams' }]
      : [{ name: 'teams' }, false],
  ];

  if (enableCollaboratorSync) {
    overviewRows.push([{ name: 'collaborators', fullWidth: true }]);
  }

  overviewRows.push([{ name: 'description', fullWidth: true }]);

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/detail.json`,
    language: 'json',
    summary: `Detail layout for ${projectEntity} featuring Collaborators${enableParentLink ? ', Related To (Account/Lead)' : ''}, Task & Effort Tracking metrics, and Files.`,
    content: prettyJson([
      {
        label: 'Overview',
        rows: overviewRows,
      },
      {
        label: 'Task & Effort Tracking',
        rows: [
          [{ name: 'progress' }, { name: 'totalTasks' }],
          [{ name: 'openTasks' }, { name: 'completedTasks' }],
          [{ name: 'overdueTasks' }, { name: 'totalEstimatedHours' }],
          ...(enableMilestones
            ? [[{ name: 'milestoneCount' }, { name: 'completedMilestones' }]]
            : []),
          ...(enableTimeTracking
            ? [[{ name: 'totalLoggedHours' }, { name: 'totalBillableAmount' }]]
            : []),
        ],
      },
      {
        label: 'Project Files',
        rows: [[{ name: 'attachments', fullWidth: true }]],
      },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/detailSmall.json`,
    language: 'json',
    summary: `Quick Create modal layout for ${projectEntity}.`,
    content: prettyJson([
      {
        rows: [
          [{ name: 'name', fullWidth: true }],
          [{ name: 'status' }, { name: 'priority' }],
          [{ name: 'startDate' }, { name: 'targetEndDate' }],
          [{ name: 'launchDate' }, { name: 'assignedUser' }],
          enableParentLink && parentEntityTypes.length > 0
            ? [{ name: 'parent' }, { name: 'teams' }]
            : [{ name: 'teams' }, false],
          ...(enableCollaboratorSync ? [[{ name: 'collaborators', fullWidth: true }]] : []),
          [{ name: 'description', fullWidth: true }],
        ],
      },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/list.json`,
    language: 'json',
    summary: `Main list columns for ${projectEntity}.`,
    content: prettyJson([
      { name: 'name', link: true },
      ...(enableParentLink && parentEntityTypes.length > 0
        ? [{ name: 'parent', width: 16 }]
        : []),
      { name: 'status', width: 11 },
      { name: 'priority', width: 10 },
      { name: 'progress', width: 9 },
      { name: 'openTasks', width: 9 },
      { name: 'overdueTasks', width: 9 },
      { name: 'targetEndDate', width: 11 },
      { name: 'launchDate', width: 11 },
      { name: 'assignedUser', width: 13 },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/listSmall.json`,
    language: 'json',
    summary: `Compact list columns for ${projectEntity}.`,
    content: prettyJson([
      { name: 'name', link: true },
      { name: 'status', width: 18 },
      { name: 'assignedUser', width: 24 },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/kanban.json`,
    language: 'json',
    summary: `Card fields displayed on the ${projectEntity} Kanban board.`,
    content: prettyJson([
      { name: 'name', link: true },
      ...(enableParentLink && parentEntityTypes.length > 0 ? [{ name: 'parent' }] : []),
      { name: 'priority' },
      { name: 'progress' },
      { name: 'targetEndDate' },
      { name: 'launchDate' },
      { name: 'assignedUser' },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/filters.json`,
    language: 'json',
    summary: `Search filter fields for ${projectEntity}.`,
    content: prettyJson([
      'status',
      'priority',
      ...(enableParentLink && parentEntityTypes.length > 0 ? ['parent'] : []),
      'assignedUser',
      ...(enableCollaboratorSync ? ['collaborators'] : []),
      'teams',
      'targetEndDate',
      'launchDate',
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${projectEntity}/massUpdate.json`,
    language: 'json',
    summary: `Mass update fields for ${projectEntity}.`,
    content: prettyJson(['status', 'priority', 'assignedUser', 'teams']),
  });

  // 9. Layouts for ProjectTask
  const taskDetailRows: unknown[] = [
    [{ name: 'name', fullWidth: true }],
    [{ name: 'project' }, { name: 'assignedUser' }],
    [{ name: 'status' }, { name: 'priority' }],
    [{ name: 'startDate' }, { name: 'dueDate' }],
    [{ name: 'estimatedHours' }, enableMilestones ? { name: 'isMilestone' } : false],
  ];
  if (enableTimeTracking) {
    taskDetailRows.push([{ name: 'loggedHours' }, { name: 'isBillable' }]);
    taskDetailRows.push([{ name: 'hourlyRate' }, { name: 'teams' }]);
  } else {
    taskDetailRows.push([{ name: 'teams' }, false]);
  }
  taskDetailRows.push([{ name: 'description', fullWidth: true }]);
  taskDetailRows.push([{ name: 'attachments', fullWidth: true }]);

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/detail.json`,
    language: 'json',
    summary: `Primary detail layout for ${taskEntity} with Project, Team Member assignment, milestones, time tracking, and attachments.`,
    content: prettyJson([
      {
        label: 'Overview',
        rows: taskDetailRows,
      },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/detailSmall.json`,
    language: 'json',
    summary: `Quick Create modal layout shown when clicking '+' inside a ${projectEntity}.`,
    content: prettyJson([
      {
        rows: [
          [{ name: 'name', fullWidth: true }],
          [{ name: 'project' }, { name: 'assignedUser' }],
          [{ name: 'status' }, { name: 'priority' }],
          [{ name: 'startDate' }, { name: 'dueDate' }],
          [{ name: 'estimatedHours' }, enableMilestones ? { name: 'isMilestone' } : false],
          ...(enableTimeTracking
            ? [[{ name: 'loggedHours' }, { name: 'isBillable' }]]
            : []),
          [{ name: 'teams' }, false],
          [{ name: 'description', fullWidth: true }],
        ],
      },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/list.json`,
    language: 'json',
    summary: `Main list view columns for ${taskEntity}.`,
    content: prettyJson([
      { name: 'name', link: true },
      { name: 'project', width: 20 },
      { name: 'assignedUser', width: 18 },
      { name: 'status', width: 14 },
      { name: 'priority', width: 10 },
      { name: 'dueDate', width: 12 },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/listSmall.json`,
    language: 'json',
    summary: `Sub-panel table columns displayed inside a ${projectEntity} record.`,
    content: prettyJson([
      { name: 'name', link: true },
      { name: 'assignedUser', width: 20 },
      { name: 'status', width: 15 },
      { name: 'priority', width: 11 },
      { name: 'dueDate', width: 13 },
      { name: 'estimatedHours', width: 10 },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/kanban.json`,
    language: 'json',
    summary: `Card fields displayed on the ${taskEntity} Kanban board.`,
    content: prettyJson([
      { name: 'name', link: true },
      { name: 'project' },
      { name: 'priority' },
      { name: 'dueDate' },
      { name: 'assignedUser' },
    ]),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/filters.json`,
    language: 'json',
    summary: `Search filter fields for ${taskEntity}.`,
    content: prettyJson(['project', 'assignedUser', 'status', 'priority', 'dueDate', 'teams']),
  });

  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/massUpdate.json`,
    language: 'json',
    summary: `Mass update fields allowing bulk reassignment to team members.`,
    content: prettyJson(['status', 'priority', 'assignedUser', 'teams', 'project']),
  });

  // 10. i18n Translations
  files.push({
    path: `${basePath}/Resources/i18n/en_US/${projectEntity}.json`,
    language: 'json',
    summary: `English labels for ${projectEntity} fields, links, tracking panels, and filters.`,
    content: prettyJson({
      fields: {
        name: 'Project Name',
        status: 'Status',
        priority: 'Priority',
        startDate: 'Start Date',
        targetEndDate: 'Target End Date',
        launchDate: 'Launch Date',
        progress: 'Progress (%)',
        totalTasks: 'Total Tasks',
        openTasks: 'Open Tasks',
        completedTasks: 'Completed Tasks',
        overdueTasks: 'Overdue Tasks',
        totalEstimatedHours: 'Planned Effort (Hours)',
        ...(enableMilestones
          ? {
              milestoneCount: 'Milestones',
              completedMilestones: 'Completed Milestones',
            }
          : {}),
        ...(enableTimeTracking
          ? {
              totalLoggedHours: 'Logged Hours',
              totalBillableAmount: 'Billable Total',
            }
          : {}),
        description: 'Description',
        attachments: 'Attachments',
        assignedUser: 'Project Lead',
        teams: 'Teams',
        collaborators: 'Collaborators',
        parent: 'Related To',
      },
      links: {
        projectTasks: rawConfig.taskLabelPlural || 'Project Tasks',
        documents: 'Documents',
        assignedUser: 'Project Lead',
        teams: 'Teams',
        collaborators: 'Collaborators',
        parent: 'Related To',
      },
      options: {
        status: {
          Planning: 'Planning',
          Active: 'Active',
          'On Hold': 'On Hold',
          Completed: 'Completed',
          Cancelled: 'Cancelled',
        },
        priority: {
          Low: 'Low',
          Normal: 'Normal',
          High: 'High',
          Urgent: 'Urgent',
        },
      },
      labels: {
        [`Create ${projectEntity}`]: `Create ${rawConfig.projectLabelSingular || 'Project'}`,
        'Task & Effort Tracking': 'Task & Effort Tracking',
        'Project Files': 'Project Files',
      },
      presetFilters: {
        active: 'Active',
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/i18n/en_US/${taskEntity}.json`,
    language: 'json',
    summary: `English labels for ${taskEntity} fields, parent Project panels, and status choices.`,
    content: prettyJson({
      fields: {
        name: 'Task Name',
        status: 'Status',
        priority: 'Priority',
        startDate: 'Start Date',
        dueDate: 'Due Date',
        estimatedHours: 'Estimated Hours',
        ...(enableMilestones ? { isMilestone: 'Milestone' } : {}),
        ...(enableTimeTracking
          ? {
              loggedHours: 'Logged Hours',
              isBillable: 'Billable',
              hourlyRate: 'Hourly Rate',
            }
          : {}),
        description: 'Description',
        attachments: 'Attachments',
        project: rawConfig.projectLabelSingular || 'Project',
        assignedUser: 'Assigned Team Member',
        teams: 'Teams',
      },
      links: {
        project: rawConfig.projectLabelSingular || 'Project',
        documents: 'Task Documents',
        assignedUser: 'Assigned Team Member',
        teams: 'Teams',
      },
      options: {
        status: taskStatusLabels,
        priority: {
          Low: 'Low',
          Normal: 'Normal',
          High: 'High',
          Urgent: 'Urgent',
        },
      },
      labels: {
        [`Create ${taskEntity}`]: `Add ${rawConfig.taskLabelSingular || 'Project Task'}`,
        'Project Stream': `${rawConfig.projectLabelSingular || 'Project'} Stream`,
        'Project Documents': `${rawConfig.projectLabelSingular || 'Project'} Documents`,
      },
      presetFilters: {
        open: 'Open Tasks',
        overdue: 'Overdue',
        completed: 'Completed',
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/i18n/en_US/Document.json`,
    language: 'json',
    summary: `English labels for inverse ${projectEntity} and ${taskEntity} links on Document records.`,
    content: prettyJson({
      links: {
        projects: rawConfig.projectLabelPlural || 'Projects',
        projectTasks: rawConfig.taskLabelPlural || 'Project Tasks',
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/i18n/en_US/Global.json`,
    language: 'json',
    summary: 'Global navigation scope labels (singular and plural entity names).',
    content: prettyJson({
      scopeNames: {
        [projectEntity]: rawConfig.projectLabelSingular || 'Project',
        [taskEntity]: rawConfig.taskLabelSingular || 'Project Task',
      },
      scopeNamesPlural: {
        [projectEntity]: rawConfig.projectLabelPlural || 'Projects',
        [taskEntity]: rawConfig.taskLabelPlural || 'Project Tasks',
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/i18n/en_US/User.json`,
    language: 'json',
    summary: 'Labels for the inverse links on the User record.',
    content: prettyJson({
      links: {
        assignedProjects: `Assigned ${rawConfig.projectLabelPlural || 'Projects'}`,
        assignedProjectTasks: `Assigned ${rawConfig.taskLabelPlural || 'Project Tasks'}`,
      },
    }),
  });

  // 11. PHP Entity, Controller, and Repository Classes
  files.push({
    path: `${basePath}/Entities/${projectEntity}.php`,
    language: 'php',
    summary: `ORM Entity class for ${projectEntity}.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Entities;

use Espo\\Core\\Templates\\Entities\\Base;

class ${projectEntity} extends Base
{
    public const ENTITY_TYPE = '${projectEntity}';
}
`,
  });

  files.push({
    path: `${basePath}/Entities/${taskEntity}.php`,
    language: 'php',
    summary: `ORM Entity class for ${taskEntity}.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Entities;

use Espo\\Core\\Templates\\Entities\\Base;

class ${taskEntity} extends Base
{
    public const ENTITY_TYPE = '${taskEntity}';
}
`,
  });

  files.push({
    path: `${basePath}/Controllers/${projectEntity}.php`,
    language: 'php',
    summary: `REST API controller for ${projectEntity} extending EspoCRM RecordBase.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Controllers;

use Espo\\Core\\Controllers\\RecordBase;

class ${projectEntity} extends RecordBase
{
}
`,
  });

  files.push({
    path: `${basePath}/Controllers/${taskEntity}.php`,
    language: 'php',
    summary: `REST API controller for ${taskEntity} extending EspoCRM RecordBase.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Controllers;

use Espo\\Core\\Controllers\\RecordBase;

class ${taskEntity} extends RecordBase
{
}
`,
  });

  files.push({
    path: `${basePath}/Repositories/${projectEntity}.php`,
    language: 'php',
    summary: `RDB Repository class for ${projectEntity}.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Repositories;

use Espo\\Core\\Templates\\Repositories\\Base;

class ${projectEntity} extends Base
{
}
`,
  });

  files.push({
    path: `${basePath}/Repositories/${taskEntity}.php`,
    language: 'php',
    summary: `RDB Repository class for ${taskEntity}.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Repositories;

use Espo\\Core\\Templates\\Repositories\\Base;

class ${taskEntity} extends Base
{
}
`,
  });

  // 11b. SelectBuilder Primary Filter classes for quick list/sub-panel filtering
  const closedTaskStatuses = Array.from(
    new Set([
      completedStatus,
      ...statuses.filter((s) => s.toLowerCase().includes('defer') || s.toLowerCase().includes('cancel')),
    ])
  );
  const closedTaskPhpArray = closedTaskStatuses
    .map((s) => `'${s.replace(/'/g, "\\'")}'`)
    .join(', ');

  files.push({
    path: `${basePath}/Classes/Select/${projectEntity}/PrimaryFilters/Active.php`,
    language: 'php',
    summary: `Primary filter showing active ${projectEntity} records (excludes Completed and Cancelled).`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Classes\\Select\\${projectEntity}\\PrimaryFilters;

use Espo\\Core\\Select\\Primary\\Filter;
use Espo\\ORM\\Query\\SelectBuilder;

class Active implements Filter
{
    public function apply(SelectBuilder $queryBuilder): void
    {
        $queryBuilder->where([
            'status!=' => ['Completed', 'Cancelled'],
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Classes/Select/${taskEntity}/PrimaryFilters/Open.php`,
    language: 'php',
    summary: `Primary filter showing open ${taskEntity} items that still need completion.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Classes\\Select\\${taskEntity}\\PrimaryFilters;

use Espo\\Core\\Select\\Primary\\Filter;
use Espo\\ORM\\Query\\SelectBuilder;

class Open implements Filter
{
    public function apply(SelectBuilder $queryBuilder): void
    {
        $queryBuilder->where([
            'status!=' => [${closedTaskPhpArray}],
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Classes/Select/${taskEntity}/PrimaryFilters/Overdue.php`,
    language: 'php',
    summary: `Primary filter showing overdue ${taskEntity} items (past dueDate and not closed).`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Classes\\Select\\${taskEntity}\\PrimaryFilters;

use Espo\\Core\\Select\\Primary\\Filter;
use Espo\\ORM\\Query\\SelectBuilder;

class Overdue implements Filter
{
    public function apply(SelectBuilder $queryBuilder): void
    {
        $today = date('Y-m-d');

        $queryBuilder->where([
            'status!=' => [${closedTaskPhpArray}],
            'dueDate!=' => null,
            'dueDate<' => $today,
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Classes/Select/${taskEntity}/PrimaryFilters/Completed.php`,
    language: 'php',
    summary: `Primary filter showing completed ${taskEntity} records.`,
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Classes\\Select\\${taskEntity}\\PrimaryFilters;

use Espo\\Core\\Select\\Primary\\Filter;
use Espo\\ORM\\Query\\SelectBuilder;

class Completed implements Filter
{
    public function apply(SelectBuilder $queryBuilder): void
    {
        $queryBuilder->where([
            'status' => '${completedStatus.replace(/'/g, "\\'")}',
        ]);
    }
}
`,
  });

  // 12. PHP AfterSave / AfterRemove Hook: Rollups, Collaborator Auto-Sync, and Activity Feed
  if (rawConfig.enableProgressHook || enableCollaboratorSync || enableActivityPosts) {
    const escapedCompleted = completedStatus.replace(/'/g, "\\'");

    files.push({
      path: `${basePath}/Hooks/${taskEntity}/UpdateProjectProgress.php`,
      language: 'php',
      summary: `Syncs task assignees as ${projectEntity} Collaborators, recalculates task/hour/overdue rollups, and posts Stream updates.`,
      content: `<?php

namespace Espo\\Modules\\${moduleName}\\Hooks\\${taskEntity};

use Espo\\Core\\Hook\\Hook\\AfterRemove;
use Espo\\Core\\Hook\\Hook\\AfterSave;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\ORM\\Entity;
use Espo\\ORM\\EntityManager;
use Espo\\ORM\\Repository\\Option\\RemoveOptions;
use Espo\\ORM\\Repository\\Option\\SaveOptions;
use Throwable;

class UpdateProjectProgress implements AfterSave, AfterRemove
{
    private const COMPLETED_STATUS = '${escapedCompleted}';
    private const CLOSED_STATUSES = [${closedTaskPhpArray}];

    public function __construct(private readonly EntityManager $entityManager)
    {
    }

    public function afterSave(Entity $entity, SaveOptions $options): void
    {
        $projectId = $entity->get('projectId');
        if (is_string($projectId) && $projectId !== '') {
            ${enableCollaboratorSync ? '$this->syncCollaborator($projectId, $entity);' : ''}
            ${rawConfig.enableProgressHook ? '$this->recalculateProject($projectId);' : ''}
            ${enableActivityPosts && rawConfig.enableStream ? '$this->postStreamActivity($projectId, $entity);' : ''}
        }

        if ($entity->isAttributeChanged('projectId')) {
            $previousProjectId = $entity->getFetched('projectId');
            if (is_string($previousProjectId) && $previousProjectId !== '') {
                ${rawConfig.enableProgressHook ? '$this->recalculateProject($previousProjectId);' : ''}
            }
        }
    }

    public function afterRemove(Entity $entity, RemoveOptions $options): void
    {
        $projectId = $entity->get('projectId');
        if (is_string($projectId) && $projectId !== '') {
            ${rawConfig.enableProgressHook ? '$this->recalculateProject($projectId);' : ''}
        }
    }
${
  enableCollaboratorSync
    ? `
    private function syncCollaborator(string $projectId, Entity $task): void
    {
        $project = $this->entityManager->getEntityById('${projectEntity}', $projectId);
        if (!$project) {
            return;
        }

        $collaboratorsRelation = $this->entityManager->getRelation($project, 'collaborators');
        $candidateUserIds = [];

        $taskAssigneeId = $task->get('assignedUserId');
        if (is_string($taskAssigneeId) && $taskAssigneeId !== '') {
            $candidateUserIds[] = $taskAssigneeId;
        }

        $projectLeadId = $project->get('assignedUserId');
        if (is_string($projectLeadId) && $projectLeadId !== '') {
            $candidateUserIds[] = $projectLeadId;
        }

        foreach (array_unique($candidateUserIds) as $userId) {
            try {
                if (!$collaboratorsRelation->isRelatedById($userId)) {
                    $collaboratorsRelation->relateById($userId);
                }
            } catch (Throwable) {
                // Ignore if user record was removed or inaccessible
            }
        }
    }
`
    : ''
}${
  rawConfig.enableProgressHook
    ? `
    private function recalculateProject(string $projectId): void
    {
        $project = $this->entityManager->getEntityById('${projectEntity}', $projectId);
        if (!$project) {
            return;
        }

        $selectFields = ['id', 'status', 'dueDate', 'estimatedHours'];
        ${enableMilestones ? "$selectFields[] = 'isMilestone';" : ''}
        ${enableTimeTracking ? "$selectFields[] = 'loggedHours';\n        $selectFields[] = 'isBillable';\n        $selectFields[] = 'hourlyRate';" : ''}

        $tasks = $this->entityManager
            ->getRDBRepository('${taskEntity}')
            ->select($selectFields)
            ->where(['projectId' => $projectId])
            ->find();

        $total = 0;
        $open = 0;
        $completed = 0;
        $overdue = 0;
        $totalHours = 0.0;
        $milestoneCount = 0;
        $completedMilestones = 0;
        $totalLoggedHours = 0.0;
        $totalBillableAmount = 0.0;
        $today = date('Y-m-d');

        foreach ($tasks as $task) {
            $total++;
            $status = (string) $task->get('status');
            $isCompleted = $status === self::COMPLETED_STATUS;
            $isClosed = in_array($status, self::CLOSED_STATUSES, true);

            if ($isCompleted) {
                $completed++;
            }

            if (!$isClosed) {
                $open++;
                $dueDate = $task->get('dueDate');
                if (is_string($dueDate) && $dueDate !== '' && $dueDate < $today) {
                    $overdue++;
                }
            }

            $hours = $task->get('estimatedHours');
            if (is_numeric($hours)) {
                $totalHours += (float) $hours;
            }
${
  enableMilestones
    ? `
            if ($task->get('isMilestone')) {
                $milestoneCount++;
                if ($isCompleted) {
                    $completedMilestones++;
                }
            }`
    : ''
}${
  enableTimeTracking
    ? `
            $logged = $task->get('loggedHours');
            if (is_numeric($logged)) {
                $loggedFloat = (float) $logged;
                $totalLoggedHours += $loggedFloat;
                $isBillable = $task->get('isBillable');
                if ($isBillable === null || (bool) $isBillable) {
                    $rate = $task->get('hourlyRate');
                    $effectiveRate = is_numeric($rate) ? (float) $rate : ${defaultHourlyRate.toFixed(2)};
                    $totalBillableAmount += $loggedFloat * $effectiveRate;
                }
            }`
    : ''
}
        }

        $progress = $total > 0 ? (int) round(($completed / $total) * 100) : 0;

        $updateData = [
            'totalTasks' => $total,
            'openTasks' => $open,
            'completedTasks' => $completed,
            'overdueTasks' => $overdue,
            'totalEstimatedHours' => round($totalHours, 2),
            'progress' => $progress,
        ];
        ${enableMilestones ? "$updateData['milestoneCount'] = $milestoneCount;\n        $updateData['completedMilestones'] = $completedMilestones;" : ''}
        ${enableTimeTracking ? "$updateData['totalLoggedHours'] = round($totalLoggedHours, 2);\n        $updateData['totalBillableAmount'] = round($totalBillableAmount, 2);" : ''}

        $project->set($updateData);

        $this->entityManager->saveEntity($project, [SaveOption::SILENT => true]);
    }
`
    : ''
}${
  enableActivityPosts && rawConfig.enableStream
    ? `
    private function postStreamActivity(string $projectId, Entity $task): void
    {
        $taskName = trim((string) $task->get('name'));
        if ($taskName === '') {
            return;
        }

        $messages = [];
        $assigneeName = null;
        $assigneeId = $task->get('assignedUserId');
        if (is_string($assigneeId) && $assigneeId !== '') {
            $user = $this->entityManager->getEntityById('User', $assigneeId);
            if ($user) {
                $assigneeName = (string) ($user->get('name') ?: $user->get('userName'));
            }
        }

        if ($task->isNew()) {
            $suffix = $assigneeName ? " (assigned to {$assigneeName})" : '';
            $messages[] = "Added task **{$taskName}**{$suffix}.";
        } else {
            if ($task->isAttributeChanged('assignedUserId') && $assigneeName) {
                $messages[] = "Assigned task **{$taskName}** to **{$assigneeName}** (added as Collaborator).";
            }
            if ($task->isAttributeChanged('status')) {
                $status = (string) $task->get('status');
                if ($status === self::COMPLETED_STATUS) {
                    $messages[] = "Completed task **{$taskName}**.";
                }
            }
        }

        if ($messages === []) {
            return;
        }

        try {
            $this->entityManager->createEntity('Note', [
                'type' => 'Post',
                'parentType' => '${projectEntity}',
                'parentId' => $projectId,
                'post' => implode(' ', $messages),
            ]);
        } catch (Throwable) {
            // Do not interrupt task saves if stream note creation is restricted
        }
    }
`
    : ''
}}
`,
    });
  }

  // 12b. Frontend Panel Views on ProjectTask for Parent Project Stream & Project Documents
  if (enableTaskStreamPanels) {
    if (rawConfig.enableStream) {
      files.push({
        path: `${clientViewBase}/project-stream.js`,
        language: 'javascript',
        summary: `Renders the parent ${projectEntity} Activity Stream directly inside a ${taskEntity} detail page.`,
        content: `define('custom:views/${kebabModule}/${taskPanelKebab}/panels/project-stream', ['views/record/panels/bottom'], (BottomPanelView) => {
    return class extends BottomPanelView {
        templateContent = \`
            <div class="project-stream-meta small text-muted" style="margin-bottom: 10px;"></div>
            <div class="project-stream-host"></div>
        \`;

        setup() {
            super.setup();
            this.listenTo(this.model, 'change:projectId', () => {
                this.loadParentStream();
            });
        }

        afterRender() {
            super.afterRender();
            this.loadParentStream();
        }

        loadParentStream() {
            const projectId = this.model.get('projectId');
            const projectName = this.model.get('projectName') || 'Parent ${rawConfig.projectLabelSingular || 'Project'}';
            const $meta = this.$el.find('.project-stream-meta');
            const $host = this.$el.find('.project-stream-host');

            this.clearView('projectStreamInner');

            if (!projectId) {
                $meta.empty();
                $host.html('<p class="text-muted small">Link this task to a ${rawConfig.projectLabelSingular || 'Project'} to view and post in the ${rawConfig.projectLabelSingular || 'Project'} Stream.</p>');
                return;
            }

            const safeName = this.getHelper().escapeString(projectName);
            $meta.html(
                'Showing live stream from <strong><a href="#${projectEntity}/view/' +
                encodeURIComponent(projectId) +
                '">' + safeName + '</a></strong>'
            );
            $host.html('<p class="text-muted small">Loading ${rawConfig.projectLabelSingular || 'Project'} stream...</p>');

            this.getModelFactory().create('${projectEntity}', (projectModel) => {
                projectModel.id = projectId;
                projectModel.fetch().then(() => {
                    if (this.isRemoved()) return;
                    $host.empty();
                    this.createView('projectStreamInner', 'views/stream/panel', {
                        model: projectModel,
                        scope: '${projectEntity}',
                        el: this.getSelector() + ' .project-stream-host',
                    }, (view) => {
                        view.render();
                    });
                }).catch(() => {
                    if (this.isRemoved()) return;
                    $host.html('<p class="text-muted small">Unable to load ${rawConfig.projectLabelSingular || 'Project'} Stream. Ensure you are a Collaborator or have Read access to this ${rawConfig.projectLabelSingular || 'Project'}.</p>');
                });
            });
        }
    };
});
`,
      });
    }

    files.push({
      path: `${clientViewBase}/project-documents.js`,
      language: 'javascript',
      summary: `Renders the parent ${projectEntity} Documents panel directly inside a ${taskEntity} detail page.`,
      content: `define('custom:views/${kebabModule}/${taskPanelKebab}/panels/project-documents', ['views/record/panels/bottom'], (BottomPanelView) => {
    return class extends BottomPanelView {
        templateContent = \`
            <div class="project-docs-meta small text-muted" style="margin-bottom: 10px;"></div>
            <div class="project-docs-host"></div>
        \`;

        setup() {
            super.setup();
            this.listenTo(this.model, 'change:projectId', () => {
                this.loadParentDocuments();
            });
        }

        afterRender() {
            super.afterRender();
            this.loadParentDocuments();
        }

        loadParentDocuments() {
            const projectId = this.model.get('projectId');
            const projectName = this.model.get('projectName') || 'Parent ${rawConfig.projectLabelSingular || 'Project'}';
            const $meta = this.$el.find('.project-docs-meta');
            const $host = this.$el.find('.project-docs-host');

            this.clearView('projectDocsInner');

            if (!projectId) {
                $meta.empty();
                $host.html('<p class="text-muted small">Link this task to a ${rawConfig.projectLabelSingular || 'Project'} to access ${rawConfig.projectLabelSingular || 'Project'} Documents.</p>');
                return;
            }

            const safeName = this.getHelper().escapeString(projectName);
            $meta.html(
                'Shared Documents on <strong><a href="#${projectEntity}/view/' +
                encodeURIComponent(projectId) +
                '">' + safeName + '</a></strong>'
            );
            $host.html('<p class="text-muted small">Loading ${rawConfig.projectLabelSingular || 'Project'} documents...</p>');

            this.getModelFactory().create('${projectEntity}', (projectModel) => {
                projectModel.id = projectId;
                projectModel.fetch().then(() => {
                    if (this.isRemoved()) return;
                    $host.empty();
                    this.createView('projectDocsInner', 'views/record/panels/relationship', {
                        model: projectModel,
                        panelName: 'documents',
                        defs: {
                            name: 'documents',
                            label: 'Documents',
                            layout: 'listSmall',
                            create: true,
                            select: true,
                        },
                        el: this.getSelector() + ' .project-docs-host',
                    }, (view) => {
                        view.render();
                    });
                }).catch(() => {
                    if (this.isRemoved()) return;
                    $host.html('<p class="text-muted small">Unable to load ${rawConfig.projectLabelSingular || 'Project'} Documents. Ensure you are a Collaborator or have Read access to this ${rawConfig.projectLabelSingular || 'Project'}.</p>');
                });
            });
        }
    };
});
`,
    });
  }

  // 12c. Shared Timeline / Gantt Renderer + Project/Task List Timeline + Project Tasks Panel Toggle
  const safeDefaultStatus = defaultStatus.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeCompletedStatus = completedStatus.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeProjectSingular = (rawConfig.projectLabelSingular || 'Project').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeProjectPlural = (rawConfig.projectLabelPlural || 'Projects').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeTaskSingular = (rawConfig.taskLabelSingular || 'Task').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeTaskPlural = (rawConfig.taskLabelPlural || 'Tasks').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  files.push({
    path: `files/client/custom/src/views/${kebabModule}/timeline/renderer.js`,
    language: 'javascript',
    summary: 'Shared Gantt/Timeline chart renderer used inside Project detail panels and Project/Task list views.',
    content: buildEspoTimelineRendererModule({
      kebabModule,
      completedStatus,
      projectEntity,
      taskEntity,
    }),
  });

  files.push({
    path: `files/client/custom/src/views/${kebabModule}/${projectPanelKebab}/list.js`,
    language: 'javascript',
    summary: `Adds a Projects Timeline / Gantt view button and interactive schedule panel to the ${projectEntity} list view.`,
    content: buildEspoTimelineListView({
      viewId: `custom:views/${kebabModule}/${projectPanelKebab}/list`,
      rendererId: `custom:views/${kebabModule}/timeline/renderer`,
      mode: 'projects',
      projectEntity,
      taskEntity,
      completedStatus,
      projectLabelSingular: rawConfig.projectLabelSingular || 'Project',
      projectLabelPlural: rawConfig.projectLabelPlural || 'Projects',
      taskLabelPlural: rawConfig.taskLabelPlural || 'Project Tasks',
      defaultProjectFilter: 'all',
    }),
  });

  files.push({
    path: `files/client/custom/src/views/${kebabModule}/${taskPanelKebab}/list.js`,
    language: 'javascript',
    summary: `Adds a Timeline / Gantt view button and interactive task schedule panel to the ${taskEntity} list view.`,
    content: buildEspoTimelineListView({
      viewId: `custom:views/${kebabModule}/${taskPanelKebab}/list`,
      rendererId: `custom:views/${kebabModule}/timeline/renderer`,
      mode: 'tasks',
      projectEntity,
      taskEntity,
      completedStatus,
      projectLabelSingular: rawConfig.projectLabelSingular || 'Project',
      projectLabelPlural: rawConfig.projectLabelPlural || 'Projects',
      taskLabelPlural: rawConfig.taskLabelPlural || 'Project Tasks',
      defaultProjectFilter: 'all',
    }),
  });

  files.push({
    path: `${projectClientPanelBase}/project-tasks.js`,
    language: 'javascript',
    summary: `Adds an inline Add & Assign Task bar and List | Cards | Calendar | Timeline switcher directly inside the ${projectEntity} detail panel.`,
    content: `define('custom:views/${kebabModule}/${projectPanelKebab}/panels/project-tasks', ['views/record/panels/relationship', 'custom:views/${kebabModule}/timeline/renderer'], (RelationshipPanelView, TimelineRenderer) => {
    const TASK_STATUSES = ${JSON.stringify(statuses)};

    return class extends RelationshipPanelView {
        setup() {
            super.setup();
            this._quickUsers = null;
            this._loadingQuickUsers = false;
            this._submittingQuickTask = false;
            this._viewMode = 'list';
            this._panelTasks = null;
            this._loadingPanelTasks = false;
            this._panelTasksError = '';
            this._filterPreset = 'all';
            this._filterSearch = '';
            this._filterAssignee = 'all';
            this._bulkOpen = false;
            const now = new Date();
            this._calendarYear = now.getFullYear();
            this._calendarMonth = now.getMonth();
            this._calendarAutoJumped = false;
            if (this.model) {
                this.listenTo(this.model, 'after:relate', () => {
                    this._panelTasks = null;
                    if (this._viewMode !== 'list') {
                        this.loadPanelTasks(true);
                    }
                });
            }
        }

        afterRender() {
            super.afterRender();
            this.mountQuickAssignBar();
            try {
                this.mountViewModeToggle();
                this.applyViewMode();
            } catch (err) {
                if (typeof console !== 'undefined' && console.error) {
                    console.error('[ProjectTasksPanel] Failed to mount view toggle:', err);
                }
                // Always keep native relationship list visible if custom view toggle fails
                this._viewMode = 'list';
                this.$el.find('.list-container').css('display', '');
            }
        }

        getEscFn() {
            return (val) => this.getHelper().escapeString(String(val ?? ''));
        }

        getTodayIso() {
            const d = new Date();
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return y + '-' + m + '-' + day;
        }

        refreshAfterTaskChange() {
            const listView = typeof this.getView === 'function' ? this.getView('list') : null;
            const targetCollection = (listView && listView.collection) || this.collection;

            const refreshes = [];
            if (targetCollection && typeof targetCollection.fetch === 'function') {
                refreshes.push(targetCollection.fetch());
            } else if (typeof this.actionRefresh === 'function') {
                this.actionRefresh();
            }
            if (this.model && typeof this.model.fetch === 'function') {
                refreshes.push(this.model.fetch());
            }
            this._panelTasks = null;
            if (this._viewMode !== 'list') {
                refreshes.push(this.loadPanelTasks(true));
            }
            return Promise.allSettled(refreshes);
        }

        openCreateTaskModal(defaultDueDate) {
            if (!this.model || !this.model.id) return;
            if (!this.getAcl().check('${taskEntity}', 'create')) {
                Espo.Ui.error('You do not have permission to create ${safeTaskPlural.toLowerCase()}.');
                return;
            }

            const attributes = {
                projectId: this.model.id,
                projectName: this.model.get('name') || '',
                status: '${safeDefaultStatus}',
            };
            const teamsIds = this.model.get('teamsIds');
            const teamsNames = this.model.get('teamsNames');
            if (Array.isArray(teamsIds) && teamsIds.length > 0) {
                attributes.teamsIds = teamsIds;
                if (teamsNames && typeof teamsNames === 'object') {
                    attributes.teamsNames = teamsNames;
                }
            }
            if (defaultDueDate && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(defaultDueDate))) {
                attributes.dueDate = String(defaultDueDate);
            }

            const viewName = this.getMetadata().get('clientDefs.${taskEntity}.modalViews.edit') || 'views/modals/edit';

            Espo.Ui.notify(this.translate('loading', 'messages'));
            this.createView('quickCreate', viewName, {
                scope: '${taskEntity}',
                attributes: attributes,
                relate: {
                    model: this.model,
                    link: 'project',
                },
            }, (view) => {
                view.render();
                Espo.Ui.notify(false);
                this.listenToOnce(view, 'after:save', () => {
                    view.close();
                    Espo.Ui.success('${safeTaskSingular} created in ' + (this.model.get('name') || '${safeProjectSingular}'));
                    this.refreshAfterTaskChange();
                });
            });
        }

        getWeekAheadIso() {
            const d = new Date();
            d.setDate(d.getDate() + 7);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return y + '-' + m + '-' + day;
        }

        getFilteredPanelTasks() {
            const all = Array.isArray(this._panelTasks) ? this._panelTasks : [];
            const today = this.getTodayIso();
            const weekAhead = this.getWeekAheadIso();
            const preset = this._filterPreset || 'all';
            const q = String(this._filterSearch || '').trim().toLowerCase();
            const assignee = this._filterAssignee || 'all';

            return all.filter((t) => {
                const status = String(t.status || '');
                const isDone = status === '${safeCompletedStatus}';
                const due = t.dueDate ? String(t.dueDate).slice(0, 10) : '';
                if (preset === 'open' && isDone) return false;
                if (preset === 'overdue' && (isDone || !due || due >= today)) return false;
                if (preset === 'dueSoon' && (isDone || !due || due < today || due > weekAhead)) return false;
                if (preset === 'milestones' && !t.isMilestone) return false;
                if (assignee !== 'all' && String(t.assignedUserId || '') !== assignee) return false;
                if (q) {
                    const hay = (String(t.name || '') + ' ' + String(t.description || '') + ' ' + String(t.assignedUserName || '')).toLowerCase();
                    if (hay.indexOf(q) === -1) return false;
                }
                return true;
            });
        }

        parseBulkChecklist(raw, defaultDueDate) {
            const out = [];
            String(raw || '').split(/\\r?\\n/).forEach((rawLine) => {
                let line = rawLine.trim();
                if (!line) return;
                line = line.replace(/^(?:[-*•]|\\d+[.)])\\s*/, '').replace(/^\\[[ xX]?\\]\\s*/, '').trim();
                if (!line) return;

                let priority = 'Normal';
                if (/!(?:urgent|p0|critical)\\b/i.test(line)) {
                    priority = 'Urgent';
                    line = line.replace(/!(?:urgent|p0|critical)\\b/ig, '');
                } else if (/!(?:high|p1)\\b/i.test(line)) {
                    priority = 'High';
                    line = line.replace(/!(?:high|p1)\\b/ig, '');
                } else if (/!(?:low|p3)\\b/i.test(line)) {
                    priority = 'Low';
                    line = line.replace(/!(?:low|p3)\\b/ig, '');
                } else if (/!(?:normal|med|medium|p2)\\b/i.test(line)) {
                    priority = 'Normal';
                    line = line.replace(/!(?:normal|med|medium|p2)\\b/ig, '');
                }

                let isMilestone = false;
                if (/#milestone\\b/i.test(line)) {
                    isMilestone = true;
                    line = line.replace(/#milestone\\b/ig, '');
                }

                let dueDate = defaultDueDate || '';
                const dateMatch = line.match(/\\b(\\d{4}-\\d{2}-\\d{2})\\b/);
                if (dateMatch) {
                    dueDate = dateMatch[1];
                    line = line.replace(dateMatch[0], '');
                }

                let estimatedHours = isMilestone ? 2 : 4;
                const hoursMatch = line.match(/\\b(\\d+(?:\\.\\d+)?)\\s*h(?:rs?|ours?)?\\b/i);
                if (hoursMatch) {
                    const parsedH = parseFloat(hoursMatch[1]);
                    estimatedHours = isNaN(parsedH) ? 0 : Math.max(0, parsedH);
                    line = line.replace(hoursMatch[0], '');
                }

                const name = line.replace(/\\s+/g, ' ').trim();
                if (!name) return;
                out.push({
                    name: name,
                    priority: priority,
                    isMilestone: isMilestone,
                    estimatedHours: estimatedHours,
                    dueDate: dueDate,
                });
            });
            return out;
        }

        mountViewModeToggle() {
            if (!this.model || !this.model.id) return;
            if (this.$el.find('.project-task-view-toggle').length > 0) return;

            const canCreate = this.getAcl().check('${taskEntity}', 'create');
            const bulkBtnHtml = canCreate
                ? '<button type="button" class="btn btn-default btn-xs task-bulk-toggle"><span class="fas fa-tasks" style="margin-right:4px;"></span>Bulk Add</button>'
                : '';
            const createBtnHtml = canCreate
                ? '<button type="button" class="btn btn-primary btn-xs task-create-in-project"><span class="fas fa-plus" style="margin-right:4px;"></span>Create ${safeTaskSingular}</button>'
                : '';

            const $toggle = $(
                '<div class="project-task-view-toggle" data-panel-version="1.8.0" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
                    '<div class="btn-group btn-group-xs" role="group" aria-label="Task view mode">' +
                        '<button type="button" class="btn btn-default task-mode-btn" data-mode="list"><span class="fas fa-list" style="margin-right:4px;"></span>List</button>' +
                        '<button type="button" class="btn btn-default task-mode-btn" data-mode="cards"><span class="fas fa-th-large" style="margin-right:4px;"></span>Cards</button>' +
                        '<button type="button" class="btn btn-default task-mode-btn" data-mode="calendar"><span class="fas fa-calendar-alt" style="margin-right:4px;"></span>Calendar</button>' +
                        '<button type="button" class="btn btn-default task-mode-btn" data-mode="timeline"><span class="fas fa-stream" style="margin-right:4px;"></span>Timeline</button>' +
                    '</div>' +
                    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                        '<button type="button" class="btn btn-default btn-xs task-custom-refresh" style="display:none;"><span class="fas fa-sync-alt" style="margin-right:4px;"></span>Refresh</button>' +
                        bulkBtnHtml +
                        createBtnHtml +
                    '</div>' +
                '</div>'
            );

            const $bulkWrap = $('<div class="project-bulk-add-wrap" style="display:none;margin-bottom:10px;padding:12px;border:1px solid var(--panel-border-color,#cbd5e1);border-radius:8px;background:var(--panel-bg,#f8fafc);"></div>');
            const $filterBar = $('<div class="project-custom-filter-bar" style="display:none;margin-bottom:10px;"></div>');
            const $wrap = $('<div class="project-custom-tasks-wrap" style="display:none;margin-bottom:8px;"></div>');

            const $listContainer = this.$el.find('.list-container');
            if ($listContainer.length > 0) {
                $toggle.insertBefore($listContainer);
                $bulkWrap.insertAfter($toggle);
                $filterBar.insertAfter($bulkWrap);
                $wrap.insertAfter($listContainer);
            } else {
                const $quickBar = this.$el.find('.quick-assign-task-bar');
                if ($quickBar.length > 0) {
                    $toggle.insertAfter($quickBar);
                    $bulkWrap.insertAfter($toggle);
                    $filterBar.insertAfter($bulkWrap);
                    $wrap.insertAfter($filterBar);
                } else {
                    this.$el.prepend($wrap);
                    this.$el.prepend($filterBar);
                    this.$el.prepend($bulkWrap);
                    this.$el.prepend($toggle);
                }
            }

            $toggle.find('.task-mode-btn').on('click', (e) => {
                const rawMode = String($(e.currentTarget).attr('data-mode') || 'list');
                const mode = ['list', 'cards', 'calendar', 'timeline'].includes(rawMode) ? rawMode : 'list';
                if (mode === this._viewMode) return;
                this._viewMode = mode;
                this.applyViewMode();
                if (mode !== 'list') {
                    this.loadPanelTasks(false);
                }
            });

            $toggle.find('.task-custom-refresh').on('click', () => {
                this.loadPanelTasks(true);
            });

            $toggle.find('.task-create-in-project').on('click', () => {
                this.openCreateTaskModal();
            });

            $toggle.find('.task-bulk-toggle').on('click', () => {
                this._bulkOpen = !this._bulkOpen;
                this.renderBulkDrawer($bulkWrap);
            });
        }

        renderBulkDrawer($bulkWrap) {
            if (!$bulkWrap || !$bulkWrap.length) return;
            if (!this._bulkOpen) {
                $bulkWrap.hide().empty();
                return;
            }
            const esc = this.getEscFn();
            const currentUser = this.getUser();
            const currentUserId = currentUser ? (currentUser.id || '') : '';
            const currentUserName = currentUser ? (currentUser.get('name') || currentUser.get('userName') || 'Me') : 'Me';
            const users = Array.isArray(this._quickUsers) && this._quickUsers.length > 0
                ? this._quickUsers
                : (currentUserId ? [{ id: currentUserId, name: currentUserName }] : []);

            let userOpts = '<option value="">Unassigned</option>';
            users.forEach((u) => {
                const sel = u.id === currentUserId ? ' selected' : '';
                userOpts += '<option value="' + esc(u.id) + '"' + sel + '>' + esc(u.name || u.userName || u.id) + '</option>';
            });

            $bulkWrap.html(
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
                    '<div><strong style="font-size:12.5px;">Bulk Add ${safeTaskPlural} from Checklist</strong>' +
                    '<div style="font-size:11px;opacity:0.7;">Paste one task per line. Optional tags: <code>!urgent</code>, <code>!high</code>, <code>!low</code>, <code>#milestone</code>, <code>4h</code>, <code>YYYY-MM-DD</code></div></div>' +
                    '<button type="button" class="btn btn-default btn-xs bulk-close-btn">&times;</button>' +
                '</div>' +
                '<textarea class="form-control input-sm bulk-checklist-input" rows="4" placeholder="- Finalize sitemap !high 2h&#10;- Design homepage hero !urgent #milestone ' + esc(this.getWeekAheadIso()) + '&#10;- QA mobile layout 4h" style="font-family:monospace;font-size:11.5px;margin-bottom:8px;"></textarea>' +
                '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
                    '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
                        '<select class="form-control input-sm bulk-assignee-sel" style="width:170px;">' + userOpts + '</select>' +
                        '<input type="date" class="form-control input-sm bulk-due-input" value="' + esc(this.getWeekAheadIso()) + '" style="width:145px;" title="Default Due Date">' +
                        '<span class="bulk-preview-count" style="font-size:11.5px;opacity:0.75;">0 tasks detected</span>' +
                    '</div>' +
                    '<button type="button" class="btn btn-primary btn-xs bulk-submit-btn" disabled>Create All Tasks</button>' +
                '</div>'
            ).show();

            const $ta = $bulkWrap.find('.bulk-checklist-input');
            const $due = $bulkWrap.find('.bulk-due-input');
            const $assignee = $bulkWrap.find('.bulk-assignee-sel');
            const $count = $bulkWrap.find('.bulk-preview-count');
            const $submit = $bulkWrap.find('.bulk-submit-btn');

            const updatePreview = () => {
                const parsed = this.parseBulkChecklist($ta.val(), String($due.val() || ''));
                $count.text(parsed.length + (parsed.length === 1 ? ' task detected' : ' tasks detected'));
                $submit.prop('disabled', parsed.length === 0);
            };

            $ta.on('input', updatePreview);
            $due.on('change', updatePreview);

            $bulkWrap.find('.bulk-close-btn').on('click', () => {
                this._bulkOpen = false;
                $bulkWrap.hide().empty();
            });

            $submit.on('click', () => {
                const items = this.parseBulkChecklist($ta.val(), String($due.val() || ''));
                if (items.length === 0) return;

                const assignedUserId = String($assignee.val() || '').trim();
                const assignedUserName = assignedUserId ? $assignee.find('option:selected').text().trim() : '';
                const teamsIds = this.model.get('teamsIds');
                const teamsNames = this.model.get('teamsNames');

                $submit.prop('disabled', true);
                $ta.prop('disabled', true);

                let created = 0;
                let failed = 0;
                const runNext = (idx) => {
                    if (idx >= items.length) {
                        this._bulkOpen = false;
                        $bulkWrap.hide().empty();
                        if (created > 0) {
                            Espo.Ui.success('Created ' + created + ' ${safeTaskPlural.toLowerCase()} in ' + (this.model.get('name') || '${safeProjectSingular}') + (failed > 0 ? ' (' + failed + ' failed)' : ''));
                            this.refreshAfterTaskChange();
                        } else {
                            Espo.Ui.error('Could not create tasks. Check required fields and permissions.');
                        }
                        return;
                    }
                    $submit.text('Creating ' + (idx + 1) + '/' + items.length + '...');
                    const item = items[idx];
                    const payload = {
                        name: item.name,
                        status: '${safeDefaultStatus}',
                        priority: item.priority,
                        estimatedHours: item.estimatedHours,
                        projectId: this.model.id,
                        projectName: this.model.get('name') || null,
                    };
                    ${enableMilestones ? 'if (item.isMilestone) payload.isMilestone = true;' : ''}
                    if (item.dueDate) payload.dueDate = item.dueDate;
                    if (assignedUserId) {
                        payload.assignedUserId = assignedUserId;
                        if (assignedUserName) payload.assignedUserName = assignedUserName;
                    }
                    if (Array.isArray(teamsIds) && teamsIds.length > 0) {
                        payload.teamsIds = teamsIds;
                        if (teamsNames && typeof teamsNames === 'object') payload.teamsNames = teamsNames;
                    }
                    Espo.Ajax.postRequest('${taskEntity}', payload).then(() => {
                        created++;
                    }).catch(() => {
                        failed++;
                    }).finally(() => {
                        if (!this.isRemoved()) runNext(idx + 1);
                    });
                };
                runNext(0);
            });

            $ta.trigger('focus');
        }

        renderFilterBar() {
            const $bar = this.$el.find('.project-custom-filter-bar');
            if (!$bar.length) return;
            if (this._viewMode === 'list' || !Array.isArray(this._panelTasks)) {
                $bar.hide();
                return;
            }
            const esc = this.getEscFn();
            const all = this._panelTasks;
            const today = this.getTodayIso();
            const weekAhead = this.getWeekAheadIso();
            let completed = 0;
            let overdue = 0;
            let dueSoon = 0;
            let milestones = 0;
            const assigneesMap = {};
            all.forEach((t) => {
                const isDone = String(t.status || '') === '${safeCompletedStatus}';
                const due = t.dueDate ? String(t.dueDate).slice(0, 10) : '';
                if (isDone) completed++;
                else if (due && due < today) overdue++;
                else if (due && due >= today && due <= weekAhead) dueSoon++;
                if (t.isMilestone) milestones++;
                if (t.assignedUserId) {
                    assigneesMap[String(t.assignedUserId)] = String(t.assignedUserName || t.assignedUserId);
                }
            });
            const pct = all.length > 0 ? Math.round((completed / all.length) * 100) : 0;

            const presets = [
                { id: 'all', label: 'All (' + all.length + ')' },
                { id: 'open', label: 'Open (' + (all.length - completed) + ')' },
                { id: 'overdue', label: 'Overdue (' + overdue + ')' },
                { id: 'dueSoon', label: 'Due 7d (' + dueSoon + ')' },
            ];
            ${enableMilestones ? "presets.push({ id: 'milestones', label: 'Milestones (' + milestones + ')' });" : ''}

            let presetHtml = '<div class="btn-group btn-group-xs">';
            presets.forEach((p) => {
                const cls = this._filterPreset === p.id ? 'btn-primary' : 'btn-default';
                presetHtml += '<button type="button" class="btn ' + cls + ' task-preset-btn" data-preset="' + esc(p.id) + '">' + esc(p.label) + '</button>';
            });
            presetHtml += '</div>';

            let assigneeOpts = '<option value="all">All Assignees</option>';
            Object.keys(assigneesMap).forEach((uid) => {
                const sel = this._filterAssignee === uid ? ' selected' : '';
                assigneeOpts += '<option value="' + esc(uid) + '"' + sel + '>' + esc(assigneesMap[uid]) + '</option>';
            });

            $bar.html(
                '<div style="display:flex;flex-direction:column;gap:7px;padding:8px 10px;border:1px solid var(--panel-border-color,#e2e8f0);border-radius:6px;background:var(--panel-bg,#f8fafc);">' +
                    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11.5px;">' +
                        '<strong style="font-variant-numeric:tabular-nums;">' + completed + '/' + all.length + ' done (' + pct + '%)</strong>' +
                        '<div style="flex:1;min-width:120px;height:6px;background:rgba(148,163,184,0.25);border-radius:3px;overflow:hidden;">' +
                            '<div style="height:100%;width:' + pct + '%;background:' + (pct === 100 ? '#10b981' : '#2563eb') + ';transition:width 0.2s;"></div>' +
                        '</div>' +
                        (overdue > 0 ? '<span style="color:#be123c;font-weight:600;font-variant-numeric:tabular-nums;">' + overdue + ' overdue</span>' : '') +
                    '</div>' +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                        presetHtml +
                        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                            '<input type="text" class="form-control input-sm task-filter-search" placeholder="Filter tasks..." value="' + esc(this._filterSearch || '') + '" style="height:26px;width:145px;font-size:11px;">' +
                            '<select class="form-control input-sm task-filter-assignee" style="height:26px;width:140px;font-size:11px;">' + assigneeOpts + '</select>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            ).show();

            $bar.find('.task-preset-btn').on('click', (e) => {
                this._filterPreset = String($(e.currentTarget).attr('data-preset') || 'all');
                this.renderActiveCustomView();
            });
            $bar.find('.task-filter-search').on('input', (e) => {
                this._filterSearch = String($(e.currentTarget).val() || '');
                const $wrap = this.$el.find('.project-custom-tasks-wrap');
                if (this._viewMode === 'cards') this.renderCards($wrap);
                else if (this._viewMode === 'calendar') this.renderCalendar($wrap);
                else if (this._viewMode === 'timeline') this.renderTimeline($wrap);
            });
            $bar.find('.task-filter-assignee').on('change', (e) => {
                this._filterAssignee = String($(e.currentTarget).val() || 'all');
                this.renderActiveCustomView();
            });
        }

        applyViewMode() {
            const isList = this._viewMode === 'list';
            this.$el.find('.task-mode-btn').each((_, btn) => {
                const active = $(btn).attr('data-mode') === this._viewMode;
                $(btn).toggleClass('btn-primary', active).toggleClass('btn-default', !active);
            });
            this.$el.find('.task-custom-refresh').toggle(!isList);
            const $listContainer = this.$el.find('.list-container');
            if ($listContainer.length > 0) {
                $listContainer.css('display', isList ? '' : 'none');
            }
            const $wrap = this.$el.find('.project-custom-tasks-wrap');
            $wrap.toggle(!isList);
            if (isList) {
                this.$el.find('.project-custom-filter-bar').hide();
            } else {
                if (Array.isArray(this._panelTasks)) {
                    this.renderActiveCustomView();
                } else {
                    this.loadPanelTasks(false);
                }
            }
        }

        loadPanelTasks(force) {
            if (!this.model || !this.model.id) return Promise.resolve();
            if (this._loadingPanelTasks) return Promise.resolve();
            if (!force && Array.isArray(this._panelTasks)) {
                this.renderActiveCustomView();
                return Promise.resolve();
            }
            const $wrap = this.$el.find('.project-custom-tasks-wrap');
            if ($wrap.length && !Array.isArray(this._panelTasks)) {
                $wrap.html('<div style="padding:18px;font-size:12px;opacity:0.7;">Loading ${safeTaskPlural.toLowerCase()}...</div>');
            }
            this._loadingPanelTasks = true;
            this._panelTasksError = '';
            return TimelineRenderer.fetchAllPaginated('${taskEntity}', {
                orderBy: 'dueDate',
                order: 'asc',
                where: [{
                    type: 'equals',
                    attribute: 'projectId',
                    value: this.model.id,
                }],
            }, 500).then((list) => {
                this._panelTasks = Array.isArray(list) ? list : [];
            }).catch((err) => {
                const listView = typeof this.getView === 'function' ? this.getView('list') : null;
                const coll = (listView && listView.collection) || this.collection;
                if (coll && Array.isArray(coll.models) && coll.models.length > 0) {
                    this._panelTasks = coll.models.map((m) => (m && typeof m.toJSON === 'function' ? m.toJSON() : m));
                } else {
                    this._panelTasks = [];
                    this._panelTasksError = (err && err.message) ? String(err.message) : 'Could not load tasks.';
                }
            }).finally(() => {
                this._loadingPanelTasks = false;
                if (!this.isRemoved() && this._viewMode !== 'list') {
                    this.renderActiveCustomView();
                }
            });
        }

        renderActiveCustomView() {
            const $wrap = this.$el.find('.project-custom-tasks-wrap');
            if (!$wrap.length) return;
            if (this._panelTasksError) {
                this.$el.find('.project-custom-filter-bar').hide();
                $wrap.html('<div class="alert alert-warning" style="font-size:12px;margin:0;">' + this.getEscFn()(this._panelTasksError) + '</div>');
                return;
            }
            this.renderFilterBar();
            if (this._viewMode === 'cards') {
                this.renderCards($wrap);
            } else if (this._viewMode === 'calendar') {
                this.renderCalendar($wrap);
            } else if (this._viewMode === 'timeline') {
                this.renderTimeline($wrap);
            }
        }

        getStatusAccent(status, isOverdue) {
            const lower = String(status || '').toLowerCase();
            if (status === '${safeCompletedStatus}' || lower.includes('complete')) {
                return { bg: 'rgba(16,185,129,0.12)', border: '#6ee7b7', text: '#065f46' };
            }
            if (isOverdue) {
                return { bg: 'rgba(244,63,94,0.12)', border: '#fda4af', text: '#9f1239' };
            }
            if (lower.includes('progress') || lower.includes('active')) {
                return { bg: 'rgba(59,130,246,0.12)', border: '#93c5fd', text: '#1e40af' };
            }
            if (lower.includes('review') || lower.includes('hold')) {
                return { bg: 'rgba(245,158,11,0.12)', border: '#fcd34d', text: '#92400e' };
            }
            return { bg: 'rgba(148,163,184,0.14)', border: '#cbd5e1', text: 'var(--text-color,#334155)' };
        }

        renderCards($wrap) {
            const esc = this.getEscFn();
            const tasks = this.getFilteredPanelTasks();
            const canCreate = this.getAcl().check('${taskEntity}', 'create');
            if (tasks.length === 0) {
                const totalCount = Array.isArray(this._panelTasks) ? this._panelTasks.length : 0;
                const msg = totalCount > 0
                    ? 'No ${safeTaskPlural.toLowerCase()} match the active filter.'
                    : 'No ${safeTaskPlural.toLowerCase()} in this ${safeProjectSingular.toLowerCase()} yet.';
                const emptyBtn = (totalCount === 0 && canCreate)
                    ? '<div style="margin-top:10px;"><button type="button" class="btn btn-primary btn-xs task-card-create-empty"><span class="fas fa-plus" style="margin-right:4px;"></span>Create ${safeTaskSingular}</button></div>'
                    : '';
                $wrap.html('<div style="padding:20px;text-align:center;font-size:12px;opacity:0.75;border:1px dashed var(--panel-border-color,#cbd5e1);border-radius:8px;">' + msg + emptyBtn + '</div>');
                $wrap.find('.task-card-create-empty').on('click', () => this.openCreateTaskModal());
                return;
            }

            const today = this.getTodayIso();
            const canEdit = this.getAcl().check('${taskEntity}', 'edit');

            let html = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;">';
            tasks.forEach((task) => {
                const id = String(task.id || '');
                const name = String(task.name || 'Untitled');
                const status = String(task.status || '${safeDefaultStatus}');
                const priority = String(task.priority || 'Normal');
                const assignee = String(task.assignedUserName || 'Unassigned');
                const dueDate = task.dueDate ? String(task.dueDate).slice(0, 10) : '';
                const hours = task.estimatedHours != null && Number(task.estimatedHours) > 0 ? Number(task.estimatedHours) + 'h' : '';
                const isDone = status === '${safeCompletedStatus}';
                const isOverdue = !isDone && Boolean(dueDate) && dueDate < today;
                const isMilestone = Boolean(task.isMilestone);
                const desc = task.description ? String(task.description).trim() : '';
                const shortDesc = desc.length > 95 ? desc.slice(0, 95) + '...' : desc;
                const accent = this.getStatusAccent(status, isOverdue);

                html += '<div data-task-card-id="' + esc(id) + '" style="border:1px solid ' + (isOverdue ? '#fda4af' : 'var(--panel-border-color,#e2e8f0)') + ';border-radius:8px;padding:12px;background:var(--panel-bg,#ffffff);display:flex;flex-direction:column;justify-content:space-between;gap:10px;">';
                html += '<div style="display:flex;flex-direction:column;gap:6px;">';
                html += '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">';
                html += '<a href="#${taskEntity}/view/' + esc(id) + '" style="font-weight:600;font-size:13px;line-height:1.35;' + (isDone ? 'text-decoration:line-through;opacity:0.65;' : '') + '">';
                if (isMilestone) {
                    html += '<span class="fas fa-flag" style="color:#d97706;margin-right:5px;font-size:11px;" title="Milestone"></span>';
                }
                html += esc(name) + '</a>';
                html += '<span style="font-size:10px;font-weight:600;white-space:nowrap;opacity:0.8;">' + esc(priority) + '</span>';
                html += '</div>';
                if (shortDesc) {
                    html += '<div style="font-size:11.5px;opacity:0.75;line-height:1.4;">' + esc(shortDesc) + '</div>';
                }
                html += '</div>';

                html += '<div style="border-top:1px solid var(--panel-border-color,#f1f5f9);padding-top:8px;display:flex;flex-direction:column;gap:7px;">';
                if (canEdit) {
                    html += '<div style="display:flex;align-items:center;gap:6px;">';
                    html += '<select class="form-control input-sm task-card-status" data-task-id="' + esc(id) + '" style="flex:1;height:26px;font-size:11px;padding:2px 6px;">';
                    TASK_STATUSES.forEach((s) => {
                        const sel = s === status ? ' selected' : '';
                        html += '<option value="' + esc(s) + '"' + sel + '>' + esc(s) + '</option>';
                    });
                    html += '</select>';
                    html += '<button type="button" class="btn btn-xs ' + (isDone ? 'btn-default' : 'btn-success') + ' task-card-toggle-done" data-task-id="' + esc(id) + '" data-is-done="' + (isDone ? '1' : '0') + '" title="' + (isDone ? 'Reopen task' : 'Mark complete') + '" style="height:26px;padding:2px 7px;">' + (isDone ? 'Reopen' : '&#10003; Done') + '</button>';
                    ${enableTimeTracking ? `html += '<button type="button" class="btn btn-default btn-xs task-card-log-hour" data-task-id="' + esc(id) + '" title="Log +1 hour" style="height:26px;padding:2px 6px;">+1h</button>';` : ''}
                    html += '</div>';
                } else {
                    html += '<span style="display:inline-block;align-self:flex-start;font-size:10.5px;font-weight:600;padding:2px 7px;border-radius:4px;background:' + accent.bg + ';border:1px solid ' + accent.border + ';color:' + accent.text + ';">' + esc(status) + '</span>';
                }

                html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;opacity:0.85;">';
                html += '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><span class="fas fa-user" style="margin-right:4px;opacity:0.65;"></span>' + esc(assignee) + '</span>';
                html += '<span style="white-space:nowrap;font-variant-numeric:tabular-nums;' + (isOverdue ? 'color:#be123c;font-weight:600;opacity:1;' : '') + '">';
                if (hours) html += esc(hours) + ' &middot; ';
                html += esc(dueDate || 'No date') + '</span>';
                html += '</div>';
                html += '</div>';
                html += '</div>';
            });
            html += '</div>';

            $wrap.html(html);

            const applyTaskPatch = (taskId, patch, successMsg) => {
                Espo.Ajax.patchRequest('${taskEntity}/' + encodeURIComponent(taskId), patch).then(() => {
                    if (Array.isArray(this._panelTasks)) {
                        const found = this._panelTasks.find((t) => String(t.id) === taskId);
                        if (found) Object.assign(found, patch);
                    }
                    if (this.model && typeof this.model.fetch === 'function') {
                        this.model.fetch();
                    }
                    const listView = typeof this.getView === 'function' ? this.getView('list') : null;
                    const targetCollection = (listView && listView.collection) || this.collection;
                    if (targetCollection && typeof targetCollection.fetch === 'function') {
                        targetCollection.fetch();
                    }
                    Espo.Ui.success(successMsg);
                    if (!this.isRemoved() && this._viewMode === 'cards') {
                        this.renderFilterBar();
                        this.renderCards($wrap);
                    }
                }).catch(() => {
                    Espo.Ui.error('Could not update task.');
                    if (!this.isRemoved() && this._viewMode === 'cards') {
                        this.renderCards($wrap);
                    }
                });
            };

            $wrap.find('.task-card-status').on('change', (e) => {
                const $sel = $(e.currentTarget);
                const taskId = String($sel.attr('data-task-id') || '');
                const newStatus = String($sel.val() || '');
                if (!taskId || !newStatus) return;
                $sel.prop('disabled', true);
                applyTaskPatch(taskId, { status: newStatus }, 'Status updated to ' + newStatus);
            });

            $wrap.find('.task-card-toggle-done').on('click', (e) => {
                const $btn = $(e.currentTarget);
                const taskId = String($btn.attr('data-task-id') || '');
                const wasDone = $btn.attr('data-is-done') === '1';
                const nextStatus = wasDone ? '${safeDefaultStatus}' : '${safeCompletedStatus}';
                if (!taskId) return;
                $btn.prop('disabled', true);
                applyTaskPatch(taskId, { status: nextStatus }, wasDone ? 'Task reopened' : 'Task marked complete');
            });

            $wrap.find('.task-card-log-hour').on('click', (e) => {
                const $btn = $(e.currentTarget);
                const taskId = String($btn.attr('data-task-id') || '');
                if (!taskId || !Array.isArray(this._panelTasks)) return;
                const found = this._panelTasks.find((t) => String(t.id) === taskId);
                const current = found && Number.isFinite(Number(found.loggedHours)) ? Number(found.loggedHours) : 0;
                const nextLogged = Math.round((current + 1) * 10) / 10;
                $btn.prop('disabled', true);
                applyTaskPatch(taskId, { loggedHours: nextLogged }, 'Logged +1h (' + nextLogged + 'h total)');
            });
        }

        renderCalendar($wrap) {
            const esc = this.getEscFn();
            const tasks = this.getFilteredPanelTasks();
            const today = this.getTodayIso();

            // Auto-jump once to the nearest task month if current month has no tasks
            if (!this._calendarAutoJumped) {
                this._calendarAutoJumped = true;
                const curPrefix = this._calendarYear + '-' + String(this._calendarMonth + 1).padStart(2, '0');
                const hasCurrent = tasks.some((t) => t.dueDate && String(t.dueDate).startsWith(curPrefix));
                if (!hasCurrent) {
                    const dated = tasks
                        .map((t) => (t.dueDate ? String(t.dueDate).slice(0, 10) : ''))
                        .filter((d) => /^\\d{4}-\\d{2}-\\d{2}$/.test(d))
                        .sort();
                    if (dated.length > 0) {
                        const parts = dated[0].split('-');
                        this._calendarYear = parseInt(parts[0], 10);
                        this._calendarMonth = parseInt(parts[1], 10) - 1;
                    }
                }
            }

            const year = this._calendarYear;
            const month = this._calendarMonth;
            const firstDay = new Date(Date.UTC(year, month, 1));
            const startWeekday = firstDay.getUTCDay();
            const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
            const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
            const monthLabel = monthNames[month] + ' ' + year;
            const monthPrefix = year + '-' + String(month + 1).padStart(2, '0');

            const tasksByDay = {};
            const unscheduled = [];
            let monthTaskCount = 0;

            tasks.forEach((t) => {
                const rawDue = t.dueDate ? String(t.dueDate).slice(0, 10) : '';
                if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(rawDue)) {
                    unscheduled.push(t);
                    return;
                }
                if (rawDue.startsWith(monthPrefix)) monthTaskCount++;
                if (!tasksByDay[rawDue]) tasksByDay[rawDue] = [];
                tasksByDay[rawDue].push(t);
            });

            const cells = [];
            for (let i = 0; i < startWeekday; i++) cells.push(null);
            for (let d = 1; d <= daysInMonth; d++) {
                cells.push({ day: d, iso: monthPrefix + '-' + String(d).padStart(2, '0') });
            }
            while (cells.length % 7 !== 0) cells.push(null);

            let html = '<div>';
            html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">';
            html += '<div style="display:flex;align-items:center;gap:10px;">';
            html += '<strong style="font-size:13px;">' + esc(monthLabel) + '</strong>';
            html += '<span style="font-size:11.5px;opacity:0.7;">' + monthTaskCount + (monthTaskCount === 1 ? ' task due' : ' tasks due') + '</span>';
            html += '</div>';
            html += '<div class="btn-group btn-group-xs">';
            html += '<button type="button" class="btn btn-default cal-nav-btn" data-cal-nav="prev">&laquo; Prev</button>';
            html += '<button type="button" class="btn btn-default cal-nav-btn" data-cal-nav="today">Today</button>';
            html += '<button type="button" class="btn btn-default cal-nav-btn" data-cal-nav="next">Next &raquo;</button>';
            html += '</div></div>';

            html += '<div style="border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;overflow:hidden;">';
            html += '<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));background:rgba(148,163,184,0.1);border-bottom:1px solid var(--panel-border-color,#e2e8f0);font-size:11px;font-weight:600;opacity:0.8;">';
            ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach((w) => {
                html += '<div style="padding:6px 8px;border-right:1px solid var(--panel-border-color,#e2e8f0);">' + w + '</div>';
            });
            html += '</div>';

            const canCreate = this.getAcl().check('${taskEntity}', 'create');
            html += '<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));">';
            cells.forEach((cell) => {
                if (!cell) {
                    html += '<div style="min-height:84px;background:rgba(148,163,184,0.05);border-right:1px solid var(--panel-border-color,#eef2f6);border-bottom:1px solid var(--panel-border-color,#eef2f6);"></div>';
                    return;
                }
                const isToday = cell.iso === today;
                const dayTasks = tasksByDay[cell.iso] || [];
                html += '<div style="min-height:84px;padding:5px;border-right:1px solid var(--panel-border-color,#eef2f6);border-bottom:1px solid var(--panel-border-color,#eef2f6);background:' + (isToday ? 'rgba(59,130,246,0.06)' : 'var(--panel-bg,#ffffff)') + ';min-width:0;">';
                html += '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;"><span style="display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border-radius:10px;font-size:11px;font-weight:600;' + (isToday ? 'background:#2563eb;color:#ffffff;' : 'opacity:0.75;') + '">' + cell.day + '</span>';
                if (canCreate) {
                    html += '<button type="button" class="btn btn-link btn-xs cal-add-task-btn" data-cal-date="' + esc(cell.iso) + '" title="Create ${safeTaskSingular} due ' + esc(cell.iso) + '" style="padding:0 3px;line-height:1;opacity:0.55;"><span class="fas fa-plus" style="font-size:10px;"></span></button>';
                }
                html += '</div>';

                const visible = dayTasks.slice(0, 3);
                visible.forEach((t) => {
                    const tid = String(t.id || '');
                    const tname = String(t.name || 'Untitled');
                    const tstatus = String(t.status || '');
                    const isDone = tstatus === '${safeCompletedStatus}';
                    const isOverdue = !isDone && cell.iso < today;
                    const accent = this.getStatusAccent(tstatus, isOverdue);
                    html += '<a href="#${taskEntity}/view/' + esc(tid) + '" title="' + esc(tname + ' - ' + tstatus) + '" style="display:block;font-size:10.5px;line-height:1.25;padding:2px 5px;margin-bottom:3px;border-radius:3px;border:1px solid ' + accent.border + ';background:' + accent.bg + ';color:' + accent.text + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-decoration:' + (isDone ? 'line-through' : 'none') + ';">' + esc(tname) + '</a>';
                });
                if (dayTasks.length > 3) {
                    html += '<div style="font-size:10px;opacity:0.65;padding-left:2px;">+' + (dayTasks.length - 3) + ' more</div>';
                }
                html += '</div>';
            });
            html += '</div></div>';

            if (unscheduled.length > 0) {
                html += '<div style="margin-top:10px;">';
                html += '<div style="font-size:11px;font-weight:600;opacity:0.7;margin-bottom:5px;">Unscheduled (' + unscheduled.length + ')</div>';
                html += '<div style="display:flex;flex-wrap:wrap;gap:6px;">';
                unscheduled.forEach((t) => {
                    html += '<a href="#${taskEntity}/view/' + esc(String(t.id || '')) + '" style="font-size:11px;padding:3px 8px;border-radius:4px;border:1px solid var(--panel-border-color,#cbd5e1);background:var(--panel-bg,#f8fafc);text-decoration:none;">' + esc(String(t.name || 'Untitled')) + '</a>';
                });
                html += '</div></div>';
            }

            html += '</div>';
            $wrap.html(html);

            $wrap.find('.cal-add-task-btn').on('click', (e) => {
                const dateIso = String($(e.currentTarget).attr('data-cal-date') || '');
                this.openCreateTaskModal(dateIso);
            });

            $wrap.find('.cal-nav-btn').on('click', (e) => {
                const action = String($(e.currentTarget).attr('data-cal-nav') || '');
                if (action === 'today') {
                    const n = new Date();
                    this._calendarYear = n.getFullYear();
                    this._calendarMonth = n.getMonth();
                } else {
                    const delta = action === 'prev' ? -1 : 1;
                    const next = new Date(Date.UTC(this._calendarYear, this._calendarMonth + delta, 1));
                    this._calendarYear = next.getUTCFullYear();
                    this._calendarMonth = next.getUTCMonth();
                }
                this.renderCalendar($wrap);
            });
        }

        renderTimeline($wrap) {
            const $target = $wrap || this.$el.find('.project-custom-tasks-wrap');
            if (!$target.length) return;
            const proj = {
                id: this.model.id,
                name: this.model.get('name') || '${safeProjectSingular}',
                startDate: this.model.get('startDate') || null,
                targetEndDate: this.model.get('targetEndDate') || null,
                launchDate: this.model.get('launchDate') || null,
            };
            const html = TimelineRenderer.renderTimelineHtml({
                tasks: this.getFilteredPanelTasks(),
                projectsById: { [proj.id]: proj },
                activeProject: proj,
                completedStatus: '${safeCompletedStatus}',
                taskEntity: '${taskEntity}',
                projectEntity: '${projectEntity}',
                showProjectName: false,
                esc: this.getEscFn(),
            });
            $target.html(html);
        }

        mountQuickAssignBar() {
            if (!this.model || !this.model.id) return;
            if (!this.getAcl().check('${taskEntity}', 'create')) return;
            if (this.$el.find('.quick-assign-task-bar').length > 0) return;

            const esc = this.getEscFn();
            const currentUser = this.getUser();
            const currentUserId = currentUser ? (currentUser.id || '') : '';
            const currentUserName = currentUser
                ? (currentUser.get('name') || currentUser.get('userName') || 'Me')
                : 'Me';

            const initialUsers = Array.isArray(this._quickUsers) && this._quickUsers.length > 0
                ? this._quickUsers
                : (currentUserId ? [{ id: currentUserId, name: currentUserName }] : []);

            const $bar = $(
                '<form class="quick-assign-task-bar" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;margin-bottom:10px;background:var(--panel-bg,#f8fafc);border:1px solid var(--panel-border-color,#e2e8f0);border-radius:6px;">' +
                    '<input type="text" name="name" class="form-control input-sm" placeholder="Add &amp; assign ${safeTaskSingular.toLowerCase()} in this ${safeProjectSingular.toLowerCase()}..." required style="flex:2 1 200px;min-width:180px;">' +
                    '<select name="assignedUserId" class="form-control input-sm" title="Assign team member" style="flex:1 1 150px;min-width:140px;"></select>' +
                    '<select name="priority" class="form-control input-sm" title="Priority" style="width:105px;">' +
                        '<option value="Low">Low</option>' +
                        '<option value="Normal" selected>Normal</option>' +
                        '<option value="High">High</option>' +
                        '<option value="Urgent">Urgent</option>' +
                    '</select>' +
                    '<input type="date" name="dueDate" class="form-control input-sm" title="Due Date" style="width:140px;">' +
                    '<button type="submit" class="btn btn-primary btn-sm">Assign Task</button>' +
                '</form>'
            );

            const $listContainer = this.$el.find('.list-container');
            if ($listContainer.length > 0) {
                $bar.insertBefore($listContainer);
            } else {
                this.$el.prepend($bar);
            }

            const populateUsers = (users) => {
                const $select = this.$el.find('.quick-assign-task-bar select[name="assignedUserId"]');
                if (!$select.length) return;

                const userTouched = Boolean($select.data('userTouched'));
                const existingVal = userTouched ? ($select.val() || '').toString() : null;
                const defaultAssigneeId = existingVal !== null
                    ? existingVal
                    : (currentUserId || this.model.get('assignedUserId') || '');

                const mergedUsers = [...users];
                if (currentUserId && !mergedUsers.some((u) => u.id === currentUserId)) {
                    mergedUsers.unshift({ id: currentUserId, name: currentUserName });
                }

                let html = '<option value="">Unassigned</option>';
                mergedUsers.forEach((u) => {
                    const selected = u.id === defaultAssigneeId ? ' selected' : '';
                    html += '<option value="' + esc(u.id) + '"' + selected + '>' + esc(u.name || u.userName || u.id) + '</option>';
                });
                $select.html(html);
            };

            populateUsers(initialUsers);

            $bar.find('select[name="assignedUserId"]').on('change', function () {
                $(this).data('userTouched', true);
            });

            if (!Array.isArray(this._quickUsers) && !this._loadingQuickUsers) {
                this._loadingQuickUsers = true;
                Espo.Ajax.getRequest('User', {
                    maxSize: 100,
                    select: 'id,name,userName',
                    orderBy: 'name',
                    primaryFilter: 'active',
                }).catch(() => {
                    return Espo.Ajax.getRequest('User', {
                        maxSize: 100,
                        select: 'id,name,userName',
                        orderBy: 'name',
                    });
                }).then((response) => {
                    const list = Array.isArray(response && response.list) ? response.list : [];
                    this._quickUsers = list.length > 0
                        ? list
                        : (currentUserId ? [{ id: currentUserId, name: currentUserName }] : []);
                }).catch(() => {
                    this._quickUsers = currentUserId
                        ? [{ id: currentUserId, name: currentUserName }]
                        : [];
                }).finally(() => {
                    this._loadingQuickUsers = false;
                    if (!this.isRemoved()) {
                        populateUsers(this._quickUsers || []);
                    }
                });
            }

            $bar.on('submit', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (this._submittingQuickTask) return;

                const $name = $bar.find('input[name="name"]');
                const $assignee = $bar.find('select[name="assignedUserId"]');
                const $priority = $bar.find('select[name="priority"]');
                const $dueDate = $bar.find('input[name="dueDate"]');
                const $submit = $bar.find('button[type="submit"]');

                const taskName = ($name.val() || '').toString().trim();
                if (!taskName) {
                    $name.trigger('focus');
                    return;
                }

                const assignedUserId = ($assignee.val() || '').toString().trim();
                const assignedUserName = assignedUserId ? $assignee.find('option:selected').text().trim() : '';
                const priority = ($priority.val() || 'Normal').toString();
                const dueDate = ($dueDate.val() || '').toString().trim();

                const payload = {
                    name: taskName,
                    status: '${safeDefaultStatus}',
                    priority: priority,
                    projectId: this.model.id,
                    projectName: this.model.get('name') || null,
                };
                if (assignedUserId) {
                    payload.assignedUserId = assignedUserId;
                    if (assignedUserName) {
                        payload.assignedUserName = assignedUserName;
                    }
                }
                if (dueDate) {
                    payload.dueDate = dueDate;
                }

                const teamsIds = this.model.get('teamsIds');
                const teamsNames = this.model.get('teamsNames');
                if (Array.isArray(teamsIds) && teamsIds.length > 0) {
                    payload.teamsIds = teamsIds;
                    if (teamsNames && typeof teamsNames === 'object') {
                        payload.teamsNames = teamsNames;
                    }
                }

                this._submittingQuickTask = true;
                $submit.prop('disabled', true).text('Assigning...');
                $name.prop('disabled', true);
                $assignee.prop('disabled', true);

                Espo.Ajax.postRequest('${taskEntity}', payload).then(() => {
                    if (this.isRemoved()) return;
                    $name.val('');
                    $dueDate.val('');

                    Espo.Ui.success(
                        assignedUserName
                            ? '${safeTaskSingular} created and assigned to ' + assignedUserName
                            : '${safeTaskSingular} created in ${safeProjectSingular}'
                    );

                    return this.refreshAfterTaskChange();
                }).catch(() => {
                    if (!this.isRemoved()) {
                        Espo.Ui.error('Failed to create task. Check required fields and permissions.');
                    }
                }).finally(() => {
                    this._submittingQuickTask = false;
                    if (!this.isRemoved()) {
                        $submit.prop('disabled', false).text('Assign Task');
                        $name.prop('disabled', false);
                        $assignee.prop('disabled', false);
                        $name.trigger('focus');
                    }
                });
            });
        }
    };
});
`,
  });

  // Note: safeProjectPlural and safeTaskPlural are referenced in generated list view summaries/labels below.
  void safeProjectPlural;
  void safeTaskPlural;


  // 12d. Global Navbar PWA Install Prompt, Team Chat, Personal API Keys & Chat/Voice Assistant inside EspoCRM
  if (enableCrmAssistant || enablePersonalApiKeys || enableTeamChat || enablePwaInstall) {
    const navbarItems: Record<string, unknown> = {};
    if (enablePwaInstall) {
      navbarItems.pwaInstall = {
        view: `custom:views/${kebabModule}/site/navbar/pwa-install`,
        class: 'dropdown',
        order: 3,
      };
    }
    if (enableTeamChat) {
      navbarItems.teamChat = {
        view: `custom:views/${kebabModule}/site/navbar/team-chat`,
        class: 'dropdown',
        order: 4,
      };
    }
    if (enablePersonalApiKeys) {
      navbarItems.personalApiKeys = {
        view: `custom:views/${kebabModule}/site/navbar/my-api-keys`,
        class: 'dropdown',
        order: 5,
      };
    }
    if (enableCrmAssistant) {
      navbarItems.projectAssistant = {
        view: `custom:views/${kebabModule}/site/navbar/assistant`,
        class: 'dropdown',
        order: 6,
      };
    }

    files.push({
      path: `${basePath}/Resources/metadata/app/clientNavbar.json`,
      language: 'json',
      summary:
        'Adds enabled navbar tools (PWA Install App prompt, Team Chat & Groups, Personal API Keys, and/or Project Chat & Voice Assistant) to EspoCRM.',
      content: prettyJson({
        items: navbarItems,
      }),
    });
  }

  if (enableCrmAssistant) {
    files.push({
      path: `files/client/custom/src/views/${kebabModule}/site/navbar/assistant.js`,
      language: 'javascript',
      summary: `Global EspoCRM navbar Chat & Voice Assistant drawer powered by live Espo.Ajax queries, voice dictation, and speech output.`,
      content: buildEspoCrmAssistantView({
        kebabModule,
        projectEntity,
        taskEntity,
        projectLabelSingular: rawConfig.projectLabelSingular || 'Project',
        projectLabelPlural: rawConfig.projectLabelPlural || 'Projects',
        taskLabelSingular: rawConfig.taskLabelSingular || 'Project Task',
        taskLabelPlural: rawConfig.taskLabelPlural || 'Project Tasks',
        statuses,
        defaultStatus,
        completedStatus,
        parentEntityTypes: [...parentEntityTypes],
        aiProxyUrl: assistantAiProxyUrl,
        allowUserAiOverride: assistantAllowUserOverride,
        whatsappBotNumber: (rawConfig.whatsappBotNumber || '').trim(),
        defaultHourlyRate,
      }),
    });

    files.push({
      path: `files/client/custom/src/views/${kebabModule}/admin/assistant-settings.js`,
      language: 'javascript',
      summary: 'Admin-only EspoCRM settings page to configure the global AI Proxy URL for all users.',
      content: buildEspoCrmAdminAssistantSettingsView({
        kebabModule,
        defaultAiProxyUrl: assistantAiProxyUrl,
        defaultAllowUserOverride: assistantAllowUserOverride,
      }),
    });
  }

  if (enablePersonalApiKeys) {
    files.push(
      ...buildPersonalApiKeyFiles({
        moduleName,
        kebabModule,
        basePath,
        includeRoutes: false,
      })
    );
  }

  if (enableTeamChat) {
    files.push(
      ...buildTeamChatFiles({
        moduleName,
        kebabModule,
        basePath,
        projectEntity,
        projectLabelSingular: rawConfig.projectLabelSingular || 'Project',
        taskEntity,
        taskLabelSingular: rawConfig.taskLabelSingular || 'Project Task',
        parentEntityTypes: [...parentEntityTypes],
      })
    );
  }

  if (enablePwaInstall) {
    files.push(
      ...buildPwaFiles({
        kebabModule,
        appName: pwaAppName,
        enableWebPush,
      })
    );
  }

  if (enableWebPush) {
    files.push(
      ...buildWebPushFiles({
        moduleName,
        basePath,
        appName: pwaAppName,
      })
    );
  }

  if (enablePersonalApiKeys || enableTeamChat || enableWebPush) {
    const mergedRoutes = [
      ...(enablePersonalApiKeys ? getPersonalApiKeyRoutes(moduleName) : []),
      ...(enableTeamChat ? getTeamChatRoutes(moduleName) : []),
      ...(enableWebPush ? getWebPushRoutes(moduleName) : []),
    ];
    files.push({
      path: `${basePath}/Resources/routes.json`,
      language: 'json',
      summary:
        'Registers combined custom API routes for Personal API Keys, Team Chat & Groups, and/or Background Web Push Alerts.',
      content: prettyJson(mergedRoutes),
    });
  }

  // 12e. Merged Admin-level Settings, config exposure, adminPanel & i18n
  if (enableCrmAssistant || enablePersonalApiKeys || enableTeamChat || enableWebPush) {
    const settingsFields: Record<string, unknown> = {};
    const configParams: Record<string, unknown> = {};
    const adminItemList: Record<string, unknown>[] = [];
    const adminLabels: Record<string, string> = {};
    const adminDescriptions: Record<string, string> = {};
    const settingsFieldLabels: Record<string, string> = {};
    const settingsTooltips: Record<string, string> = {};

    if (enableCrmAssistant) {
      settingsFields.crmAssistantAiEnabled = {
        type: 'bool',
        default: Boolean(assistantAiProxyUrl),
      };
      settingsFields.crmAssistantAiProxyUrl = {
        type: 'varchar',
        maxLength: 500,
        default: assistantAiProxyUrl || null,
      };
      settingsFields.crmAssistantAllowUserOverride = {
        type: 'bool',
        default: assistantAllowUserOverride,
      };
      configParams.crmAssistantAiEnabled = { level: 'default' };
      configParams.crmAssistantAiProxyUrl = { level: 'default' };
      configParams.crmAssistantAllowUserOverride = { level: 'default' };
      adminItemList.push({
        url: '#Admin/crmAssistantSettings',
        label: 'CRM Assistant AI Proxy',
        iconClass: 'fas fa-robot',
        description: 'crmAssistantSettingsDescription',
        recordView: `custom:views/${kebabModule}/admin/assistant-settings`,
      });
      adminLabels['CRM Assistant AI Proxy'] = 'CRM Assistant AI Proxy';
      adminDescriptions.crmAssistantSettingsDescription =
        'Configure the organization-wide AI Proxy URL and defaults for all CRM Assistant users.';
      settingsFieldLabels.crmAssistantAiEnabled = 'Enable AI Proxy for All Users';
      settingsFieldLabels.crmAssistantAiProxyUrl = 'AI Proxy Base URL';
      settingsFieldLabels.crmAssistantAllowUserOverride = 'Allow Per-User AI Proxy Override';
      settingsTooltips.crmAssistantAiEnabled =
        'Turns on Gemini-powered natural language intent parsing globally for all logged-in users.';
      settingsTooltips.crmAssistantAiProxyUrl =
        'Base URL of your EspoProject Studio server (for example https://your-studio-host.example).';
      settingsTooltips.crmAssistantAllowUserOverride =
        'When unchecked, every user inherits the admin-configured URL without needing individual setup.';
    }

    if (enablePersonalApiKeys) {
      settingsFields.personalApiKeysEnabled = {
        type: 'bool',
        default: true,
      };
      configParams.personalApiKeysEnabled = { level: 'default' };
      adminItemList.push({
        url: '#Admin/personalApiKeys',
        label: 'Personal API Keys',
        iconClass: 'fas fa-key',
        description: 'personalApiKeysDescription',
        recordView: `custom:views/${kebabModule}/admin/personal-api-keys`,
      });
      adminLabels['Personal API Keys'] = 'Personal API Keys';
      adminDescriptions.personalApiKeysDescription =
        'Let individual users generate revocable personal API keys scoped to their own identity, Roles, and Teams.';
      settingsFieldLabels.personalApiKeysEnabled = 'Enable Personal API Keys for Users';
      settingsTooltips.personalApiKeysEnabled =
        'When enabled, regular and admin users can create personal X-Api-Key tokens via the navbar key icon.';
    }

    if (enableTeamChat) {
      settingsFields.teamChatEnabled = {
        type: 'bool',
        default: true,
      };
      configParams.teamChatEnabled = { level: 'default' };
      adminItemList.push({
        url: '#Admin/teamChat',
        label: 'Team Chat & Groups',
        iconClass: 'fas fa-comments',
        description: 'teamChatSettingsDescription',
        recordView: `custom:views/${kebabModule}/admin/team-chat-settings`,
      });
      adminLabels['Team Chat & Groups'] = 'Team Chat & Groups';
      adminDescriptions.teamChatSettingsDescription =
        'Enable or pause internal 1:1 direct messages and group chats across EspoCRM without external chat tools.';
      settingsFieldLabels.teamChatEnabled = 'Enable Team Chat & Chat Groups';
      settingsTooltips.teamChatEnabled =
        'Allows internal users to chat directly or in groups via the navbar Team Chat icon.';
    }

    if (enableWebPush) {
      configParams.webPushVapidPrivatePem = { isInternal: true };
      configParams.webPushVapidPublicKey = { isInternal: true };
      configParams.webPushVapidSubject = { isInternal: true };
    }

    const sectionLabel = enableCrmAssistant ? 'CRM Assistant' : (enableTeamChat ? 'Team Collaboration' : 'API Access');
    adminLabels[sectionLabel] = sectionLabel;

    files.push({
      path: `${basePath}/Resources/metadata/entityDefs/Settings.json`,
      language: 'json',
      summary: 'Adds organization-wide settings fields to EspoCRM Settings (stored in config.php).',
      content: prettyJson({
        fields: settingsFields,
      }),
    });

    files.push({
      path: `${basePath}/Resources/metadata/app/config.json`,
      language: 'json',
      summary: 'Exposes extension default settings to logged-in users while keeping edits Admin-only.',
      content: prettyJson({
        params: configParams,
      }),
    });

    files.push({
      path: `${basePath}/Resources/metadata/app/adminPanel.json`,
      language: 'json',
      summary: 'Adds extension settings pages under EspoCRM Administration.',
      content: prettyJson({
        crmAssistant: {
          label: sectionLabel,
          order: 120,
          itemList: adminItemList,
        },
      }),
    });

    files.push({
      path: `${basePath}/Resources/i18n/en_US/Admin.json`,
      language: 'json',
      summary: 'Labels and descriptions for the extension Administration panel.',
      content: prettyJson({
        labels: adminLabels,
        descriptions: adminDescriptions,
        keywords: {
          crmAssistant: 'ai, assistant, gemini, proxy, chat, voice, team, group, message, dm, api, key, token, personal',
        },
      }),
    });

    files.push({
      path: `${basePath}/Resources/i18n/en_US/Settings.json`,
      language: 'json',
      summary: 'Field labels and tooltips for global extension settings.',
      content: prettyJson({
        fields: settingsFieldLabels,
        tooltips: settingsTooltips,
      }),
    });
  }

  // 13. Install & Uninstall lifecycle scripts
  files.push({
    path: 'scripts/AfterInstall.php',
    language: 'php',
    summary: 'Lifecycle script executed after installation to register navigation tabs and rebuild metadata.',
    content: `<?php

use Espo\\Core\\Container;
use Espo\\Core\\DataManager;
use Espo\\Core\\InjectableFactory;
use Espo\\Core\\Utils\\Config;
use Espo\\Core\\Utils\\Config\\ConfigWriter;

class AfterInstall
{
    public function run(Container $container): void
    {
${
  rawConfig.addToNavigationTabs || enableCrmAssistant || enablePersonalApiKeys || enableTeamChat
    ? `        $config = $container->getByClass(Config::class);
        $configWriter = $container->getByClass(InjectableFactory::class)
            ->create(ConfigWriter::class);
        $changed = false;
${
  rawConfig.addToNavigationTabs
    ? `
        $tabList = $config->get('tabList', []);
        $quickCreateList = $config->get('quickCreateList', []);

        foreach (['${projectEntity}', '${taskEntity}'] as $entity) {
            if (!in_array($entity, $tabList, true)) {
                $tabList[] = $entity;
                $changed = true;
            }
            if (!in_array($entity, $quickCreateList, true)) {
                $quickCreateList[] = $entity;
                $changed = true;
            }
        }

        if ($changed) {
            $configWriter->set('tabList', $tabList);
            $configWriter->set('quickCreateList', $quickCreateList);
        }
`
    : ''
}${
  enableCrmAssistant
    ? `
        if ($config->get('crmAssistantAiProxyUrl') === null) {
            $configWriter->set('crmAssistantAiProxyUrl', '${assistantAiProxyUrl.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}');
            $changed = true;
        }
        if ($config->get('crmAssistantAiEnabled') === null) {
            $configWriter->set('crmAssistantAiEnabled', ${assistantAiProxyUrl ? 'true' : 'false'});
            $changed = true;
        }
        if ($config->get('crmAssistantAllowUserOverride') === null) {
            $configWriter->set('crmAssistantAllowUserOverride', ${assistantAllowUserOverride ? 'true' : 'false'});
            $changed = true;
        }
`
    : ''
}${
  enablePersonalApiKeys
    ? `
        if ($config->get('personalApiKeysEnabled') === null) {
            $configWriter->set('personalApiKeysEnabled', true);
            $changed = true;
        }
`
    : ''
}${
  enableTeamChat
    ? `
        if ($config->get('teamChatEnabled') === null) {
            $configWriter->set('teamChatEnabled', true);
            $changed = true;
        }
`
    : ''
}
        if ($changed) {
            $configWriter->save();
        }
`
    : ''
}        $dataManager = $container->getByClass(DataManager::class);
        $dataManager->rebuild();
        $dataManager->clearCache();
        if (method_exists($dataManager, 'updateCacheTimestamp')) {
            $dataManager->updateCacheTimestamp();
        }
        if (method_exists($dataManager, 'updateAppTimestamp')) {
            $dataManager->updateAppTimestamp();
        }
    }
}
`,
  });

  files.push({
    path: 'scripts/AfterUninstall.php',
    language: 'php',
    summary: 'Lifecycle script executed on uninstall to remove extension navigation tabs and rebuild cache.',
    content: `<?php

use Espo\\Core\\Container;
use Espo\\Core\\DataManager;
use Espo\\Core\\InjectableFactory;
use Espo\\Core\\Utils\\Config;
use Espo\\Core\\Utils\\Config\\ConfigWriter;

class AfterUninstall
{
    public function run(Container $container): void
    {
        $config = $container->getByClass(Config::class);
        $configWriter = $container->getByClass(InjectableFactory::class)
            ->create(ConfigWriter::class);

        $tabList = array_values(array_diff(
            $config->get('tabList', []),
            ['${projectEntity}', '${taskEntity}']
        ));
        $quickCreateList = array_values(array_diff(
            $config->get('quickCreateList', []),
            ['${projectEntity}', '${taskEntity}']
        ));

        $configWriter->set('tabList', $tabList);
        $configWriter->set('quickCreateList', $quickCreateList);
        $configWriter->save();

        $container->getByClass(DataManager::class)->rebuild();
    }
}
`,
  });

  // 14. README.md
  files.push({
    path: 'README.md',
    language: 'markdown',
    summary: 'Step-by-step installation, collaborator, and role configuration guide for EspoCRM administrators.',
    content: `# ${rawConfig.extensionName || 'Project & Task Management'} (EspoCRM Extension)

## Overview
This extension adds two linked entities to your EspoCRM instance:
- **${projectEntity}** (${rawConfig.projectLabelPlural}): Tracks timelines, priority, Collaborators, Document attachments, and live task rollups (\`totalTasks\`, \`openTasks\`, \`completedTasks\`, \`overdueTasks\`, \`totalEstimatedHours\`, \`progress\`).
- **${taskEntity}** (${rawConfig.taskLabelPlural}): Deliverables linked to a parent ${projectEntity} with Document attachments plus embedded **${rawConfig.projectLabelSingular} Stream** and **${rawConfig.projectLabelSingular} Documents** panels right inside every task.

## Collaborator & Stream Behavior
- Whenever a user is assigned a **${rawConfig.taskLabelSingular}**, \`UpdateProjectProgress.php\` automatically promotes them to **Collaborators** on the parent **${rawConfig.projectLabelSingular}** so they receive native Read and Stream access.
- Task creations, reassignments, and completions automatically post concise activity notes to the **${rawConfig.projectLabelSingular} Stream**.

## Installation Steps
1. Log in to EspoCRM as an **Administrator**.
2. Navigate to **Administration → Extensions**.
3. Click **Upload**, select this \`.zip\` archive, and click **Install**.
4. Run **Administration → Clear Cache** and **Administration → Rebuild** to verify database tables (\`entity_collaborator\`, \`document_${toKebabCase(projectEntity).replace(/-/g, '_')}\`, etc.).

## Usage Workflow: Assign Tasks & Timeline View
1. Open any **${rawConfig.projectLabelSingular}** record and look at the **${rawConfig.taskLabelPlural}** panel.
2. Use the inline **Add & assign task** bar right inside that panel to enter a task name, pick a team member, set priority/due date, and click **Assign Task**—no need to open the ${rawConfig.taskLabelPlural} screen.
3. Click **Timeline** right inside the **${rawConfig.taskLabelPlural}** panel (or click the **Timeline** button on the **${rawConfig.projectLabelPlural}** or **${rawConfig.taskLabelPlural}** list screens) to view the interactive Gantt schedule with milestones, overdue bars, today marker, and launch targets.
4. Click **Edit** on any task row in the panel to reassign or update status without leaving the ${rawConfig.projectLabelSingular}.
${
  enablePersonalApiKeys
    ? `
## Self-Service Personal API Keys (Per User)
- Every regular or admin user can click the **Key icon** in the EspoCRM top navbar to open **My Personal API Keys**.
- Create a revocable \`epk_...\` key (optionally scoped to specific entities and given an expiry date). Only a SHA-256 hash is stored in EspoCRM — the raw secret is shown once at creation.
- Send requests to \`/api/v1/MyApi/me\` or \`/api/v1/MyApi/<Entity>\` (GET, POST, PUT/PATCH, DELETE) with header \`X-Api-Key: epk_...\`.
- Every call enforces **that user's exact Roles & Teams** and attributes \`createdBy\` / \`modifiedBy\` directly to them.
- Admins can enable/disable the feature globally or revoke any user's key under **Administration → ${enableCrmAssistant ? 'CRM Assistant' : 'API Access'} → Personal API Keys**.
`
    : ''
}${
  enableCrmAssistant
    ? `
## Built-in Role- & ACL-Aware Chat & Voice Assistant
- Click the **Assistant** robot icon in EspoCRM's top-right navbar on any page.
- Automatically mirrors the signed-in EspoCRM user's **Roles** and **ACL permissions** across all enabled CRM entities (Projects, Project Tasks, Accounts, Leads, Opportunities, Contacts, Cases, Meetings, Calls, Documents, and custom entities).
- Ask *"Show my roles and permissions"*, *"Show accounts"*, *"Create lead Acme Corp email ops@acme.com"*, *"Update opportunity Acme amount to 45000"*, *"Create task ... in <Project> and assign to <User>"*, *"Link project ... to Account ..."*, *"Post update: ..."*, *"Delete ..."*, or *"Open Kanban"* using text or voice dictation.
- **Global Admin AI Proxy Settings**: Go to **Administration → CRM Assistant → CRM Assistant AI Proxy** to configure one AI Proxy URL for all users (and optionally control whether users can override it individually).
`
    : ''
}`,
  });

  return files;
}

interface TimelineRendererParams {
  kebabModule: string;
  completedStatus: string;
  projectEntity: string;
  taskEntity: string;
}

function buildEspoTimelineRendererModule(params: TimelineRendererParams): string {
  const modId = `custom:views/${params.kebabModule}/timeline/renderer`;
  return `define('${modId}', [], () => {
    const DAY_MS = 86400000;

    function parseDay(iso) {
        if (!iso) return null;
        const clean = String(iso).slice(0, 10);
        const t = Date.parse(clean + 'T00:00:00Z');
        return Number.isNaN(t) ? null : t;
    }

    function formatShort(ms) {
        return new Date(ms).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
        });
    }

    function getTodayIso() {
        return new Date().toISOString().slice(0, 10);
    }

    function renderTimelineHtml(opts) {
        const tasks = Array.isArray(opts.tasks) ? opts.tasks : [];
        const projectsById = opts.projectsById && typeof opts.projectsById === 'object' ? opts.projectsById : {};
        const activeProject = opts.activeProject || null;
        const completedStatus = opts.completedStatus || 'Completed';
        const taskEntity = opts.taskEntity || 'ProjectTask';
        const showProjectName = Boolean(opts.showProjectName);
        const esc = typeof opts.esc === 'function' ? opts.esc : (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

        if (tasks.length === 0) {
            return '<div style="border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;background:var(--panel-bg,#ffffff);padding:28px;text-align:center;font-size:13px;opacity:0.75;">No tasks to display on the timeline yet. Add a task with a due date to see it here.</div>';
        }

        const todayIso = getTodayIso();
        const todayMs = Date.parse(todayIso + 'T00:00:00Z');

        const ranges = tasks.map((t) => {
            const proj = (t.projectId && projectsById[t.projectId]) || activeProject || null;
            const endMs = parseDay(t.dueDate) ?? (proj ? parseDay(proj.targetEndDate) : null) ?? (todayMs + 5 * DAY_MS);
            const fallbackStart = proj && parseDay(proj.startDate) !== null
                ? Math.min(endMs - 4 * DAY_MS, parseDay(proj.startDate))
                : (endMs - 4 * DAY_MS);
            const startMs = parseDay(t.startDate) ?? fallbackStart;
            return {
                task: t,
                project: proj,
                startMs: Math.min(startMs, endMs),
                endMs: Math.max(startMs + DAY_MS, endMs),
            };
        });

        const allPoints = [];
        if (activeProject) {
            const pS = parseDay(activeProject.startDate);
            const pE = parseDay(activeProject.targetEndDate);
            const pL = parseDay(activeProject.launchDate);
            if (pS !== null) allPoints.push(pS);
            if (pE !== null) allPoints.push(pE);
            if (pL !== null) allPoints.push(pL);
        }
        ranges.forEach((r) => {
            allPoints.push(r.startMs, r.endMs);
        });

        const rawMin = allPoints.length > 0 ? Math.min(...allPoints) : todayMs;
        const rawMax = allPoints.length > 0 ? Math.max(...allPoints) : (rawMin + 14 * DAY_MS);
        const minMs = rawMin - 2 * DAY_MS;
        const maxMs = Math.max(rawMax + 2 * DAY_MS, minMs + 14 * DAY_MS);
        const spanMs = Math.max(DAY_MS, maxMs - minMs);
        const pctOf = (ms) => Math.max(0, Math.min(100, ((ms - minMs) / spanMs) * 100));

        const tickCount = 6;
        const ticks = [];
        for (let i = 0; i <= tickCount; i++) {
            const ms = minMs + (spanMs * i) / tickCount;
            ticks.push({ ms, left: (i / tickCount) * 100, label: formatShort(ms) });
        }

        const todayPct = todayMs >= minMs && todayMs <= maxMs ? pctOf(todayMs) : null;
        const launchMs = activeProject ? parseDay(activeProject.launchDate) : null;
        const launchPct = launchMs !== null && launchMs >= minMs && launchMs <= maxMs ? pctOf(launchMs) : null;

        let tickHeadersHtml = '';
        ticks.forEach((tk, idx) => {
            const transform = idx === ticks.length - 1
                ? 'transform:translateX(-100%);padding-right:8px;'
                : (idx === 0 ? 'padding-left:8px;' : 'transform:translateX(-50%);');
            tickHeadersHtml += '<span style="position:absolute;top:10px;left:' + tk.left.toFixed(2) + '%;white-space:nowrap;font-variant-numeric:tabular-nums;' + transform + '">' + esc(tk.label) + '</span>';
        });

        let rowsHtml = '';
        ranges.forEach((r) => {
            const t = r.task;
            const status = String(t.status || '');
            const isDone = status === completedStatus;
            const dueIso = t.dueDate ? String(t.dueDate).slice(0, 10) : '';
            const isOverdue = !isDone && Boolean(dueIso) && dueIso < todayIso;
            const isProgress = status.toLowerCase().indexOf('progress') !== -1 || status.toLowerCase().indexOf('active') !== -1;
            const isMilestone = Boolean(t.isMilestone);
            const leftPct = pctOf(r.startMs);
            const widthPct = Math.max(3, Math.min(100 - leftPct, pctOf(r.endMs) - leftPct));

            const barBg = isDone
                ? '#10b981'
                : (isOverdue ? '#f43f5e' : (isProgress ? '#2563eb' : '#94a3b8'));

            const assignee = t.assignedUserName || 'Unassigned';
            const logged = Number(t.loggedHours || 0);
            const est = Number(t.estimatedHours || 0);
            const hoursText = (logged || est) ? (' · ' + logged + '/' + est + 'h') : '';
            const projTag = showProjectName && (t.projectName || (r.project && r.project.name))
                ? (esc(t.projectName || r.project.name) + ' · ')
                : '';

            let gridHtml = '';
            for (let i = 1; i < ticks.length - 1; i++) {
                gridHtml += '<div style="position:absolute;top:0;bottom:0;left:' + ticks[i].left.toFixed(2) + '%;border-left:1px solid var(--panel-border-color,#f1f5f9);pointer-events:none;"></div>';
            }
            if (todayPct !== null) {
                gridHtml += '<div title="Today" style="position:absolute;top:0;bottom:0;left:' + todayPct.toFixed(2) + '%;border-left:1px dashed rgba(59,130,246,0.75);pointer-events:none;"></div>';
            }
            if (launchPct !== null) {
                gridHtml += '<div title="Launch Target: ' + esc(activeProject.launchDate) + '" style="position:absolute;top:0;bottom:0;left:' + launchPct.toFixed(2) + '%;border-left:1px dashed rgba(16,185,129,0.75);pointer-events:none;"></div>';
            }

            const taskUrl = '#' + encodeURIComponent(taskEntity) + '/view/' + encodeURIComponent(t.id || '');
            let markerHtml = '';
            if (isMilestone) {
                const diamondPct = pctOf(r.endMs);
                markerHtml =
                    '<a href="' + taskUrl + '" title="' + esc(t.name) + ' (Milestone · ' + esc(dueIso || formatShort(r.endMs)) + ')" style="position:absolute;top:50%;left:' + diamondPct.toFixed(2) + '%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:6px;text-decoration:none;z-index:2;">' +
                        '<span style="width:14px;height:14px;transform:rotate(45deg);border:2px solid #ffffff;background:' + (isDone ? '#10b981' : '#f59e0b') + ';box-shadow:0 1px 2px rgba(0,0,0,0.18);display:block;"></span>' +
                        '<span style="font-size:10px;font-weight:600;color:#92400e;background:#fffbeb;border:1px solid #fde68a;padding:1px 5px;border-radius:3px;white-space:nowrap;">' + esc(formatShort(r.endMs)) + '</span>' +
                    '</a>';
            } else {
                const rightBadge = isDone ? 'Done' : (est > 0 ? (est + 'h') : formatShort(r.endMs));
                markerHtml =
                    '<a href="' + taskUrl + '" title="' + esc(t.name) + ' (' + esc(formatShort(r.startMs)) + ' – ' + esc(formatShort(r.endMs)) + ')" style="position:absolute;top:50%;left:' + leftPct.toFixed(2) + '%;width:' + widthPct.toFixed(2) + '%;transform:translateY(-50%);height:24px;border-radius:4px;padding:0 8px;background:' + barBg + ';color:#ffffff;font-size:11px;font-weight:500;display:flex;align-items:center;justify-content:space-between;gap:6px;overflow:hidden;text-decoration:none;box-shadow:0 1px 2px rgba(15,23,42,0.12);">' +
                        '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(t.name) + '</span>' +
                        '<span style="font-size:10px;opacity:0.9;flex-shrink:0;font-variant-numeric:tabular-nums;">' + esc(rightBadge) + '</span>' +
                    '</a>';
            }

            const titleStyle = isDone
                ? 'text-decoration:line-through;opacity:0.6;'
                : 'color:var(--text-color,#0f172a);';

            rowsHtml +=
                '<div style="display:flex;align-items:center;border-top:1px solid var(--panel-border-color,#f1f5f9);">' +
                    '<div style="width:250px;flex-shrink:0;padding:9px 12px;border-right:1px solid var(--panel-border-color,#e2e8f0);min-width:0;">' +
                        '<a href="' + taskUrl + '" style="display:block;text-decoration:none;min-width:0;">' +
                            '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
                                (isMilestone ? '<span class="fas fa-flag" style="color:#d97706;font-size:11px;flex-shrink:0;"></span>' : '') +
                                '<span style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + titleStyle + '">' + esc(t.name) + '</span>' +
                            '</div>' +
                            '<div style="font-size:11px;opacity:0.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--text-color,#475569);">' + projTag + esc(assignee) + esc(hoursText) + '</div>' +
                        '</a>' +
                    '</div>' +
                    '<div style="flex:1;position:relative;height:44px;">' +
                        gridHtml +
                        markerHtml +
                    '</div>' +
                '</div>';
        });

        const launchLegend = activeProject && activeProject.launchDate
            ? '<span style="color:#047857;font-weight:600;font-variant-numeric:tabular-nums;">Launch Target: ' + esc(activeProject.launchDate) + '</span>'
            : '';

        return (
            '<div style="overflow-x:auto;">' +
                '<div style="min-width:720px;border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;background:var(--panel-bg,#ffffff);overflow:hidden;">' +
                    '<div style="display:flex;border-bottom:1px solid var(--panel-border-color,#e2e8f0);background:var(--panel-heading-bg,rgba(148,163,184,0.08));font-size:11px;font-weight:600;opacity:0.85;">' +
                        '<div style="width:250px;flex-shrink:0;padding:10px 12px;border-right:1px solid var(--panel-border-color,#e2e8f0);">Deliverable / Assignee</div>' +
                        '<div style="flex:1;position:relative;height:36px;">' + tickHeadersHtml + '</div>' +
                    '</div>' +
                    '<div style="position:relative;">' + rowsHtml + '</div>' +
                    '<div style="padding:9px 12px;background:var(--panel-heading-bg,rgba(148,163,184,0.08));border-top:1px solid var(--panel-border-color,#e2e8f0);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;font-size:11px;opacity:0.9;">' +
                        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;">' +
                            '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#10b981;display:inline-block;"></span>Completed</span>' +
                            '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#2563eb;display:inline-block;"></span>In Progress</span>' +
                            '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#94a3b8;display:inline-block;"></span>Planned</span>' +
                            '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#f43f5e;display:inline-block;"></span>Overdue</span>' +
                            '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;transform:rotate(45deg);background:#f59e0b;display:inline-block;"></span>Milestone</span>' +
                        '</div>' +
                        launchLegend +
                    '</div>' +
                '</div>' +
            '</div>'
        );
    }

    async function fetchAllPaginated(entity, baseParams, maxTotal) {
        const pageSize = 100;
        const limitTotal = Number.isFinite(maxTotal) && maxTotal > 0 ? Math.min(maxTotal, 1000) : 500;
        const out = [];
        let offset = 0;

        while (out.length < limitTotal) {
            const size = Math.min(pageSize, limitTotal - out.length);
            const params = Object.assign({}, baseParams || {}, {
                maxSize: size,
                offset: offset,
            });
            const res = await Espo.Ajax.getRequest(entity, params);
            const list = Array.isArray(res && res.list) ? res.list : [];
            for (let i = 0; i < list.length; i++) {
                out.push(list[i]);
            }
            const total = res && typeof res.total === 'number' ? res.total : null;
            if (list.length < size) break;
            offset += list.length;
            if (total !== null && offset >= total) break;
        }

        return out;
    }

    function renderProjectTimelineHtml(opts) {
        const projects = Array.isArray(opts.projects) ? opts.projects : [];
        const projectEntity = opts.projectEntity || 'Project';
        const esc = typeof opts.esc === 'function' ? opts.esc : (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

        if (projects.length === 0) {
            return '<div style="border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;background:var(--panel-bg,#ffffff);padding:28px;text-align:center;font-size:13px;opacity:0.75;">No projects to display on the timeline yet.</div>';
        }

        const todayIso = getTodayIso();
        const todayMs = Date.parse(todayIso + 'T00:00:00Z');

        const ranges = projects.map((p) => {
            const endMs = parseDay(p.targetEndDate) ?? parseDay(p.launchDate) ?? (todayMs + 14 * DAY_MS);
            const startMs = parseDay(p.startDate) ?? (endMs - 14 * DAY_MS);
            return {
                project: p,
                startMs: Math.min(startMs, endMs),
                endMs: Math.max(startMs + DAY_MS, endMs),
            };
        });

        const allPoints = [];
        ranges.forEach((r) => {
            allPoints.push(r.startMs, r.endMs);
            const l = parseDay(r.project.launchDate);
            if (l !== null) allPoints.push(l);
        });

        const rawMin = allPoints.length > 0 ? Math.min(...allPoints) : todayMs;
        const rawMax = allPoints.length > 0 ? Math.max(...allPoints) : (rawMin + 30 * DAY_MS);
        const minMs = rawMin - 2 * DAY_MS;
        const maxMs = Math.max(rawMax + 2 * DAY_MS, minMs + 14 * DAY_MS);
        const spanMs = Math.max(DAY_MS, maxMs - minMs);
        const pctOf = (ms) => Math.max(0, Math.min(100, ((ms - minMs) / spanMs) * 100));

        const tickCount = 6;
        const ticks = [];
        for (let i = 0; i <= tickCount; i++) {
            const ms = minMs + (spanMs * i) / tickCount;
            ticks.push({ ms, left: (i / tickCount) * 100, label: formatShort(ms) });
        }

        const todayPct = todayMs >= minMs && todayMs <= maxMs ? pctOf(todayMs) : null;
        let tickHeadersHtml = '';
        ticks.forEach((tk, idx) => {
            const transform = idx === ticks.length - 1
                ? 'transform:translateX(-100%);padding-right:8px;'
                : (idx === 0 ? 'padding-left:8px;' : 'transform:translateX(-50%);');
            tickHeadersHtml += '<span style="position:absolute;top:10px;left:' + tk.left.toFixed(2) + '%;white-space:nowrap;font-variant-numeric:tabular-nums;' + transform + '">' + esc(tk.label) + '</span>';
        });

        let rowsHtml = '';
        ranges.forEach((r) => {
            const p = r.project;
            const status = String(p.status || '');
            const isDone = status === 'Completed';
            const endIso = p.targetEndDate ? String(p.targetEndDate).slice(0, 10) : '';
            const isOverdue = !isDone && Boolean(endIso) && endIso < todayIso;
            const isActive = status === 'Active';
            const leftPct = pctOf(r.startMs);
            const widthPct = Math.max(3, Math.min(100 - leftPct, pctOf(r.endMs) - leftPct));
            const barBg = isDone ? '#10b981' : (isOverdue ? '#f43f5e' : (isActive ? '#2563eb' : '#94a3b8'));
            const progress = Number(p.progress || 0);
            const totalTasks = Number(p.totalTasks || 0);
            const completedTasks = Number(p.completedTasks || 0);
            const sub = (p.assignedUserName || 'Unassigned') + (totalTasks > 0 ? (' · ' + completedTasks + '/' + totalTasks + ' tasks') : '');
            const url = '#' + encodeURIComponent(projectEntity) + '/view/' + encodeURIComponent(p.id || '');

            let gridHtml = '';
            for (let i = 1; i < ticks.length - 1; i++) {
                gridHtml += '<div style="position:absolute;top:0;bottom:0;left:' + ticks[i].left.toFixed(2) + '%;border-left:1px solid var(--panel-border-color,#f1f5f9);pointer-events:none;"></div>';
            }
            if (todayPct !== null) {
                gridHtml += '<div title="Today" style="position:absolute;top:0;bottom:0;left:' + todayPct.toFixed(2) + '%;border-left:1px dashed rgba(59,130,246,0.75);pointer-events:none;"></div>';
            }

            rowsHtml +=
                '<div style="display:flex;align-items:center;border-top:1px solid var(--panel-border-color,#f1f5f9);">' +
                    '<div style="width:250px;flex-shrink:0;padding:9px 12px;border-right:1px solid var(--panel-border-color,#e2e8f0);min-width:0;">' +
                        '<a href="' + url + '" style="display:block;text-decoration:none;min-width:0;">' +
                            '<div style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-color,#0f172a);">' + esc(p.name) + '</div>' +
                            '<div style="font-size:11px;opacity:0.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--text-color,#475569);">' + esc(sub) + '</div>' +
                        '</a>' +
                    '</div>' +
                    '<div style="flex:1;position:relative;height:44px;">' +
                        gridHtml +
                        '<a href="' + url + '" title="' + esc(p.name) + ' (' + esc(formatShort(r.startMs)) + ' – ' + esc(formatShort(r.endMs)) + ')" style="position:absolute;top:50%;left:' + leftPct.toFixed(2) + '%;width:' + widthPct.toFixed(2) + '%;transform:translateY(-50%);height:24px;border-radius:4px;padding:0 8px;background:' + barBg + ';color:#ffffff;font-size:11px;font-weight:500;display:flex;align-items:center;justify-content:space-between;gap:6px;overflow:hidden;text-decoration:none;box-shadow:0 1px 2px rgba(15,23,42,0.12);">' +
                            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(p.name) + '</span>' +
                            '<span style="font-size:10px;opacity:0.9;flex-shrink:0;font-variant-numeric:tabular-nums;">' + progress + '%</span>' +
                        '</a>' +
                    '</div>' +
                '</div>';
        });

        return (
            '<div style="overflow-x:auto;">' +
                '<div style="min-width:720px;border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;background:var(--panel-bg,#ffffff);overflow:hidden;">' +
                    '<div style="display:flex;border-bottom:1px solid var(--panel-border-color,#e2e8f0);background:var(--panel-heading-bg,rgba(148,163,184,0.08));font-size:11px;font-weight:600;opacity:0.85;">' +
                        '<div style="width:250px;flex-shrink:0;padding:10px 12px;border-right:1px solid var(--panel-border-color,#e2e8f0);">Project / Lead</div>' +
                        '<div style="flex:1;position:relative;height:36px;">' + tickHeadersHtml + '</div>' +
                    '</div>' +
                    '<div style="position:relative;">' + rowsHtml + '</div>' +
                    '<div style="padding:9px 12px;background:var(--panel-heading-bg,rgba(148,163,184,0.08));border-top:1px solid var(--panel-border-color,#e2e8f0);display:flex;flex-wrap:wrap;align-items:center;gap:14px;font-size:11px;opacity:0.9;">' +
                        '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#10b981;display:inline-block;"></span>Completed</span>' +
                        '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#2563eb;display:inline-block;"></span>Active</span>' +
                        '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#94a3b8;display:inline-block;"></span>Planning / On Hold</span>' +
                        '<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#f43f5e;display:inline-block;"></span>Past Target</span>' +
                    '</div>' +
                '</div>' +
            '</div>'
        );
    }

    return {
        renderTimelineHtml,
        renderProjectTimelineHtml,
        fetchAllPaginated,
    };
});
`;
}

interface TimelineListViewParams {
  viewId: string;
  rendererId: string;
  mode: 'projects' | 'tasks';
  projectEntity: string;
  taskEntity: string;
  completedStatus: string;
  projectLabelSingular: string;
  projectLabelPlural: string;
  taskLabelPlural: string;
  defaultProjectFilter: string;
}

function buildEspoTimelineListView(params: TimelineListViewParams): string {
  const safeCompleted = params.completedStatus.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeProjPlural = params.projectLabelPlural.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeTaskPlural = params.taskLabelPlural.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const isProjectsMode = params.mode === 'projects';
  const btnLabel = isProjectsMode ? `${safeProjPlural} Timeline` : 'Timeline';
  const panelTitle = isProjectsMode ? `${safeProjPlural} Timeline` : `${safeTaskPlural} Timeline`;
  const aclTarget = isProjectsMode ? params.projectEntity : params.taskEntity;

  return `define('${params.viewId}', ['views/list', '${params.rendererId}'], (ListView, TimelineRenderer) => {
    return class extends ListView {
        setup() {
            super.setup();
            this._timelineOpen = false;
            this._timelineProjects = [];
            this._timelineTasks = [];
            this._timelineProjectId = '${params.defaultProjectFilter}';
            this._hideCompleted = false;
            this._loadingTimeline = false;
            this._timelineError = '';

            const btn = {
                action: 'timeline',
                html: '<span class="fas fa-stream fa-sm" style="margin-right:4px;"></span>${btnLabel}',
                style: 'default',
                acl: 'read',
                aclScope: '${aclTarget}',
            };
            if (typeof this.addMenuItem === 'function') {
                this.addMenuItem('buttons', btn);
            } else if (this.menu && Array.isArray(this.menu.buttons)) {
                this.menu.buttons.push(btn);
            }
        }

        afterRender() {
            super.afterRender();
            try {
                if (sessionStorage.getItem('espo_open_timeline') === '1') {
                    sessionStorage.removeItem('espo_open_timeline');
                    this._timelineOpen = true;
                }
            } catch (_) {}
            if (this._timelineOpen) {
                this.mountTimelinePanel();
                this.loadTimelineData();
            }
        }

        actionTimeline() {
            this._timelineOpen = !this._timelineOpen;
            if (this._timelineOpen) {
                this.mountTimelinePanel();
                this.loadTimelineData();
            } else {
                this.unmountTimelinePanel();
            }
        }

        unmountTimelinePanel() {
            this.$el.find('.espo-list-timeline-panel').hide();
            this.$el.find('.list-container, .search-container').css('display', '');
        }

        mountTimelinePanel() {
            this.$el.find('.list-container, .search-container').css('display', 'none');
            let $panel = this.$el.find('.espo-list-timeline-panel');
            if ($panel.length === 0) {
                $panel = $(
                    '<div class="espo-list-timeline-panel" style="margin-top:8px;">' +
                        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;margin-bottom:10px;background:var(--panel-bg,#ffffff);border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;">' +
                            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">' +
                                '<strong style="font-size:14px;"><span class="fas fa-stream" style="margin-right:6px;color:#2563eb;"></span>${panelTitle}</strong>' +
                                '<select class="form-control input-sm timeline-project-filter" style="width:auto;min-width:190px;">' +
                                    '<option value="all">All ${safeProjPlural}</option>' +
                                '</select>' +
                                '<label style="display:flex;align-items:center;gap:5px;margin:0;font-weight:normal;font-size:12px;cursor:pointer;">' +
                                    '<input type="checkbox" class="timeline-hide-completed"> Hide completed' +
                                '</label>' +
                            '</div>' +
                            '<div style="display:flex;align-items:center;gap:6px;">' +
                                '<button type="button" class="btn btn-default btn-sm timeline-refresh-btn"><span class="fas fa-sync-alt" style="margin-right:4px;"></span>Refresh</button>' +
                                '<button type="button" class="btn btn-default btn-sm timeline-back-btn"><span class="fas fa-list" style="margin-right:4px;"></span>Back to List</button>' +
                            '</div>' +
                        '</div>' +
                        '<div class="espo-list-timeline-body"></div>' +
                    '</div>'
                );
                const $listContainer = this.$el.find('.list-container');
                if ($listContainer.length > 0) {
                    $panel.insertBefore($listContainer);
                } else {
                    this.$el.append($panel);
                }

                $panel.find('.timeline-project-filter').on('change', (e) => {
                    this._timelineProjectId = String($(e.currentTarget).val() || 'all');
                    this.renderTimelineBody();
                });
                $panel.find('.timeline-hide-completed').on('change', (e) => {
                    this._hideCompleted = Boolean($(e.currentTarget).prop('checked'));
                    this.renderTimelineBody();
                });
                $panel.find('.timeline-refresh-btn').on('click', () => {
                    this.loadTimelineData();
                });
                $panel.find('.timeline-back-btn').on('click', () => {
                    this._timelineOpen = false;
                    this.unmountTimelinePanel();
                });
            }
            $panel.show();
        }

        loadTimelineData() {
            if (this._loadingTimeline) return;
            this._loadingTimeline = true;
            this._timelineError = '';
            const $body = this.$el.find('.espo-list-timeline-body');
            if ($body.length && this._timelineTasks.length === 0 && this._timelineProjects.length === 0) {
                $body.html('<div style="padding:20px;font-size:13px;opacity:0.7;">Loading timeline...</div>');
            }
            const projPromise = TimelineRenderer.fetchAllPaginated('${params.projectEntity}', {
                orderBy: 'name',
                order: 'asc',
            }, 300);
            const taskPromise = TimelineRenderer.fetchAllPaginated('${params.taskEntity}', {
                orderBy: 'dueDate',
                order: 'asc',
            }, 500);
            Promise.allSettled([projPromise, taskPromise]).then(([projRes, taskRes]) => {
                this._timelineProjects = projRes.status === 'fulfilled' ? projRes.value : [];
                this._timelineTasks = taskRes.status === 'fulfilled' ? taskRes.value : [];
                if (${isProjectsMode ? 'projRes' : 'taskRes'}.status === 'rejected') {
                    const err = (${isProjectsMode ? 'projRes' : 'taskRes'}).reason;
                    this._timelineError = (err && err.message) ? String(err.message) : 'Failed to load timeline records. Check your role permissions.';
                }
            }).finally(() => {
                this._loadingTimeline = false;
                if (!this.isRemoved() && this._timelineOpen) {
                    this.populateProjectFilter();
                    this.renderTimelineBody();
                }
            });
        }

        populateProjectFilter() {
            const $sel = this.$el.find('.timeline-project-filter');
            if (!$sel.length) return;
            const esc = (v) => this.getHelper().escapeString(String(v ?? ''));
            let html = '<option value="all">All ${safeProjPlural}</option>';
            this._timelineProjects.forEach((p) => {
                const selected = p.id === this._timelineProjectId ? ' selected' : '';
                html += '<option value="' + esc(p.id) + '"' + selected + '>' + esc(p.name || p.id) + '</option>';
            });
            $sel.html(html);
        }

        renderTimelineBody() {
            const $body = this.$el.find('.espo-list-timeline-body');
            if (!$body.length) return;
            const esc = (v) => this.getHelper().escapeString(String(v ?? ''));
            if (this._timelineError) {
                $body.html('<div class="alert alert-warning" style="font-size:13px;">' + esc(this._timelineError) + '</div>');
                return;
            }
            const projectsById = {};
            this._timelineProjects.forEach((p) => {
                if (p && p.id) projectsById[p.id] = p;
            });

            if (${isProjectsMode ? 'true' : 'false'} && this._timelineProjectId === 'all') {
                const visibleProjects = this._timelineProjects.filter((p) => {
                    if (this._hideCompleted && String(p.status || '') === 'Completed') return false;
                    return true;
                });
                $body.html(TimelineRenderer.renderProjectTimelineHtml({
                    projects: visibleProjects,
                    projectEntity: '${params.projectEntity}',
                    esc,
                }));
                return;
            }

            const activeProject = this._timelineProjectId !== 'all' ? (projectsById[this._timelineProjectId] || null) : null;
            const filtered = this._timelineTasks.filter((t) => {
                if (this._timelineProjectId !== 'all' && t.projectId !== this._timelineProjectId) return false;
                if (this._hideCompleted && String(t.status || '') === '${safeCompleted}') return false;
                return true;
            });
            $body.html(TimelineRenderer.renderTimelineHtml({
                tasks: filtered,
                projectsById,
                activeProject,
                completedStatus: '${safeCompleted}',
                taskEntity: '${params.taskEntity}',
                projectEntity: '${params.projectEntity}',
                showProjectName: this._timelineProjectId === 'all',
                esc,
            }));
        }
    };
});
`;
}

interface CrmAssistantTemplateParams {
  kebabModule: string;
  projectEntity: string;
  taskEntity: string;
  projectLabelSingular: string;
  projectLabelPlural: string;
  taskLabelSingular: string;
  taskLabelPlural: string;
  statuses: string[];
  defaultStatus: string;
  completedStatus: string;
  parentEntityTypes: string[];
  aiProxyUrl: string;
  allowUserAiOverride: boolean;
  whatsappBotNumber: string;
  defaultHourlyRate: number;
}

interface AdminAssistantSettingsParams {
  kebabModule: string;
  defaultAiProxyUrl: string;
  defaultAllowUserOverride: boolean;
}

function buildEspoCrmAdminAssistantSettingsView(params: AdminAssistantSettingsParams): string {
  const viewId = `custom:views/${params.kebabModule}/admin/assistant-settings`;
  const defaultsJson = JSON.stringify({
    defaultAiProxyUrl: params.defaultAiProxyUrl,
    defaultAllowUserOverride: params.defaultAllowUserOverride,
  });

  return `define('${viewId}', ['view'], (View) => {
    const DEFAULTS = ${defaultsJson};

    return class extends View {
        templateContent =
            '<div class="page-header">' +
                '<div class="row">' +
                    '<div class="col-lg-8 col-sm-8">' +
                        '<h3><a href="#Admin">Administration</a> <span class="breadcrumb-separator"><span class="chevron-right"></span></span> CRM Assistant AI Proxy</h3>' +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div class="crm-ai-admin-wrap" style="max-width:760px;"></div>';

        setup() {
            super.setup();
            this._loading = true;
            this._saving = false;
            this._testing = false;
            this._statusMsg = '';
            this._statusKind = 'info';
            this._state = this.readInitialState();
            this.loadFromServer();
        }

        isAdminUser() {
            const user = this.getUser();
            if (!user) return false;
            if (typeof user.isAdmin === 'function') return Boolean(user.isAdmin());
            return user.get('type') === 'admin';
        }

        readInitialState() {
            const cfg = this.getConfig();
            const rawUrl = cfg && cfg.get('crmAssistantAiProxyUrl');
            const rawEnabled = cfg && cfg.get('crmAssistantAiEnabled');
            const rawOverride = cfg && cfg.get('crmAssistantAllowUserOverride');
            const url = (rawUrl !== undefined && rawUrl !== null)
                ? String(rawUrl).trim().replace(/\\/+$/, '')
                : String(DEFAULTS.defaultAiProxyUrl || '').trim().replace(/\\/+$/, '');
            const enabled = (rawEnabled !== undefined && rawEnabled !== null)
                ? Boolean(rawEnabled)
                : Boolean(url);
            const allowOverride = (rawOverride !== undefined && rawOverride !== null)
                ? Boolean(rawOverride)
                : Boolean(DEFAULTS.defaultAllowUserOverride);
            return { url, enabled, allowOverride };
        }

        loadFromServer() {
            if (!this.isAdminUser()) {
                this._loading = false;
                return;
            }
            Espo.Ajax.getRequest('Settings').then((data) => {
                if (data && typeof data === 'object') {
                    const url = (data.crmAssistantAiProxyUrl !== undefined && data.crmAssistantAiProxyUrl !== null)
                        ? String(data.crmAssistantAiProxyUrl).trim().replace(/\\/+$/, '')
                        : this._state.url;
                    const enabled = (data.crmAssistantAiEnabled !== undefined && data.crmAssistantAiEnabled !== null)
                        ? Boolean(data.crmAssistantAiEnabled)
                        : Boolean(url);
                    const allowOverride = (data.crmAssistantAllowUserOverride !== undefined && data.crmAssistantAllowUserOverride !== null)
                        ? Boolean(data.crmAssistantAllowUserOverride)
                        : Boolean(this._state.allowOverride);
                    this._state = { url, enabled, allowOverride };
                }
            }).catch(() => {
                // Keep config fallback
            }).finally(() => {
                this._loading = false;
                if (!this.isRemoved()) this.renderForm();
            });
        }

        esc(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        afterRender() {
            super.afterRender();
            this.renderForm();
        }

        renderForm() {
            const $wrap = this.$el.find('.crm-ai-admin-wrap');
            if (!$wrap.length) return;

            if (!this.isAdminUser()) {
                $wrap.html(
                    '<div class="alert alert-danger">Only EspoCRM Administrators can modify global CRM Assistant AI Proxy settings.</div>'
                );
                return;
            }

            const statusHtml = this._statusMsg
                ? '<div class="alert alert-' + this.esc(this._statusKind) + '" style="margin-top:14px;margin-bottom:0;font-size:13px;">' + this.esc(this._statusMsg) + '</div>'
                : '';

            $wrap.html(
                '<div class="panel panel-default">' +
                    '<div class="panel-heading"><h4 class="panel-title">Organization-Wide AI Proxy Settings</h4></div>' +
                    '<div class="panel-body">' +
                        '<p class="text-muted" style="font-size:13px;margin-bottom:16px;">Configure once here so every logged-in EspoCRM user automatically uses this AI Proxy server. When disabled or unreachable, the assistant falls back smoothly to built-in local natural language parsing.</p>' +
                        '<form class="crm-ai-admin-form">' +
                            '<div class="checkbox" style="margin-bottom:14px;">' +
                                '<label>' +
                                    '<input type="checkbox" class="crm-ai-enabled"' + (this._state.enabled ? ' checked' : '') + '> ' +
                                    '<strong>Enable AI Proxy Mode for All Users</strong>' +
                                '</label>' +
                            '</div>' +
                            '<div class="form-group">' +
                                '<label class="control-label" for="crm-ai-proxy-url">AI Proxy Base URL</label>' +
                                '<input id="crm-ai-proxy-url" type="url" class="form-control crm-ai-url" value="' + this.esc(this._state.url) + '" placeholder="https://your-studio-host.example">' +
                                '<p class="help-block" style="font-size:12px;">The assistant sends intent parsing requests to <code>&lt;URL&gt;/api/crm-assistant/interpret</code>.</p>' +
                            '</div>' +
                            '<div class="checkbox" style="margin-bottom:18px;">' +
                                '<label>' +
                                    '<input type="checkbox" class="crm-ai-allow-override"' + (this._state.allowOverride ? ' checked' : '') + '> ' +
                                    'Allow individual users to override this URL in their browser' +
                                '</label>' +
                                '<p class="help-block" style="font-size:12px;margin-top:2px;">Leave unchecked to manage AI Proxy centrally for your entire team.</p>' +
                            '</div>' +
                            '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
                                '<button type="submit" class="btn btn-primary crm-ai-save"' + (this._saving ? ' disabled' : '') + '>' + (this._saving ? 'Saving...' : 'Save for All Users') + '</button>' +
                                '<button type="button" class="btn btn-default crm-ai-test"' + (this._testing ? ' disabled' : '') + '>' + (this._testing ? 'Testing...' : 'Test Connection') + '</button>' +
                                '<button type="button" class="btn btn-default crm-ai-reset">Reset to Local NLU</button>' +
                            '</div>' +
                            statusHtml +
                        '</form>' +
                    '</div>' +
                '</div>'
            );

            $wrap.find('.crm-ai-admin-form').on('submit', (e) => {
                e.preventDefault();
                this.readInputsIntoState($wrap);
                this.saveSettings();
            });

            $wrap.find('.crm-ai-test').on('click', () => {
                this.readInputsIntoState($wrap);
                this.testConnection();
            });

            $wrap.find('.crm-ai-reset').on('click', () => {
                this._state = { url: '', enabled: false, allowOverride: false };
                this.saveSettings('Reset to built-in local NLU for all users.');
            });
        }

        readInputsIntoState($wrap) {
            const url = String($wrap.find('.crm-ai-url').val() || '').trim().replace(/\\/+$/, '');
            const enabled = Boolean($wrap.find('.crm-ai-enabled').prop('checked'));
            const allowOverride = Boolean($wrap.find('.crm-ai-allow-override').prop('checked'));
            this._state = { url, enabled, allowOverride };
        }

        validateUrl(url) {
            if (!url) return true;
            return /^https?:\\/\\/[^\\s/$.?#].[^\\s]*$/i.test(url);
        }

        testConnection() {
            const url = this._state.url;
            if (!url) {
                this._statusKind = 'warning';
                this._statusMsg = 'Enter an AI Proxy Base URL first.';
                this.renderForm();
                return;
            }
            if (!this.validateUrl(url)) {
                this._statusKind = 'danger';
                this._statusMsg = 'Please enter a valid http:// or https:// URL.';
                this.renderForm();
                return;
            }
            this._testing = true;
            this._statusMsg = '';
            this.renderForm();

            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;

            fetch(url + '/api/crm-assistant/health', {
                method: 'GET',
                signal: controller ? controller.signal : undefined,
            }).then((res) => {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            }).then((data) => {
                if (data && data.geminiConfigured) {
                    this._statusKind = 'success';
                    this._statusMsg = 'Connected! AI Proxy is reachable and Gemini is configured.';
                } else {
                    this._statusKind = 'warning';
                    this._statusMsg = 'Proxy reachable, but GEMINI_API_KEY is not configured on that server yet.';
                }
            }).catch((err) => {
                this._statusKind = 'danger';
                const isPreviewHost = /^https?:\\/\\/ais-(dev|pre)-/i.test(url);
                if (isPreviewHost) {
                    this._statusMsg = 'That looks like a private AI Studio preview URL (ais-dev / ais-pre), which blocks cross-origin requests from EspoCRM. Publish the app or deploy this server to a public URL, then enter that public URL here.';
                } else {
                    this._statusMsg = 'Could not reach ' + url + '/api/crm-assistant/health (' + (err && err.message ? err.message : 'network/CORS error') + ').';
                }
            }).finally(() => {
                if (timer) clearTimeout(timer);
                this._testing = false;
                if (!this.isRemoved()) this.renderForm();
            });
        }

        saveSettings(customSuccess) {
            const url = this._state.url;
            if (!this.validateUrl(url)) {
                this._statusKind = 'danger';
                this._statusMsg = 'Please enter a valid http:// or https:// URL.';
                this.renderForm();
                return;
            }
            const effectiveEnabled = Boolean(this._state.enabled && url);
            const payload = {
                crmAssistantAiProxyUrl: url,
                crmAssistantAiEnabled: effectiveEnabled,
                crmAssistantAllowUserOverride: Boolean(this._state.allowOverride),
            };
            this._saving = true;
            this._statusMsg = '';
            this.renderForm();

            Espo.Ajax.patchRequest('Settings', payload).then(() => {
                const cfg = this.getConfig();
                if (cfg && typeof cfg.set === 'function') {
                    cfg.set('crmAssistantAiProxyUrl', payload.crmAssistantAiProxyUrl);
                    cfg.set('crmAssistantAiEnabled', payload.crmAssistantAiEnabled);
                    cfg.set('crmAssistantAllowUserOverride', payload.crmAssistantAllowUserOverride);
                }
                this._state = {
                    url: payload.crmAssistantAiProxyUrl,
                    enabled: payload.crmAssistantAiEnabled,
                    allowOverride: payload.crmAssistantAllowUserOverride,
                };
                this._statusKind = 'success';
                this._statusMsg = customSuccess || (
                    effectiveEnabled
                        ? 'Saved! All EspoCRM users will now use ' + url + '.'
                        : 'Saved! Local NLU is active globally for all users.'
                );
                if (typeof Espo !== 'undefined' && Espo.Ui && typeof Espo.Ui.success === 'function') {
                    Espo.Ui.success('CRM Assistant AI settings saved for all users.');
                }
            }).catch((err) => {
                this._statusKind = 'danger';
                this._statusMsg = 'Failed to save Settings (' + (err && err.message ? err.message : 'check admin permissions') + ').';
            }).finally(() => {
                this._saving = false;
                if (!this.isRemoved()) this.renderForm();
            });
        }
    };
});
`;
}

function buildEspoCrmAssistantView(params: CrmAssistantTemplateParams): string {
  const viewId = `custom:views/${params.kebabModule}/site/navbar/assistant`;
  const cfgJson = JSON.stringify(params);

  return `define('${viewId}', ['view'], (View) => {
    const CFG = ${cfgJson};
    const INTERNAL_SCOPES = {
        Preferences: 1, Settings: 1, LayoutManager: 1, Extension: 1, Import: 1,
        ActionHistoryRecord: 1, AuthToken: 1, AuthLogRecord: 1, PasswordChangeRequest: 1,
        Attachment: 1, Note: 1, Notification: 1, UniqueId: 1, DashletOptions: 1,
        Webhook: 1, EmailAccount: 1, InboundEmail: 1, ScheduledJob: 1,
        Portal: 1, PortalRole: 1, Role: 1, ArrayValue: 1,
    };

    return class extends View {
        templateContent = '<a href="javascript:" role="button" tabindex="0" class="nav-link assistant-navbar-btn" data-action="toggleAssistant" title="CRM Role-Based Chat &amp; Voice Assistant"><span class="fas fa-robot"></span></a>';

        events = {
            'click [data-action="toggleAssistant"]': function (e) {
                e.preventDefault();
                this.toggleDrawer();
            },
        };

        setup() {
            super.setup();
            this._defaultName = 'Atlas';
            this._drawerOpen = false;
            this._messages = [];
            this._undoStack = [];
            this._autoSpeak = true;
            this._autoListen = true;
            this._voiceSession = false;
            this._listening = false;
            this._speaking = false;
            this._currentUtter = null;
            this._relistenTimer = null;
            this._speakPoll = null;
            this._recognition = null;
            this._pendingDelete = null;
            this._pendingIntent = null;
            this._lastRecord = null;
            this._editingName = false;
            this._editingAiUrl = false;
            this._assistantName = this.loadAssistantName();
            this._needsNaming = this.checkNeedsNaming();
            this.refreshAiSettingsFromConfig();
            this._contextHashHandler = () => {
                this.updateContextBanner();
            };
            window.addEventListener('hashchange', this._contextHashHandler);
        }

        getStorageSuffix() {
            const user = this.getUser();
            return user && user.id ? String(user.id) : 'default';
        }

        isAdminUser() {
            const user = this.getUser();
            if (!user) return false;
            if (typeof user.isAdmin === 'function') return Boolean(user.isAdmin());
            return user.get('type') === 'admin';
        }

        getGlobalAiSettings() {
            const cfg = typeof this.getConfig === 'function' ? this.getConfig() : null;
            const rawUrl = cfg && typeof cfg.get === 'function' ? cfg.get('crmAssistantAiProxyUrl') : undefined;
            const rawEnabled = cfg && typeof cfg.get === 'function' ? cfg.get('crmAssistantAiEnabled') : undefined;
            const rawOverride = cfg && typeof cfg.get === 'function' ? cfg.get('crmAssistantAllowUserOverride') : undefined;
            const url = (rawUrl !== undefined && rawUrl !== null)
                ? String(rawUrl).trim().replace(/\\/+$/, '')
                : String(CFG.aiProxyUrl || '').trim().replace(/\\/+$/, '');
            const allowUserOverride = (rawOverride !== undefined && rawOverride !== null)
                ? Boolean(rawOverride)
                : Boolean(CFG.allowUserAiOverride);
            const enabled = (rawEnabled !== undefined && rawEnabled !== null)
                ? Boolean(rawEnabled && url)
                : Boolean(url);
            return { url, enabled, allowUserOverride };
        }

        refreshAiSettingsFromConfig() {
            const g = this.getGlobalAiSettings();
            this._allowUserAiOverride = g.allowUserOverride;
            this._globalAiUrl = g.url;
            this._globalAiEnabled = g.enabled;
            this._aiProxyUrl = this.loadAiProxyUrl();
            this._useAiMode = this.loadAiMode();
            this._usingGlobalAi = !this.hasLocalAiOverride();
        }

        hasLocalAiOverride() {
            if (!this.getGlobalAiSettings().allowUserOverride) return false;
            try {
                const stored = localStorage.getItem('espo_crm_assistant_ai_url_' + this.getStorageSuffix());
                return stored !== null;
            } catch (_) {
                return false;
            }
        }

        loadAiProxyUrl() {
            const g = this.getGlobalAiSettings();
            if (g.allowUserOverride) {
                try {
                    const stored = localStorage.getItem('espo_crm_assistant_ai_url_' + this.getStorageSuffix());
                    if (stored !== null) return String(stored).trim().replace(/\\/+$/, '');
                } catch (_) {}
            }
            return g.url;
        }

        loadAiMode() {
            const g = this.getGlobalAiSettings();
            const activeUrl = this.loadAiProxyUrl();
            if (!activeUrl) return false;
            try {
                const val = localStorage.getItem('espo_crm_assistant_ai_mode_' + this.getStorageSuffix());
                if (val === '1') return true;
                if (val === '0') return false;
            } catch (_) {}
            if (g.allowUserOverride && this.hasLocalAiOverride()) {
                return Boolean(activeUrl);
            }
            return Boolean(g.enabled && activeUrl);
        }

        saveAiSettings(url, enabled) {
            const cleanUrl = String(url || '').trim().replace(/\\/+$/, '');
            this._aiProxyUrl = cleanUrl;
            this._useAiMode = Boolean(enabled && cleanUrl);
            this._editingAiUrl = false;
            this._usingGlobalAi = false;
            try {
                const suffix = this.getStorageSuffix();
                localStorage.setItem('espo_crm_assistant_ai_url_' + suffix, cleanUrl);
                localStorage.setItem('espo_crm_assistant_ai_mode_' + suffix, this._useAiMode ? '1' : '0');
            } catch (_) {}
            this.syncSpeakButton();
            this.updateContextBanner();
            this.renderMessages();
        }

        saveAiModePreference(enabled) {
            this._useAiMode = Boolean(enabled && this._aiProxyUrl);
            try {
                localStorage.setItem('espo_crm_assistant_ai_mode_' + this.getStorageSuffix(), this._useAiMode ? '1' : '0');
            } catch (_) {}
            this.syncSpeakButton();
            this.updateContextBanner();
        }

        clearLocalAiOverride() {
            try {
                const suffix = this.getStorageSuffix();
                localStorage.removeItem('espo_crm_assistant_ai_url_' + suffix);
                localStorage.removeItem('espo_crm_assistant_ai_mode_' + suffix);
            } catch (_) {}
            this._editingAiUrl = false;
            this.refreshAiSettingsFromConfig();
            this.syncSpeakButton();
            this.updateContextBanner();
            this.renderMessages();
        }

        async saveGlobalAiSettings(url, enabled, allowUserOverride) {
            const cleanUrl = String(url || '').trim().replace(/\\/+$/, '');
            const payload = {
                crmAssistantAiProxyUrl: cleanUrl,
                crmAssistantAiEnabled: Boolean(enabled && cleanUrl),
                crmAssistantAllowUserOverride: Boolean(allowUserOverride),
            };
            await Espo.Ajax.patchRequest('Settings', payload);
            const cfg = typeof this.getConfig === 'function' ? this.getConfig() : null;
            if (cfg && typeof cfg.set === 'function') {
                cfg.set('crmAssistantAiProxyUrl', payload.crmAssistantAiProxyUrl);
                cfg.set('crmAssistantAiEnabled', payload.crmAssistantAiEnabled);
                cfg.set('crmAssistantAllowUserOverride', payload.crmAssistantAllowUserOverride);
            }
            try {
                const suffix = this.getStorageSuffix();
                localStorage.removeItem('espo_crm_assistant_ai_url_' + suffix);
                localStorage.setItem('espo_crm_assistant_ai_mode_' + suffix, payload.crmAssistantAiEnabled ? '1' : '0');
            } catch (_) {}
            this._editingAiUrl = false;
            this.refreshAiSettingsFromConfig();
            this.syncSpeakButton();
            this.updateContextBanner();
            this.renderMessages();
            return payload;
        }

        loadAssistantName() {
            try {
                const val = localStorage.getItem('espo_crm_assistant_name_' + this.getStorageSuffix());
                return val && val.trim() ? val.trim() : this._defaultName;
            } catch (_) {
                return this._defaultName;
            }
        }

        checkNeedsNaming() {
            try {
                return !localStorage.getItem('espo_crm_assistant_named_' + this.getStorageSuffix());
            } catch (_) {
                return false;
            }
        }

        saveAssistantName(rawName) {
            const clean = String(rawName || '').trim().slice(0, 32) || this._defaultName;
            this._assistantName = clean;
            this._needsNaming = false;
            this._editingName = false;
            try {
                const suffix = this.getStorageSuffix();
                localStorage.setItem('espo_crm_assistant_name_' + suffix, clean);
                localStorage.setItem('espo_crm_assistant_named_' + suffix, '1');
            } catch (_) {}
            $('#espo-crm-assistant-drawer .assistant-title-name').text(clean);
            $('#espo-crm-assistant-drawer').attr('aria-label', clean + ' CRM Assistant');
            $('#espo-crm-assistant-fab .assistant-fab-name').text(clean);
            $('#espo-crm-assistant-fab').attr('aria-label', 'Open ' + clean + ' CRM Assistant');
            this.renderMessages();
            return clean;
        }

        ensureAssistantStyles() {
            if (document.getElementById('espo-crm-assistant-styles')) return;
            const css =
                '#espo-crm-assistant-drawer .assistant-header{padding:12px 14px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:8px;}' +
                '#espo-crm-assistant-drawer .assistant-toolbar{display:flex;align-items:center;gap:5px;flex-shrink:0;}' +
                '#espo-crm-assistant-drawer .assistant-reply-chips{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;}' +
                '#espo-crm-assistant-drawer .assistant-chip-btn{font-size:11px;padding:3px 8px;border-radius:4px;line-height:1.3;}' +
                '#espo-crm-assistant-drawer .assistant-msg-footer{margin-top:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;}' +
                '@media (max-width: 600px){' +
                    '#espo-crm-assistant-drawer{width:100vw !important;max-width:100vw !important;border-left:none !important;}' +
                    '#espo-crm-assistant-drawer .assistant-header{flex-wrap:wrap;padding:10px 12px !important;gap:6px;}' +
                    '#espo-crm-assistant-drawer .assistant-toolbar{flex-wrap:wrap;width:100%;justify-content:flex-end;gap:4px !important;}' +
                    '#espo-crm-assistant-drawer .assistant-toolbar .btn{min-height:32px;min-width:32px;padding:4px 8px;}' +
                    '#espo-crm-assistant-drawer .assistant-feed{padding:10px !important;}' +
                    '#espo-crm-assistant-drawer .assistant-input{font-size:16px !important;min-height:38px;}' +
                    '#espo-crm-assistant-drawer .assistant-form{padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px)) !important;}' +
                    '#espo-crm-assistant-fab{bottom:max(16px, env(safe-area-inset-bottom,16px)) !important;right:14px !important;padding:9px 12px !important;}' +
                '}';
            $('head').append('<style id="espo-crm-assistant-styles">' + css + '</style>');
        }

        afterRender() {
            if (super.afterRender) {
                super.afterRender();
            }
            this.ensureAssistantStyles();
            this.ensureFloatingButton();
        }

        ensureFloatingButton() {
            this.ensureAssistantStyles();
            let $fab = $('#espo-crm-assistant-fab');
            if ($fab.length > 0) {
                $fab.find('.assistant-fab-name').text(this._assistantName);
                return $fab;
            }

            $fab = $(
                '<button id="espo-crm-assistant-fab" type="button" aria-label="Open ' + this.esc(this._assistantName) + ' CRM Assistant" ' +
                'style="position:fixed;bottom:22px;right:22px;z-index:1050;display:inline-flex;align-items:center;gap:8px;padding:10px 14px;' +
                'background:#0f172a;color:#ffffff;border:1px solid rgba(255,255,255,0.16);border-radius:10px;font-size:12px;font-weight:600;' +
                'box-shadow:0 10px 25px rgba(15,23,42,0.28);cursor:pointer;line-height:1;">' +
                    '<span class="fas fa-robot" style="color:#60a5fa;font-size:14px;"></span>' +
                    '<span class="assistant-fab-name">' + this.esc(this._assistantName) + '</span>' +
                    '<span class="fas fa-microphone" style="opacity:0.75;font-size:11px;"></span>' +
                '</button>'
            );

            $fab.on('click', (e) => {
                e.preventDefault();
                this.openDrawer();
            });

            $('body').append($fab);
            if (this._drawerOpen) {
                $fab.hide();
            }
            return $fab;
        }

        onRemove() {
            window.removeEventListener('hashchange', this._contextHashHandler);
            this.stopVoiceConversation();
            $('#espo-crm-assistant-drawer').remove();
            $('#espo-crm-assistant-fab').remove();
            $('#espo-crm-assistant-styles').remove();
            if (super.onRemove) {
                super.onRemove();
            }
        }

        esc(str) {
            return this.getHelper().escapeString(String(str === undefined || str === null ? '' : str));
        }

        refreshCurrentCrmView() {
            try {
                if (window.Backbone && Backbone.history && Backbone.history.fragment) {
                    Backbone.history.loadUrl(Backbone.history.fragment);
                }
            } catch (_) {
                // Non-fatal if view cannot be reloaded directly
            }
        }

        getUserAccessSummary() {
            const user = this.getUser();
            const isAdmin = user && typeof user.isAdmin === 'function' ? Boolean(user.isAdmin()) : (user && user.get('type') === 'admin');
            const userName = user ? (user.get('name') || user.get('userName') || 'CRM User') : 'CRM User';
            const rolesMap = user ? (user.get('rolesNames') || {}) : {};
            const teamsMap = user ? (user.get('teamsNames') || {}) : {};
            const roleNames = isAdmin ? ['Administrator (Full Access)'] : Object.values(rolesMap).filter(Boolean);
            const teamNames = Object.values(teamsMap).filter(Boolean);
            const scopes = this.getAccessibleScopes();
            return {
                userName,
                isAdmin,
                roleNames: roleNames.length ? roleNames : ['Standard CRM Role'],
                teamNames,
                scopes,
            };
        }

        canAccess(scope, action) {
            const user = this.getUser();
            if (!user) return false;
            if (typeof user.isAdmin === 'function' && user.isAdmin()) return true;
            if (user.get('type') === 'admin') return true;
            const acl = this.getAcl();
            if (!acl) return false;
            try {
                if (typeof acl.checkScope === 'function') {
                    return Boolean(acl.checkScope(scope, action));
                }
                if (typeof acl.check === 'function') {
                    return Boolean(acl.check(scope, action));
                }
            } catch (_) {
                return false;
            }
            return false;
        }

        getAccessLevelLabel(scope, action) {
            const user = this.getUser();
            if (user && ((typeof user.isAdmin === 'function' && user.isAdmin()) || user.get('type') === 'admin')) {
                return 'all';
            }
            const acl = this.getAcl();
            if (!acl) return 'no';
            try {
                if (typeof acl.getLevel === 'function') {
                    return String(acl.getLevel(scope, action) || 'no');
                }
            } catch (_) {}
            return this.canAccess(scope, action) ? 'yes' : 'no';
        }

        getAccessibleScopes() {
            const scopesMeta = this.getMetadata().get('scopes') || {};
            const lang = this.getLanguage();
            const list = [];
            Object.keys(scopesMeta).forEach((scope) => {
                const def = scopesMeta[scope];
                if (!def || !def.entity || def.disabled || def.object === false || INTERNAL_SCOPES[scope]) {
                    return;
                }
                const canRead = this.canAccess(scope, 'read');
                const canCreate = this.canAccess(scope, 'create');
                const canEdit = this.canAccess(scope, 'edit');
                const canDelete = this.canAccess(scope, 'delete');
                if (!canRead && !canCreate && !canEdit && !canDelete) return;
                const singular = (lang && typeof lang.translate === 'function' ? lang.translate(scope, 'scopeNames') : scope) || scope;
                const plural = (lang && typeof lang.translate === 'function' ? lang.translate(scope, 'scopeNamesPlural') : scope + 's') || (scope + 's');
                list.push({
                    scope,
                    singular,
                    plural,
                    stream: Boolean(def.stream) && this.canAccess(scope, 'stream'),
                    read: canRead,
                    create: canCreate,
                    edit: canEdit,
                    delete: canDelete,
                    tab: Boolean(def.tab),
                });
            });
            list.sort((a, b) => {
                if (a.scope === CFG.projectEntity) return -1;
                if (b.scope === CFG.projectEntity) return 1;
                if (a.scope === CFG.taskEntity) return -1;
                if (b.scope === CFG.taskEntity) return 1;
                return a.singular.localeCompare(b.singular);
            });
            return list;
        }

        getScopeAliases(entry) {
            const spaced = entry.scope.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
            const set = new Set([
                entry.scope.toLowerCase(),
                spaced,
                spaced + 's',
                entry.singular.toLowerCase(),
                entry.plural.toLowerCase(),
            ]);
            if (entry.scope === CFG.projectEntity) {
                set.add('project');
                set.add('projects');
                set.add(CFG.projectLabelSingular.toLowerCase());
                set.add(CFG.projectLabelPlural.toLowerCase());
            }
            if (entry.scope === CFG.taskEntity) {
                set.add('project task');
                set.add('project tasks');
                set.add('task');
                set.add('tasks');
                set.add('todo');
                set.add('todos');
                set.add('to-do');
                set.add('to do');
                set.add('work item');
                set.add('work items');
                set.add(CFG.taskLabelSingular.toLowerCase());
                set.add(CFG.taskLabelPlural.toLowerCase());
            }
            if (entry.scope === 'Account') {
                set.add('client');
                set.add('clients');
                set.add('customer');
                set.add('customers');
                set.add('company');
                set.add('companies');
            }
            if (entry.scope === 'Opportunity') {
                set.add('deal');
                set.add('deals');
            }
            if (entry.scope === 'Case') {
                set.add('ticket');
                set.add('tickets');
                set.add('issue');
                set.add('issues');
            }
            if (entry.scope === 'Lead') {
                set.add('prospect');
                set.add('prospects');
            }
            return Array.from(set).filter(Boolean).sort((a, b) => b.length - a.length);
        }

        findScopeMentionInText(text) {
            const lower = String(text || '').toLowerCase();
            if (!lower) return null;
            const scopes = this.getAccessibleScopes();
            let best = null;
            let bestLen = 0;
            scopes.forEach((entry) => {
                const aliases = this.getScopeAliases(entry);
                aliases.forEach((alias) => {
                    if (alias.length <= bestLen) return;
                    const escAlias = alias.replace(/[.*+?^\\u0024\\u007b\\u007d()|[\\]\\\\]/g, '\\\\$&');
                    const re = new RegExp('(?:^|[^a-z0-9])(' + escAlias + ')(?:$|[^a-z0-9])', 'i');
                    const m = lower.match(re);
                    if (m) {
                        best = { entry, alias };
                        bestLen = alias.length;
                    }
                });
            });
            return best;
        }

        resolveScopeFromText(phrase) {
            const clean = String(phrase || '').trim().toLowerCase().replace(/^the\\s+/, '');
            if (!clean) return null;
            const scopes = this.getAccessibleScopes();
            // Exact match first
            for (let i = 0; i < scopes.length; i++) {
                const aliases = this.getScopeAliases(scopes[i]);
                if (aliases.indexOf(clean) !== -1) {
                    return scopes[i];
                }
            }
            // Prefix match (when followed by record name/details)
            let best = null;
            let bestLen = 0;
            scopes.forEach((entry) => {
                const aliases = this.getScopeAliases(entry);
                aliases.forEach((alias) => {
                    if (alias.length > bestLen && (clean === alias || clean.indexOf(alias + ' ') === 0)) {
                        best = { entry, alias, rest: clean.slice(alias.length).trim() };
                        bestLen = alias.length;
                    }
                });
            });
            return best ? best.entry : null;
        }

        extractLeadingScopeAndRest(rawBody) {
            const trimmed = String(rawBody || '').trim();
            const lower = trimmed.toLowerCase();
            const scopes = this.getAccessibleScopes();
            let best = null;
            let bestLen = 0;
            scopes.forEach((entry) => {
                const aliases = this.getScopeAliases(entry);
                aliases.forEach((alias) => {
                    if (alias.length > bestLen && (lower === alias || lower.indexOf(alias + ' ') === 0)) {
                        best = { entry, rest: trimmed.slice(alias.length).trim() };
                        bestLen = alias.length;
                    }
                });
            });
            return best;
        }

        denyReply(scope, action, viaVoice) {
            const access = this.getUserAccessSummary();
            const msg = 'Permission denied: your role (' + access.roleNames.join(', ') + ') does not have ' + action + ' access on ' + scope + '.';
            this.appendAssistantReply(
                msg,
                '<div style="color:#b91c1c;"><strong>Role Permission Denied</strong><div style="margin-top:4px;">' + this.esc(msg) + '</div></div>',
                viaVoice
            );
        }

        getCurrentContext() {
            const hash = (window.location.hash || '').replace(/^#/, '');
            const match = hash.match(/^([A-Za-z0-9_]+)\\/view\\/([^/?#]+)/);
            if (match) {
                return { entityType: match[1], id: decodeURIComponent(match[2]) };
            }
            const listMatch = hash.match(/^([A-Za-z0-9_]+)(?:\\/(list|kanban|calendar))?/);
            if (listMatch) {
                return { entityType: listMatch[1], id: null, mode: listMatch[2] || 'list' };
            }
            return null;
        }

        resolveCurrentProjectId() {
            const ctx = this.getCurrentContext();
            if (!ctx || !ctx.id) return Promise.resolve(null);
            if (ctx.entityType === CFG.projectEntity) {
                return Promise.resolve({ id: ctx.id, name: null });
            }
            if (ctx.entityType === CFG.taskEntity) {
                return Espo.Ajax.getRequest(CFG.taskEntity + '/' + encodeURIComponent(ctx.id)).then((task) => {
                    if (task && task.projectId) {
                        return { id: task.projectId, name: task.projectName || null };
                    }
                    return null;
                }).catch(() => null);
            }
            return Promise.resolve(null);
        }

        ensureDrawer() {
            this.ensureAssistantStyles();
            let $drawer = $('#espo-crm-assistant-drawer');
            if ($drawer.length > 0) return $drawer;

            const waDigits = String(CFG.whatsappBotNumber || '').replace(/[^\\d]/g, '');
            const waHeaderBtn = waDigits
                ? '<a class="btn btn-default btn-xs assistant-wa-link" href="https://wa.me/' + waDigits + '?text=' + encodeURIComponent('Hi ' + this._assistantName) + '" target="_blank" rel="noopener noreferrer" title="Chat on WhatsApp" style="color:#16a34a;"><span class="fab fa-whatsapp"></span></a>'
                : '';

            $drawer = $(
                '<aside id="espo-crm-assistant-drawer" aria-label="CRM Assistant" style="display:none;position:fixed;top:0;right:0;bottom:0;width:440px;max-width:100vw;z-index:1060;background:var(--panel-bg,#ffffff);color:var(--text-color,#1e293b);border-left:1px solid var(--panel-border-color,#cbd5e1);box-shadow:-8px 0 28px rgba(15,23,42,0.16);flex-direction:column;">' +
                    '<div class="assistant-header">' +
                        '<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">' +
                            '<span class="fas fa-robot" style="font-size:16px;color:var(--brand-primary,#2563eb);flex-shrink:0;"></span>' +
                            '<div style="min-width:0;">' +
                                '<div style="display:flex;align-items:center;gap:6px;">' +
                                    '<span class="assistant-title-name" style="font-weight:600;font-size:14px;">' + this.esc(this._assistantName) + '</span>' +
                                    '<button type="button" class="btn btn-link btn-xs assistant-rename-btn" title="Rename assistant" style="padding:0 3px;opacity:0.65;"><span class="fas fa-pencil-alt"></span></button>' +
                                '</div>' +
                                '<div class="assistant-context-line" style="font-size:11px;opacity:0.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Syncing CRM role permissions...</div>' +
                            '</div>' +
                        '</div>' +
                        '<div class="assistant-toolbar">' +
                            waHeaderBtn +
                            '<button type="button" class="btn btn-default btn-xs assistant-ai-toggle" title="Optional Studio AI mode"><span class="fas fa-magic"></span></button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-access-btn" title="Show my CRM roles &amp; permissions"><span class="fas fa-shield-alt"></span></button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-speak-toggle" title="Toggle voice replies"><span class="fas fa-volume-up"></span></button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-autolisten-toggle" title="Toggle hands-free auto-listen after reply"><span class="fas fa-sync-alt"></span></button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-clear-btn" title="New conversation"><span class="fas fa-redo"></span></button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-close-btn" title="Close"><span class="fas fa-times"></span></button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="assistant-feed" style="flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:var(--main-bg,#f8fafc);"></div>' +
                    '<div class="assistant-listening-banner" style="display:none;padding:8px 14px;background:#fef2f2;color:#b91c1c;border-top:1px solid #fecaca;font-size:12px;align-items:center;justify-content:space-between;">' +
                        '<span class="assistant-listening-label"><span class="fas fa-microphone" style="margin-right:6px;"></span>Listening... speak your command</span>' +
                        '<button type="button" class="btn btn-danger btn-xs assistant-stop-mic">Stop</button>' +
                    '</div>' +
                    '<form class="assistant-form" style="padding:10px 12px;border-top:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;gap:8px;background:var(--panel-bg,#ffffff);">' +
                        '<button type="button" class="btn btn-default btn-sm assistant-mic-btn" title="Speak command"><span class="fas fa-microphone"></span></button>' +
                        '<input type="text" class="form-control input-sm assistant-input" placeholder="Command any CRM workflow (voice or text)..." style="flex:1;">' +
                        '<button type="submit" class="btn btn-primary btn-sm"><span class="fas fa-paper-plane"></span></button>' +
                    '</form>' +
                '</aside>'
            );

            $('body').append($drawer);

            $drawer.find('.assistant-close-btn').on('click', () => this.closeDrawer());
            $drawer.find('.assistant-rename-btn').on('click', () => {
                this._editingName = !this._editingName;
                this.renderMessages();
            });
            $drawer.find('.assistant-ai-toggle').on('click', (e) => {
                this.refreshAiSettingsFromConfig();
                if (e && e.shiftKey && (this.isAdminUser() || this._allowUserAiOverride)) {
                    this._editingAiUrl = !this._editingAiUrl;
                    this.renderMessages();
                    return;
                }
                if (!this._aiProxyUrl) {
                    this._editingAiUrl = !this._editingAiUrl;
                    this.renderMessages();
                    return;
                }
                this.saveAiModePreference(!this._useAiMode);
            });
            $drawer.find('.assistant-access-btn').on('click', () => this.handleUserCommand('Show my roles and permissions', false));
            $drawer.find('.assistant-clear-btn').on('click', () => {
                this.stopVoiceConversation();
                this._messages = [];
                this._pendingDelete = null;
                this._pendingIntent = null;
                this.renderMessages();
            });
            $drawer.find('.assistant-speak-toggle').on('click', () => {
                this._autoSpeak = !this._autoSpeak;
                if (!this._autoSpeak) this.stopSpeaking();
                this.syncSpeakButton();
            });
            $drawer.find('.assistant-autolisten-toggle').on('click', () => {
                this._autoListen = !this._autoListen;
                if (!this._autoListen) {
                    this.clearRelistenTimer();
                }
                this.syncSpeakButton();
            });
            $drawer.find('.assistant-mic-btn').on('click', () => this.toggleListening());
            $drawer.find('.assistant-stop-mic').on('click', () => this.stopVoiceConversation());
            $drawer.find('.assistant-form').on('submit', (e) => {
                e.preventDefault();
                const $input = $drawer.find('.assistant-input');
                const val = ($input.val() || '').toString().trim();
                if (!val) return;
                $input.val('');
                this.stopVoiceConversation();
                this.handleUserCommand(val, false);
            });

            this.syncSpeakButton();
            this.renderMessages();
            this.updateContextBanner();
            return $drawer;
        }

        syncSpeakButton() {
            const $btn = $('#espo-crm-assistant-drawer .assistant-speak-toggle');
            if ($btn.length) {
                $btn.toggleClass('btn-primary', this._autoSpeak).toggleClass('btn-default', !this._autoSpeak);
                $btn.find('span').attr('class', this._autoSpeak ? 'fas fa-volume-up' : 'fas fa-volume-mute');
            }
            const $loopBtn = $('#espo-crm-assistant-drawer .assistant-autolisten-toggle');
            if ($loopBtn.length) {
                $loopBtn.toggleClass('btn-primary', this._autoListen).toggleClass('btn-default', !this._autoListen);
                $loopBtn.attr('title', this._autoListen ? 'Hands-free auto-listen after response is ON' : 'Hands-free auto-listen after response is OFF');
            }
            const $aiBtn = $('#espo-crm-assistant-drawer .assistant-ai-toggle');
            if ($aiBtn.length) {
                const aiActive = Boolean(this._useAiMode && this._aiProxyUrl);
                $aiBtn.toggleClass('btn-primary', aiActive).toggleClass('btn-default', !aiActive);
                const scopeNote = this.isAdminUser() ? ' — Shift+click to edit for all users' : (this._allowUserAiOverride ? ' — Shift+click to override' : ' (managed by Admin)');
                $aiBtn.attr('title', aiActive ? ('AI Proxy ON (' + this._aiProxyUrl + ')' + scopeNote) : (this._aiProxyUrl ? ('AI Proxy OFF (Local NLU)' + scopeNote) : (this.isAdminUser() ? 'Configure Global AI Proxy URL for all users' : 'AI Proxy not configured by Admin')));
            }
        }

        updateContextBanner() {
            const $line = $('#espo-crm-assistant-drawer .assistant-context-line');
            if (!$line.length) return;
            const access = this.getUserAccessSummary();
            const ctx = this.getCurrentContext();
            const roleText = access.isAdmin ? 'Admin' : access.roleNames.join(', ');
            const ctxText = ctx && ctx.id ? (' · Viewing ' + ctx.entityType) : (' · ' + access.scopes.length + ' CRM entities');
            const modeTag = (this._useAiMode && this._aiProxyUrl) ? ' · AI' : '';
            $line.text(access.userName + ' (' + roleText + ')' + ctxText + modeTag);
        }

        toggleDrawer() {
            if (this._drawerOpen) {
                this.closeDrawer();
            } else {
                this.openDrawer();
            }
        }

        openDrawer() {
            const $drawer = this.ensureDrawer();
            this._drawerOpen = true;
            this.refreshAiSettingsFromConfig();
            this.syncSpeakButton();
            $drawer.css('display', 'flex');
            $('#espo-crm-assistant-fab').hide();
            this.updateContextBanner();
            this.renderMessages();
            $drawer.find('.assistant-input').trigger('focus');
        }

        closeDrawer() {
            this._drawerOpen = false;
            this.stopVoiceConversation();
            $('#espo-crm-assistant-drawer').hide();
            $('#espo-crm-assistant-fab').css('display', 'inline-flex');
        }

        pushUndo(entry) {
            this._undoStack.push(entry);
            if (this._undoStack.length > 15) {
                this._undoStack.shift();
            }
            return entry;
        }

        async runUndoEntry(entry, viaVoice) {
            if (!entry || entry.undone) {
                this.appendAssistantReply('That action was already undone.', null, viaVoice);
                return;
            }
            try {
                if (entry.type === 'delete_created') {
                    if (!this.canAccess(entry.scope, 'delete')) {
                        this.denyReply(entry.scope, 'delete', viaVoice);
                        return;
                    }
                    await Espo.Ajax.deleteRequest(entry.scope + '/' + encodeURIComponent(entry.id));
                } else if (entry.type === 'restore_fields') {
                    if (!this.canAccess(entry.scope, 'edit')) {
                        this.denyReply(entry.scope, 'edit', viaVoice);
                        return;
                    }
                    await Espo.Ajax.putRequest(entry.scope + '/' + encodeURIComponent(entry.id), entry.previousFields || {});
                }
                entry.undone = true;
                this.refreshCurrentCrmView();
                this.appendAssistantReply('Undid: ' + entry.summary + '.', null, viaVoice);
            } catch (err) {
                this.appendAssistantReply('Could not undo (' + (err && err.message ? err.message : 'CRM error') + ').', null, viaVoice);
            }
        }

        renderMessages() {
            const $feed = $('#espo-crm-assistant-drawer .assistant-feed');
            if (!$feed.length) return;

            let namingCardHtml = '';
            if (this._needsNaming || this._editingName) {
                const heading = this._needsNaming
                    ? ('Hi, I am ' + this.esc(this._defaultName) + ' — what would you like to name me?')
                    : 'Rename your CRM assistant';
                namingCardHtml =
                    '<form class="assistant-naming-form" style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:12px;font-size:12px;">' +
                        '<div style="font-weight:600;margin-bottom:4px;">' + heading + '</div>' +
                        '<div style="opacity:0.8;margin-bottom:8px;">Pick a custom name or keep the default (' + this.esc(this._defaultName) + ').</div>' +
                        '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
                            '<input type="text" class="form-control input-sm assistant-name-input" value="' + this.esc(this._assistantName) + '" placeholder="' + this.esc(this._defaultName) + '" maxlength="32" style="flex:1;min-width:140px;">' +
                            '<button type="submit" class="btn btn-primary btn-xs">Save</button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-keep-default-name">Keep ' + this.esc(this._defaultName) + '</button>' +
                        '</div>' +
                    '</form>';
            }

            let aiCardHtml = '';
            if (this._editingAiUrl) {
                const isAdmin = this.isAdminUser();
                const g = this.getGlobalAiSettings();
                if (isAdmin) {
                    aiCardHtml =
                        '<form class="assistant-ai-url-form" data-scope="global" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:12px;font-size:12px;">' +
                            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">' +
                                '<strong style="font-weight:600;">Global AI Proxy (All Users)</strong>' +
                                '<a href="#Admin/crmAssistantSettings" class="assistant-open-admin-ai" style="font-size:11px;">Open Admin Page</a>' +
                            '</div>' +
                            '<div style="opacity:0.8;margin-bottom:8px;">Saves to EspoCRM Settings so every user automatically shares this AI Proxy URL (with local NLU fallback).</div>' +
                            '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">' +
                                '<input type="url" class="form-control input-sm assistant-ai-url-input" value="' + this.esc(g.url || this._aiProxyUrl) + '" placeholder="https://your-studio-host.example" style="flex:1;min-width:160px;">' +
                                '<button type="submit" class="btn btn-primary btn-xs">Save for All Users</button>' +
                                '<button type="button" class="btn btn-default btn-xs assistant-ai-url-clear">Disable Globally</button>' +
                            '</div>' +
                            '<label style="display:flex;align-items:center;gap:6px;font-weight:normal;margin:0;opacity:0.85;cursor:pointer;">' +
                                '<input type="checkbox" class="assistant-ai-allow-override"' + (g.allowUserOverride ? ' checked' : '') + '> Allow individual users to override' +
                            '</label>' +
                        '</form>';
                } else if (g.allowUserOverride) {
                    aiCardHtml =
                        '<form class="assistant-ai-url-form" data-scope="user" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:12px;font-size:12px;">' +
                            '<div style="font-weight:600;margin-bottom:4px;">Personal AI Proxy Override</div>' +
                            '<div style="opacity:0.8;margin-bottom:8px;">Your administrator allows overriding the default AI Proxy URL for your browser.</div>' +
                            '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
                                '<input type="url" class="form-control input-sm assistant-ai-url-input" value="' + this.esc(this._aiProxyUrl) + '" placeholder="https://your-studio-host.example" style="flex:1;min-width:160px;">' +
                                '<button type="submit" class="btn btn-primary btn-xs">Save Override</button>' +
                                '<button type="button" class="btn btn-default btn-xs assistant-ai-use-org">Use Org Default</button>' +
                            '</div>' +
                        '</form>';
                } else {
                    aiCardHtml =
                        '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:12px;font-size:12px;">' +
                            '<div style="font-weight:600;margin-bottom:4px;">AI Proxy Managed by Administrator</div>' +
                            '<div style="opacity:0.85;">' + (g.url ? ('Using organization proxy: <code>' + this.esc(g.url) + '</code>.') : 'AI Proxy is not configured yet. Ask your EspoCRM Administrator to set it in <strong>Administration → CRM Assistant</strong>.') + '</div>' +
                        '</div>';
                }
            }

            if (this._messages.length === 0) {
                const access = this.getUserAccessSummary();
                const starters = [
                    'Show my roles and permissions',
                    'Any pending tasks for me?',
                    'Show overdue tasks',
                    'Show active ' + CFG.projectLabelPlural.toLowerCase(),
                ];
                if (this.canAccess('Meeting', 'create')) starters.push('Schedule meeting Q1 Sync tomorrow 10:00');
                if (this.canAccess('Email', 'create')) starters.push('Draft email to ops@acme.com subject Follow Up body Checking status');
                if (this.canAccess('Lead', 'create')) starters.push('Create lead Acme Inbound');
                starters.push('Open Kanban');

                const adminAiLink = access.isAdmin
                    ? '<div style="margin-top:6px;"><a href="javascript:" class="assistant-ai-config-btn" style="font-size:11px;">Configure global AI Proxy for all users →</a></div>'
                    : '';

                let html =
                    namingCardHtml +
                    aiCardHtml +
                    '<div style="background:var(--panel-bg,#ffffff);border:1px solid var(--panel-border-color,#e2e8f0);border-radius:6px;padding:12px;font-size:12px;">' +
                        '<div style="font-weight:600;margin-bottom:4px;">' + this.esc(this._assistantName) + ' · Signed in as ' + this.esc(access.userName) + ' (' + this.esc(access.roleNames.join(', ')) + ')</div>' +
                        '<div style="opacity:0.85;line-height:1.45;">I inherit your exact EspoCRM role across <strong>' + access.scopes.length + '</strong> enabled entities. Create, read, update, email, schedule meetings/calls, log hours, post notes, or undo changes anytime.</div>' +
                        adminAiLink +
                    '</div>' +
                    '<div style="font-size:11px;font-weight:600;text-transform:uppercase;opacity:0.65;margin-top:4px;">Quick commands</div>';

                starters.forEach((s) => {
                    html += '<button type="button" class="btn btn-default btn-sm assistant-starter" data-prompt="' + this.esc(s) + '" style="text-align:left;white-space:normal;">' + this.esc(s) + '</button>';
                });

                $feed.html(html);
                this.bindNamingFormHandlers($feed);
                $feed.find('.assistant-starter').on('click', (e) => {
                    const prompt = $(e.currentTarget).attr('data-prompt') || '';
                    if (prompt) this.handleUserCommand(prompt, false);
                });
                return;
            }

            let html = namingCardHtml + aiCardHtml;
            this._messages.forEach((m, idx) => {
                if (m.role === 'user') {
                    html +=
                        '<div style="display:flex;justify-content:flex-end;">' +
                            '<div style="max-width:88%;background:var(--brand-primary,#2563eb);color:#ffffff;padding:8px 12px;border-radius:6px;font-size:13px;line-height:1.4;">' +
                                (m.viaVoice ? '<div style="font-size:10px;opacity:0.85;margin-bottom:2px;"><span class="fas fa-microphone"></span> Voice</div>' : '') +
                                this.esc(m.text) +
                            '</div>' +
                        '</div>';
                } else {
                    let chipsHtml = '';
                    if (Array.isArray(m.actions) && m.actions.length > 0) {
                        chipsHtml = '<div class="assistant-reply-chips">';
                        m.actions.forEach((act, aIdx) => {
                            if (act.hidden) return;
                            const btnCls = act.kind === 'primary'
                                ? 'btn-primary'
                                : (act.kind === 'danger' ? 'btn-danger' : 'btn-default');
                            chipsHtml +=
                                '<button type="button" class="btn ' + btnCls + ' btn-xs assistant-chip-btn" data-msg-idx="' + idx + '" data-act-idx="' + aIdx + '">' +
                                    this.esc(act.label) +
                                '</button>';
                        });
                        chipsHtml += '</div>';
                    }
                    html +=
                        '<div style="display:flex;justify-content:flex-start;">' +
                            '<div style="max-width:94%;background:var(--panel-bg,#ffffff);border:1px solid var(--panel-border-color,#e2e8f0);padding:10px 12px;border-radius:6px;font-size:13px;line-height:1.45;">' +
                                '<div>' + m.html + '</div>' +
                                chipsHtml +
                                '<div class="assistant-msg-footer">' +
                                    (m.sourceTag ? '<span style="opacity:0.55;font-size:10px;">' + this.esc(m.sourceTag) + '</span>' : '<span></span>') +
                                    '<a href="javascript:" class="small assistant-listen-msg" data-idx="' + idx + '" style="opacity:0.75;"><span class="fas fa-volume-up"></span> Listen</a>' +
                                '</div>' +
                            '</div>' +
                        '</div>';
                }
            });

            $feed.html(html);
            this.bindNamingFormHandlers($feed);
            $feed.find('.assistant-listen-msg').on('click', (e) => {
                e.preventDefault();
                const idx = Number($(e.currentTarget).attr('data-idx'));
                const msg = this._messages[idx];
                if (msg && msg.text) this.speakText(msg.text);
            });
            $feed.find('.assistant-chip-btn').on('click', async (e) => {
                e.preventDefault();
                const mIdx = Number($(e.currentTarget).attr('data-msg-idx'));
                const aIdx = Number($(e.currentTarget).attr('data-act-idx'));
                const msg = this._messages[mIdx];
                const act = msg && msg.actions && msg.actions[aIdx];
                if (!act) return;
                if (act.hash) {
                    window.location.hash = act.hash;
                    return;
                }
                if (typeof act.onClick === 'function') {
                    await act.onClick();
                    this.renderMessages();
                }
            });
            $feed.find('.assistant-confirm-delete-btn').on('click', (e) => {
                e.preventDefault();
                this.executePendingDelete(false);
            });
            $feed.find('.assistant-cancel-delete-btn').on('click', (e) => {
                e.preventDefault();
                this._pendingDelete = null;
                this.appendAssistantReply('Deletion cancelled.', null, false);
            });
            $feed.scrollTop($feed[0].scrollHeight);
        }

        bindNamingFormHandlers($feed) {
            $feed.find('.assistant-naming-form').on('submit', (e) => {
                e.preventDefault();
                const val = $feed.find('.assistant-name-input').val();
                const saved = this.saveAssistantName(val);
                this.appendAssistantReply('Got it! You can call me ' + saved + ' from now on.', null, false);
            });
            $feed.find('.assistant-keep-default-name').on('click', () => {
                const saved = this.saveAssistantName(this._defaultName);
                this.appendAssistantReply('Keeping default name ' + saved + '. How can I help?', null, false);
            });
            $feed.find('.assistant-ai-config-btn').on('click', (e) => {
                e.preventDefault();
                this._editingAiUrl = true;
                this.renderMessages();
            });
            $feed.find('.assistant-open-admin-ai').on('click', () => {
                this.closeDrawer();
            });
            $feed.find('.assistant-ai-url-form').on('submit', async (e) => {
                e.preventDefault();
                const $form = $(e.currentTarget);
                const scope = $form.attr('data-scope');
                const url = String($form.find('.assistant-ai-url-input').val() || '').trim().replace(/\\/+$/, '');
                if (url && !/^https?:\\/\\/[^\\s/$.?#].[^\\s]*$/i.test(url)) {
                    this.appendAssistantReply('Please enter a valid http:// or https:// AI Proxy URL.', null, false);
                    return;
                }
                if (scope === 'global' && this.isAdminUser()) {
                    const allowOverride = Boolean($form.find('.assistant-ai-allow-override').prop('checked'));
                    try {
                        await this.saveGlobalAiSettings(url, Boolean(url), allowOverride);
                        this.appendAssistantReply(
                            url
                                ? ('Saved global AI Proxy (' + url + ') for all EspoCRM users.')
                                : 'Disabled global AI Proxy. All users will use built-in local NLU.',
                            null,
                            false
                        );
                    } catch (err) {
                        this.appendAssistantReply('Could not save global Settings (' + (err && err.message ? err.message : 'check admin permissions') + ').', null, false);
                    }
                    return;
                }
                this.saveAiSettings(url, Boolean(url));
                this.appendAssistantReply(url ? ('Saved personal AI Proxy override for ' + this._aiProxyUrl + '.') : 'Switched to built-in local NLU mode.', null, false);
            });
            $feed.find('.assistant-ai-url-clear').on('click', async () => {
                if (this.isAdminUser()) {
                    try {
                        await this.saveGlobalAiSettings('', false, false);
                        this.appendAssistantReply('Disabled global AI Proxy. All users will use built-in local NLU.', null, false);
                    } catch (err) {
                        this.appendAssistantReply('Could not update global Settings (' + (err && err.message ? err.message : 'check admin permissions') + ').', null, false);
                    }
                    return;
                }
                this.saveAiModePreference(false);
                this.renderMessages();
                this.appendAssistantReply('Switched to built-in local NLU mode.', null, false);
            });
            $feed.find('.assistant-ai-use-org').on('click', () => {
                this.clearLocalAiOverride();
                this.appendAssistantReply('Reverted to the organization-wide AI Proxy setting.', null, false);
            });
        }

        appendAssistantReply(plainText, htmlContent, viaVoice, opts) {
            this._messages.push({
                role: 'assistant',
                text: plainText,
                html: htmlContent || this.esc(plainText),
                actions: (opts && Array.isArray(opts.actions)) ? opts.actions : undefined,
                sourceTag: opts && opts.sourceTag ? opts.sourceTag : undefined,
            });
            this.renderMessages();
            const shouldRelisten = Boolean(viaVoice && this._voiceSession && this._autoListen && this._drawerOpen);
            if (viaVoice && this._autoSpeak && plainText && ('speechSynthesis' in window)) {
                this.speakText(plainText, { autoListenAfter: shouldRelisten });
            } else if (shouldRelisten) {
                this.scheduleRelisten(350);
            }
        }

        clearRelistenTimer() {
            if (this._relistenTimer) {
                clearTimeout(this._relistenTimer);
                this._relistenTimer = null;
            }
        }

        clearSpeakPoll() {
            if (this._speakPoll) {
                clearInterval(this._speakPoll);
                this._speakPoll = null;
            }
        }

        syncListeningUi() {
            const $banner = $('#espo-crm-assistant-drawer .assistant-listening-banner');
            const $label = $('#espo-crm-assistant-drawer .assistant-listening-label');
            const $micBtn = $('#espo-crm-assistant-drawer .assistant-mic-btn');
            if (this._listening) {
                $label.html('<span class="fas fa-microphone" style="margin-right:6px;"></span>Listening... speak your command');
                $banner.css('display', 'flex');
                $micBtn.addClass('btn-danger').removeClass('btn-default');
            } else if (this._speaking && this._voiceSession && this._autoListen) {
                $label.html('<span class="fas fa-volume-up" style="margin-right:6px;"></span>Responding... will listen after');
                $banner.css('display', 'flex');
                $micBtn.removeClass('btn-danger').addClass('btn-default');
            } else {
                $banner.hide();
                $micBtn.removeClass('btn-danger').addClass('btn-default');
            }
        }

        scheduleRelisten(delayMs) {
            this.clearRelistenTimer();
            if (!this._voiceSession || !this._autoListen || !this._drawerOpen || this._listening) return;
            this._relistenTimer = setTimeout(() => {
                this._relistenTimer = null;
                if (this._voiceSession && this._autoListen && this._drawerOpen && !this._listening && !this._speaking) {
                    this.startListening();
                }
            }, delayMs || 320);
        }

        speakText(text, opts) {
            const autoListenAfter = Boolean(opts && opts.autoListenAfter);
            this.clearRelistenTimer();
            this.clearSpeakPoll();
            if (!('speechSynthesis' in window)) {
                if (autoListenAfter) this.scheduleRelisten(350);
                return;
            }
            try {
                window.speechSynthesis.cancel();
                const utter = new SpeechSynthesisUtterance(String(text).slice(0, 600));
                utter.rate = 1.02;
                this._currentUtter = utter;
                this._speaking = true;
                this.syncListeningUi();

                const startedAt = Date.now();
                const finishSpeech = () => {
                    if (this._currentUtter !== utter) return;
                    this._currentUtter = null;
                    this._speaking = false;
                    this.clearSpeakPoll();
                    this.syncListeningUi();
                    if (autoListenAfter && this._voiceSession && this._autoListen && this._drawerOpen) {
                        this.scheduleRelisten(320);
                    }
                };

                utter.onend = finishSpeech;
                utter.onerror = finishSpeech;

                // Chrome safety poll in case speechSynthesis drops onend
                this._speakPoll = setInterval(() => {
                    if (this._currentUtter !== utter) {
                        this.clearSpeakPoll();
                        return;
                    }
                    const elapsed = Date.now() - startedAt;
                    if (elapsed > 900 && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
                        finishSpeech();
                    } else if (elapsed > 28000) {
                        finishSpeech();
                    }
                }, 400);

                window.speechSynthesis.speak(utter);
            } catch (_) {
                this._currentUtter = null;
                this._speaking = false;
                this.clearSpeakPoll();
                this.syncListeningUi();
                if (autoListenAfter) this.scheduleRelisten(350);
            }
        }

        stopSpeaking() {
            this._currentUtter = null;
            this._speaking = false;
            this.clearSpeakPoll();
            if ('speechSynthesis' in window) {
                try { window.speechSynthesis.cancel(); } catch (_) {}
            }
            this.syncListeningUi();
        }

        stopVoiceConversation() {
            this._voiceSession = false;
            this.clearRelistenTimer();
            this.stopSpeaking();
            this.stopListening(false);
            this.syncListeningUi();
        }

        toggleListening() {
            if (this._listening) {
                this.stopVoiceConversation();
                return;
            }
            this._voiceSession = true;
            this.clearRelistenTimer();
            this.stopSpeaking();
            this.startListening();
        }

        startListening() {
            if (this._listening) return;
            const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SpeechRec) {
                this._voiceSession = false;
                Espo.Ui.warning('Voice input requires Chrome, Edge, or Safari SpeechRecognition support.');
                return;
            }
            try {
                const rec = new SpeechRec();
                rec.lang = 'en-US';
                rec.interimResults = false;
                rec.maxAlternatives = 1;
                let gotResult = false;

                rec.onresult = (event) => {
                    gotResult = true;
                    const transcript = event.results && event.results[0] && event.results[0][0]
                        ? event.results[0][0].transcript
                        : '';
                    this.stopListening(true);
                    if (transcript && transcript.trim()) {
                        this.handleUserCommand(transcript.trim(), true);
                    } else if (this._voiceSession && this._autoListen && this._drawerOpen) {
                        this.scheduleRelisten(350);
                    }
                };
                rec.onerror = (event) => {
                    const errCode = event && event.error ? String(event.error) : '';
                    if (errCode === 'aborted') {
                        this.stopListening(true);
                        return;
                    }
                    this._voiceSession = false;
                    this.stopListening(false);
                    if (errCode !== 'no-speech') {
                        Espo.Ui.warning('Could not capture voice. Check microphone permission or type your command.');
                    }
                };
                rec.onend = () => {
                    if (this._recognition === rec) {
                        this.stopListening(gotResult);
                        if (!gotResult) {
                            this._voiceSession = false;
                            this.syncListeningUi();
                        }
                    }
                };
                this._recognition = rec;
                this._listening = true;
                this.syncListeningUi();
                rec.start();
            } catch (_) {
                this._voiceSession = false;
                this.stopListening(false);
                Espo.Ui.warning('Unable to start microphone voice recognition.');
            }
        }

        stopListening(preserveSession) {
            if (!preserveSession) {
                this._voiceSession = false;
            }
            this._listening = false;
            if (this._recognition) {
                const oldRec = this._recognition;
                this._recognition = null;
                try { oldRec.stop(); } catch (_) {}
            }
            this.syncListeningUi();
        }

        getEntityFieldDefs(scope) {
            return this.getMetadata().get('entityDefs.' + scope + '.fields') || {};
        }

        getEntityLinks(scope) {
            return this.getMetadata().get('entityDefs.' + scope + '.links') || {};
        }

        findMatchingUser(query) {
            const q = String(query || '').trim();
            if (!q) return Promise.resolve(null);
            return Espo.Ajax.getRequest('User', {
                maxSize: 5,
                select: 'id,name,userName',
                primaryFilter: 'active',
                textFilter: q,
            }).then((res) => {
                const list = (res && res.list) || [];
                return list[0] || null;
            }).catch(() => null);
        }

        getAssistantNameVariants() {
            const base = String(this._assistantName || '').trim();
            if (!base) return [];
            const list = [base];
            if (base.length > 3 && /s$/i.test(base)) {
                list.push(base.slice(0, -1));
            } else if (base.length > 2 && !/s$/i.test(base)) {
                list.push(base + 's');
            }
            return list;
        }

        buildNameAlternation() {
            const variants = this.getAssistantNameVariants();
            if (!variants.length) return '';
            return variants
                .map((v) => v.replace(/[.*+?^\\u0024\\u007b\\u007d()|[\\]\\\\]/g, '\\\\$&'))
                .join('|');
        }

        stripFillers(text) {
            let s = String(text || '').trim();
            s = s.replace(/[.!?]+$/g, '').trim();
            // Strip pure hesitation sounds anywhere ("um", "umm", "uh", "ah", "mm", "hmm", "erm", "er", "uh-huh")
            s = s.replace(/\\b(?:um+|uhh*|ahh*|mm+|hmm+|mhm+|erm+|er+|uh[-\\s]?huh)\\b[,.;:]*\\s*/gi, ' ').replace(/\\s+/g, ' ').trim();
            // Strip conversational discourse starters when followed by more words
            let prev = '';
            while (prev !== s) {
                prev = s;
                s = s.replace(/^(?:oh+|so|well|like|right|actually|basically|honestly|literally|anyway|you know|i mean|let me see|wait|listen|look|alright|yeah|yep|yup)[,;:\\s]+(?=\\S)/i, '').trim();
                s = s.replace(/^[,;:\\s]+/, '').trim();
            }
            // Strip filler "like" right before action/request verbs ("can you like show projects")
            s = s.replace(/,?\\s*\\blike\\b[,\\s]+(?=(?:show|list|find|get|create|add|make|open|go|update|edit|change|assign|complete|delete|remove|post|check|tell|rename|help|can|could|would|please)\\b)/gi, ' ');
            s = s.replace(/\\s+/g, ' ').replace(/^[.,;:\\s]+|[.,;:\\s]+$/g, '').trim();
            return s;
        }

        classifyConversationalChatter(rawText) {
            const noFillers = this.stripFillers(rawText);
            const stripped = noFillers.toLowerCase().replace(/[,!?.:;]+/g, ' ').replace(/\\s+/g, ' ').trim();

            if (!stripped) {
                return { type: 'filler' };
            }

            if (/^(?:(?:hi|hello|hey|yo|sup|howdy|good morning|good afternoon|good evening)\\s+)?(?:how are you(?: doing)?|how(?:'s| is) it going|how do you do|what(?:'s| is) up|whats up|are you there|you there|are you listening)(?:\\s+[a-z0-9']+)?$/i.test(stripped)) {
                if (/there|listening/.test(stripped)) return { type: 'presence' };
                return { type: 'smalltalk' };
            }

            const nameAlt = this.buildNameAlternation();
            const greetingWords = '(?:hi|hello|hey|howdy|yo|sup|greetings|namaste|good morning|good afternoon|good evening|good day|good night|ok|okay)';
            if (new RegExp('^' + greetingWords + '(?:\\\\s+(?:there|mate|buddy|friend|assistant|boss))?$', 'i').test(stripped)) {
                return { type: 'greeting' };
            }
            if (nameAlt) {
                if (new RegExp('^(?:' + greetingWords + '\\\\s+(?:there\\\\s+)?)?(?:' + nameAlt + ')(?:\\\\s+(?:please|buddy|mate))?$', 'i').test(stripped)) {
                    return { type: 'greeting' };
                }
                const salMatch = stripped.match(new RegExp('^' + greetingWords + '\\\\s+(?:there\\\\s+)?([a-z0-9\\']{3,20})$', 'i'));
                if (salMatch && this.scoreSimilarity(salMatch[1], this._assistantName) >= 0.58) {
                    return { type: 'greeting' };
                }
            }
            return null;
        }

        cleanUtterance(raw) {
            let s = this.stripFillers(raw);
            const nameAlt = this.buildNameAlternation();
            if (nameAlt) {
                const wakeRe = new RegExp('^(?:(?:hey|hi|hello|ok|okay|yo|good morning|good afternoon|good evening)[,;:\\\\s]+)?(?:there[,;:\\\\s]+)?(?:' + nameAlt + ')[,;:\\\\s]+', 'i');
                s = s.replace(wakeRe, '').trim();
                const tailNameRe = new RegExp('[,;:\\\\s]+(?:' + nameAlt + ')$', 'i');
                s = s.replace(tailNameRe, '').trim();
            }
            s = this.stripFillers(s);
            let prev = '';
            while (prev !== s) {
                prev = s;
                s = s.replace(/^(?:please|kindly|can you|could you|would you|will you|can we|could we|i want you to|i want to|i need to|we need to|i(?:'d| would) like to|let us|let's|go ahead and|just|like)\\s+/i, '').trim();
                s = s.replace(/^help me\\s+(?=(?:create|add|make|start|open|show|list|find|get|update|edit|change|assign|complete|finish|mark|delete|remove|post|link|check)\\b)/i, '').trim();
            }
            // Keep "for me" / "to me" intact so self-owned queries like "Any pending tasks for me" know onlyMy=true
            s = s.replace(/[,\\s]+(?:please|kindly)$/i, '').replace(/[.!?]+$/g, '').trim();
            return s;
        }

        scoreSimilarity(query, target) {
            const q = String(query || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\\s+/g, ' ').trim();
            const t = String(target || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\\s+/g, ' ').trim();
            if (!q || !t) return 0;
            if (t === q) return 1;
            if (t.indexOf(q) !== -1) return 0.92;
            if (q.indexOf(t) !== -1 && t.length >= 3) return 0.88;
            // Bigram Dice coefficient for voice mishearings ("live at" -> "livvent")
            const bigrams = (str) => {
                const compact = str.replace(/\\s+/g, '');
                const res = [];
                for (let i = 0; i < compact.length - 1; i++) {
                    res.push(compact.slice(i, i + 2));
                }
                return res;
            };
            const bgQ = bigrams(q);
            const bgT = bigrams(t);
            if (!bgQ.length || !bgT.length) return 0;
            const tCopy = bgT.slice();
            let matches = 0;
            bgQ.forEach((b) => {
                const idx = tCopy.indexOf(b);
                if (idx !== -1) {
                    matches += 1;
                    tCopy.splice(idx, 1);
                }
            });
            return (2 * matches) / (bgQ.length + bgT.length);
        }

        async findMatchingRecord(scope, query) {
            if (!this.canAccess(scope, 'read')) return Promise.resolve(null);
            const q = String(query || '').trim();
            const params = {
                maxSize: 5,
                orderBy: 'modifiedAt',
                order: 'desc',
            };
            if (q) params.textFilter = q;
            try {
                const res = await Espo.Ajax.getRequest(scope, params);
                const list = (res && res.list) || [];
                if (list.length > 0 || !q) return list[0] || null;
                // Fallback fuzzy search against recent records (handles voice typos like "live at" -> "Livvent")
                const recent = await Espo.Ajax.getRequest(scope, {
                    maxSize: 25,
                    orderBy: 'modifiedAt',
                    order: 'desc',
                });
                const recentList = (recent && recent.list) || [];
                let bestRec = null;
                let bestScore = 0;
                recentList.forEach((rec) => {
                    const s = this.scoreSimilarity(q, this.getRecordLabel(rec));
                    if (s > bestScore) {
                        bestScore = s;
                        bestRec = rec;
                    }
                });
                return bestScore >= 0.42 ? bestRec : null;
            } catch (_) {
                return null;
            }
        }

        getRecordLabel(rec) {
            if (!rec) return 'Record';
            return rec.name || rec.subject || rec.title || ((rec.firstName || '') + ' ' + (rec.lastName || '')).trim() || rec.userName || rec.id;
        }

        parseCreatePhrase(bodyText) {
            let body = String(bodyText || '').trim().replace(/^(?:a|an|the|new|another)\\s+/i, '').trim();
            body = body.replace(/^(?:new)\\s+/i, '').trim();

            // Check explicit "name it X" / "named X" / "called X" / "titled X" anywhere
            let explicitName = null;
            const namedPattern = body.match(/(?:,|\\s)+(?:name\\s+it|call\\s+it|named|called|titled|with\\s+name)\\s+(.+)$/i);
            if (namedPattern) {
                explicitName = namedPattern[1].trim().replace(/^["']|["']$/g, '');
                body = body.slice(0, namedPattern.index).trim().replace(/,+$/, '').trim();
            }

            // 1) Leading entity ("project Test", "project task Verify QA", "lead Acme Corp email ...")
            const leading = this.extractLeadingScopeAndRest(body);
            if (leading) {
                let rest = explicitName || leading.rest || '';
                rest = rest.replace(/^(?:named|called|titled|name\\s+it|call\\s+it)\\s+/i, '').trim();
                return { scopeEntry: leading.entry, rest };
            }

            // 2) Trailing entity before attributes ("test project task", "marketing project", "acme corp account")
            const scopes = this.getAccessibleScopes();
            const lowerBody = body.toLowerCase();
            let bestTail = null;
            let bestTailLen = 0;
            scopes.forEach((entry) => {
                const aliases = this.getScopeAliases(entry);
                aliases.forEach((alias) => {
                    const suffix = ' ' + alias;
                    if (alias.length > bestTailLen && lowerBody.endsWith(suffix)) {
                        const prefixName = body.slice(0, body.length - suffix.length).trim();
                        bestTail = { scopeEntry: entry, rest: explicitName || prefixName };
                        bestTailLen = alias.length;
                    }
                });
            });
            if (bestTail) {
                bestTail.rest = bestTail.rest.replace(/^(?:a|an|the|new|test\\s+of)\\s+/i, '').trim();
                return bestTail;
            }

            // 3) Mid-sentence entity ("test project task in Livvent" / "demo project for Account Acme")
            for (let i = 0; i < scopes.length; i++) {
                const entry = scopes[i];
                const aliases = this.getScopeAliases(entry);
                for (let j = 0; j < aliases.length; j++) {
                    const alias = aliases[j];
                    const idx = lowerBody.indexOf(' ' + alias + ' ');
                    if (idx > 0) {
                        const before = body.slice(0, idx).replace(/^(?:a|an|the|new)\\s+/i, '').trim();
                        const after = body.slice(idx + alias.length + 2).trim();
                        const combined = explicitName
                            ? (explicitName + ' ' + after).trim()
                            : (before + ' ' + after).trim();
                        return { scopeEntry: entry, rest: combined };
                    }
                }
            }

            const genericPlaceholder = /^(?:record|records|item|items|entry|entries|one|something|anything|thing|entity)$/i;
            const fallbackRest = explicitName || (genericPlaceholder.test(body) ? '' : body);
            return { scopeEntry: null, rest: fallbackRest };
        }

        async executeCreateRecord(scopeEntry, rawRest, viaVoice) {
            if (!this.canAccess(scopeEntry.scope, 'create')) {
                this.denyReply(scopeEntry.scope, 'create', viaVoice);
                return;
            }
            let bodyText = String(rawRest || '').trim().replace(/^(?:named|called|titled|name\\s+it|call\\s+it)\\s+/i, '').trim();
            if (!bodyText) {
                this._pendingIntent = { type: 'create_needs_name', scopeEntry };
                this.appendAssistantReply(
                    'What should I name the new ' + scopeEntry.singular + '?',
                    null,
                    viaVoice
                );
                return;
            }

            const payload = await this.parseNaturalEntityFields(scopeEntry.scope, bodyText);
            if (scopeEntry.scope === CFG.taskEntity && !payload.projectId) {
                if (this._lastRecord && this._lastRecord.scope === CFG.projectEntity) {
                    payload.projectId = this._lastRecord.id;
                    payload.projectName = this._lastRecord.name;
                } else {
                    const ctxProj = await this.resolveCurrentProjectId();
                    if (ctxProj) {
                        payload.projectId = ctxProj.id;
                        payload.projectName = ctxProj.name || undefined;
                    } else {
                        const fallbackProj = await this.findMatchingRecord(CFG.projectEntity, '');
                        if (fallbackProj) {
                            payload.projectId = fallbackProj.id;
                            payload.projectName = fallbackProj.name;
                        }
                    }
                }
            }

            const created = await Espo.Ajax.postRequest(scopeEntry.scope, payload);
            this._pendingIntent = null;
            const createdLabel = this.getRecordLabel(created);
            this._lastRecord = { scope: scopeEntry.scope, id: created.id, name: createdLabel };
            this.refreshCurrentCrmView();
            const relInfo = created.parentName
                ? (' (' + created.parentType + ': ' + created.parentName + ')')
                : (created.projectName ? (' in ' + created.projectName) : '');
            const undoEntry = this.pushUndo({
                type: 'delete_created',
                scope: scopeEntry.scope,
                id: created.id,
                summary: 'Create ' + scopeEntry.singular + ' ' + createdLabel,
            });
            this.appendAssistantReply(
                'Created ' + scopeEntry.singular + ' ' + createdLabel + relInfo + '.',
                'Created ' + this.esc(scopeEntry.singular) + ' <a href="#' + scopeEntry.scope + '/view/' + encodeURIComponent(created.id) + '"><strong>' + this.esc(createdLabel) + '</strong></a>' + this.esc(relInfo) + '.',
                viaVoice,
                {
                    actions: [
                        { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                        { label: 'Open ' + scopeEntry.singular, hash: '#' + scopeEntry.scope + '/view/' + encodeURIComponent(created.id) },
                    ],
                }
            );
        }

        parseScheduleWindow(text) {
            const raw = String(text || '');
            const now = new Date();
            let base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
            if (/\\btomorrow\\b/i.test(raw)) {
                base.setUTCDate(base.getUTCDate() + 1);
            } else {
                const isoMatch = raw.match(/\\b(\\d{4}-\\d{2}-\\d{2})\\b/);
                if (isoMatch) {
                    const parsed = Date.parse(isoMatch[1] + 'T00:00:00Z');
                    if (!isNaN(parsed)) base = new Date(parsed);
                }
            }
            let hours = 10;
            let mins = 0;
            const time24 = raw.match(/\\b(\\d{1,2}):(\\d{2})(?:\\s*(am|pm))?\\b/i);
            const timeAmPm = raw.match(/\\b(\\d{1,2})\\s*(am|pm)\\b/i);
            if (time24) {
                hours = parseInt(time24[1], 10);
                mins = parseInt(time24[2], 10);
                if (time24[3] && time24[3].toLowerCase() === 'pm' && hours < 12) hours += 12;
                if (time24[3] && time24[3].toLowerCase() === 'am' && hours === 12) hours = 0;
            } else if (timeAmPm) {
                hours = parseInt(timeAmPm[1], 10);
                if (timeAmPm[2].toLowerCase() === 'pm' && hours < 12) hours += 12;
                if (timeAmPm[2].toLowerCase() === 'am' && hours === 12) hours = 0;
            }
            base.setUTCHours(hours, mins, 0, 0);
            const end = new Date(base.getTime() + 3600000);
            const fmt = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
            return { dateStart: fmt(base), dateEnd: fmt(end) };
        }

        async resolveTargetParent(phrase) {
            if (phrase) {
                const extracted = this.extractLeadingScopeAndRest(phrase);
                if (extracted && extracted.rest) {
                    const rec = await this.findMatchingRecord(extracted.entry.scope, extracted.rest);
                    if (rec) {
                        return { scope: extracted.entry.scope, id: rec.id, name: this.getRecordLabel(rec) };
                    }
                }
                const fallbackScopes = ['Account', 'Lead', 'Opportunity', 'Contact', CFG.projectEntity, 'Case'];
                for (let i = 0; i < fallbackScopes.length; i++) {
                    const sc = fallbackScopes[i];
                    const cand = await this.findMatchingRecord(sc, phrase);
                    if (cand) {
                        return { scope: sc, id: cand.id, name: this.getRecordLabel(cand) };
                    }
                }
            }
            const validParentScopes = { Account: 1, Lead: 1, Opportunity: 1, Contact: 1, Case: 1 };
            validParentScopes[CFG.projectEntity] = 1;
            const ctx = this.getCurrentContext();
            if (ctx && ctx.id && validParentScopes[ctx.entityType]) {
                return { scope: ctx.entityType, id: ctx.id, name: ctx.entityType };
            }
            if (this._lastRecord && validParentScopes[this._lastRecord.scope]) {
                return { scope: this._lastRecord.scope, id: this._lastRecord.id, name: this._lastRecord.name };
            }
            return null;
        }

        async executeEmailWorkflow(opts, viaVoice) {
            if (!this.canAccess('Email', 'create')) {
                this.denyReply('Email', 'create', viaVoice);
                return;
            }
            const toAddr = String(opts.to || '').trim();
            const subject = String(opts.subject || 'CRM Follow Up').trim();
            const body = String(opts.body || '').trim();
            const payload = {
                name: subject,
                status: opts.status || (toAddr ? 'Archived' : 'Draft'),
                isHtml: false,
                bodyPlain: body || subject,
            };
            if (toAddr) payload.to = toAddr;
            if (opts.parent) {
                payload.parentType = opts.parent.scope;
                payload.parentId = opts.parent.id;
                payload.parentName = opts.parent.name;
            }
            const cu = this.getUser();
            if (cu) payload.assignedUserId = cu.id;
            const created = await Espo.Ajax.postRequest('Email', payload);
            this._lastRecord = { scope: 'Email', id: created.id, name: created.name || subject };
            this.refreshCurrentCrmView();
            const undoEntry = this.pushUndo({
                type: 'delete_created',
                scope: 'Email',
                id: created.id,
                summary: 'Email "' + subject + '"',
            });
            const relInfo = created.parentName ? (' on ' + created.parentType + ': ' + created.parentName) : '';
            this.appendAssistantReply(
                'Saved ' + payload.status.toLowerCase() + ' email "' + subject + '"' + (toAddr ? (' to ' + toAddr) : '') + relInfo + '.',
                'Saved <strong>Email (' + this.esc(payload.status) + ')</strong>: <a href="#Email/view/' + encodeURIComponent(created.id) + '"><strong>' + this.esc(subject) + '</strong></a>' +
                    (toAddr ? (' &rarr; ' + this.esc(toAddr)) : '') + this.esc(relInfo) + '.',
                viaVoice,
                {
                    actions: [
                        { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                        { label: 'Open Email', hash: '#Email/view/' + encodeURIComponent(created.id) },
                    ],
                }
            );
        }

        async executeMeetingOrCallWorkflow(scope, opts, viaVoice) {
            if (!this.canAccess(scope, 'create')) {
                this.denyReply(scope, 'create', viaVoice);
                return;
            }
            const name = String(opts.name || (scope + ' Follow Up')).trim();
            const win = this.parseScheduleWindow(opts.whenText || '');
            const payload = {
                name,
                status: opts.status || 'Planned',
                dateStart: opts.dateStart || win.dateStart,
                dateEnd: opts.dateEnd || win.dateEnd,
            };
            if (scope === 'Call') payload.direction = opts.direction || 'Outbound';
            if (opts.description) payload.description = opts.description;
            if (opts.parent) {
                payload.parentType = opts.parent.scope;
                payload.parentId = opts.parent.id;
                payload.parentName = opts.parent.name;
            }
            const cu = this.getUser();
            if (cu) {
                payload.assignedUserId = cu.id;
                payload.assignedUserName = cu.get('name') || cu.get('userName');
            }
            const created = await Espo.Ajax.postRequest(scope, payload);
            this._lastRecord = { scope, id: created.id, name: created.name || name };
            this.refreshCurrentCrmView();
            const undoEntry = this.pushUndo({
                type: 'delete_created',
                scope,
                id: created.id,
                summary: scope + ' "' + name + '"',
            });
            const relInfo = created.parentName ? (' (' + created.parentType + ': ' + created.parentName + ')') : '';
            this.appendAssistantReply(
                'Scheduled ' + scope.toLowerCase() + ' "' + name + '" for ' + payload.dateStart + relInfo + '.',
                'Scheduled <strong>' + this.esc(scope) + '</strong>: <a href="#' + scope + '/view/' + encodeURIComponent(created.id) + '"><strong>' + this.esc(name) + '</strong></a> · ' + this.esc(payload.dateStart + relInfo),
                viaVoice,
                {
                    actions: [
                        { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                        { label: 'Open ' + scope, hash: '#' + scope + '/view/' + encodeURIComponent(created.id) },
                        { label: 'Calendar', hash: '#Calendar' },
                    ],
                }
            );
        }

        async executeNoteWorkflow(postBody, targetPhrase, viaVoice) {
            const parent = await this.resolveTargetParent(targetPhrase);
            let targetScope = parent ? parent.scope : null;
            let targetId = parent ? parent.id : null;
            let targetName = parent ? parent.name : null;

            if (!targetId) {
                const fallbackProj = await this.findMatchingRecord(CFG.projectEntity, '');
                if (fallbackProj) {
                    targetScope = CFG.projectEntity;
                    targetId = fallbackProj.id;
                    targetName = fallbackProj.name;
                }
            }
            if (!targetScope || !targetId) {
                this.appendAssistantReply('Specify a record (e.g. "Add note on Account Acme: Signed MSA") before saving a note.', null, viaVoice);
                return;
            }
            if (!this.canAccess(targetScope, 'stream') && !this.canAccess(targetScope, 'edit')) {
                this.denyReply(targetScope, 'stream', viaVoice);
                return;
            }
            const created = await Espo.Ajax.postRequest('Note', {
                type: 'Post',
                parentType: targetScope,
                parentId: targetId,
                post: postBody,
            });
            this.refreshCurrentCrmView();
            const undoEntry = this.pushUndo({
                type: 'delete_created',
                scope: 'Note',
                id: created.id,
                summary: 'Note on ' + (targetName || targetScope),
            });
            this.appendAssistantReply(
                'Posted note to ' + (targetName || targetScope) + '.',
                'Posted note on <a href="#' + targetScope + '/view/' + encodeURIComponent(targetId) + '"><strong>' + this.esc(targetName || targetScope) + '</strong></a>: "' + this.esc(postBody) + '"',
                viaVoice,
                {
                    actions: [
                        { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                        { label: 'Open Record', hash: '#' + targetScope + '/view/' + encodeURIComponent(targetId) },
                    ],
                }
            );
        }

        async executeLogHoursWorkflow(hoursDelta, targetQuery, viaVoice) {
            if (!this.canAccess(CFG.taskEntity, 'edit')) {
                this.denyReply(CFG.taskEntity, 'edit', viaVoice);
                return;
            }
            const q = (/^(it|that|this|this task)$/i.test(String(targetQuery || '').trim()) && this._lastRecord && this._lastRecord.scope === CFG.taskEntity)
                ? this._lastRecord.name
                : targetQuery;
            const task = await this.findMatchingRecord(CFG.taskEntity, q || '');
            if (!task) {
                this.appendAssistantReply('Could not find a task matching "' + targetQuery + '".', null, viaVoice);
                return;
            }
            const prevLogged = Number(task.loggedHours || 0);
            const nextLogged = Math.round((prevLogged + hoursDelta) * 100) / 100;
            await Espo.Ajax.putRequest(CFG.taskEntity + '/' + encodeURIComponent(task.id), {
                loggedHours: nextLogged,
            });
            this._lastRecord = { scope: CFG.taskEntity, id: task.id, name: task.name };
            this.refreshCurrentCrmView();
            const undoEntry = this.pushUndo({
                type: 'restore_fields',
                scope: CFG.taskEntity,
                id: task.id,
                previousFields: { loggedHours: prevLogged },
                summary: 'Log ' + hoursDelta + 'h on ' + task.name,
            });
            this.appendAssistantReply(
                'Logged ' + hoursDelta + 'h on ' + task.name + ' (total ' + nextLogged + 'h).',
                'Logged <strong>+' + hoursDelta + 'h</strong> on <a href="#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) + '"><strong>' + this.esc(task.name) + '</strong></a> (Total: ' + nextLogged + 'h).',
                viaVoice,
                {
                    actions: [
                        { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                        { label: 'Open Task', hash: '#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) },
                    ],
                }
            );
        }

        async tryInterpretWithAiProxy(rawText, viaVoice) {
            if (!this._useAiMode || !this._aiProxyUrl) return false;
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 7500);
                const access = this.getUserAccessSummary();
                const res = await fetch(this._aiProxyUrl + '/api/crm-assistant/interpret', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    signal: controller.signal,
                    body: JSON.stringify({
                        message: rawText,
                        assistantName: this._assistantName,
                        projectEntity: CFG.projectEntity,
                        taskEntity: CFG.taskEntity,
                        accessibleScopes: access.scopes.slice(0, 40).map((s) => ({
                            scope: s.scope,
                            singular: s.singular,
                            plural: s.plural,
                        })),
                        currentContext: this.getCurrentContext(),
                        lastRecord: this._lastRecord,
                        recentMessages: this._messages.slice(-4).map((m) => ({ role: m.role, text: m.text })),
                    }),
                });
                clearTimeout(timer);
                if (!res.ok) return false;
                const data = await res.json();
                if (!data || !data.intent || !data.intent.action || data.intent.action === 'unknown') return false;
                return await this.executeStructuredIntent(data.intent, viaVoice);
            } catch (_) {
                return false;
            }
        }

        async executeStructuredIntent(intent, viaVoice) {
            const act = String(intent.action || '');
            const f = (intent.fields && typeof intent.fields === 'object') ? intent.fields : {};
            const queryText = intent.query || intent.recordQuery || '';
            const recName = intent.recordName || intent.name || intent.subject || '';
            const pType = f.parentType || intent.parentType;
            const pName = f.parentName || intent.parentName;
            const bodyText = f.body || intent.body || intent.description || '';

            if (act === 'reply' && intent.reply) {
                this.appendAssistantReply(intent.reply, null, viaVoice, { sourceTag: 'AI' });
                return true;
            }
            if (act === 'open') {
                const target = String(intent.navigationTarget || queryText || intent.scope || 'Kanban');
                if (/kanban/i.test(target)) {
                    window.location.hash = '#' + CFG.taskEntity + '/kanban';
                    this.appendAssistantReply('Opened Kanban.', null, viaVoice, { sourceTag: 'AI' });
                    return true;
                }
                if (/timeline|gantt/i.test(target)) {
                    try { sessionStorage.setItem('espo_open_timeline', '1'); } catch (_) {}
                    window.location.hash = '#' + CFG.projectEntity;
                    this.appendAssistantReply('Opened Timeline.', null, viaVoice, { sourceTag: 'AI' });
                    return true;
                }
                if (/calendar/i.test(target)) {
                    window.location.hash = '#Calendar';
                    this.appendAssistantReply('Opened Calendar.', null, viaVoice, { sourceTag: 'AI' });
                    return true;
                }
                const sc = this.resolveScopeFromText(intent.scope || target) || { scope: intent.scope || CFG.projectEntity, singular: target, plural: target };
                if (queryText) {
                    const rec = await this.findMatchingRecord(sc.scope, queryText);
                    if (rec) {
                        window.location.hash = '#' + sc.scope + '/view/' + encodeURIComponent(rec.id);
                        this.appendAssistantReply('Opened ' + this.getRecordLabel(rec) + '.', null, viaVoice, { sourceTag: 'AI' });
                        return true;
                    }
                }
                window.location.hash = '#' + sc.scope;
                this.appendAssistantReply('Opened ' + sc.scope + '.', null, viaVoice, { sourceTag: 'AI' });
                return true;
            }
            if (act === 'list') {
                const sc = this.resolveScopeFromText(intent.scope || CFG.taskEntity);
                if (!sc) return false;
                if (!sc.read) {
                    this.denyReply(sc.scope, 'read', viaVoice);
                    return true;
                }
                const qp = { maxSize: 12, orderBy: 'modifiedAt', order: 'desc', select: this.buildSelectFieldsForScope(sc.scope) };
                if (queryText) qp.textFilter = queryText;
                if (intent.onlyMy) qp.boolFilterList = ['onlyMy'];
                if (sc.scope === CFG.taskEntity && intent.filterType && intent.filterType !== 'all') {
                    qp.primaryFilter = intent.filterType;
                }
                const res = await Espo.Ajax.getRequest(sc.scope, qp);
                const list = (res && res.list) || [];
                if (list.length === 0) {
                    this.appendAssistantReply('No matching ' + sc.plural.toLowerCase() + ' found.', null, viaVoice, { sourceTag: 'AI' });
                    return true;
                }
                let html = '<strong>' + this.esc(sc.plural) + ' (' + list.length + '):</strong><ul style="margin:6px 0 0;padding-left:16px;">';
                list.forEach((rec) => {
                    const lbl = this.getRecordLabel(rec);
                    html += '<li><a href="#' + sc.scope + '/view/' + encodeURIComponent(rec.id) + '">' + this.esc(lbl) + '</a>' +
                        (rec.status ? ' · ' + this.esc(rec.status) : '') + '</li>';
                });
                html += '</ul>';
                this.appendAssistantReply('Found ' + list.length + ' ' + sc.plural.toLowerCase() + '.', html, viaVoice, { sourceTag: 'AI' });
                return true;
            }
            if (act === 'inspect' && queryText) {
                return await this.tryAnswerRecordQuestion('status of ' + queryText, viaVoice);
            }
            if (act === 'email') {
                const parent = pType && pName
                    ? await this.resolveTargetParent(pType + ' ' + pName)
                    : await this.resolveTargetParent('');
                await this.executeEmailWorkflow({
                    to: f.emailAddress || intent.email || '',
                    subject: recName || 'Follow up',
                    body: bodyText,
                    parent,
                }, viaVoice);
                return true;
            }
            if (act === 'meeting' || act === 'call') {
                const scope = act === 'call' ? 'Call' : 'Meeting';
                const parent = pType && pName
                    ? await this.resolveTargetParent(pType + ' ' + pName)
                    : await this.resolveTargetParent('');
                await this.executeMeetingOrCallWorkflow(scope, {
                    name: recName || (scope + ' Sync'),
                    whenText: f.startDate || f.dueDate || intent.dateTime || intent.date || '',
                    description: bodyText,
                    parent,
                }, viaVoice);
                return true;
            }
            if (act === 'note' || act === 'post_stream') {
                const target = (pType && pName) ? (pType + ' ' + pName) : queryText;
                await this.executeNoteWorkflow(bodyText || recName || 'CRM update', target, viaVoice);
                return true;
            }
            if (act === 'log_hours') {
                const hrs = Number(f.loggedHours !== undefined ? f.loggedHours : intent.loggedHours);
                if (!isNaN(hrs) && hrs > 0) {
                    await this.executeLogHoursWorkflow(hrs, queryText || recName || 'it', viaVoice);
                    return true;
                }
            }
            if (act === 'create' && intent.scope) {
                const scEntry = this.resolveScopeFromText(intent.scope) || { scope: intent.scope, singular: intent.scope, plural: intent.scope + 's', read: this.canAccess(intent.scope, 'read'), create: this.canAccess(intent.scope, 'create'), edit: this.canAccess(intent.scope, 'edit'), delete: this.canAccess(intent.scope, 'delete') };
                const attrParts = [recName || 'New Item'];
                if (f.emailAddress) attrParts.push('email ' + f.emailAddress);
                if (f.amount !== undefined && f.amount !== null) attrParts.push('amount ' + f.amount);
                if (f.projectName) attrParts.push('in ' + f.projectName);
                if (pType && pName) attrParts.push('for ' + pType + ' ' + pName);
                await this.executeCreateRecord(scEntry, attrParts.join(' '), viaVoice);
                return true;
            }
            if (act === 'complete' && (queryText || recName)) {
                const task = await this.findMatchingRecord(CFG.taskEntity, queryText || recName);
                if (task && this.canAccess(CFG.taskEntity, 'edit')) {
                    const prevStatus = task.status;
                    await Espo.Ajax.putRequest(CFG.taskEntity + '/' + encodeURIComponent(task.id), { status: CFG.completedStatus });
                    this.refreshCurrentCrmView();
                    const undoEntry = this.pushUndo({
                        type: 'restore_fields',
                        scope: CFG.taskEntity,
                        id: task.id,
                        previousFields: { status: prevStatus },
                        summary: 'Complete ' + task.name,
                    });
                    this.appendAssistantReply(
                        'Marked task ' + task.name + ' as ' + CFG.completedStatus + '.',
                        'Completed <a href="#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) + '"><strong>' + this.esc(task.name) + '</strong></a>.',
                        viaVoice,
                        {
                            sourceTag: 'AI',
                            actions: [
                                { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                                { label: 'Open Task', hash: '#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) },
                            ],
                        }
                    );
                    return true;
                }
            }
            return false;
        }

        async tryAnswerRecordQuestion(cleanedText, viaVoice) {
            const lower = cleanedText.toLowerCase();
            if (!/^(?:is|are|was|what(?:'s| is)|how(?:'s| is)|check|tell me about|status of|progress of|when is|who(?:'s| is) assigned to)\\b/.test(lower)) {
                return false;
            }
            // Do not hijack broad plural list/status/count questions like "What tasks are pending?"
            if (/^(?:what|which)\\s+(?:[a-z]+\\s+)?(?:tasks?|projects?|accounts?|leads?|opportunities|deals?|contacts?|cases?|tickets?|meetings?|calls?)\\b/i.test(lower)) {
                return false;
            }
            const stripped = lower
                .replace(/^(?:is|are|was|what(?:'s| is)|how(?:'s| is)|check|tell me about|the status of|status of|the progress of|progress of|when is|who(?:'s| is) assigned to)\\s+/i, '')
                .replace(/\\b(?:100%|100 percent|complete|completed|done|finished|doing|going|status|progress|due|launch date|at|used|the|a|an|for me|to me|project|task)\\b/gi, ' ')
                .replace(/\\s+/g, ' ')
                .trim();

            if (!stripped) return false;

            const searchScopes = [CFG.projectEntity, CFG.taskEntity, 'Account', 'Lead', 'Opportunity', 'Contact', 'Case'];
            let bestMatch = null;
            let bestScore = 0;

            for (let i = 0; i < searchScopes.length; i++) {
                const scope = searchScopes[i];
                if (!this.canAccess(scope, 'read')) continue;
                try {
                    const res = await Espo.Ajax.getRequest(scope, {
                        maxSize: 20,
                        orderBy: 'modifiedAt',
                        order: 'desc',
                        select: this.buildSelectFieldsForScope(scope),
                    });
                    const list = (res && res.list) || [];
                    list.forEach((rec) => {
                        const lbl = this.getRecordLabel(rec);
                        const s = Math.max(
                            this.scoreSimilarity(stripped, lbl),
                            this.scoreSimilarity(lower, lbl)
                        );
                        if (s > bestScore) {
                            bestScore = s;
                            bestMatch = { scope, rec, lbl };
                        }
                    });
                } catch (_) {}
            }

            if (!bestMatch || bestScore < 0.42) return false;

            const rec = bestMatch.rec;
            const scope = bestMatch.scope;
            const lbl = bestMatch.lbl;
            this._lastRecord = { scope, id: rec.id, name: lbl };

            const bits = [
                rec.status ? ('Status: ' + rec.status) : null,
                rec.stage ? ('Stage: ' + rec.stage) : null,
                rec.progress !== undefined && rec.progress !== null ? ('Progress: ' + rec.progress + '%') : null,
                rec.openTasks !== undefined && rec.openTasks !== null ? ('Open tasks: ' + rec.openTasks) : null,
                rec.assignedUserName ? ('Assigned: ' + rec.assignedUserName) : null,
                rec.launchDate ? ('Launch: ' + rec.launchDate) : null,
                rec.dueDate ? ('Due: ' + rec.dueDate) : null,
            ].filter(Boolean);

            let plain = lbl + ' (' + scope + ')';
            if (/100%|complete|done|finished/.test(lower) && rec.progress !== undefined && rec.progress !== null) {
                const isDone = Number(rec.progress) >= 100 || rec.status === 'Completed' || rec.status === CFG.completedStatus;
                plain = (isDone ? 'Yes — ' : 'Not yet — ') + lbl + ' is ' + (rec.status || '') + ' at ' + rec.progress + '% complete.';
            } else if (bits.length) {
                plain = lbl + ': ' + bits.join(', ') + '.';
            }

            const html =
                '<a href="#' + scope + '/view/' + encodeURIComponent(rec.id) + '"><strong>' + this.esc(lbl) + '</strong></a> (' + this.esc(scope) + ')' +
                (bits.length ? '<div style="margin-top:4px;opacity:0.85;">' + this.esc(bits.join(' · ')) + '</div>' : '');

            const quickActions = [
                { label: 'Open ' + scope, hash: '#' + scope + '/view/' + encodeURIComponent(rec.id) },
            ];
            if (scope === CFG.taskEntity && rec.status !== CFG.completedStatus && this.canAccess(CFG.taskEntity, 'edit')) {
                quickActions.push({
                    label: 'Mark Done',
                    kind: 'primary',
                    onClick: async () => {
                        const prevStatus = rec.status;
                        await Espo.Ajax.putRequest(CFG.taskEntity + '/' + encodeURIComponent(rec.id), { status: CFG.completedStatus });
                        this.refreshCurrentCrmView();
                        const undoEntry = this.pushUndo({
                            type: 'restore_fields',
                            scope: CFG.taskEntity,
                            id: rec.id,
                            previousFields: { status: prevStatus },
                            summary: 'Complete ' + lbl,
                        });
                        this.appendAssistantReply('Marked ' + lbl + ' as ' + CFG.completedStatus + '.', null, false, {
                            actions: [{ label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) }],
                        });
                    },
                });
            }

            this.appendAssistantReply(plain, html, viaVoice, { actions: quickActions });
            return true;
        }

        async tryNaturalListQuery(cleaned, lower, viaVoice) {
            const isQuestionOrListLead = /^(?:any|are there(?: any)?|is there(?: any)?|do i have(?: any)?|do we have(?: any)?|have i got(?: any)?|have we got(?: any)?|got any|what(?:'s| is| are)?|which|how many|show(?: me)?|list|find|search|get(?: me)?|give me|pull up|check|tell me|display|view|fetch|see)\\b/i.test(lower);
            const hasOwnershipOrStatusCue = /\\b(?:for me|to me|assigned to me|of mine|my|mine|pending|overdue|late|open|todo|to-do|not started|in progress|active|completed|due today|due)\\b/i.test(lower);
            if (!isQuestionOrListLead && !hasOwnershipOrStatusCue) {
                return false;
            }

            // Do not intercept single-record Q&A like "What is the status of project Livvent?"
            if (/\\b(?:status of|progress of)\\b/i.test(lower) || (/^(?:is|are)\\s+/i.test(lower) && /(?:100%|complete|completed|done|finished)\\b/i.test(lower))) {
                return false;
            }

            const mention = this.findScopeMentionInText(lower);
            if (!mention) return false;
            const scopeEntry = mention.entry;
            if (!scopeEntry.read) {
                this.denyReply(scopeEntry.scope, 'read', viaVoice);
                return true;
            }

            const onlyMy = /\\b(?:for me|to me|assigned to me|of mine|my|mine|do i have|have i got|i have|i've got)\\b/i.test(lower);
            const isCount = /^how many\\b/i.test(lower);
            const wantOverdue = /\\b(?:overdue|late|past due|missed)\\b/i.test(lower);
            const wantCompleted = /\\b(?:completed|done|finished|closed)\\b/i.test(lower);
            const wantPendingOrOpen = /\\b(?:pending|open|incomplete|unfinished|remaining|todo|to-do|to do|not started|in progress|waiting|due|active|ongoing|current)\\b/i.test(lower);

            let textFilter = '';
            const filterMatch = cleaned.match(/\\b(?:matching|named|called|about|related to)\\s+(.+?)(?=\\s+(?:for me|assigned to me|in|pending|open|overdue|completed)|$)/i);
            if (filterMatch) {
                textFilter = filterMatch[1].trim();
            }

            const queryParams = {
                maxSize: 15,
                orderBy: 'modifiedAt',
                order: 'desc',
                select: this.buildSelectFieldsForScope(scopeEntry.scope),
            };
            if (textFilter) queryParams.textFilter = textFilter;
            if (onlyMy) queryParams.boolFilterList = ['onlyMy'];

            if (scopeEntry.scope === CFG.taskEntity) {
                if (wantOverdue) queryParams.primaryFilter = 'overdue';
                else if (wantCompleted) queryParams.primaryFilter = 'completed';
                else if (wantPendingOrOpen) queryParams.primaryFilter = 'open';
            }

            const res = await Espo.Ajax.getRequest(scopeEntry.scope, queryParams);
            let list = (res && res.list) || [];

            if (scopeEntry.scope !== CFG.taskEntity) {
                if (wantCompleted) {
                    list = list.filter((r) => /completed|done|closed|won/i.test(String(r.status || r.stage || '')));
                } else if (wantPendingOrOpen) {
                    list = list.filter((r) => !/completed|cancelled|canceled|closed|lost/i.test(String(r.status || r.stage || '')));
                }
            }

            if (list.length === 0) {
                let emptyMsg = 'No matching ' + scopeEntry.plural.toLowerCase() + ' found.';
                if (onlyMy && wantPendingOrOpen) {
                    emptyMsg = 'You have no pending ' + scopeEntry.plural.toLowerCase() + ' right now.';
                } else if (onlyMy && wantOverdue) {
                    emptyMsg = 'Good news — you have no overdue ' + scopeEntry.plural.toLowerCase() + '.';
                } else if (onlyMy) {
                    emptyMsg = 'You do not have any ' + scopeEntry.plural.toLowerCase() + ' assigned right now.';
                } else if (wantOverdue) {
                    emptyMsg = 'There are no overdue ' + scopeEntry.plural.toLowerCase() + ' right now.';
                } else if (wantPendingOrOpen) {
                    emptyMsg = 'There are no pending ' + scopeEntry.plural.toLowerCase() + ' right now.';
                }
                this.appendAssistantReply(emptyMsg, null, viaVoice);
                return true;
            }

            if (list.length === 1) {
                this._lastRecord = { scope: scopeEntry.scope, id: list[0].id, name: this.getRecordLabel(list[0]) };
            }

            const qualifier = wantOverdue ? 'overdue ' : wantCompleted ? 'completed ' : wantPendingOrOpen ? 'pending ' : '';
            const ownerNote = onlyMy ? 'for you' : '';
            const headingLabel = (onlyMy ? 'Your ' : '') + qualifier + scopeEntry.plural.toLowerCase();
            let html = '<strong>' + this.esc(headingLabel.charAt(0).toUpperCase() + headingLabel.slice(1)) + ' (' + list.length + '):</strong><ul style="margin:6px 0 0;padding-left:16px;">';
            list.forEach((rec) => {
                const lbl = this.getRecordLabel(rec);
                const bits = [
                    rec.status || rec.stage || null,
                    rec.amount !== undefined && rec.amount !== null ? ('$' + rec.amount) : null,
                    rec.progress !== undefined && rec.progress !== null ? (rec.progress + '%') : null,
                    rec.dueDate ? ('Due ' + rec.dueDate) : null,
                    rec.launchDate ? ('Launch ' + rec.launchDate) : null,
                    rec.assignedUserName || null,
                    rec.projectName ? ('Project: ' + rec.projectName) : null,
                ].filter(Boolean);
                html += '<li><a href="#' + scopeEntry.scope + '/view/' + encodeURIComponent(rec.id) + '">' + this.esc(lbl) + '</a>' +
                    (bits.length ? ' · <span style="opacity:0.8;">' + this.esc(bits.join(' · ')) + '</span>' : '') + '</li>';
            });
            html += '</ul>';

            const topLabel = this.getRecordLabel(list[0]);
            const plain = isCount
                ? ('There ' + (list.length === 1 ? 'is 1 ' + qualifier + scopeEntry.singular.toLowerCase() : 'are ' + list.length + ' ' + qualifier + scopeEntry.plural.toLowerCase()) + (ownerNote ? ' ' + ownerNote : '') + '.')
                : ((onlyMy ? 'You have ' : 'Found ') + list.length + ' ' + qualifier + (list.length === 1 ? scopeEntry.singular.toLowerCase() : scopeEntry.plural.toLowerCase()) + '. Top item: ' + topLabel + '.');

            this.appendAssistantReply(plain, html, viaVoice);
            return true;
        }

        buildSelectFieldsForScope(scope) {
            const fields = this.getEntityFieldDefs(scope);
            const candidates = [
                'id', 'name', 'firstName', 'lastName', 'status', 'stage', 'priority',
                'amount', 'emailAddress', 'phoneNumber', 'website', 'dueDate', 'launchDate',
                'dateStart', 'dateEnd', 'closeDate', 'progress', 'openTasks',
                'assignedUserId', 'assignedUserName', 'projectId', 'projectName',
                'accountId', 'accountName', 'parentType', 'parentId', 'parentName',
            ];
            return candidates.filter((f) => f === 'id' || Boolean(fields[f])).join(',');
        }

        async parseNaturalEntityFields(scope, rawText) {
            let text = String(rawText || '').trim();
            const fields = this.getEntityFieldDefs(scope);
            const links = this.getEntityLinks(scope);
            const payload = {};

            // Extract assigned user
            const assignMatch = text.match(/\\s+(?:and\\s+)?assign(?:ed)?\\s+to\\s+([a-zA-Z0-9 ._-]+?)(?=\\s+(?:in|under|for|related to|linked to|status|stage|priority|email|phone|website|amount|due|launch|date|description)|$)/i);
            if (assignMatch) {
                const u = await this.findMatchingUser(assignMatch[1]);
                if (u && fields.assignedUser) {
                    payload.assignedUserId = u.id;
                    payload.assignedUserName = u.name || u.userName;
                }
                text = (text.slice(0, assignMatch.index) + text.slice(assignMatch.index + assignMatch[0].length)).trim();
            }

            // Extract email
            const emailMatch = text.match(/\\s+email\\s+([^\\s,;]+@[^\\s,;]+)/i);
            if (emailMatch) {
                if (fields.emailAddress) payload.emailAddress = emailMatch[1].trim();
                text = (text.slice(0, emailMatch.index) + text.slice(emailMatch.index + emailMatch[0].length)).trim();
            }

            // Extract phone
            const phoneMatch = text.match(/\\s+phone\\s+([+0-9()\\-\\s]{5,20})/i);
            if (phoneMatch) {
                if (fields.phoneNumber) payload.phoneNumber = phoneMatch[1].trim();
                text = (text.slice(0, phoneMatch.index) + text.slice(phoneMatch.index + phoneMatch[0].length)).trim();
            }

            // Extract website
            const webMatch = text.match(/\\s+website\\s+([^\\s,;]+)/i);
            if (webMatch) {
                if (fields.website) payload.website = webMatch[1].trim();
                text = (text.slice(0, webMatch.index) + text.slice(webMatch.index + webMatch[0].length)).trim();
            }

            // Extract amount
            const amtMatch = text.match(/\\s+amount\\s+\\$?([0-9][0-9.,]*)/i);
            if (amtMatch) {
                const num = parseFloat(amtMatch[1].replace(/,/g, ''));
                if (!isNaN(num) && fields.amount) payload.amount = num;
                text = (text.slice(0, amtMatch.index) + text.slice(amtMatch.index + amtMatch[0].length)).trim();
            }

            // Extract date (YYYY-MM-DD)
            const dateMatch = text.match(/\\s+(?:launch\\s+date|due\\s+date|close\\s+date|due|date)\\s+(\\d{4}-\\d{2}-\\d{2})/i);
            if (dateMatch) {
                const dVal = dateMatch[1];
                if (fields.launchDate && /launch/i.test(dateMatch[0])) payload.launchDate = dVal;
                else if (fields.dueDate) payload.dueDate = dVal;
                else if (fields.closeDate) payload.closeDate = dVal;
                else if (fields.dateEnd) payload.dateEnd = dVal;
                else if (fields.dateStart) payload.dateStart = dVal;
                else if (fields.launchDate) payload.launchDate = dVal;
                text = (text.slice(0, dateMatch.index) + text.slice(dateMatch.index + dateMatch[0].length)).trim();
            }

            // Extract status / stage
            const statusMatch = text.match(/\\s+(?:status|stage)\\s+([A-Za-z0-9 _-]+?)(?=\\s+(?:priority|for|in|under|related to|linked to|description)|$)/i);
            if (statusMatch) {
                const rawVal = statusMatch[1].trim();
                if (fields.status) payload.status = this.matchOptionValue(fields.status.options, rawVal) || rawVal;
                else if (fields.stage) payload.stage = this.matchOptionValue(fields.stage.options, rawVal) || rawVal;
                text = (text.slice(0, statusMatch.index) + text.slice(statusMatch.index + statusMatch[0].length)).trim();
            }

            // Extract priority
            const prioMatch = text.match(/\\s+priority\\s+([A-Za-z0-9_-]+)/i);
            if (prioMatch) {
                const rawPrio = prioMatch[1].trim();
                if (fields.priority) payload.priority = this.matchOptionValue(fields.priority.options, rawPrio) || rawPrio;
                text = (text.slice(0, prioMatch.index) + text.slice(prioMatch.index + prioMatch[0].length)).trim();
            }

            // Extract description
            const descMatch = text.match(/\\s+(?:description|notes?)\\s+(.+)$/i);
            if (descMatch) {
                if (fields.description) payload.description = descMatch[1].trim();
                text = text.slice(0, descMatch.index).trim();
            }

            // Extract project relationship
            const projMatch = text.match(/\\s+(?:in|under|on)\\s+(?:project\\s+)?([A-Za-z0-9 ._-]+?)(?=\\s+(?:for|related to|linked to)|$)/i);
            if (projMatch && (links.project || fields.project)) {
                const projRec = await this.findMatchingRecord(CFG.projectEntity, projMatch[1]);
                if (projRec) {
                    payload.projectId = projRec.id;
                    payload.projectName = projRec.name;
                    text = (text.slice(0, projMatch.index) + text.slice(projMatch.index + projMatch[0].length)).trim();
                }
            }

            // Extract parent or account relationship: "for Account Acme" or "related to Lead John"
            const relMatch = text.match(/\\s+(?:for|linked to|related to)\\s+([A-Za-z0-9 ]+?)\\s+(.+)$/i);
            if (relMatch) {
                const parentScopeEntry = this.resolveScopeFromText(relMatch[1]);
                if (parentScopeEntry) {
                    const parentRec = await this.findMatchingRecord(parentScopeEntry.scope, relMatch[2]);
                    if (parentRec) {
                        const parentLabel = this.getRecordLabel(parentRec);
                        if (fields.parent) {
                            payload.parentType = parentScopeEntry.scope;
                            payload.parentId = parentRec.id;
                            payload.parentName = parentLabel;
                        } else if (parentScopeEntry.scope === 'Account' && (links.account || fields.account)) {
                            payload.accountId = parentRec.id;
                            payload.accountName = parentLabel;
                        } else if (parentScopeEntry.scope === 'Contact' && (links.contact || fields.contact)) {
                            payload.contactId = parentRec.id;
                            payload.contactName = parentLabel;
                        }
                        text = text.slice(0, relMatch.index).trim();
                    }
                }
            }

            // Assign name/firstName+lastName
            if (fields.name) {
                payload.name = text;
            } else if (fields.firstName || fields.lastName) {
                const parts = text.split(/\\s+/);
                if (parts.length > 1) {
                    payload.firstName = parts[0];
                    payload.lastName = parts.slice(1).join(' ');
                } else {
                    payload.lastName = text || 'New';
                }
            }

            // Smart defaults for required/common fields
            if (fields.assignedUser && !payload.assignedUserId) {
                const cu = this.getUser();
                if (cu) {
                    payload.assignedUserId = cu.id;
                    payload.assignedUserName = cu.get('name') || cu.get('userName');
                }
            }
            if (fields.status && !payload.status) {
                payload.status = scope === CFG.taskEntity ? CFG.defaultStatus : (fields.status.default || (fields.status.options && fields.status.options[0]) || undefined);
            }
            if (fields.stage && !payload.stage) {
                payload.stage = fields.stage.default || (fields.stage.options && fields.stage.options[0]) || undefined;
            }
            if (fields.priority && !payload.priority) {
                payload.priority = fields.priority.default || 'Normal';
            }

            return payload;
        }

        matchOptionValue(options, rawInput) {
            if (!Array.isArray(options) || !rawInput) return null;
            const norm = String(rawInput).toLowerCase().trim();
            for (let i = 0; i < options.length; i++) {
                if (String(options[i]).toLowerCase() === norm) return options[i];
            }
            for (let i = 0; i < options.length; i++) {
                if (String(options[i]).toLowerCase().indexOf(norm) !== -1) return options[i];
            }
            return null;
        }

        async executePendingDelete(viaVoice) {
            const pending = this._pendingDelete;
            if (!pending) {
                this.appendAssistantReply('Nothing is pending deletion.', null, viaVoice);
                return;
            }
            this._pendingDelete = null;
            if (!this.canAccess(pending.scope, 'delete')) {
                this.denyReply(pending.scope, 'delete', viaVoice);
                return;
            }
            await Espo.Ajax.deleteRequest(pending.scope + '/' + encodeURIComponent(pending.id));
            this.refreshCurrentCrmView();
            this.appendAssistantReply(
                'Deleted ' + pending.scope + ' ' + pending.name + '.',
                'Deleted <strong>' + this.esc(pending.scope) + '</strong>: ' + this.esc(pending.name) + '.',
                viaVoice
            );
        }

        async handleUserCommand(rawText, viaVoice) {
            this._messages.push({ role: 'user', text: rawText, viaVoice });
            this.renderMessages();

            const chatter = this.classifyConversationalChatter(rawText);
            const cleaned = this.cleanUtterance(rawText);
            const lower = cleaned.toLowerCase();

            try {
                // Handle pure hesitation/fillers ("mm", "ah", "um") without breaking pending questions or looping
                if (chatter && chatter.type === 'filler') {
                    this.appendAssistantReply("Go ahead, I'm listening.", null, viaVoice);
                    return;
                }

                // Assistant naming / rename command
                const renameMatch = cleaned.match(/^(?:rename|name|call)\\s+(?:yourself|assistant|you)\\s+(?:to|as)?\\s*(.+)$/i) ||
                    cleaned.match(/^(?:your name is|i will call you|i'll call you)\\s+(.+)$/i);
                if (renameMatch) {
                    const saved = this.saveAssistantName(renameMatch[1]);
                    this.appendAssistantReply('Got it! My name is now ' + saved + '.', null, viaVoice);
                    return;
                }

                // Voice exit phrases (stop hands-free loop cleanly)
                if (/^(?:stop listening|stop voice|end voice|mute|bye|goodbye|that's all|thats all|nothing else|done talking)$/i.test(lower)) {
                    this._voiceSession = false;
                    this.clearRelistenTimer();
                    this.appendAssistantReply('Okay, voice mode paused. Tap the microphone whenever you need me.', null, viaVoice);
                    return;
                }

                // Greetings, salutations, wake-word calls ("Hey, Parkers"), & smalltalk
                if (chatter) {
                    this._pendingIntent = null;
                    if (chatter.type === 'presence') {
                        this.appendAssistantReply("Yes, I'm right here listening! What would you like me to do?", null, viaVoice);
                        return;
                    }
                    if (chatter.type === 'smalltalk') {
                        this.appendAssistantReply("Doing great, thanks for asking! What CRM task can I help with?", null, viaVoice);
                        return;
                    }
                    const access = this.getUserAccessSummary();
                    const greetingReply = this._messages.length <= 2
                        ? ('Hey! I am ' + this._assistantName + ', ready with your ' + access.roleNames.join(', ') + ' access. What would you like to do?')
                        : ('Hey! Listening — what would you like to do?');
                    this.appendAssistantReply(greetingReply, null, viaVoice);
                    return;
                }

                if (/^(?:thanks|thank you|cool|awesome|great|nice|ok|okay|got it|sounds good|perfect)$/.test(lower)) {
                    this.appendAssistantReply('Anytime! Let me know what you need next.', null, viaVoice);
                    return;
                }

                // Pending delete voice/text confirmation
                if (this._pendingDelete && /^(confirm|yes|yes delete|proceed|delete it|do it)$/.test(lower)) {
                    await this.executePendingDelete(viaVoice);
                    return;
                }
                if (this._pendingDelete && /^(cancel|no|abort|stop|never mind)$/.test(lower)) {
                    this._pendingDelete = null;
                    this.appendAssistantReply('Deletion cancelled.', null, viaVoice);
                    return;
                }

                // Assistant identity & capabilities / help questions ("What can I do", "Help", "Who are you")
                if (/^(?:who are you|what(?:'s| is) your name|who am i talking to)$/i.test(lower)) {
                    const access = this.getUserAccessSummary();
                    this.appendAssistantReply(
                        'I am ' + this._assistantName + ', your EspoCRM assistant acting with your ' + access.roleNames.join(', ') + ' access.',
                        null,
                        viaVoice
                    );
                    return;
                }
                if (
                    /^(?:help|help me|commands|examples|capabilities|show help|show commands|show examples|options)$/i.test(lower) ||
                    /(?:what can (?:i|you) do|what can you help(?: me)? with|how can you help|how does this work|how do i use|what are (?:my|your|the) (?:options|commands)|what (?:things|tasks) can (?:i|you) do)/i.test(lower)
                ) {
                    const access = this.getUserAccessSummary();
                    const helpHtml =
                        '<div>With your EspoCRM role (<strong>' + this.esc(access.roleNames.join(', ')) + '</strong>) across <strong>' + access.scopes.length + '</strong> CRM entities, just talk normally:</div>' +
                        '<ul style="margin:6px 0 0;padding-left:16px;">' +
                            '<li><em>Any pending tasks for me?</em> or <em>Show overdue tasks</em></li>' +
                            '<li><em>Show accounts</em>, <em>List active projects</em>, or <em>Is Livvent complete?</em></li>' +
                            '<li><em>Create project Launch</em> or <em>Log 1.5 hours on Verify QA</em></li>' +
                            '<li><em>Draft email to ops@acme.com subject Status body Ready for QA</em></li>' +
                            '<li><em>Schedule meeting Q1 Sync tomorrow 14:00</em> or <em>Add note on Livvent: Approved</em></li>' +
                            '<li><em>Mark Verify QA as done</em> or <em>Assign task Verify QA to Marcus</em></li>' +
                            '<li><em>Undo</em> (reverts last change), <em>Open Kanban</em>, or <em>Show my roles</em></li>' +
                        '</ul>';
                    this.appendAssistantReply(
                        'You can ask me in plain English to check pending tasks, search records, create or update projects, assign team members, post updates, or open views.',
                        helpHtml,
                        viaVoice
                    );
                    return;
                }

                // Undo last CRM mutation ("Undo", "Undo last action", "Revert")
                if (/^(?:undo|undo last(?: action)?|revert(?: last)?)$/i.test(lower)) {
                    const topUndo = this._undoStack.slice().reverse().find((u) => !u.undone);
                    if (!topUndo) {
                        this.appendAssistantReply('Nothing recent to undo.', null, viaVoice);
                        return;
                    }
                    await this.runUndoEntry(topUndo, viaVoice);
                    return;
                }

                // Multi-turn pending clarification resolution (prevents looping!)
                if (this._pendingIntent) {
                    if (/^(cancel|no|abort|stop|never mind|forget it)$/.test(lower)) {
                        this._pendingIntent = null;
                        this.appendAssistantReply('Okay, cancelled.', null, viaVoice);
                        return;
                    }
                    const startsNewCommand = /^(?:any|are there|is there|do i|do we|have i|what|which|how many|how|who|show|list|find|search|get|give me|pull up|check|tell me|open|go to|take me|delete|remove|complete|finish|mark|assign|update|edit|change|set|move|post|send|draft|email|schedule|book|log|add note|help|undo|my roles|my permissions|hi|hello|hey)\\b/i.test(lower);
                    if (!startsNewCommand) {
                        const pending = this._pendingIntent;
                        if (pending.type === 'create_needs_name') {
                            await this.executeCreateRecord(pending.scopeEntry, cleaned, viaVoice);
                            return;
                        }
                        if (pending.type === 'create_needs_scope') {
                            const entityText = cleaned.replace(/^(?:use|pick|choose|select|make it|a|an|the)\\s+/i, '').trim();
                            const resolved = this.resolveScopeFromText(entityText) || (this.extractLeadingScopeAndRest(entityText) || {}).entry;
                            if (resolved) {
                                this._pendingIntent = null;
                                await this.executeCreateRecord(resolved, pending.rawRest, viaVoice);
                                return;
                            }
                        }
                    } else {
                        this._pendingIntent = null;
                    }
                }

                // Optional AI Mode via Studio Proxy (falls through cleanly to local NLU on fallback)
                const handledByAi = await this.tryInterpretWithAiProxy(rawText, viaVoice);
                if (handledByAi) return;

                // 1. Show user's roles, teams, and CRM ACL matrix
                if (/(my roles?|my permissions?|what permissions|what access|what role am i|what can i access|who am i|access level|roles and permissions|permissions)/.test(lower)) {
                    const access = this.getUserAccessSummary();
                    let html =
                        '<div><strong>User:</strong> ' + this.esc(access.userName) + '</div>' +
                        '<div><strong>Roles:</strong> ' + this.esc(access.roleNames.join(', ')) + '</div>' +
                        (access.teamNames.length ? '<div><strong>Teams:</strong> ' + this.esc(access.teamNames.join(', ')) + '</div>' : '') +
                        '<div style="margin-top:6px;"><strong>Accessible CRM Entities (' + access.scopes.length + '):</strong></div>' +
                        '<ul style="margin:4px 0 0;padding-left:16px;max-height:220px;overflow-y:auto;">';
                    access.scopes.forEach((s) => {
                        const rights = [
                            s.create ? 'Create' : null,
                            s.read ? 'Read(' + this.getAccessLevelLabel(s.scope, 'read') + ')' : null,
                            s.edit ? 'Edit' : null,
                            s.delete ? 'Delete' : null,
                            s.stream ? 'Stream' : null,
                        ].filter(Boolean).join(', ');
                        html += '<li><strong>' + this.esc(s.singular) + '</strong>: <span style="opacity:0.8;">' + this.esc(rights) + '</span></li>';
                    });
                    html += '</ul>';
                    this.appendAssistantReply(
                        'Signed in as ' + access.userName + ' with role ' + access.roleNames.join(', ') + '. You have access to ' + access.scopes.length + ' CRM entities.',
                        html,
                        viaVoice
                    );
                    return;
                }

                // 2. Navigation shortcuts
                if (/^(?:open|go to|take me to|show(?: me)?|pull up|bring up|switch to)\\s+(?:the\\s+)?kanban(?:\\s+board)?$/i.test(lower)) {
                    if (!this.canAccess(CFG.taskEntity, 'read')) {
                        this.denyReply(CFG.taskEntity, 'read', viaVoice);
                        return;
                    }
                    window.location.hash = '#' + CFG.taskEntity + '/kanban';
                    this.appendAssistantReply('Opened the ' + CFG.taskLabelPlural + ' Kanban board.', null, viaVoice);
                    return;
                }
                if (/^(?:open|go to|take me to|show(?: me)?|pull up|bring up|switch to)\\s+(?:the\\s+)?(?:timeline|gantt(?:\\s+chart|\\s+view)?)$/i.test(lower)) {
                    if (!this.canAccess(CFG.taskEntity, 'read')) {
                        this.denyReply(CFG.taskEntity, 'read', viaVoice);
                        return;
                    }
                    try { sessionStorage.setItem('espo_open_timeline', '1'); } catch (_) {}
                    window.location.hash = '#' + CFG.projectEntity;
                    this.appendAssistantReply('Opened the ' + CFG.taskLabelPlural + ' Timeline view.', null, viaVoice);
                    return;
                }
                if (/^(?:open|go to|take me to|check|show(?: me)?|pull up)\\s+(?:the\\s+|my\\s+)?calendar$/i.test(lower)) {
                    window.location.hash = '#Calendar';
                    this.appendAssistantReply('Opened Calendar.', null, viaVoice);
                    return;
                }
                if (/^(?:open|go to|take me to|configure|show)\\s+(?:global\\s+)?ai(?:\\s+proxy)?\\s+settings$/i.test(lower) || /^(?:configure|setup|set up)\\s+ai(?:\\s+proxy)?$/i.test(lower)) {
                    if (!this.isAdminUser()) {
                        this.denyReply('AI Proxy Settings', 'admin', viaVoice);
                        return;
                    }
                    this._editingAiUrl = true;
                    this.renderMessages();
                    this.appendAssistantReply('Opened Global AI Proxy settings. You can save here for all users or open Administration → CRM Assistant.', null, viaVoice, {
                        actions: [{ label: 'Open Admin Page', hash: '#Admin/crmAssistantSettings' }],
                    });
                    return;
                }
                if (/^(?:open|go to|take me to)\\s+admin(istration)?$/i.test(lower)) {
                    const user = this.getUser();
                    if (!user || !user.isAdmin()) {
                        this.denyReply('Administration', 'admin', viaVoice);
                        return;
                    }
                    window.location.hash = '#Admin';
                    this.appendAssistantReply('Opened EspoCRM Administration.', null, viaVoice);
                    return;
                }
                if (/^(?:open|show|view|pull up)\\s+(?:it|that|this)$/i.test(lower) && this._lastRecord) {
                    window.location.hash = '#' + this._lastRecord.scope + '/view/' + encodeURIComponent(this._lastRecord.id);
                    this.appendAssistantReply('Opened ' + this._lastRecord.name + '.', null, viaVoice);
                    return;
                }
                const navEntityMatch = cleaned.match(/^(?:open|go to|navigate to|take me to|pull up|bring up)\\s+(?:the\\s+)?(.+)$/i);
                if (navEntityMatch) {
                    const navRest = navEntityMatch[1].trim();
                    const foundScope = this.extractLeadingScopeAndRest(navRest);
                    if (foundScope) {
                        if (!foundScope.entry.read) {
                            this.denyReply(foundScope.entry.scope, 'read', viaVoice);
                            return;
                        }
                        if (foundScope.rest) {
                            const rec = await this.findMatchingRecord(foundScope.entry.scope, foundScope.rest);
                            if (rec) {
                                window.location.hash = '#' + foundScope.entry.scope + '/view/' + encodeURIComponent(rec.id);
                                const lbl = this.getRecordLabel(rec);
                                this._lastRecord = { scope: foundScope.entry.scope, id: rec.id, name: lbl };
                                this.appendAssistantReply('Opened ' + foundScope.entry.singular + ' ' + lbl + '.', null, viaVoice);
                                return;
                            }
                        }
                        window.location.hash = '#' + foundScope.entry.scope;
                        this.appendAssistantReply('Navigated to ' + foundScope.entry.plural + '.', null, viaVoice);
                        return;
                    }
                }

                // 3. Summarize / inspect currently viewed CRM record
                if (/^(summarize|inspect|describe|show details of)\\s+(this|current record|record)$/i.test(lower)) {
                    const ctx = this.getCurrentContext();
                    if (!ctx || !ctx.id) {
                        this.appendAssistantReply('Open any CRM record first, or ask me to show a list of records.', null, viaVoice);
                        return;
                    }
                    if (!this.canAccess(ctx.entityType, 'read')) {
                        this.denyReply(ctx.entityType, 'read', viaVoice);
                        return;
                    }
                    const rec = await Espo.Ajax.getRequest(ctx.entityType + '/' + encodeURIComponent(ctx.id));
                    const lbl = this.getRecordLabel(rec);
                    this._lastRecord = { scope: ctx.entityType, id: rec.id, name: lbl };
                    const metaBits = [
                        rec.status ? 'Status: ' + rec.status : null,
                        rec.stage ? 'Stage: ' + rec.stage : null,
                        rec.priority ? 'Priority: ' + rec.priority : null,
                        rec.amount !== undefined && rec.amount !== null ? 'Amount: ' + rec.amount : null,
                        rec.assignedUserName ? 'Assigned: ' + rec.assignedUserName : null,
                        rec.launchDate ? 'Launch: ' + rec.launchDate : null,
                        rec.dueDate ? 'Due: ' + rec.dueDate : null,
                    ].filter(Boolean);
                    this.appendAssistantReply(
                        ctx.entityType + ' ' + lbl + (metaBits.length ? ' (' + metaBits.join(', ') + ')' : '') + '.',
                        '<strong>' + this.esc(ctx.entityType) + ': ' + this.esc(lbl) + '</strong>' + (metaBits.length ? '<div style="margin-top:4px;">' + this.esc(metaBits.join(' · ')) + '</div>' : ''),
                        viaVoice
                    );
                    return;
                }

                // 4. Deeper CRM Workflows: Email, Meeting, Call, Note, Log Hours
                const emailCmdMatch = cleaned.match(/^(?:send|draft|log|write|compose)\\s+(?:an?\\s+)?email\\b\\s*(.*)$/i);
                if (emailCmdMatch) {
                    let rest = emailCmdMatch[1].trim();
                    let to = '';
                    const toMatch = rest.match(/\\bto\\s+([^\\s,;]+@[^\\s,;]+)/i);
                    if (toMatch) {
                        to = toMatch[1];
                        rest = (rest.slice(0, toMatch.index) + ' ' + rest.slice(toMatch.index + toMatch[0].length)).trim();
                    }
                    let subject = 'CRM Follow Up';
                    let body = '';
                    const subjBody = rest.match(/\\bsubject\\s+(.+?)\\s+body\\s+(.+)$/i);
                    const colonSplit = rest.match(/^(?:(?:on|for)\\s+(.+?))?\\s*[:\\-]\\s*(.+)$/i);
                    let parentHint = '';
                    if (subjBody) {
                        subject = subjBody[1].trim();
                        body = subjBody[2].trim();
                    } else if (colonSplit) {
                        parentHint = (colonSplit[1] || '').trim();
                        body = colonSplit[2].trim();
                        subject = body.slice(0, 48);
                    } else if (rest) {
                        const subjOnly = rest.match(/\\bsubject\\s+(.+)$/i);
                        subject = subjOnly ? subjOnly[1].trim() : rest;
                    }
                    const parent = await this.resolveTargetParent(parentHint);
                    await this.executeEmailWorkflow({ to, subject, body, parent }, viaVoice);
                    return;
                }

                const meetingCallMatch = cleaned.match(/^(?:schedule|book|set up|log|add)\\s+(?:a\\s+|an\\s+)?(meeting|call)\\b\\s*(.*)$/i);
                if (meetingCallMatch) {
                    const scope = meetingCallMatch[1].toLowerCase() === 'call' ? 'Call' : 'Meeting';
                    let rest = meetingCallMatch[2].trim();
                    let parentHint = '';
                    const parentSplit = rest.match(/\\s+(?:for|on|with|about)\\s+((?:account|lead|opportunity|contact|project|case)\\s+.+)$/i);
                    if (parentSplit) {
                        parentHint = parentSplit[1].trim();
                        rest = rest.slice(0, parentSplit.index).trim();
                    }
                    const win = this.parseScheduleWindow(rest);
                    const cleanTitle = rest
                        .replace(/\\b(?:today|tomorrow)\\b/gi, '')
                        .replace(/\\b\\d{4}-\\d{2}-\\d{2}\\b/g, '')
                        .replace(/\\b\\d{1,2}:\\d{2}(?:\\s*(?:am|pm))?\\b/gi, '')
                        .replace(/\\b\\d{1,2}\\s*(?:am|pm)\\b/gi, '')
                        .replace(/\\s+(?:at|on)\\s*$/i, '')
                        .replace(/\\s+/g, ' ')
                        .trim();
                    const parent = await this.resolveTargetParent(parentHint);
                    await this.executeMeetingOrCallWorkflow(scope, {
                        name: cleanTitle || (scope + ' Sync'),
                        dateStart: win.dateStart,
                        dateEnd: win.dateEnd,
                        parent,
                    }, viaVoice);
                    return;
                }

                const logHoursMatch = cleaned.match(/^(?:log|add|track|record)\\s+([0-9]+(?:\\.[0-9]+)?)\\s*(?:hours?|hrs?|h)\\s+(?:on|to|for)\\s+(?:task\\s+)?(.+)$/i);
                if (logHoursMatch) {
                    const hrs = parseFloat(logHoursMatch[1]);
                    if (!isNaN(hrs) && hrs > 0) {
                        await this.executeLogHoursWorkflow(hrs, logHoursMatch[2].trim(), viaVoice);
                        return;
                    }
                }

                // Post Note / Stream update on current or named entity
                const streamMatch = cleaned.match(/^(?:post(?:\\s+stream)?\\s+update|add\\s+note|create\\s+note|log\\s+note|stream(?:\\s+post)?|comment|note)(?:\\s+(?:on|in|to)\\s+(.+?))?\\s*[:\\-]\\s*(.+)$/i);
                if (streamMatch) {
                    await this.executeNoteWorkflow(streamMatch[2].trim(), (streamMatch[1] || '').trim(), viaVoice);
                    return;
                }

                // 5. Delete record (checks delete ACL and requests confirmation)
                const delMatch = cleaned.match(/^(?:delete|remove)\\s+(.+)$/i);
                if (delMatch) {
                    const targetStr = delMatch[1].trim();
                    let scope = null;
                    let rec = null;
                    if (/^(this|this record|current record|it|that)$/i.test(targetStr)) {
                        const ctx = this.getCurrentContext();
                        if (ctx && ctx.id) {
                            scope = ctx.entityType;
                            if (!this.canAccess(scope, 'delete')) {
                                this.denyReply(scope, 'delete', viaVoice);
                                return;
                            }
                            rec = await Espo.Ajax.getRequest(scope + '/' + encodeURIComponent(ctx.id)).catch(() => null);
                        } else if (this._lastRecord) {
                            scope = this._lastRecord.scope;
                            if (!this.canAccess(scope, 'delete')) {
                                this.denyReply(scope, 'delete', viaVoice);
                                return;
                            }
                            rec = await Espo.Ajax.getRequest(scope + '/' + encodeURIComponent(this._lastRecord.id)).catch(() => null);
                        }
                    } else {
                        const extracted = this.extractLeadingScopeAndRest(targetStr);
                        if (extracted) {
                            scope = extracted.entry.scope;
                            if (!this.canAccess(scope, 'delete')) {
                                this.denyReply(scope, 'delete', viaVoice);
                                return;
                            }
                            if (extracted.rest) {
                                rec = await this.findMatchingRecord(scope, extracted.rest);
                            }
                        }
                    }

                    if (!scope || !rec) {
                        this.appendAssistantReply('Specify the entity and record name to delete (e.g. "Delete task Draft UI" or "Delete project Test").', null, viaVoice);
                        return;
                    }
                    const recName = this.getRecordLabel(rec);
                    this._pendingDelete = { scope, id: rec.id, name: recName };
                    this.appendAssistantReply(
                        'Confirm deletion of ' + scope + ' ' + recName + '. Click Confirm Delete or say confirm.',
                        '<div>Are you sure you want to delete <strong>' + this.esc(scope) + ': ' + this.esc(recName) + '</strong>?</div>' +
                        '<div style="margin-top:8px;display:flex;gap:6px;">' +
                            '<button type="button" class="btn btn-danger btn-xs assistant-confirm-delete-btn">Confirm Delete</button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-cancel-delete-btn">Cancel</button>' +
                        '</div>',
                        viaVoice
                    );
                    return;
                }

                // 6. Add Collaborator to Project
                const collabMatch = cleaned.match(/^add\\s+(.+?)\\s+as\\s+(?:a\\s+)?collaborator\\s+(?:on|to|in)\\s+(?:project\\s+)?(.+)$/i);
                if (collabMatch) {
                    if (!this.canAccess(CFG.projectEntity, 'edit')) {
                        this.denyReply(CFG.projectEntity, 'edit', viaVoice);
                        return;
                    }
                    const [user, proj] = await Promise.all([
                        this.findMatchingUser(collabMatch[1]),
                        this.findMatchingRecord(CFG.projectEntity, collabMatch[2]),
                    ]);
                    if (!user || !proj) {
                        this.appendAssistantReply('Could not find both the user and the project.', null, viaVoice);
                        return;
                    }
                    await Espo.Ajax.postRequest(CFG.projectEntity + '/' + encodeURIComponent(proj.id) + '/collaborators', { id: user.id });
                    this.refreshCurrentCrmView();
                    const uName = user.name || user.userName;
                    this.appendAssistantReply(
                        'Added ' + uName + ' as a collaborator on ' + proj.name + '.',
                        'Added <strong>' + this.esc(uName) + '</strong> as collaborator on <a href="#' + CFG.projectEntity + '/view/' + encodeURIComponent(proj.id) + '"><strong>' + this.esc(proj.name) + '</strong></a>.',
                        viaVoice,
                        { actions: [{ label: 'Open Project', hash: '#' + CFG.projectEntity + '/view/' + encodeURIComponent(proj.id) }] }
                    );
                    return;
                }

                // 7. Link / relate record A to record B
                const linkMatch = cleaned.match(/^(?:link|relate|connect)\\s+(.+?)\\s+to\\s+(.+)$/i);
                if (linkMatch) {
                    const left = this.extractLeadingScopeAndRest(linkMatch[1]);
                    const right = this.extractLeadingScopeAndRest(linkMatch[2]);
                    if (left && right && left.rest && right.rest) {
                        if (!this.canAccess(left.entry.scope, 'edit')) {
                            this.denyReply(left.entry.scope, 'edit', viaVoice);
                            return;
                        }
                        const [recA, recB] = await Promise.all([
                            this.findMatchingRecord(left.entry.scope, left.rest),
                            this.findMatchingRecord(right.entry.scope, right.rest),
                        ]);
                        if (!recA || !recB) {
                            this.appendAssistantReply('Could not match both records to link.', null, viaVoice);
                            return;
                        }
                        const fieldsA = this.getEntityFieldDefs(left.entry.scope);
                        const linksA = this.getEntityLinks(left.entry.scope);
                        const labelB = this.getRecordLabel(recB);
                        const updatePayload = {};
                        const prevFields = {};
                        if (fieldsA.parent) {
                            prevFields.parentType = recA.parentType || null;
                            prevFields.parentId = recA.parentId || null;
                            prevFields.parentName = recA.parentName || null;
                            updatePayload.parentType = right.entry.scope;
                            updatePayload.parentId = recB.id;
                            updatePayload.parentName = labelB;
                        } else if (right.entry.scope === 'Account' && (linksA.account || fieldsA.account)) {
                            prevFields.accountId = recA.accountId || null;
                            prevFields.accountName = recA.accountName || null;
                            updatePayload.accountId = recB.id;
                            updatePayload.accountName = labelB;
                        } else if (right.entry.scope === CFG.projectEntity && (linksA.project || fieldsA.project)) {
                            prevFields.projectId = recA.projectId || null;
                            prevFields.projectName = recA.projectName || null;
                            updatePayload.projectId = recB.id;
                            updatePayload.projectName = labelB;
                        }
                        if (Object.keys(updatePayload).length === 0) {
                            this.appendAssistantReply(left.entry.singular + ' does not have a direct parent or link field for ' + right.entry.singular + '.', null, viaVoice);
                            return;
                        }
                        await Espo.Ajax.putRequest(left.entry.scope + '/' + encodeURIComponent(recA.id), updatePayload);
                        this.refreshCurrentCrmView();
                        const undoEntry = this.pushUndo({
                            type: 'restore_fields',
                            scope: left.entry.scope,
                            id: recA.id,
                            previousFields: prevFields,
                            summary: 'Link ' + this.getRecordLabel(recA) + ' to ' + labelB,
                        });
                        this.appendAssistantReply(
                            'Linked ' + this.getRecordLabel(recA) + ' to ' + right.entry.singular + ' ' + labelB + '.',
                            'Linked <a href="#' + left.entry.scope + '/view/' + encodeURIComponent(recA.id) + '"><strong>' + this.esc(this.getRecordLabel(recA)) + '</strong></a> to <strong>' + this.esc(right.entry.singular + ': ' + labelB) + '</strong>.',
                            viaVoice,
                            {
                                actions: [
                                    { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                                    { label: 'Open ' + left.entry.singular, hash: '#' + left.entry.scope + '/view/' + encodeURIComponent(recA.id) },
                                ],
                            }
                        );
                        return;
                    }
                }

                // 8. Create any CRM entity (flexible phrasing: "Create a test project task", "Add a new project, name it Test", "Start a project...")
                const createMatch = cleaned.match(/^(?:create|add|new|make|start|spin up|set up|open a new|log)\\s+(.+)$/i);
                if (createMatch) {
                    const parsed = this.parseCreatePhrase(createMatch[1]);
                    if (!parsed.scopeEntry) {
                        this._pendingIntent = { type: 'create_needs_scope', rawRest: parsed.rest || '' };
                        this.appendAssistantReply(
                            'Which record type should I create — Project, Task, Account, Lead, Opportunity, Contact, Meeting, or Case?',
                            null,
                            viaVoice
                        );
                        return;
                    }
                    await this.executeCreateRecord(parsed.scopeEntry, parsed.rest, viaVoice);
                    return;
                }

                // 9. Complete task shortcut ("Mark Verify QA as done", "Complete task Verify QA", "Verify QA is done")
                const markDoneMatch = cleaned.match(/^(?:mark|set|make)\\s+(?:the\\s+)?(?:task\\s+)?(.+?)\\s+(?:as\\s+|to\\s+)?(?:completed|complete|done|finished|closed)$/i) ||
                    cleaned.match(/^(.+?)\\s+(?:is|are)\\s+(?:now\\s+)?(?:completed|complete|done|finished)$/i);
                const completeMatch = markDoneMatch || cleaned.match(/^(?:complete|finish|close|resolve|mark done)\\s+(?:the\\s+)?(?:task\\s+)?(.+)$/i);
                if (completeMatch) {
                    if (!this.canAccess(CFG.taskEntity, 'edit')) {
                        this.denyReply(CFG.taskEntity, 'edit', viaVoice);
                        return;
                    }
                    const q = /^(it|that|this)$/i.test(completeMatch[1].trim()) && this._lastRecord && this._lastRecord.scope === CFG.taskEntity
                        ? this._lastRecord.name
                        : completeMatch[1];
                    const task = await this.findMatchingRecord(CFG.taskEntity, q);
                    if (!task) {
                        this.appendAssistantReply('Could not find a task matching "' + completeMatch[1] + '".', null, viaVoice);
                        return;
                    }
                    const prevStatus = task.status;
                    await Espo.Ajax.putRequest(CFG.taskEntity + '/' + encodeURIComponent(task.id), {
                        status: CFG.completedStatus,
                    });
                    this.refreshCurrentCrmView();
                    const undoEntry = this.pushUndo({
                        type: 'restore_fields',
                        scope: CFG.taskEntity,
                        id: task.id,
                        previousFields: { status: prevStatus },
                        summary: 'Complete task ' + task.name,
                    });
                    this.appendAssistantReply(
                        'Marked task ' + task.name + ' as ' + CFG.completedStatus + '.',
                        'Completed <a href="#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) + '"><strong>' + this.esc(task.name) + '</strong></a>.',
                        viaVoice,
                        {
                            actions: [
                                { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                                { label: 'Open Task', hash: '#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) },
                            ],
                        }
                    );
                    return;
                }

                // 10. Assign any entity record to a user
                const assignMatch = cleaned.match(/^(?:assign|reassign|give|hand)\\s+(?:the\\s+)?(.+?)\\s+(?:over\\s+)?to\\s+(.+)$/i);
                if (assignMatch) {
                    let targetScope = CFG.taskEntity;
                    let queryName = assignMatch[1].trim();
                    const extracted = this.extractLeadingScopeAndRest(queryName);
                    if (extracted && extracted.rest) {
                        targetScope = extracted.entry.scope;
                        queryName = extracted.rest;
                    } else if (/^(it|that|this)$/i.test(queryName) && this._lastRecord) {
                        targetScope = this._lastRecord.scope;
                        queryName = this._lastRecord.name;
                    }
                    if (!this.canAccess(targetScope, 'edit')) {
                        this.denyReply(targetScope, 'edit', viaVoice);
                        return;
                    }
                    const [rec, user] = await Promise.all([
                        this.findMatchingRecord(targetScope, queryName),
                        this.findMatchingUser(assignMatch[2]),
                    ]);
                    if (!rec || !user) {
                        this.appendAssistantReply('Could not match both the ' + targetScope + ' record and team member.', null, viaVoice);
                        return;
                    }
                    const prevAssignee = {
                        assignedUserId: rec.assignedUserId || null,
                        assignedUserName: rec.assignedUserName || null,
                    };
                    const uName = user.name || user.userName;
                    await Espo.Ajax.putRequest(targetScope + '/' + encodeURIComponent(rec.id), {
                        assignedUserId: user.id,
                        assignedUserName: uName,
                    });
                    this.refreshCurrentCrmView();
                    const rLabel = this.getRecordLabel(rec);
                    const undoEntry = this.pushUndo({
                        type: 'restore_fields',
                        scope: targetScope,
                        id: rec.id,
                        previousFields: prevAssignee,
                        summary: 'Assign ' + rLabel + ' to ' + uName,
                    });
                    this.appendAssistantReply(
                        'Assigned ' + rLabel + ' to ' + uName + '.',
                        'Assigned <a href="#' + targetScope + '/view/' + encodeURIComponent(rec.id) + '"><strong>' + this.esc(rLabel) + '</strong></a> to <strong>' + this.esc(uName) + '</strong>.',
                        viaVoice,
                        {
                            actions: [
                                { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                                { label: 'Open Record', hash: '#' + targetScope + '/view/' + encodeURIComponent(rec.id) },
                            ],
                        }
                    );
                    return;
                }

                // 11. Generic Update / Edit / Move status on any CRM entity
                const updateMatch = cleaned.match(/^(?:update|edit|change|set|move|rename)\\s+(?:the\\s+)?(.+?)\\s+(?:(status|stage|priority|amount|email|phone|website|name|description|launch date|due date|close date)\\s+(?:to|=|as)\\s+|(?:to|=)\\s+)(.+)$/i);
                if (updateMatch) {
                    const targetPhrase = updateMatch[1].trim();
                    const fieldKeyRaw = (updateMatch[2] || 'status').trim().toLowerCase();
                    const newValueRaw = updateMatch[3].trim();

                    let scope = null;
                    let rec = null;
                    if (/^(this|this record|current record|it|that)$/i.test(targetPhrase)) {
                        const ctx = this.getCurrentContext();
                        if (ctx && ctx.id) {
                            scope = ctx.entityType;
                            rec = await Espo.Ajax.getRequest(scope + '/' + encodeURIComponent(ctx.id)).catch(() => null);
                        } else if (this._lastRecord) {
                            scope = this._lastRecord.scope;
                            rec = await Espo.Ajax.getRequest(scope + '/' + encodeURIComponent(this._lastRecord.id)).catch(() => null);
                        }
                    } else {
                        const extracted = this.extractLeadingScopeAndRest(targetPhrase);
                        if (extracted && extracted.rest) {
                            scope = extracted.entry.scope;
                            rec = await this.findMatchingRecord(scope, extracted.rest);
                        } else {
                            const ctx = this.getCurrentContext();
                            const candidateScopes = [
                                ctx && ctx.entityType ? ctx.entityType : null,
                                CFG.projectEntity,
                                CFG.taskEntity,
                                'Account',
                                'Lead',
                                'Opportunity',
                            ].filter((s, i, arr) => s && arr.indexOf(s) === i && this.canAccess(s, 'edit'));
                            let bestScore = 0;
                            for (let ci = 0; ci < candidateScopes.length; ci++) {
                                const cScope = candidateScopes[ci];
                                const cand = await this.findMatchingRecord(cScope, targetPhrase);
                                if (cand) {
                                    const s = this.scoreSimilarity(targetPhrase, this.getRecordLabel(cand));
                                    if (s > bestScore) {
                                        bestScore = s;
                                        scope = cScope;
                                        rec = cand;
                                    }
                                }
                            }
                            if (bestScore < 0.42) {
                                rec = null;
                            }
                        }
                    }

                    if (!scope || !rec) {
                        this.appendAssistantReply('Could not find that CRM record to update.', null, viaVoice);
                        return;
                    }
                    if (!this.canAccess(scope, 'edit')) {
                        this.denyReply(scope, 'edit', viaVoice);
                        return;
                    }

                    const fields = this.getEntityFieldDefs(scope);
                    const fieldMap = {
                        status: 'status',
                        stage: 'stage',
                        priority: 'priority',
                        amount: 'amount',
                        email: 'emailAddress',
                        phone: 'phoneNumber',
                        website: 'website',
                        name: 'name',
                        description: 'description',
                        'launch date': 'launchDate',
                        'due date': 'dueDate',
                        'close date': 'closeDate',
                    };
                    let apiField = fieldMap[fieldKeyRaw] || fieldKeyRaw;
                    if (apiField === 'status' && !fields.status && fields.stage) apiField = 'stage';
                    if (apiField === 'stage' && !fields.stage && fields.status) apiField = 'status';
                    if (!fields[apiField]) {
                        this.appendAssistantReply(scope + ' does not have a "' + apiField + '" field.', null, viaVoice);
                        return;
                    }

                    let val = newValueRaw;
                    if (apiField === 'amount') {
                        const parsed = parseFloat(newValueRaw.replace(/[$,]/g, ''));
                        if (!isNaN(parsed)) val = parsed;
                    } else if (fields[apiField].options) {
                        val = this.matchOptionValue(fields[apiField].options, newValueRaw) || newValueRaw;
                    }

                    const prevValue = rec[apiField] !== undefined ? rec[apiField] : null;
                    const patch = {};
                    patch[apiField] = val;
                    await Espo.Ajax.putRequest(scope + '/' + encodeURIComponent(rec.id), patch);
                    this.refreshCurrentCrmView();
                    const lbl = this.getRecordLabel(rec);
                    this._lastRecord = { scope, id: rec.id, name: lbl };
                    const prevPatch = {};
                    prevPatch[apiField] = prevValue;
                    const undoEntry = this.pushUndo({
                        type: 'restore_fields',
                        scope,
                        id: rec.id,
                        previousFields: prevPatch,
                        summary: 'Update ' + lbl + ' ' + apiField,
                    });
                    this.appendAssistantReply(
                        'Updated ' + scope + ' ' + lbl + ' ' + apiField + ' to ' + val + '.',
                        'Updated <a href="#' + scope + '/view/' + encodeURIComponent(rec.id) + '"><strong>' + this.esc(lbl) + '</strong></a> (' + this.esc(apiField) + ' &rarr; <strong>' + this.esc(String(val)) + '</strong>).',
                        viaVoice,
                        {
                            actions: [
                                { label: 'Undo', onClick: () => this.runUndoEntry(undoEntry, false) },
                                { label: 'Open Record', hash: '#' + scope + '/view/' + encodeURIComponent(rec.id) },
                            ],
                        }
                    );
                    return;
                }

                // 12. Natural conversational English list/status/count queries ("Any pending tasks for me?", "Do I have any overdue leads?")
                const naturalListed = await this.tryNaturalListQuery(cleaned, lower, viaVoice);
                if (naturalListed) return;

                // 13. Smart Q&A lookup for specific record questions like "Is Livvent 100% complete?" or "What is the status of Epic Burger?"
                const answered = await this.tryAnswerRecordQuestion(cleaned, viaVoice);
                if (answered) return;

                // 14. Overdue tasks shortcut (even without mentioning the word "tasks", e.g. "anything overdue?")
                if (lower.includes('overdue') || lower.includes('late')) {
                    if (!this.canAccess(CFG.taskEntity, 'read')) {
                        this.denyReply(CFG.taskEntity, 'read', viaVoice);
                        return;
                    }
                    const onlyMy = /\\b(?:for me|my|mine|i have)\\b/i.test(lower);
                    const params = {
                        primaryFilter: 'overdue',
                        maxSize: 12,
                        orderBy: 'dueDate',
                        order: 'asc',
                        select: 'id,name,status,dueDate,assignedUserName,projectName',
                    };
                    if (onlyMy) params.boolFilterList = ['onlyMy'];
                    const res = await Espo.Ajax.getRequest(CFG.taskEntity, params);
                    const list = (res && res.list) || [];
                    if (list.length === 0) {
                        this.appendAssistantReply('There are no overdue tasks' + (onlyMy ? ' for you' : '') + ' right now.', null, viaVoice);
                        return;
                    }
                    let html = '<strong>' + list.length + ' overdue ' + this.esc(CFG.taskLabelPlural.toLowerCase()) + ':</strong><ul style="margin:6px 0 0;padding-left:16px;">';
                    list.forEach((t) => {
                        html += '<li><a href="#' + CFG.taskEntity + '/view/' + encodeURIComponent(t.id) + '">' + this.esc(t.name) + '</a>' +
                            (t.dueDate ? ' · Due ' + this.esc(t.dueDate) : '') +
                            (t.assignedUserName ? ' · ' + this.esc(t.assignedUserName) : '') + '</li>';
                    });
                    html += '</ul>';
                    this.appendAssistantReply(
                        'Found ' + list.length + ' overdue tasks. Top item: ' + list[0].name + '.',
                        html,
                        viaVoice
                    );
                    return;
                }

                // 15. Universal Read / List / Search across ANY permitted CRM entity
                const listMatch = cleaned.match(/^(?:show|list|find|search|get|view|give me|pull up)\\s+(?:all\\s+|the\\s+|me\\s+)?(my\\s+)?(.+)$/i);
                if (listMatch) {
                    const onlyMy = Boolean(listMatch[1]) || /\\b(?:for me|to me|assigned to me)\\b/i.test(lower);
                    let restPhrase = listMatch[2].replace(/\\s+(?:for me|to me|assigned to me)$/i, '').trim();
                    let textFilter = '';
                    const filterSplit = restPhrase.match(/\\s+(?:matching|named|called|about|with|for)\\s+(.+)$/i);
                    if (filterSplit) {
                        textFilter = filterSplit[1].trim();
                        restPhrase = restPhrase.slice(0, filterSplit.index).trim();
                    }
                    const cleanedTypePhrase = restPhrase.replace(/^(?:active|open|pending|all|recent)\\s+/i, '').trim();
                    const extracted = this.extractLeadingScopeAndRest(cleanedTypePhrase) || this.extractLeadingScopeAndRest(restPhrase);
                    if (extracted) {
                        const scopeEntry = extracted.entry;
                        if (!scopeEntry.read) {
                            this.denyReply(scopeEntry.scope, 'read', viaVoice);
                            return;
                        }
                        if (!textFilter && extracted.rest) textFilter = extracted.rest;
                        const queryParams = {
                            maxSize: 12,
                            orderBy: 'modifiedAt',
                            order: 'desc',
                            select: this.buildSelectFieldsForScope(scopeEntry.scope),
                        };
                        if (textFilter) queryParams.textFilter = textFilter;
                        if (onlyMy) queryParams.boolFilterList = ['onlyMy'];
                        if (scopeEntry.scope === CFG.taskEntity && /\\b(?:open|pending)\\b/i.test(cleaned)) {
                            queryParams.primaryFilter = 'open';
                        }

                        const res = await Espo.Ajax.getRequest(scopeEntry.scope, queryParams);
                        const list = (res && res.list) || [];
                        if (list.length === 0) {
                            this.appendAssistantReply('No matching ' + scopeEntry.plural.toLowerCase() + ' found.', null, viaVoice);
                            return;
                        }
                        if (list.length === 1) {
                            this._lastRecord = { scope: scopeEntry.scope, id: list[0].id, name: this.getRecordLabel(list[0]) };
                        }
                        let html = '<strong>' + this.esc(scopeEntry.plural) + ' (' + list.length + '):</strong><ul style="margin:6px 0 0;padding-left:16px;">';
                        list.forEach((rec) => {
                            const lbl = this.getRecordLabel(rec);
                            const bits = [
                                rec.status || rec.stage || null,
                                rec.amount !== undefined && rec.amount !== null ? ('$' + rec.amount) : null,
                                rec.launchDate ? ('Launch ' + rec.launchDate) : null,
                                rec.dueDate ? ('Due ' + rec.dueDate) : null,
                                rec.assignedUserName || null,
                                rec.parentName ? (rec.parentType + ': ' + rec.parentName) : null,
                            ].filter(Boolean);
                            html += '<li><a href="#' + scopeEntry.scope + '/view/' + encodeURIComponent(rec.id) + '">' + this.esc(lbl) + '</a>' +
                                (bits.length ? ' · <span style="opacity:0.8;">' + this.esc(bits.join(' · ')) + '</span>' : '') + '</li>';
                        });
                        html += '</ul>';
                        this.appendAssistantReply(
                            'Found ' + list.length + ' ' + scopeEntry.plural.toLowerCase() + '. Top item: ' + this.getRecordLabel(list[0]) + '.',
                            html,
                            viaVoice
                        );
                        return;
                    }
                }

                // Direct shorthand entity list requests ("projects", "tasks", "accounts", "leads")
                const directScope = this.resolveScopeFromText(lower.replace(/^(?:my|active|open|pending|all)\\s+/i, ''));
                if (directScope && directScope.read) {
                    const res = await Espo.Ajax.getRequest(directScope.scope, {
                        maxSize: 12,
                        orderBy: 'modifiedAt',
                        order: 'desc',
                        select: this.buildSelectFieldsForScope(directScope.scope),
                    });
                    const list = (res && res.list) || [];
                    if (list.length === 0) {
                        this.appendAssistantReply('No ' + directScope.plural.toLowerCase() + ' found yet.', null, viaVoice);
                        return;
                    }
                    let html = '<strong>' + this.esc(directScope.plural) + ' (' + list.length + '):</strong><ul style="margin:6px 0 0;padding-left:16px;">';
                    list.forEach((rec) => {
                        const lbl = this.getRecordLabel(rec);
                        const bits = [
                            rec.status || rec.stage || null,
                            rec.progress !== undefined && rec.progress !== null ? (rec.progress + '%') : null,
                            rec.assignedUserName || null,
                        ].filter(Boolean);
                        html += '<li><a href="#' + directScope.scope + '/view/' + encodeURIComponent(rec.id) + '">' + this.esc(lbl) + '</a>' +
                            (bits.length ? ' (' + this.esc(bits.join(', ')) + ')' : '') + '</li>';
                    });
                    html += '</ul>';
                    this.appendAssistantReply(
                        'Found ' + list.length + ' ' + directScope.plural.toLowerCase() + '. Top item: ' + this.getRecordLabel(list[0]) + '.',
                        html,
                        viaVoice
                    );
                    return;
                }

                // Concise, non-looping fallback
                this.appendAssistantReply(
                    'I could not match an action for "' + cleaned + '". Try asking normally (e.g. "Any pending tasks for me?", "Create project Test", "Is Livvent complete?") or say "Help".',
                    null,
                    viaVoice
                );
            } catch (err) {
                const msg = (err && (err.status === 403 ? 'Forbidden by your EspoCRM Role permissions (403).' : err.message)) || 'Request failed. Check CRM permissions.';
                this.appendAssistantReply(msg, '<span style="color:#dc2626;">' + this.esc(msg) + '</span>', viaVoice);
            }
        }
    };
});
`;
}

export async function downloadEspoExtensionZip(config: ExtensionConfig): Promise<string> {
  const files = buildEspoExtensionFiles(config);
  const zip = new JSZip();

  for (const file of files) {
    zip.file(file.path, file.content);
  }

  if (config.enablePwaInstall ?? true) {
    await Promise.all(
      PWA_ICON_FILES.map(async (iconName) => {
        try {
          const response = await fetch(`/${iconName}`);
          if (!response.ok) return;
          const buffer = await response.arrayBuffer();
          zip.file(`files/client/custom/pwa/${iconName}`, buffer);
        } catch (err) {
          console.warn(`[EspoPWA] Could not bundle ${iconName}:`, err);
        }
      })
    );
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const safeSlug = (config.moduleName || 'ProjectManagement')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .toLowerCase();
  const fileName = `espocrm-${safeSlug}-v${config.version || '1.12.0'}.zip`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return fileName;
}
