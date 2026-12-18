import JSZip from 'jszip';
import { ExtensionConfig, GeneratedExtensionFile } from '../types/espo';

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
  const projectEntity = sanitizeIdentifier(rawConfig.projectEntityName, 'Project');
  const taskEntity = sanitizeIdentifier(rawConfig.taskEntityName, 'ProjectTask');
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
      version: rawConfig.version || '1.1.0',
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
        dueDate: {
          type: 'date',
        },
        estimatedHours: {
          type: 'float',
          min: 0,
        },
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
  files.push({
    path: `${basePath}/Resources/layouts/${taskEntity}/detail.json`,
    language: 'json',
    summary: `Primary detail layout for ${taskEntity} with Project, Team Member assignment, and attachments.`,
    content: prettyJson([
      {
        label: 'Overview',
        rows: [
          [{ name: 'name', fullWidth: true }],
          [{ name: 'project' }, { name: 'assignedUser' }],
          [{ name: 'status' }, { name: 'priority' }],
          [{ name: 'dueDate' }, { name: 'estimatedHours' }],
          [{ name: 'teams' }, false],
          [{ name: 'description', fullWidth: true }],
          [{ name: 'attachments', fullWidth: true }],
        ],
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
          [{ name: 'dueDate' }, { name: 'estimatedHours' }],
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
        dueDate: 'Due Date',
        estimatedHours: 'Estimated Hours',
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

        $tasks = $this->entityManager
            ->getRDBRepository('${taskEntity}')
            ->select(['id', 'status', 'dueDate', 'estimatedHours'])
            ->where(['projectId' => $projectId])
            ->find();

        $total = 0;
        $open = 0;
        $completed = 0;
        $overdue = 0;
        $totalHours = 0.0;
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
        }

        $progress = $total > 0 ? (int) round(($completed / $total) * 100) : 0;

        $project->set([
            'totalTasks' => $total,
            'openTasks' => $open,
            'completedTasks' => $completed,
            'overdueTasks' => $overdue,
            'totalEstimatedHours' => round($totalHours, 2),
            'progress' => $progress,
        ]);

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

  // 12c. Frontend Relationship Panel on Project for Inline Task Creation & Assignment
  const safeDefaultStatus = defaultStatus.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeProjectSingular = (rawConfig.projectLabelSingular || 'Project').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeTaskSingular = (rawConfig.taskLabelSingular || 'Task').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  files.push({
    path: `${projectClientPanelBase}/project-tasks.js`,
    language: 'javascript',
    summary: `Adds an inline Add & Assign Task bar directly inside the ${projectEntity} detail panel so tasks can be created and assigned without leaving ${projectEntity}.`,
    content: `define('custom:views/${kebabModule}/${projectPanelKebab}/panels/project-tasks', ['views/record/panels/relationship'], (RelationshipPanelView) => {
    return class extends RelationshipPanelView {
        setup() {
            super.setup();
            this._quickUsers = null;
            this._loadingQuickUsers = false;
            this._submittingQuickTask = false;
        }

        afterRender() {
            super.afterRender();
            this.mountQuickAssignBar();
        }

        mountQuickAssignBar() {
            if (!this.model || !this.model.id) return;
            if (!this.getAcl().check('${taskEntity}', 'create')) return;
            if (this.$el.find('.quick-assign-task-bar').length > 0) return;

            const esc = (val) => this.getHelper().escapeString(String(val ?? ''));
            const currentUser = this.getUser();
            const currentUserId = currentUser ? (currentUser.id || '') : '';
            const currentUserName = currentUser
                ? (currentUser.get('name') || currentUser.get('userName') || 'Me')
                : 'Me';

            const initialUsers = Array.isArray(this._quickUsers) && this._quickUsers.length > 0
                ? this._quickUsers
                : (currentUserId ? [{ id: currentUserId, name: currentUserName }] : []);

            const $bar = $(
                '<form class="quick-assign-task-bar" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;margin-bottom:12px;background:var(--panel-bg,#f8fafc);border:1px solid var(--panel-border-color,#e2e8f0);border-radius:6px;">' +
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

                    Espo.Ui.success(
                        assignedUserName
                            ? 'Task created and assigned to ' + assignedUserName
                            : 'Task created in ${safeProjectSingular}'
                    );

                    return Promise.allSettled(refreshes);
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

  // 12d. Global Navbar Chat & Voice Assistant inside EspoCRM
  if (enableCrmAssistant) {
    files.push({
      path: `${basePath}/Resources/metadata/app/clientNavbar.json`,
      language: 'json',
      summary: 'Adds the Project Chat & Voice Assistant icon to the EspoCRM top navigation bar.',
      content: prettyJson({
        items: {
          projectAssistant: {
            view: `custom:views/${kebabModule}/site/navbar/assistant`,
            class: 'dropdown',
            order: 6,
          },
        },
      }),
    });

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
  rawConfig.addToNavigationTabs
    ? `        $config = $container->getByClass(Config::class);
        $configWriter = $container->getByClass(InjectableFactory::class)
            ->create(ConfigWriter::class);

        $tabList = $config->get('tabList', []);
        $quickCreateList = $config->get('quickCreateList', []);
        $changed = false;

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
            $configWriter->save();
        }
`
    : ''
}        $container->getByClass(DataManager::class)->rebuild();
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

## Usage Workflow: Assign Tasks Directly Inside Any ${rawConfig.projectLabelSingular}
1. Open any **${rawConfig.projectLabelSingular}** record and look at the **${rawConfig.taskLabelPlural}** panel.
2. Use the inline **Add & assign task** bar right inside that panel to enter a task name, pick a team member, set priority/due date, and click **Assign Task**—no need to open the ${rawConfig.taskLabelPlural} screen.
3. Click **Edit** on any task row in the panel to reassign or update status without leaving the ${rawConfig.projectLabelSingular}.
${
  enableCrmAssistant
    ? `
## Built-in Role- & ACL-Aware Chat & Voice Assistant
- Click the **Assistant** robot icon in EspoCRM's top-right navbar on any page.
- Automatically mirrors the signed-in EspoCRM user's **Roles** and **ACL permissions** across all enabled CRM entities (Projects, Project Tasks, Accounts, Leads, Opportunities, Contacts, Cases, Meetings, Calls, Documents, and custom entities).
- Ask *"Show my roles and permissions"*, *"Show accounts"*, *"Create lead Acme Corp email ops@acme.com"*, *"Update opportunity Acme amount to 45000"*, *"Create task ... in <Project> and assign to <User>"*, *"Link project ... to Account ..."*, *"Post update: ..."*, *"Delete ..."*, or *"Open Kanban"* using text or voice dictation.
`
    : ''
}`,
  });

  return files;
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
            this._assistantName = this.loadAssistantName();
            this._needsNaming = this.checkNeedsNaming();
            this._contextHashHandler = () => {
                this.updateContextBanner();
            };
            window.addEventListener('hashchange', this._contextHashHandler);
        }

        getStorageSuffix() {
            const user = this.getUser();
            return user && user.id ? String(user.id) : 'default';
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

        afterRender() {
            if (super.afterRender) {
                super.afterRender();
            }
            this.ensureFloatingButton();
        }

        ensureFloatingButton() {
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
            let $drawer = $('#espo-crm-assistant-drawer');
            if ($drawer.length > 0) return $drawer;

            $drawer = $(
                '<aside id="espo-crm-assistant-drawer" aria-label="CRM Assistant" style="display:none;position:fixed;top:0;right:0;bottom:0;width:440px;max-width:100vw;z-index:1060;background:var(--panel-bg,#ffffff);color:var(--text-color,#1e293b);border-left:1px solid var(--panel-border-color,#cbd5e1);box-shadow:-8px 0 28px rgba(15,23,42,0.16);flex-direction:column;">' +
                    '<div style="padding:12px 16px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
                        '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                            '<span class="fas fa-robot" style="font-size:16px;color:var(--brand-primary,#2563eb);"></span>' +
                            '<div style="min-width:0;">' +
                                '<div style="display:flex;align-items:center;gap:6px;">' +
                                    '<span class="assistant-title-name" style="font-weight:600;font-size:14px;">' + this.esc(this._assistantName) + '</span>' +
                                    '<button type="button" class="btn btn-link btn-xs assistant-rename-btn" title="Rename assistant" style="padding:0 3px;opacity:0.65;"><span class="fas fa-pencil-alt"></span></button>' +
                                '</div>' +
                                '<div class="assistant-context-line" style="font-size:11px;opacity:0.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Syncing CRM role permissions...</div>' +
                            '</div>' +
                        '</div>' +
                        '<div style="display:flex;align-items:center;gap:6px;">' +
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
                        '<input type="text" class="form-control input-sm assistant-input" placeholder="Command any permitted CRM entity (voice or text)..." style="flex:1;">' +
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
        }

        updateContextBanner() {
            const $line = $('#espo-crm-assistant-drawer .assistant-context-line');
            if (!$line.length) return;
            const access = this.getUserAccessSummary();
            const ctx = this.getCurrentContext();
            const roleText = access.isAdmin ? 'Admin' : access.roleNames.join(', ');
            const ctxText = ctx && ctx.id ? (' · Viewing ' + ctx.entityType) : (' · ' + access.scopes.length + ' CRM entities');
            $line.text(access.userName + ' (' + roleText + ')' + ctxText);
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
                        '<div style="display:flex;gap:6px;align-items:center;">' +
                            '<input type="text" class="form-control input-sm assistant-name-input" value="' + this.esc(this._assistantName) + '" placeholder="' + this.esc(this._defaultName) + '" maxlength="32" style="flex:1;">' +
                            '<button type="submit" class="btn btn-primary btn-xs">Save</button>' +
                            '<button type="button" class="btn btn-default btn-xs assistant-keep-default-name">Keep ' + this.esc(this._defaultName) + '</button>' +
                        '</div>' +
                    '</form>';
            }

            if (this._messages.length === 0) {
                const access = this.getUserAccessSummary();
                const starters = [
                    'Show my roles and permissions',
                    'Show overdue tasks',
                    'Show active ' + CFG.projectLabelPlural.toLowerCase(),
                ];
                if (this.canAccess('Account', 'read')) starters.push('Show accounts');
                if (this.canAccess('Lead', 'create')) starters.push('Create lead Acme Inbound');
                if (this.canAccess('Opportunity', 'read')) starters.push('Show opportunities');
                starters.push('Open Kanban');

                let html =
                    namingCardHtml +
                    '<div style="background:var(--panel-bg,#ffffff);border:1px solid var(--panel-border-color,#e2e8f0);border-radius:6px;padding:12px;font-size:12px;">' +
                        '<div style="font-weight:600;margin-bottom:4px;">' + this.esc(this._assistantName) + ' · Signed in as ' + this.esc(access.userName) + ' (' + this.esc(access.roleNames.join(', ')) + ')</div>' +
                        '<div style="opacity:0.85;line-height:1.45;">I inherit your exact EspoCRM role across <strong>' + access.scopes.length + '</strong> enabled entities. Create, read, update, assign, link, delete, post to Stream, or navigate anywhere your role allows.</div>' +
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

            let html = namingCardHtml;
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
                    html +=
                        '<div style="display:flex;justify-content:flex-start;">' +
                            '<div style="max-width:94%;background:var(--panel-bg,#ffffff);border:1px solid var(--panel-border-color,#e2e8f0);padding:10px 12px;border-radius:6px;font-size:13px;line-height:1.45;">' +
                                '<div>' + m.html + '</div>' +
                                '<div style="margin-top:6px;text-align:right;">' +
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
        }

        appendAssistantReply(plainText, htmlContent, viaVoice) {
            this._messages.push({
                role: 'assistant',
                text: plainText,
                html: htmlContent || this.esc(plainText),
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
            this.appendAssistantReply(
                'Created ' + scopeEntry.singular + ' ' + createdLabel + relInfo + '.',
                'Created ' + this.esc(scopeEntry.singular) + ' <a href="#' + scopeEntry.scope + '/view/' + encodeURIComponent(created.id) + '"><strong>' + this.esc(createdLabel) + '</strong></a>' + this.esc(relInfo) + '.',
                viaVoice
            );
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

            this.appendAssistantReply(plain, html, viaVoice);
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
                            '<li><em>Create a test project task</em> or <em>Add a new project called Launch</em></li>' +
                            '<li><em>Create lead Acme Corp email ops@acme.com</em></li>' +
                            '<li><em>Set Livvent status to Active</em> or <em>Mark Verify QA as done</em></li>' +
                            '<li><em>Assign task Verify QA to Marcus</em> or <em>Add Elena as collaborator on Livvent</em></li>' +
                            '<li><em>Post update on Livvent: Ready for UAT review</em></li>' +
                            '<li><em>Delete project Test</em> (asks confirmation)</li>' +
                            '<li><em>Open Kanban</em> or <em>Take me to Calendar</em></li>' +
                            '<li><em>Show my roles and permissions</em></li>' +
                        '</ul>';
                    this.appendAssistantReply(
                        'You can ask me in plain English to check pending tasks, search records, create or update projects, assign team members, post updates, or open views.',
                        helpHtml,
                        viaVoice
                    );
                    return;
                }

                // Multi-turn pending clarification resolution (prevents looping!)
                if (this._pendingIntent) {
                    if (/^(cancel|no|abort|stop|never mind|forget it)$/.test(lower)) {
                        this._pendingIntent = null;
                        this.appendAssistantReply('Okay, cancelled.', null, viaVoice);
                        return;
                    }
                    const startsNewCommand = /^(?:any|are there|is there|do i|do we|have i|what|which|how many|how|who|show|list|find|search|get|give me|pull up|check|tell me|open|go to|take me|delete|remove|complete|finish|mark|assign|update|edit|change|set|move|post|help|my roles|my permissions|hi|hello|hey)\\b/i.test(lower);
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
                if (/^(?:open|go to|take me to|check|show(?: me)?|pull up)\\s+(?:the\\s+|my\\s+)?calendar$/i.test(lower)) {
                    window.location.hash = '#Calendar';
                    this.appendAssistantReply('Opened Calendar.', null, viaVoice);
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

                // 4. Post Stream update on current or named stream-enabled entity
                const streamMatch = cleaned.match(/^(?:post(?:\\s+stream)?\\s+update|stream(?:\\s+post)?|comment)(?:\\s+(?:on|in|to)\\s+(.+?))?\\s*[:\\-]\\s*(.+)$/i);
                if (streamMatch) {
                    const targetPhrase = (streamMatch[1] || '').trim();
                    const postBody = streamMatch[2].trim();
                    let targetScope = null;
                    let targetId = null;
                    let targetName = null;

                    if (targetPhrase) {
                        const extracted = this.extractLeadingScopeAndRest(targetPhrase);
                        if (extracted && extracted.rest) {
                            const rec = await this.findMatchingRecord(extracted.entry.scope, extracted.rest);
                            if (rec) {
                                targetScope = extracted.entry.scope;
                                targetId = rec.id;
                                targetName = this.getRecordLabel(rec);
                            }
                        }
                    }

                    if (!targetId) {
                        const ctx = this.getCurrentContext();
                        if (ctx && ctx.id) {
                            targetScope = ctx.entityType;
                            targetId = ctx.id;
                            targetName = ctx.entityType;
                        } else if (this._lastRecord) {
                            targetScope = this._lastRecord.scope;
                            targetId = this._lastRecord.id;
                            targetName = this._lastRecord.name;
                        } else {
                            const fallbackProj = await this.findMatchingRecord(CFG.projectEntity, '');
                            if (fallbackProj) {
                                targetScope = CFG.projectEntity;
                                targetId = fallbackProj.id;
                                targetName = fallbackProj.name;
                            }
                        }
                    }

                    if (!targetScope || !targetId) {
                        this.appendAssistantReply('Open a record or specify a record name (e.g. "Post update on Account Acme: Kickoff complete") before posting to Stream.', null, viaVoice);
                        return;
                    }
                    if (!this.canAccess(targetScope, 'stream') && !this.canAccess(targetScope, 'edit')) {
                        this.denyReply(targetScope, 'stream', viaVoice);
                        return;
                    }
                    await Espo.Ajax.postRequest('Note', {
                        type: 'Post',
                        parentType: targetScope,
                        parentId: targetId,
                        post: postBody,
                    });
                    this.refreshCurrentCrmView();
                    this.appendAssistantReply(
                        'Posted update to ' + (targetName || targetScope) + ' Stream.',
                        'Posted to <strong>' + this.esc(targetName || targetScope) + '</strong> Stream: "' + this.esc(postBody) + '"',
                        viaVoice
                    );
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
                        viaVoice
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
                        if (fieldsA.parent) {
                            updatePayload.parentType = right.entry.scope;
                            updatePayload.parentId = recB.id;
                            updatePayload.parentName = labelB;
                        } else if (right.entry.scope === 'Account' && (linksA.account || fieldsA.account)) {
                            updatePayload.accountId = recB.id;
                            updatePayload.accountName = labelB;
                        } else if (right.entry.scope === CFG.projectEntity && (linksA.project || fieldsA.project)) {
                            updatePayload.projectId = recB.id;
                            updatePayload.projectName = labelB;
                        }
                        if (Object.keys(updatePayload).length === 0) {
                            this.appendAssistantReply(left.entry.singular + ' does not have a direct parent or link field for ' + right.entry.singular + '.', null, viaVoice);
                            return;
                        }
                        await Espo.Ajax.putRequest(left.entry.scope + '/' + encodeURIComponent(recA.id), updatePayload);
                        this.refreshCurrentCrmView();
                        this.appendAssistantReply(
                            'Linked ' + this.getRecordLabel(recA) + ' to ' + right.entry.singular + ' ' + labelB + '.',
                            'Linked <a href="#' + left.entry.scope + '/view/' + encodeURIComponent(recA.id) + '"><strong>' + this.esc(this.getRecordLabel(recA)) + '</strong></a> to <strong>' + this.esc(right.entry.singular + ': ' + labelB) + '</strong>.',
                            viaVoice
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
                            'Which record type should I create — Project, Task, Account, Lead, Opportunity, Contact, or Case?',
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
                    await Espo.Ajax.putRequest(CFG.taskEntity + '/' + encodeURIComponent(task.id), {
                        status: CFG.completedStatus,
                    });
                    this.refreshCurrentCrmView();
                    this.appendAssistantReply(
                        'Marked task ' + task.name + ' as ' + CFG.completedStatus + '.',
                        'Completed <a href="#' + CFG.taskEntity + '/view/' + encodeURIComponent(task.id) + '"><strong>' + this.esc(task.name) + '</strong></a>.',
                        viaVoice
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
                    const uName = user.name || user.userName;
                    await Espo.Ajax.putRequest(targetScope + '/' + encodeURIComponent(rec.id), {
                        assignedUserId: user.id,
                        assignedUserName: uName,
                    });
                    this.refreshCurrentCrmView();
                    const rLabel = this.getRecordLabel(rec);
                    this.appendAssistantReply(
                        'Assigned ' + rLabel + ' to ' + uName + '.',
                        'Assigned <a href="#' + targetScope + '/view/' + encodeURIComponent(rec.id) + '"><strong>' + this.esc(rLabel) + '</strong></a> to <strong>' + this.esc(uName) + '</strong>.',
                        viaVoice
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

                    const patch = {};
                    patch[apiField] = val;
                    await Espo.Ajax.putRequest(scope + '/' + encodeURIComponent(rec.id), patch);
                    this.refreshCurrentCrmView();
                    const lbl = this.getRecordLabel(rec);
                    this._lastRecord = { scope, id: rec.id, name: lbl };
                    this.appendAssistantReply(
                        'Updated ' + scope + ' ' + lbl + ' ' + apiField + ' to ' + val + '.',
                        'Updated <a href="#' + scope + '/view/' + encodeURIComponent(rec.id) + '"><strong>' + this.esc(lbl) + '</strong></a> (' + this.esc(apiField) + ' &rarr; <strong>' + this.esc(String(val)) + '</strong>).',
                        viaVoice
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

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const safeSlug = (config.moduleName || 'ProjectManagement')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .toLowerCase();
  const fileName = `espocrm-${safeSlug}-v${config.version || '1.1.0'}.zip`;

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
