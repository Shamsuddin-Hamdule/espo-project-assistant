import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ActingUserAccess {
  id: string;
  name: string;
  roleType: 'Admin' | 'ProjectLead' | 'Member' | 'Viewer';
  roleLabel: string;
  permissions: {
    projects: { create: boolean; read: boolean; edit: boolean; delete: boolean };
    tasks: { create: boolean; read: boolean; edit: boolean; delete: boolean };
    crmRecords: { create: boolean; read: boolean; edit: boolean };
    docsAndStream: { create: boolean; read: boolean; delete: boolean };
    team: { manage: boolean };
    extensionBuilder: { edit: boolean; exportZip: boolean };
  };
}

interface WorkspaceSnapshot {
  assistantName?: string;
  activeTab: string;
  selectedProjectId?: string | null;
  actingUser?: ActingUserAccess;
  config: {
    extensionName: string;
    moduleName: string;
    projectEntityName: string;
    projectLabelSingular: string;
    projectLabelPlural: string;
    taskEntityName: string;
    taskLabelSingular: string;
    taskLabelPlural: string;
    minEspoVersion: string;
    taskStatuses: string[];
    completedStatus: string;
    enableKanban: boolean;
    enableCollaboratorSync: boolean;
    enableTaskStreamPanels: boolean;
    enableProgressHook: boolean;
    enableParentLink: boolean;
    enableCrmAssistant: boolean;
    parentEntityTypes: string[];
  };
  teamMembers: Array<{
    id: string;
    name: string;
    userName: string;
    role: string;
    team: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    status: string;
    priority: string;
    startDate: string;
    targetEndDate: string;
    launchDate?: string;
    parentType?: string;
    parentId?: string;
    parentName?: string;
    assignedUserId: string;
    collaboratorIds?: string[];
    team: string;
  }>;
  crmRecords?: Array<{
    id: string;
    entityType: string;
    name: string;
    subtitle: string;
  }>;
  tasks: Array<{
    id: string;
    projectId: string;
    name: string;
    status: string;
    priority: string;
    assignedUserId: string;
    dueDate: string;
    estimatedHours: number;
  }>;
  docs?: Array<{
    id: string;
    projectId: string;
    name: string;
    folder: string;
    fileName: string;
  }>;
  docsCount: number;
  recentStream: Array<{
    projectId: string;
    authorId: string;
    type: string;
    message: string;
    createdAt: string;
  }>;
}

const ASSISTANT_TOOLS = [
  {
    type: 'function' as const,
    name: 'create_project',
    description:
      'Create a new project in the workspace with status, priority, dates, lead assignee, and optional related CRM record (Account, Lead, Opportunity, Contact, or Case).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name' },
        status: {
          type: 'string',
          enum: ['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'],
        },
        priority: {
          type: 'string',
          enum: ['Low', 'Normal', 'High', 'Urgent'],
        },
        assignedUserId: {
          type: 'string',
          description: 'Team member ID or name for the project lead',
        },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        targetEndDate: { type: 'string', description: 'YYYY-MM-DD' },
        launchDate: { type: 'string', description: 'Optional launch date YYYY-MM-DD' },
        parentType: {
          type: 'string',
          enum: ['Account', 'Lead', 'Opportunity', 'Contact', 'Case'],
          description: 'Optional related CRM entity type',
        },
        parentNameOrId: {
          type: 'string',
          description: 'Related CRM record ID or name (creates/links cleanly)',
        },
        team: { type: 'string', description: 'Team or department name' },
        description: { type: 'string', description: 'Project summary' },
      },
      required: ['name'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_project',
    description:
      'Update any fields on an existing project (name, status, priority, dates, launchDate, description, lead, or Related To CRM record).',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Existing project ID or name' },
        name: { type: 'string', description: 'New project name' },
        status: {
          type: 'string',
          enum: ['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'],
        },
        priority: { type: 'string', enum: ['Low', 'Normal', 'High', 'Urgent'] },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        targetEndDate: { type: 'string', description: 'YYYY-MM-DD' },
        launchDate: { type: 'string', description: 'YYYY-MM-DD' },
        description: { type: 'string' },
        parentType: {
          type: 'string',
          enum: ['Account', 'Lead', 'Opportunity', 'Contact', 'Case'],
        },
        parentNameOrId: { type: 'string', description: 'Related CRM record ID or name' },
        clearParent: { type: 'boolean', description: 'Set true to unlink the CRM entity' },
        assignedUserId: { type: 'string', description: 'New project lead ID or name' },
      },
      required: ['projectId'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_project',
    description: 'Delete a project and all its associated tasks, docs, and stream posts.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID or exact name' },
      },
      required: ['projectId'],
    },
  },
  {
    type: 'function' as const,
    name: 'toggle_project_collaborator',
    description: 'Add or remove a team member as a Collaborator on a project.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID or name' },
        userId: { type: 'string', description: 'Team member ID or name' },
      },
      required: ['projectId', 'userId'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_task',
    description:
      'Create a new task under a project. Automatically promotes the assigned user to Project Collaborator when collaborator sync is enabled.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Target project ID or name' },
        name: { type: 'string', description: 'Task title' },
        status: { type: 'string', description: 'Task status matching configured taskStatuses' },
        priority: { type: 'string', enum: ['Low', 'Normal', 'High', 'Urgent'] },
        assignedUserId: { type: 'string', description: 'Team member ID or name' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
        estimatedHours: { type: 'number', description: 'Estimated effort hours' },
        description: { type: 'string', description: 'Task details' },
      },
      required: ['projectId', 'name'],
    },
  },
  {
    type: 'function' as const,
    name: 'assign_task',
    description:
      'Assign or reassign an existing task to a team member. Promotes the assignee to Project Collaborator if enabled.',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Existing task ID or name' },
        assignedUserId: { type: 'string', description: 'Team member ID or name' },
      },
      required: ['taskId', 'assignedUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_task',
    description:
      'Update any fields of an existing task (name, status, priority, dueDate, estimatedHours, description, projectId, or assignedUserId).',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Existing task ID or name' },
        name: { type: 'string' },
        status: { type: 'string' },
        priority: { type: 'string', enum: ['Low', 'Normal', 'High', 'Urgent'] },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
        estimatedHours: { type: 'number' },
        description: { type: 'string' },
        projectId: { type: 'string', description: 'Move task to another project ID or name' },
        assignedUserId: { type: 'string', description: 'Team member ID or name' },
      },
      required: ['taskId'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_task',
    description: 'Delete an existing task from the workspace.',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID or name' },
      },
      required: ['taskId'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_crm_record',
    description:
      'Create a new CRM record (Account, Lead, Opportunity, Contact, or Case) and optionally link it to a project.',
    parameters: {
      type: 'object',
      properties: {
        entityType: {
          type: 'string',
          enum: ['Account', 'Lead', 'Opportunity', 'Contact', 'Case'],
        },
        name: { type: 'string', description: 'Record name or title' },
        subtitle: { type: 'string', description: 'Optional summary, industry, or deal details' },
        linkToProjectId: {
          type: 'string',
          description: 'Optional project ID or name to immediately link this CRM record to',
        },
      },
      required: ['entityType', 'name'],
    },
  },
  {
    type: 'function' as const,
    name: 'post_stream_update',
    description: 'Post a status update or comment into a project Activity Stream.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Target project ID or name' },
        message: { type: 'string', description: 'Message to post' },
        authorId: { type: 'string', description: 'Optional author team member ID or name' },
        relatedTaskId: { type: 'string', description: 'Optional related task ID or name' },
      },
      required: ['projectId', 'message'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_project_doc',
    description: 'Attach or log a project document inside a project.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID or name' },
        name: { type: 'string', description: 'Document display title' },
        folder: {
          type: 'string',
          enum: ['Specification', 'Design', 'Runbook', 'Contract', 'Other'],
        },
        fileName: { type: 'string', description: 'Filename e.g. launch-checklist.pdf' },
        notes: { type: 'string' },
      },
      required: ['projectId', 'name'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_project_doc',
    description: 'Remove a document from Project Docs.',
    parameters: {
      type: 'object',
      properties: {
        docId: { type: 'string', description: 'Document ID or name' },
      },
      required: ['docId'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_team_member',
    description: 'Add a new team member to the workspace roster.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Full name' },
        role: { type: 'string', description: 'Job title or role' },
        team: { type: 'string', description: 'Team name' },
        email: { type: 'string', description: 'Email address' },
      },
      required: ['name'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_extension_config',
    description:
      'Update EspoCRM Extension Builder settings (labels, entity keys, version, Kanban, Collaborator Sync, Parent CRM Entities, Task Statuses, In-CRM Assistant).',
    parameters: {
      type: 'object',
      properties: {
        extensionName: { type: 'string' },
        moduleName: { type: 'string' },
        projectLabelSingular: { type: 'string' },
        projectLabelPlural: { type: 'string' },
        taskLabelSingular: { type: 'string' },
        taskLabelPlural: { type: 'string' },
        version: { type: 'string' },
        minEspoVersion: { type: 'string' },
        enableKanban: { type: 'boolean' },
        enableCollaboratorSync: { type: 'boolean' },
        enableTaskStreamPanels: { type: 'boolean' },
        enableActivityPosts: { type: 'boolean' },
        enableParentLink: { type: 'boolean' },
        enableCrmAssistant: { type: 'boolean' },
        parentEntityTypes: {
          type: 'array',
          items: { type: 'string', enum: ['Account', 'Lead', 'Opportunity', 'Contact', 'Case'] },
        },
        taskStatuses: {
          type: 'array',
          items: { type: 'string' },
        },
        completedStatus: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'export_extension_zip',
    description: 'Generate and download the installable EspoCRM extension .zip package right now.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_tab',
    description:
      'Switch the active EspoProject Studio tab (workspace, config, files, guide) or open a specific project.',
    parameters: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['workspace', 'config', 'files', 'guide'],
        },
        projectId: {
          type: 'string',
          description: 'Optional project ID or name to select when switching to workspace',
        },
      },
      required: ['tab'],
    },
  },
  {
    type: 'function' as const,
    name: 'rename_assistant',
    description: 'Set or change the assistant custom name when requested by the user.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'New name for the assistant' },
      },
      required: ['name'],
    },
  },
];

function buildSystemInstruction(snapshot?: WorkspaceSnapshot): string {
  const today = new Date().toISOString().slice(0, 10);
  const assistantName = snapshot?.assistantName?.trim() || 'Atlas';
  const actingUser = snapshot?.actingUser;
  const contextBlock = snapshot
    ? JSON.stringify(
        {
          today,
          assistantName,
          actingUser: actingUser ?? {
            id: 'admin',
            name: 'Workspace Administrator',
            roleType: 'Admin',
            roleLabel: 'Administrator (Full Access)',
          },
          activeTab: snapshot.activeTab,
          selectedProjectId: snapshot.selectedProjectId ?? null,
          config: snapshot.config,
          teamMembers: snapshot.teamMembers,
          crmRecords: snapshot.crmRecords ?? [],
          projects: snapshot.projects,
          tasks: snapshot.tasks,
          docs: snapshot.docs ?? [],
          docsCount: snapshot.docsCount,
          recentStream: snapshot.recentStream.slice(0, 8),
        },
        null,
        2
      )
    : `Today is ${today}.`;

  return [
    `Your name is ${assistantName}. You are the full-capability Role-Aware Assistant for EspoProject Studio & EspoCRM.`,
    'You act with the exact Roles and Permissions of the currently active user (`actingUser`).',
    'Capabilities & Rules:',
    '- You have broad control across Projects, Tasks, Team Members, Collaborators, CRM Relations (Account, Lead, Opportunity, Contact, Case), Project Stream, Project Docs, Extension Builder settings, .zip export, and Studio navigation — subject to `actingUser.permissions`.',
    '- If the user asks to give you a name or rename you, call `rename_assistant` immediately and confirm your new name warmly.',
    '- Before performing a mutation, check `actingUser.permissions`. If the current user has full access (Admin), execute requested actions freely without hesitating or refusing.',
    '- If the current user role lacks a specific permission (for example Viewer cannot create/edit/delete, or Member cannot delete projects or edit Extension Builder), clearly explain which role permission blocks it and offer what they CAN do instead.',
    '- Match people, projects, tasks, docs, and CRM records flexibly by ID or name using the workspace snapshot.',
    '- Execute actions immediately using the declared function tools; after tool results return, summarize the exact result clearly and concisely in 1-3 sentences.',
    '- Keep responses voice-friendly and practical.',
    '',
    'Current Workspace Snapshot & User Access:',
    contextBlock,
  ].join('\n');
}

function getErrorDetails(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const status = typeof e?.status === 'number' && e.status >= 400 ? e.status : 500;
  const message = e?.message || 'Unexpected error communicating with Gemini API.';
  return { status, message };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const {
        message,
        functionResults,
        previousInteractionId,
        workspaceSnapshot,
      } = req.body as {
        message?: string;
        functionResults?: Array<{
          call_id: string;
          name: string;
          result: string;
          is_error?: boolean;
        }>;
        previousInteractionId?: string;
        workspaceSnapshot?: WorkspaceSnapshot;
      };

      let input: unknown;
      if (Array.isArray(functionResults) && functionResults.length > 0) {
        input = functionResults.map((fr) => ({
          type: 'function_result' as const,
          call_id: fr.call_id,
          name: fr.name,
          result: fr.result,
          ...(fr.is_error ? { is_error: true } : {}),
        }));
      } else if (typeof message === 'string' && message.trim()) {
        input = message.trim();
      } else {
        res.status(400).json({ error: 'Provide either a message or functionResults.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: input as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: buildSystemInstruction(workspaceSnapshot),
        tools: ASSISTANT_TOOLS,
        store: true,
        ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
      });

      const functionCalls = (interaction.steps ?? [])
        .filter((step) => step.type === 'function_call')
        .map((step) => ({
          id: step.id,
          name: step.name,
          arguments: step.arguments ?? {},
        }));

      res.json({
        interactionId: interaction.id,
        reply: interaction.output_text ?? '',
        functionCalls,
      });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/assistant/transcribe', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || !mimeType) {
        res.status(400).json({ error: 'audioBase64 and mimeType are required.' });
        return;
      }

      const cleanBase64 = audioBase64.includes(',')
        ? audioBase64.split(',')[1]
        : audioBase64;
      const normalizedMime = mimeType.split(';')[0].trim() || 'audio/webm';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: normalizedMime,
          },
          {
            type: 'text',
            text: 'Transcribe this audio accurately. Return only the spoken words without extra commentary.',
          },
        ],
        store: false,
      });

      res.json({
        text: (interaction.output_text ?? '').trim(),
      });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/assistant/tts', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const { text, voice } = req.body as {
        text?: string;
        voice?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: 'text is required.' });
        return;
      }

      // Keep spoken TTS concise and clean from markdown symbols
      const spokenText = text
        .replace(/[`*_#>-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1800);

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: spokenText,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: voice || 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'TTS model returned no audio output.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`EspoProject Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
