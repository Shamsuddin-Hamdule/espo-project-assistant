import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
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

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const lower = clean.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    );
  }
  return true;
}

async function validateAndNormalizeEspoUrl(rawUrl: string): Promise<string> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('EspoCRM URL is required.');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Invalid EspoCRM URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only https:// or http:// EspoCRM URLs are allowed.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }
  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    throw new Error('Private or loopback IP addresses are not permitted.');
  }
  try {
    const resolved = await dns.lookup(hostname, { all: true });
    if (resolved.length === 0 || resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
      throw new Error('Target host resolves to a restricted network address.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) {
      throw err;
    }
    throw new Error(`Could not resolve host "${hostname}". Check the URL and try again.`);
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
  return `${parsed.origin}${cleanPath}`;
}

interface EspoAuthInput {
  baseUrl?: string;
  authMode?: 'apiKey' | 'basic';
  apiKey?: string;
  username?: string;
  password?: string;
}

function buildEspoAuthHeaders(conn: EspoAuthInput): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (conn.authMode === 'basic') {
    const user = String(conn.username || '').trim();
    const pass = String(conn.password || '');
    if (!user || !pass) {
      throw new Error('Username and password are required for Basic auth.');
    }
    const token = Buffer.from(`${user}:${pass}`, 'utf8').toString('base64');
    headers['Espo-Authorization'] = token;
    headers.Authorization = `Basic ${token}`;
  } else {
    const key = String(conn.apiKey || '').trim();
    if (!key) {
      throw new Error('EspoCRM API Key is required.');
    }
    headers['X-Api-Key'] = key;
  }
  return headers;
}

function sanitizeEntityName(entity: string): string {
  const clean = String(entity || '').trim();
  if (!/^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(clean)) {
    throw new Error('Invalid entity type name.');
  }
  return clean;
}

async function espoFetchJson<T = unknown>(
  baseUrl: string,
  headers: Record<string, string>,
  apiPath: string,
  init?: { method?: string; body?: unknown }
): Promise<T> {
  const cleanApiPath = apiPath.replace(/^\/+/, '');
  const url = `${baseUrl}/api/v1/${cleanApiPath}`;
  const resp = await fetch(url, {
    method: init?.method || 'GET',
    headers,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(14000),
  });
  const text = await resp.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 200) };
    }
  }
  if (!resp.ok) {
    const statusReason =
      (data as { message?: string; reason?: string })?.message ||
      (data as { reason?: string })?.reason ||
      resp.statusText ||
      'EspoCRM API error';
    const err = new Error(`EspoCRM HTTP ${resp.status}: ${statusReason}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return data as T;
}

function setCorsHeadersForCrmExtension(req: Request, res: Response): void {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

async function startServer() {
  const app = express();
  app.use(
    express.json({
      limit: '15mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: false }));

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

  // Live EspoCRM REST API Connection Test
  app.post('/api/espocrm/test', async (req: Request, res: Response) => {
    try {
      const conn = (req.body || {}) as EspoAuthInput;
      const baseUrl = await validateAndNormalizeEspoUrl(conn.baseUrl || '');
      const headers = buildEspoAuthHeaders(conn);

      const appUser = await espoFetchJson<{
        user?: { id?: string; name?: string; userName?: string; type?: string };
      }>(baseUrl, headers, 'App/user');

      let scopes: string[] = [];
      try {
        const metadata = await espoFetchJson<{ scopes?: Record<string, { entity?: boolean; disabled?: boolean }> }>(
          baseUrl,
          headers,
          'Metadata'
        );
        if (metadata?.scopes) {
          scopes = Object.keys(metadata.scopes).filter(
            (k) => metadata.scopes?.[k]?.entity && !metadata.scopes?.[k]?.disabled
          );
        }
      } catch {
        // Non-admin API users might not have full Metadata endpoint access; fallback gracefully
      }

      const detectedProjectEntity =
        ['Project', 'CProject', 'DeliveryProject'].find((s) => scopes.includes(s)) || 'Project';
      const detectedTaskEntity =
        ['ProjectTask', 'CProjectTask', 'CTask'].find((s) => scopes.includes(s)) || 'ProjectTask';

      res.json({
        ok: true,
        normalizedUrl: baseUrl,
        user: {
          id: appUser?.user?.id || '',
          name: appUser?.user?.name || appUser?.user?.userName || 'Connected User',
          userName: appUser?.user?.userName || '',
          type: appUser?.user?.type || 'regular',
        },
        detectedProjectEntity,
        detectedTaskEntity,
        entityCount: scopes.length,
        sampleScopes: scopes.slice(0, 40),
      });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  // Live EspoCRM Pull Sync (Projects, Tasks, Users, CRM Entities, Stream Notes)
  app.post('/api/espocrm/pull', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        connection?: EspoAuthInput;
        projectEntity?: string;
        taskEntity?: string;
      };
      const conn = body.connection || {};
      const baseUrl = await validateAndNormalizeEspoUrl(conn.baseUrl || '');
      const headers = buildEspoAuthHeaders(conn);
      const projectEntity = sanitizeEntityName(body.projectEntity || 'Project');
      const taskEntity = sanitizeEntityName(body.taskEntity || 'ProjectTask');

      const [usersRes, projectsRes, tasksRes, accountsRes, leadsRes, oppsRes, contactsRes, casesRes, notesRes] =
        await Promise.allSettled([
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            'User?maxSize=50&orderBy=name&order=asc&primaryFilter=active'
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            `${encodeURIComponent(projectEntity)}?maxSize=60&orderBy=modifiedAt&order=desc`
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            `${encodeURIComponent(taskEntity)}?maxSize=150&orderBy=modifiedAt&order=desc`
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            'Account?maxSize=25&orderBy=modifiedAt&order=desc&select=id,name,industry,billingAddressCity'
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            'Lead?maxSize=25&orderBy=modifiedAt&order=desc&select=id,name,status,accountName'
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            'Opportunity?maxSize=25&orderBy=modifiedAt&order=desc&select=id,name,stage,amount'
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            'Contact?maxSize=25&orderBy=modifiedAt&order=desc&select=id,name,title,accountName'
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            'Case?maxSize=25&orderBy=modifiedAt&order=desc&select=id,name,status,priority'
          ),
          espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            `Note?maxSize=30&orderBy=createdAt&order=desc&where[0][type]=equals&where[0][attribute]=parentType&where[0][value]=${encodeURIComponent(projectEntity)}`
          ),
        ]);

      const rawUsers = usersRes.status === 'fulfilled' ? usersRes.value.list || [] : [];
      const teamMembers = rawUsers.map((u) => {
        const teamsNames = u.teamsNames as Record<string, string> | undefined;
        const firstTeam = teamsNames ? Object.values(teamsNames)[0] : undefined;
        return {
          id: String(u.id || ''),
          name: String(u.name || u.userName || 'CRM User'),
          userName: String(u.userName || ''),
          role: String(u.title || (u.type === 'admin' ? 'Administrator' : 'CRM Member')),
          team: String(firstTeam || 'CRM Team'),
          email: String(u.emailAddress || ''),
        };
      });

      const validStatuses = new Set(['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled']);
      const validPriorities = new Set(['Low', 'Normal', 'High', 'Urgent']);
      const validParentTypes = new Set(['Account', 'Lead', 'Opportunity', 'Contact', 'Case']);

      const rawProjects = projectsRes.status === 'fulfilled' ? projectsRes.value.list || [] : [];
      const projects = rawProjects.map((p) => {
        const statusStr = String(p.status || 'Active');
        const prioStr = String(p.priority || 'Normal');
        const pType = p.parentType ? String(p.parentType) : undefined;
        const collabObj = p.collaboratorsIds;
        const teamsObj = p.teamsNames as Record<string, string> | undefined;
        return {
          id: String(p.id || ''),
          name: String(p.name || 'Untitled Project'),
          status: validStatuses.has(statusStr) ? statusStr : 'Active',
          priority: validPriorities.has(prioStr) ? prioStr : 'Normal',
          startDate: String(p.startDate || p.createdAt || new Date().toISOString()).slice(0, 10),
          targetEndDate: String(p.targetEndDate || p.launchDate || new Date().toISOString()).slice(0, 10),
          launchDate: p.launchDate ? String(p.launchDate).slice(0, 10) : undefined,
          parentType: pType && validParentTypes.has(pType) ? pType : undefined,
          parentId: p.parentId ? String(p.parentId) : undefined,
          parentName: p.parentName ? String(p.parentName) : undefined,
          assignedUserId: String(p.assignedUserId || teamMembers[0]?.id || ''),
          collaboratorIds: Array.isArray(collabObj) ? collabObj.map(String) : [],
          team: teamsObj ? Object.values(teamsObj)[0] || 'Delivery' : 'Delivery',
          description: String(p.description || ''),
          createdAt: String(p.createdAt || new Date().toISOString()),
        };
      });

      const rawTasks = tasksRes.status === 'fulfilled' ? tasksRes.value.list || [] : [];
      const tasks = rawTasks
        .filter((t) => Boolean(t.projectId))
        .map((t) => {
          const prioStr = String(t.priority || 'Normal');
          return {
            id: String(t.id || ''),
            projectId: String(t.projectId || ''),
            name: String(t.name || 'Untitled Task'),
            status: String(t.status || 'Not Started'),
            priority: validPriorities.has(prioStr) ? prioStr : 'Normal',
            startDate: t.startDate ? String(t.startDate).slice(0, 10) : undefined,
            assignedUserId: String(t.assignedUserId || teamMembers[0]?.id || ''),
            dueDate: t.dueDate ? String(t.dueDate).slice(0, 10) : '',
            estimatedHours: Number(t.estimatedHours) || 0,
            loggedHours: Number(t.loggedHours) || 0,
            isBillable: t.isBillable !== undefined ? Boolean(t.isBillable) : true,
            hourlyRate: t.hourlyRate !== undefined ? Number(t.hourlyRate) : 150,
            isMilestone: Boolean(t.isMilestone),
            description: String(t.description || ''),
            createdAt: String(t.createdAt || new Date().toISOString()),
          };
        });

      const crmRecords: Array<{ id: string; entityType: string; name: string; subtitle: string }> = [];
      const collectCrm = (
        settled: PromiseSettledResult<{ list?: Array<Record<string, unknown>> }>,
        entityType: string,
        subFn: (r: Record<string, unknown>) => string
      ) => {
        if (settled.status !== 'fulfilled') return;
        for (const r of settled.value.list || []) {
          crmRecords.push({
            id: String(r.id || ''),
            entityType,
            name: String(r.name || 'Unnamed'),
            subtitle: subFn(r) || entityType,
          });
        }
      };
      collectCrm(accountsRes, 'Account', (r) =>
        [r.industry, r.billingAddressCity].filter(Boolean).join(' · ')
      );
      collectCrm(leadsRes, 'Lead', (r) => [r.status, r.accountName].filter(Boolean).join(' · '));
      collectCrm(oppsRes, 'Opportunity', (r) =>
        [r.amount !== undefined && r.amount !== null ? `$${r.amount}` : null, r.stage]
          .filter(Boolean)
          .join(' · ')
      );
      collectCrm(contactsRes, 'Contact', (r) =>
        [r.title, r.accountName].filter(Boolean).join(' · ')
      );
      collectCrm(casesRes, 'Case', (r) => [r.priority, r.status].filter(Boolean).join(' · '));

      const rawNotes = notesRes.status === 'fulfilled' ? notesRes.value.list || [] : [];
      const streamEntries = rawNotes
        .filter((n) => Boolean(n.post) && Boolean(n.parentId))
        .map((n) => ({
          id: String(n.id || ''),
          projectId: String(n.parentId || ''),
          authorId: String(n.createdById || teamMembers[0]?.id || ''),
          type: 'post' as const,
          message: String(n.post || ''),
          createdAt: String(n.createdAt || new Date().toISOString()),
        }));

      res.json({
        ok: true,
        warnings: [
          projectsRes.status === 'rejected'
            ? `Could not read ${projectEntity}: ${projectsRes.reason instanceof Error ? projectsRes.reason.message : 'Entity missing or forbidden'}`
            : null,
          tasksRes.status === 'rejected'
            ? `Could not read ${taskEntity}: ${tasksRes.reason instanceof Error ? tasksRes.reason.message : 'Entity missing or forbidden'}`
            : null,
        ].filter(Boolean),
        counts: {
          projects: projects.length,
          tasks: tasks.length,
          teamMembers: teamMembers.length,
          crmRecords: crmRecords.length,
          streamEntries: streamEntries.length,
        },
        projects,
        tasks,
        teamMembers,
        crmRecords,
        streamEntries,
      });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  // Live EspoCRM Push Sync (Create / Update / Delete single record)
  app.post('/api/espocrm/push', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        connection?: EspoAuthInput;
        operation?: 'create' | 'update' | 'delete';
        entityType?: string;
        recordId?: string;
        payload?: Record<string, unknown>;
      };
      const conn = body.connection || {};
      const baseUrl = await validateAndNormalizeEspoUrl(conn.baseUrl || '');
      const headers = buildEspoAuthHeaders(conn);
      const entityType = sanitizeEntityName(body.entityType || '');
      const op = body.operation || 'create';

      if (op === 'create') {
        const created = await espoFetchJson<Record<string, unknown>>(
          baseUrl,
          headers,
          encodeURIComponent(entityType),
          { method: 'POST', body: body.payload || {} }
        );
        res.json({ ok: true, record: created });
        return;
      }

      if (op === 'update') {
        const recordId = String(body.recordId || '').trim();
        if (!recordId || !/^[A-Za-z0-9_-]{1,64}$/.test(recordId)) {
          res.status(400).json({ error: 'Valid recordId is required for update.' });
          return;
        }
        const updated = await espoFetchJson<Record<string, unknown>>(
          baseUrl,
          headers,
          `${encodeURIComponent(entityType)}/${encodeURIComponent(recordId)}`,
          { method: 'PUT', body: body.payload || {} }
        );
        res.json({ ok: true, record: updated });
        return;
      }

      if (op === 'delete') {
        const recordId = String(body.recordId || '').trim();
        if (!recordId || !/^[A-Za-z0-9_-]{1,64}$/.test(recordId)) {
          res.status(400).json({ error: 'Valid recordId is required for delete.' });
          return;
        }
        await espoFetchJson(
          baseUrl,
          headers,
          `${encodeURIComponent(entityType)}/${encodeURIComponent(recordId)}`,
          { method: 'DELETE' }
        );
        res.json({ ok: true });
        return;
      }

      res.status(400).json({ error: 'Unsupported operation.' });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  // CORS preflight & lightweight health check for EspoCRM Admin AI Proxy settings test
  app.options('/api/crm-assistant/health', (req: Request, res: Response) => {
    setCorsHeadersForCrmExtension(req, res);
    res.status(204).end();
  });

  app.get('/api/crm-assistant/health', (req: Request, res: Response) => {
    setCorsHeadersForCrmExtension(req, res);
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // CORS preflight for In-CRM Extension Optional AI Mode
  app.options('/api/crm-assistant/interpret', (req: Request, res: Response) => {
    setCorsHeadersForCrmExtension(req, res);
    res.status(204).end();
  });

  // Optional Gemini-powered Intent Interpreter for Installed EspoCRM Assistant Extension
  app.post('/api/crm-assistant/interpret', async (req: Request, res: Response) => {
    setCorsHeadersForCrmExtension(req, res);
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on this Studio proxy.',
      });
      return;
    }

    try {
      const {
        message,
        assistantName,
        projectEntity,
        taskEntity,
        accessibleScopes,
        currentContext,
        lastRecord,
        recentMessages,
      } = (req.body || {}) as {
        message?: string;
        assistantName?: string;
        projectEntity?: string;
        taskEntity?: string;
        accessibleScopes?: Array<{ scope: string; singular: string; plural: string }>;
        currentContext?: { entityType?: string; id?: string | null };
        lastRecord?: { scope?: string; id?: string; name?: string };
        recentMessages?: Array<{ role: string; text: string }>;
      };

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'message is required.' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const sysPrompt = [
        `You are ${assistantName || 'Atlas'}, an intent parser for a live EspoCRM user assistant.`,
        `Today is ${today}.`,
        `Custom Project entity key is "${projectEntity || 'Project'}", custom Task entity key is "${taskEntity || 'ProjectTask'}".`,
        'Return a structured JSON intent so the browser extension can execute the exact EspoCRM REST action using the user session.',
        'Allowed actions:',
        '- "reply": conversational greeting, smalltalk, thanks, help, or clarification when no CRM API action is needed.',
        '- "list": list/search/count records (use scope, query, onlyMy, filterType: all|open|overdue|completed).',
        '- "inspect": check status/progress/details of a specific named record (set scope & query).',
        '- "create": create any record (Project, ProjectTask, Account, Lead, Opportunity, Contact, Case, Email, Meeting, Call, Note).',
        '- "email": draft/save/log an Email record (fields: recordName=subject, emailAddress=to, body, parentType, parentName).',
        '- "meeting": schedule a Meeting (fields: recordName=title, startDate YYYY-MM-DD HH:mm or YYYY-MM-DD, durationMinutes, parentType, parentName, body).',
        '- "call": schedule/log a Call (fields: recordName=subject, startDate, durationMinutes, parentType, parentName, status, body).',
        '- "note": create a standalone Note/stream update (fields: body, parentType, parentName).',
        '- "log_hours": log worked hours on a task (query = task name, fields.loggedHours = number of hours).',
        '- "complete": mark a task completed (query = task name).',
        '- "update": modify fields on an existing record (scope, query, fields).',
        '- "assign": assign a record to a team member (scope, query, fields.assignedUser).',
        '- "collaborator": add a user as collaborator on a project (query=project name, fields.assignedUser=user name).',
        '- "post_stream": post update message onto a record Stream (scope, query, fields.body).',
        '- "delete": request deletion of a record (scope, query).',
        '- "open": navigate to a screen/kanban/calendar/record (scope, query).',
        'Context:',
        JSON.stringify({
          currentContext: currentContext || null,
          lastRecord: lastRecord || null,
          accessibleScopes: (accessibleScopes || []).slice(0, 40),
          recentMessages: (recentMessages || []).slice(-4),
        }),
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: message.trim().slice(0, 1200),
        system_instruction: sysPrompt,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: [
                  'reply',
                  'list',
                  'inspect',
                  'create',
                  'email',
                  'meeting',
                  'call',
                  'note',
                  'log_hours',
                  'complete',
                  'update',
                  'assign',
                  'collaborator',
                  'post_stream',
                  'delete',
                  'open',
                ],
              },
              scope: { type: 'string' },
              query: { type: 'string' },
              recordName: { type: 'string' },
              onlyMy: { type: 'boolean' },
              filterType: { type: 'string', enum: ['all', 'open', 'overdue', 'completed'] },
              reply: { type: 'string' },
              fields: {
                type: 'object',
                properties: {
                  status: { type: 'string' },
                  priority: { type: 'string' },
                  amount: { type: 'number' },
                  emailAddress: { type: 'string' },
                  phoneNumber: { type: 'string' },
                  dueDate: { type: 'string' },
                  startDate: { type: 'string' },
                  launchDate: { type: 'string' },
                  assignedUser: { type: 'string' },
                  projectName: { type: 'string' },
                  parentType: { type: 'string' },
                  parentName: { type: 'string' },
                  body: { type: 'string' },
                  durationMinutes: { type: 'number' },
                  estimatedHours: { type: 'number' },
                  loggedHours: { type: 'number' },
                  isMilestone: { type: 'boolean' },
                },
              },
            },
            required: ['action'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson);
      res.json({ ok: true, intent: parsed });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // WhatsApp Bridge (Meta WhatsApp Cloud API + Twilio WhatsApp Sandbox)
  // ---------------------------------------------------------------------------
  type WhatsAppRole = 'Admin' | 'ProjectLead' | 'Member' | 'Viewer';

  interface WhatsAppActivity {
    id: string;
    direction: 'inbound' | 'outbound';
    from: string;
    text: string;
    reply?: string;
    provider: 'meta' | 'twilio' | 'simulator';
    crmConnected: boolean;
    actions?: string[];
    timestamp: string;
    error?: string;
  }

  interface WhatsAppBridgeState {
    provider: 'meta' | 'twilio';
    phoneNumberId: string;
    accessToken: string;
    verifyToken: string;
    appSecret: string;
    displayNumber: string;
    twilioAccountSid: string;
    twilioAuthToken: string;
    twilioFromNumber: string;
    allowedNumbers: string[];
    roleType: WhatsAppRole;
    assistantName: string;
    crm: {
      baseUrl: string;
      authMode: 'apiKey' | 'basic';
      apiKey: string;
      username: string;
      password: string;
      projectEntity: string;
      taskEntity: string;
      completedStatus: string;
    };
    workspaceSnapshot: WorkspaceSnapshot | null;
    senderInteractions: Map<string, string>;
    recentMessages: WhatsAppActivity[];
  }

  const normalizePhoneDigits = (raw: string): string =>
    String(raw || '')
      .replace(/^whatsapp:/i, '')
      .replace(/[^\d]/g, '');

  const parseAllowedNumbers = (raw: string | string[] | undefined): string[] => {
    const parts = Array.isArray(raw) ? raw : String(raw || '').split(',');
    return parts
      .map((s) => normalizePhoneDigits(s))
      .filter((d) => d.length >= 7)
      .map((d) => `+${d}`);
  };

  const escapeXml = (str: string): string =>
    String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const timingSafeEqualStr = (a: string, b: string): boolean => {
    const bufA = Buffer.from(String(a || ''), 'utf8');
    const bufB = Buffer.from(String(b || ''), 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  };

  const envWhatsAppConfigured = Boolean(
    (process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) ||
      (process.env.WHATSAPP_TWILIO_ACCOUNT_SID && process.env.WHATSAPP_TWILIO_AUTH_TOKEN)
  );

  const whatsAppState: WhatsAppBridgeState = {
    provider: process.env.WHATSAPP_PROVIDER === 'twilio' ? 'twilio' : 'meta',
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    verifyToken:
      (process.env.WHATSAPP_VERIFY_TOKEN || '').trim() ||
      `espo-wa-${crypto.randomBytes(8).toString('hex')}`,
    appSecret: (process.env.WHATSAPP_APP_SECRET || '').trim(),
    displayNumber: (process.env.WHATSAPP_DISPLAY_NUMBER || '').trim(),
    twilioAccountSid: (process.env.WHATSAPP_TWILIO_ACCOUNT_SID || '').trim(),
    twilioAuthToken: (process.env.WHATSAPP_TWILIO_AUTH_TOKEN || '').trim(),
    twilioFromNumber: (process.env.WHATSAPP_TWILIO_FROM || '').trim(),
    allowedNumbers: parseAllowedNumbers(process.env.WHATSAPP_ALLOWED_NUMBERS),
    roleType: 'Admin',
    assistantName: 'Atlas',
    crm: {
      baseUrl: (process.env.ESPOCRM_BASE_URL || '').trim().replace(/\/+$/, ''),
      authMode: 'apiKey',
      apiKey: (process.env.ESPOCRM_API_KEY || '').trim(),
      username: '',
      password: '',
      projectEntity: 'Project',
      taskEntity: 'ProjectTask',
      completedStatus: 'Completed',
    },
    workspaceSnapshot: null,
    senderInteractions: new Map(),
    recentMessages: [],
  };

  const pushWhatsAppLog = (entry: WhatsAppActivity) => {
    whatsAppState.recentMessages.unshift(entry);
    if (whatsAppState.recentMessages.length > 30) {
      whatsAppState.recentMessages.length = 30;
    }
  };

  const getWhatsAppRoleMatrix = (role: WhatsAppRole) => {
    switch (role) {
      case 'Admin':
        return { create: true, read: true, edit: true, delete: true, admin: true };
      case 'ProjectLead':
        return { create: true, read: true, edit: true, delete: false, admin: false };
      case 'Member':
        return { create: true, read: true, edit: true, delete: false, admin: false };
      case 'Viewer':
        return { create: false, read: true, edit: false, delete: false, admin: false };
    }
  };

  const WHATSAPP_CRM_TOOLS = [
    {
      type: 'function' as const,
      name: 'list_crm_records',
      description:
        'List or search CRM records (Project, ProjectTask, Account, Lead, Opportunity, Contact, Case, Meeting, Call) from EspoCRM or workspace.',
      parameters: {
        type: 'object',
        properties: {
          entityType: {
            type: 'string',
            description: 'EspoCRM entity type such as Project, ProjectTask, Account, Lead, Opportunity, Contact, Case, Meeting',
          },
          search: { type: 'string', description: 'Optional search term' },
          filter: { type: 'string', enum: ['all', 'open', 'overdue', 'completed'] },
        },
        required: ['entityType'],
      },
    },
    {
      type: 'function' as const,
      name: 'create_crm_record',
      description: 'Create a new CRM record (Project, ProjectTask, Account, Lead, Opportunity, Contact, Case).',
      parameters: {
        type: 'object',
        properties: {
          entityType: { type: 'string' },
          name: { type: 'string' },
          projectName: { type: 'string', description: 'For ProjectTask: parent project name or ID' },
          status: { type: 'string' },
          priority: { type: 'string', enum: ['Low', 'Normal', 'High', 'Urgent'] },
          emailAddress: { type: 'string' },
          dueDate: { type: 'string', description: 'YYYY-MM-DD' },
          description: { type: 'string' },
        },
        required: ['entityType', 'name'],
      },
    },
    {
      type: 'function' as const,
      name: 'update_crm_record',
      description: 'Update status, priority, amount, dueDate, or description of a Project, ProjectTask, Lead, Opportunity, or Account.',
      parameters: {
        type: 'object',
        properties: {
          entityType: { type: 'string' },
          query: { type: 'string', description: 'Record ID or name to match' },
          status: { type: 'string' },
          priority: { type: 'string' },
          amount: { type: 'number' },
          dueDate: { type: 'string' },
          loggedHours: { type: 'number' },
          description: { type: 'string' },
        },
        required: ['entityType', 'query'],
      },
    },
    {
      type: 'function' as const,
      name: 'post_crm_note',
      description: 'Post a note/comment into a CRM record Activity Stream.',
      parameters: {
        type: 'object',
        properties: {
          entityType: { type: 'string', description: 'Project, Account, Lead, Opportunity, Contact, or Case' },
          recordQuery: { type: 'string', description: 'Target record name or ID' },
          message: { type: 'string' },
        },
        required: ['entityType', 'recordQuery', 'message'],
      },
    },
    {
      type: 'function' as const,
      name: 'schedule_meeting',
      description: 'Schedule a Meeting or Call in EspoCRM.',
      parameters: {
        type: 'object',
        properties: {
          entityType: { type: 'string', enum: ['Meeting', 'Call'] },
          name: { type: 'string' },
          dateStart: { type: 'string', description: 'YYYY-MM-DD HH:mm:ss' },
          parentType: { type: 'string' },
          parentName: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['name'],
      },
    },
  ];

  async function executeWhatsAppTool(
    callName: string,
    args: Record<string, unknown>
  ): Promise<{ result: string; summary: string }> {
    const perms = getWhatsAppRoleMatrix(whatsAppState.roleType);
    const hasCrm = Boolean(
      whatsAppState.crm.baseUrl &&
        (whatsAppState.crm.apiKey ||
          (whatsAppState.crm.username && whatsAppState.crm.password))
    );

    const resolveScope = (raw: string): string => {
      const s = String(raw || '').trim();
      const lower = s.toLowerCase();
      if (lower === 'project' || lower === 'projects') return whatsAppState.crm.projectEntity || 'Project';
      if (lower === 'task' || lower === 'tasks' || lower === 'projecttask' || lower === 'project task') {
        return whatsAppState.crm.taskEntity || 'ProjectTask';
      }
      return sanitizeEntityName(s || whatsAppState.crm.projectEntity || 'Project');
    };

    if (hasCrm) {
      const baseUrl = await validateAndNormalizeEspoUrl(whatsAppState.crm.baseUrl);
      const headers = buildEspoAuthHeaders({
        baseUrl: whatsAppState.crm.baseUrl,
        authMode: whatsAppState.crm.authMode,
        apiKey: whatsAppState.crm.apiKey,
        username: whatsAppState.crm.username,
        password: whatsAppState.crm.password,
      });

      if (callName === 'list_crm_records') {
        if (!perms.read) {
          return { result: JSON.stringify({ error: 'Read access denied for current role.' }), summary: 'Denied read' };
        }
        const scope = resolveScope(String(args.entityType || 'Project'));
        const params = new URLSearchParams({
          maxSize: '10',
          orderBy: 'modifiedAt',
          order: 'desc',
        });
        if (typeof args.search === 'string' && args.search.trim()) {
          params.set('textFilter', args.search.trim());
        }
        if (scope === (whatsAppState.crm.taskEntity || 'ProjectTask')) {
          if (args.filter === 'overdue') params.set('primaryFilter', 'overdue');
          else if (args.filter === 'open') params.set('primaryFilter', 'open');
          else if (args.filter === 'completed') params.set('primaryFilter', 'completed');
        }
        const data = await espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
          baseUrl,
          headers,
          `${encodeURIComponent(scope)}?${params.toString()}`
        );
        const list = (data.list || []).map((r) => ({
          id: r.id,
          name: r.name || r.subject || r.id,
          status: r.status || r.stage,
          progress: r.progress,
          dueDate: r.dueDate,
          assignedUserName: r.assignedUserName,
          loggedHours: r.loggedHours,
        }));
        return {
          result: JSON.stringify({ ok: true, entityType: scope, count: list.length, records: list }),
          summary: `Listed ${list.length} ${scope}`,
        };
      }

      if (callName === 'create_crm_record') {
        if (!perms.create) {
          return { result: JSON.stringify({ error: `${whatsAppState.roleType} role cannot create records.` }), summary: 'Denied create' };
        }
        const scope = resolveScope(String(args.entityType || 'Project'));
        const payload: Record<string, unknown> = {
          name: String(args.name || 'New Record').trim(),
        };
        if (typeof args.status === 'string' && args.status) payload.status = args.status;
        if (typeof args.priority === 'string' && args.priority) payload.priority = args.priority;
        if (typeof args.emailAddress === 'string' && args.emailAddress) payload.emailAddress = args.emailAddress;
        if (typeof args.dueDate === 'string' && args.dueDate) payload.dueDate = args.dueDate;
        if (typeof args.description === 'string' && args.description) payload.description = args.description;
        if (scope === (whatsAppState.crm.taskEntity || 'ProjectTask') && typeof args.projectName === 'string' && args.projectName.trim()) {
          const projRes = await espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
            baseUrl,
            headers,
            `${encodeURIComponent(whatsAppState.crm.projectEntity || 'Project')}?maxSize=5&textFilter=${encodeURIComponent(args.projectName.trim())}`
          );
          const matchProj = projRes.list?.[0];
          if (matchProj?.id) {
            payload.projectId = matchProj.id;
            payload.projectName = matchProj.name;
          }
        }
        const created = await espoFetchJson<Record<string, unknown>>(
          baseUrl,
          headers,
          encodeURIComponent(scope),
          { method: 'POST', body: payload }
        );
        return {
          result: JSON.stringify({ ok: true, entityType: scope, id: created.id, name: created.name || payload.name }),
          summary: `Created ${scope}: ${String(created.name || payload.name)}`,
        };
      }

      if (callName === 'update_crm_record') {
        if (!perms.edit) {
          return { result: JSON.stringify({ error: `${whatsAppState.roleType} role cannot edit records.` }), summary: 'Denied edit' };
        }
        const scope = resolveScope(String(args.entityType || 'ProjectTask'));
        const q = String(args.query || '').trim();
        const searchRes = await espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
          baseUrl,
          headers,
          `${encodeURIComponent(scope)}?maxSize=5&textFilter=${encodeURIComponent(q)}`
        );
        const target = searchRes.list?.[0];
        if (!target?.id) {
          return { result: JSON.stringify({ error: `No ${scope} matched "${q}".` }), summary: `Not found: ${q}` };
        }
        const patch: Record<string, unknown> = {};
        if (typeof args.status === 'string') patch.status = args.status;
        if (typeof args.priority === 'string') patch.priority = args.priority;
        if (typeof args.amount === 'number') patch.amount = args.amount;
        if (typeof args.dueDate === 'string') patch.dueDate = args.dueDate;
        if (typeof args.description === 'string') patch.description = args.description;
        if (typeof args.loggedHours === 'number') {
          patch.loggedHours = Number(target.loggedHours || 0) + args.loggedHours;
        }
        const updated = await espoFetchJson<Record<string, unknown>>(
          baseUrl,
          headers,
          `${encodeURIComponent(scope)}/${encodeURIComponent(String(target.id))}`,
          { method: 'PUT', body: patch }
        );
        return {
          result: JSON.stringify({ ok: true, entityType: scope, id: target.id, name: updated.name || target.name, patch }),
          summary: `Updated ${scope}: ${String(updated.name || target.name)}`,
        };
      }

      if (callName === 'post_crm_note') {
        if (!perms.edit) {
          return { result: JSON.stringify({ error: `${whatsAppState.roleType} role cannot post notes.` }), summary: 'Denied note' };
        }
        const scope = resolveScope(String(args.entityType || 'Project'));
        const q = String(args.recordQuery || '').trim();
        const searchRes = await espoFetchJson<{ list?: Array<Record<string, unknown>> }>(
          baseUrl,
          headers,
          `${encodeURIComponent(scope)}?maxSize=5&textFilter=${encodeURIComponent(q)}`
        );
        const target = searchRes.list?.[0];
        if (!target?.id) {
          return { result: JSON.stringify({ error: `No ${scope} matched "${q}".` }), summary: `Not found: ${q}` };
        }
        await espoFetchJson(baseUrl, headers, 'Note', {
          method: 'POST',
          body: {
            type: 'Post',
            parentType: scope,
            parentId: target.id,
            post: String(args.message || '').trim(),
          },
        });
        return {
          result: JSON.stringify({ ok: true, parentType: scope, parentName: target.name }),
          summary: `Posted note on ${String(target.name || scope)}`,
        };
      }

      if (callName === 'schedule_meeting') {
        if (!perms.create) {
          return { result: JSON.stringify({ error: `${whatsAppState.roleType} role cannot schedule events.` }), summary: 'Denied schedule' };
        }
        const scope = args.entityType === 'Call' ? 'Call' : 'Meeting';
        const start = typeof args.dateStart === 'string' && args.dateStart
          ? args.dateStart
          : `${new Date(Date.now() + 86400000).toISOString().slice(0, 10)} 10:00:00`;
        const startMs = Date.parse(start.replace(' ', 'T') + 'Z');
        const end = !Number.isNaN(startMs)
          ? new Date(startMs + 3600000).toISOString().slice(0, 19).replace('T', ' ')
          : start;
        const created = await espoFetchJson<Record<string, unknown>>(
          baseUrl,
          headers,
          scope,
          {
            method: 'POST',
            body: {
              name: String(args.name || `${scope} Sync`),
              status: 'Planned',
              dateStart: start,
              dateEnd: end,
              description: typeof args.description === 'string' ? args.description : undefined,
            },
          }
        );
        return {
          result: JSON.stringify({ ok: true, scope, id: created.id, name: created.name, dateStart: start }),
          summary: `Scheduled ${scope}: ${String(created.name || args.name)}`,
        };
      }
    }

    // Fallback: Read-only / preview query against Studio's synced workspace snapshot
    const snap = whatsAppState.workspaceSnapshot;
    if (!snap) {
      return {
        result: JSON.stringify({
          mode: 'unlinked',
          message: 'Live EspoCRM is not connected yet. Connect EspoCRM API credentials in Studio Setup Wizard to run live CRM operations from WhatsApp.',
        }),
        summary: 'CRM not linked yet',
      };
    }

    if (callName === 'list_crm_records') {
      const et = String(args.entityType || '').toLowerCase();
      if (et.includes('project') && !et.includes('task')) {
        return {
          result: JSON.stringify({ mode: 'studio_preview', projects: snap.projects.slice(0, 10) }),
          summary: `Listed ${snap.projects.length} preview projects`,
        };
      }
      if (et.includes('task')) {
        return {
          result: JSON.stringify({ mode: 'studio_preview', tasks: snap.tasks.slice(0, 12) }),
          summary: `Listed ${snap.tasks.length} preview tasks`,
        };
      }
      return {
        result: JSON.stringify({ mode: 'studio_preview', crmRecords: (snap.crmRecords || []).slice(0, 12) }),
        summary: 'Listed preview CRM records',
      };
    }

    return {
      result: JSON.stringify({
        mode: 'studio_preview',
        note: 'Studio preview mode is active; link live EspoCRM API credentials in WhatsApp Bridge / Setup Wizard to persist mutations to EspoCRM.',
      }),
      summary: 'Preview only (CRM not linked)',
    };
  }

  async function runWhatsAppAssistantTurn(
    senderKey: string,
    userText: string
  ): Promise<{ reply: string; actions: string[]; crmConnected: boolean }> {
    const cleanText = String(userText || '').trim();
    const crmConnected = Boolean(
      whatsAppState.crm.baseUrl &&
        (whatsAppState.crm.apiKey ||
          (whatsAppState.crm.username && whatsAppState.crm.password))
    );

    if (!process.env.GEMINI_API_KEY) {
      return {
        reply: `${whatsAppState.assistantName}: GEMINI_API_KEY is missing on the Studio server, so AI replies cannot run yet.`,
        actions: [],
        crmConnected,
      };
    }

    const prevId = whatsAppState.senderInteractions.get(senderKey);
    const today = new Date().toISOString().slice(0, 10);
    const sysPrompt = [
      `You are ${whatsAppState.assistantName}, a helpful WhatsApp CRM assistant for EspoCRM.`,
      `Today is ${today}.`,
      `The WhatsApp user's active EspoCRM Role is "${whatsAppState.roleType}" (permissions: ${JSON.stringify(getWhatsAppRoleMatrix(whatsAppState.roleType))}).`,
      crmConnected
        ? `Live EspoCRM is connected (${whatsAppState.crm.baseUrl}). Execute real queries and mutations using the tools.`
        : 'Live EspoCRM is not connected yet — read from the Studio workspace preview and clearly let the user know when a write requires linking their EspoCRM API Key.',
      'Format replies specifically for WhatsApp chat: concise, warm, mobile-readable, plain text or WhatsApp *bold*, under 1200 characters.',
      whatsAppState.workspaceSnapshot
        ? `Studio Workspace Context: ${JSON.stringify({
            projects: whatsAppState.workspaceSnapshot.projects.slice(0, 12),
            tasks: whatsAppState.workspaceSnapshot.tasks.slice(0, 20),
          })}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    let interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: cleanText,
      system_instruction: sysPrompt,
      tools: WHATSAPP_CRM_TOOLS,
      store: true,
      ...(prevId ? { previous_interaction_id: prevId } : {}),
    });

    const actions: string[] = [];
    let hops = 0;
    while (hops < 4) {
      const calls = (interaction.steps ?? []).filter((s) => s.type === 'function_call');
      if (calls.length === 0) break;
      hops += 1;

      const results = await Promise.all(
        calls.map(async (c) => {
          const outcome = await executeWhatsAppTool(
            c.name || '',
            (c.arguments ?? {}) as Record<string, unknown>
          );
          actions.push(outcome.summary);
          return {
            type: 'function_result' as const,
            call_id: c.id || '',
            name: c.name || '',
            result: outcome.result,
          };
        })
      );

      interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        previous_interaction_id: interaction.id,
        input: results,
        system_instruction: sysPrompt,
        tools: WHATSAPP_CRM_TOOLS,
        store: true,
      });
    }

    if (interaction.id) {
      whatsAppState.senderInteractions.set(senderKey, interaction.id);
    }

    const reply =
      (interaction.output_text || '').trim() ||
      (actions.length > 0 ? actions.join('\n') : `Hey! ${whatsAppState.assistantName} is ready on WhatsApp.`);

    return { reply: reply.slice(0, 1500), actions, crmConnected };
  }

  async function sendWhatsAppMetaMessage(toNumber: string, textBody: string): Promise<void> {
    if (!whatsAppState.phoneNumberId || !whatsAppState.accessToken) {
      throw new Error('Meta Phone Number ID and Access Token are required to send WhatsApp messages.');
    }
    const cleanTo = normalizePhoneDigits(toNumber);
    if (!cleanTo) {
      throw new Error('Recipient WhatsApp number is invalid.');
    }
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(whatsAppState.phoneNumberId)}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${whatsAppState.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanTo,
        type: 'text',
        text: { preview_url: false, body: textBody.slice(0, 4000) },
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Meta WhatsApp API HTTP ${resp.status}: ${errBody.slice(0, 220)}`);
    }
  }

  async function sendWhatsAppTwilioMessage(toNumber: string, textBody: string): Promise<void> {
    if (!whatsAppState.twilioAccountSid || !whatsAppState.twilioAuthToken || !whatsAppState.twilioFromNumber) {
      throw new Error('Twilio Account SID, Auth Token, and Sandbox/Sender number are required.');
    }
    const cleanTo = `+${normalizePhoneDigits(toNumber)}`;
    const cleanFrom = whatsAppState.twilioFromNumber.startsWith('whatsapp:')
      ? whatsAppState.twilioFromNumber
      : `whatsapp:+${normalizePhoneDigits(whatsAppState.twilioFromNumber)}`;
    const auth = Buffer.from(
      `${whatsAppState.twilioAccountSid}:${whatsAppState.twilioAuthToken}`,
      'utf8'
    ).toString('base64');
    const body = new URLSearchParams({
      From: cleanFrom,
      To: `whatsapp:${cleanTo}`,
      Body: textBody.slice(0, 1550),
    });
    const resp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(whatsAppState.twilioAccountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Twilio WhatsApp API HTTP ${resp.status}: ${errBody.slice(0, 220)}`);
    }
  }

  const getWhatsAppStatusPayload = () => {
    const metaReady = Boolean(whatsAppState.phoneNumberId && whatsAppState.accessToken);
    const twilioReady = Boolean(
      whatsAppState.twilioAccountSid &&
        whatsAppState.twilioAuthToken &&
        whatsAppState.twilioFromNumber
    );
    return {
      configured: whatsAppState.provider === 'twilio' ? twilioReady : metaReady,
      configuredViaEnv: envWhatsAppConfigured,
      provider: whatsAppState.provider,
      displayNumber: whatsAppState.displayNumber,
      phoneNumberId: whatsAppState.phoneNumberId,
      verifyToken: whatsAppState.verifyToken,
      hasAccessToken: Boolean(whatsAppState.accessToken),
      hasAppSecret: Boolean(whatsAppState.appSecret),
      twilioAccountSidPreview: whatsAppState.twilioAccountSid
        ? `${whatsAppState.twilioAccountSid.slice(0, 6)}...${whatsAppState.twilioAccountSid.slice(-4)}`
        : '',
      hasTwilioAuthToken: Boolean(whatsAppState.twilioAuthToken),
      twilioFromNumber: whatsAppState.twilioFromNumber,
      allowedNumbers: whatsAppState.allowedNumbers,
      roleType: whatsAppState.roleType,
      assistantName: whatsAppState.assistantName,
      crmLinked: Boolean(
        whatsAppState.crm.baseUrl &&
          (whatsAppState.crm.apiKey ||
            (whatsAppState.crm.username && whatsAppState.crm.password))
      ),
      crmBaseUrl: whatsAppState.crm.baseUrl,
      recentMessages: whatsAppState.recentMessages,
    };
  };

  app.get('/api/whatsapp/status', (_req: Request, res: Response) => {
    res.json(getWhatsAppStatusPayload());
  });

  app.post('/api/whatsapp/sync-workspace', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      workspaceSnapshot?: WorkspaceSnapshot;
      assistantName?: string;
    };
    if (body.workspaceSnapshot) {
      whatsAppState.workspaceSnapshot = body.workspaceSnapshot;
    }
    if (typeof body.assistantName === 'string' && body.assistantName.trim()) {
      whatsAppState.assistantName = body.assistantName.trim().slice(0, 32);
    }
    res.json({ ok: true });
  });

  app.post('/api/whatsapp/configure', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        provider?: 'meta' | 'twilio';
        phoneNumberId?: string;
        accessToken?: string;
        verifyToken?: string;
        appSecret?: string;
        displayNumber?: string;
        twilioAccountSid?: string;
        twilioAuthToken?: string;
        twilioFromNumber?: string;
        allowedNumbers?: string;
        roleType?: WhatsAppRole;
        assistantName?: string;
        crmConnection?: {
          baseUrl?: string;
          authMode?: 'apiKey' | 'basic';
          apiKey?: string;
          username?: string;
          password?: string;
          projectEntity?: string;
          taskEntity?: string;
          completedStatus?: string;
        };
      };

      if (body.provider === 'meta' || body.provider === 'twilio') {
        whatsAppState.provider = body.provider;
      }
      if (typeof body.phoneNumberId === 'string') {
        whatsAppState.phoneNumberId = body.phoneNumberId.trim();
      }
      if (typeof body.accessToken === 'string' && body.accessToken.trim()) {
        whatsAppState.accessToken = body.accessToken.trim();
      }
      if (typeof body.verifyToken === 'string' && body.verifyToken.trim()) {
        whatsAppState.verifyToken = body.verifyToken.trim();
      }
      if (typeof body.appSecret === 'string' && body.appSecret.trim()) {
        whatsAppState.appSecret = body.appSecret.trim();
      }
      if (typeof body.displayNumber === 'string') {
        whatsAppState.displayNumber = body.displayNumber.trim();
      }
      if (typeof body.twilioAccountSid === 'string' && body.twilioAccountSid.trim()) {
        whatsAppState.twilioAccountSid = body.twilioAccountSid.trim();
      }
      if (typeof body.twilioAuthToken === 'string' && body.twilioAuthToken.trim()) {
        whatsAppState.twilioAuthToken = body.twilioAuthToken.trim();
      }
      if (typeof body.twilioFromNumber === 'string') {
        whatsAppState.twilioFromNumber = body.twilioFromNumber.trim();
      }
      if (typeof body.allowedNumbers === 'string') {
        whatsAppState.allowedNumbers = parseAllowedNumbers(body.allowedNumbers);
      }
      if (
        body.roleType === 'Admin' ||
        body.roleType === 'ProjectLead' ||
        body.roleType === 'Member' ||
        body.roleType === 'Viewer'
      ) {
        whatsAppState.roleType = body.roleType;
      }
      if (typeof body.assistantName === 'string' && body.assistantName.trim()) {
        whatsAppState.assistantName = body.assistantName.trim().slice(0, 32);
      }

      if (body.crmConnection && typeof body.crmConnection.baseUrl === 'string') {
        if (body.crmConnection.baseUrl.trim()) {
          const normalized = await validateAndNormalizeEspoUrl(body.crmConnection.baseUrl);
          whatsAppState.crm.baseUrl = normalized;
          whatsAppState.crm.authMode =
            body.crmConnection.authMode === 'basic' ? 'basic' : 'apiKey';
          if (body.crmConnection.apiKey?.trim()) {
            whatsAppState.crm.apiKey = body.crmConnection.apiKey.trim();
          }
          if (body.crmConnection.username?.trim()) {
            whatsAppState.crm.username = body.crmConnection.username.trim();
          }
          if (body.crmConnection.password) {
            whatsAppState.crm.password = body.crmConnection.password;
          }
          if (body.crmConnection.projectEntity) {
            whatsAppState.crm.projectEntity = sanitizeEntityName(body.crmConnection.projectEntity);
          }
          if (body.crmConnection.taskEntity) {
            whatsAppState.crm.taskEntity = sanitizeEntityName(body.crmConnection.taskEntity);
          }
          if (body.crmConnection.completedStatus) {
            whatsAppState.crm.completedStatus = body.crmConnection.completedStatus.trim();
          }
        } else {
          whatsAppState.crm.baseUrl = '';
          whatsAppState.crm.apiKey = '';
          whatsAppState.crm.username = '';
          whatsAppState.crm.password = '';
        }
      }

      res.json(getWhatsAppStatusPayload());
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/whatsapp/disconnect', (_req: Request, res: Response) => {
    whatsAppState.phoneNumberId = '';
    whatsAppState.accessToken = '';
    whatsAppState.appSecret = '';
    whatsAppState.twilioAccountSid = '';
    whatsAppState.twilioAuthToken = '';
    whatsAppState.twilioFromNumber = '';
    whatsAppState.displayNumber = '';
    whatsAppState.allowedNumbers = [];
    whatsAppState.senderInteractions.clear();
    res.json(getWhatsAppStatusPayload());
  });

  app.post('/api/whatsapp/send-test', async (req: Request, res: Response) => {
    try {
      const { to, message } = (req.body || {}) as { to?: string; message?: string };
      const target = String(to || whatsAppState.allowedNumbers[0] || '').trim();
      if (!target) {
        res.status(400).json({ error: 'Provide a recipient WhatsApp phone number (e.g. +15551234567).' });
        return;
      }
      const textBody =
        (message || '').trim() ||
        `Hi! I'm ${whatsAppState.assistantName}, your EspoCRM Assistant on WhatsApp (${whatsAppState.roleType} access). Reply with any CRM question or task!`;

      if (whatsAppState.provider === 'twilio') {
        await sendWhatsAppTwilioMessage(target, textBody);
      } else {
        await sendWhatsAppMetaMessage(target, textBody);
      }

      pushWhatsAppLog({
        id: `wa-${Date.now().toString(36)}`,
        direction: 'outbound',
        from: `+${normalizePhoneDigits(target)}`,
        text: textBody,
        provider: whatsAppState.provider,
        crmConnected: Boolean(whatsAppState.crm.baseUrl),
        timestamp: new Date().toISOString(),
      });

      res.json({ ok: true, status: getWhatsAppStatusPayload() });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/whatsapp/simulate', async (req: Request, res: Response) => {
    try {
      const { from, message, sendLive } = (req.body || {}) as {
        from?: string;
        message?: string;
        sendLive?: boolean;
      };
      const cleanMsg = String(message || '').trim();
      if (!cleanMsg) {
        res.status(400).json({ error: 'message is required.' });
        return;
      }
      const senderDigits = normalizePhoneDigits(from || whatsAppState.allowedNumbers[0] || '15550001234');
      const senderKey = `+${senderDigits || '15550001234'}`;

      const result = await runWhatsAppAssistantTurn(senderKey, cleanMsg);

      let deliveryError: string | undefined;
      if (sendLive) {
        try {
          if (whatsAppState.provider === 'twilio') {
            await sendWhatsAppTwilioMessage(senderKey, result.reply);
          } else {
            await sendWhatsAppMetaMessage(senderKey, result.reply);
          }
        } catch (err) {
          deliveryError = err instanceof Error ? err.message : 'Outbound WhatsApp delivery failed.';
        }
      }

      pushWhatsAppLog({
        id: `wa-${Date.now().toString(36)}`,
        direction: 'inbound',
        from: senderKey,
        text: cleanMsg,
        reply: result.reply,
        provider: sendLive ? whatsAppState.provider : 'simulator',
        crmConnected: result.crmConnected,
        actions: result.actions,
        error: deliveryError,
        timestamp: new Date().toISOString(),
      });

      res.json({
        ok: true,
        reply: result.reply,
        actions: result.actions,
        crmConnected: result.crmConnected,
        deliveryError,
        status: getWhatsAppStatusPayload(),
      });
    } catch (err) {
      const { status, message } = getErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  // Meta WhatsApp Webhook Verification Challenge
  app.get('/api/whatsapp/webhook', (req: Request, res: Response) => {
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    if (
      mode === 'subscribe' &&
      whatsAppState.verifyToken &&
      timingSafeEqualStr(token, whatsAppState.verifyToken)
    ) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).send('Forbidden: invalid WhatsApp webhook verify token.');
  });

  // Meta WhatsApp Cloud API & Twilio WhatsApp Sandbox Inbound Webhook
  app.post('/api/whatsapp/webhook', async (req: Request, res: Response) => {
    // Case A: Twilio WhatsApp Webhook (application/x-www-form-urlencoded)
    if (typeof req.body?.From === 'string' && typeof req.body?.Body === 'string') {
      const senderDigits = normalizePhoneDigits(req.body.From);
      const senderKey = `+${senderDigits}`;
      const text = String(req.body.Body || '').trim();

      if (
        whatsAppState.allowedNumbers.length > 0 &&
        !whatsAppState.allowedNumbers.some((n) => normalizePhoneDigits(n) === senderDigits)
      ) {
        res
          .status(200)
          .type('text/xml')
          .send(
            `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(
              'Unauthorized WhatsApp sender. Add this number to the Studio WhatsApp Bridge allowlist.'
            )}</Message></Response>`
          );
        return;
      }

      try {
        const result = await runWhatsAppAssistantTurn(senderKey, text);
        pushWhatsAppLog({
          id: `wa-${Date.now().toString(36)}`,
          direction: 'inbound',
          from: senderKey,
          text,
          reply: result.reply,
          provider: 'twilio',
          crmConnected: result.crmConnected,
          actions: result.actions,
          timestamp: new Date().toISOString(),
        });
        res
          .status(200)
          .type('text/xml')
          .send(
            `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(
              result.reply
            )}</Message></Response>`
          );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Assistant error.';
        pushWhatsAppLog({
          id: `wa-${Date.now().toString(36)}`,
          direction: 'inbound',
          from: senderKey,
          text,
          provider: 'twilio',
          crmConnected: Boolean(whatsAppState.crm.baseUrl),
          error: msg,
          timestamp: new Date().toISOString(),
        });
        res
          .status(200)
          .type('text/xml')
          .send(
            `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(
              `Sorry, I hit an error: ${msg}`
            )}</Message></Response>`
          );
      }
      return;
    }

    // Case B: Meta WhatsApp Cloud API Webhook (JSON)
    if (whatsAppState.appSecret) {
      const sigHeader = String(req.headers['x-hub-signature-256'] || '');
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
      if (!rawBody || !sigHeader.startsWith('sha256=')) {
        res.status(401).json({ error: 'Missing X-Hub-Signature-256 header.' });
        return;
      }
      const expected = `sha256=${crypto
        .createHmac('sha256', whatsAppState.appSecret)
        .update(rawBody)
        .digest('hex')}`;
      if (!timingSafeEqualStr(sigHeader, expected)) {
        res.status(401).json({ error: 'Invalid Meta webhook signature.' });
        return;
      }
    }

    // Acknowledge Meta immediately so webhook delivery never retries due to LLM latency
    res.sendStatus(200);

    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const val = change?.value;
        const incoming = Array.isArray(val?.messages) ? val.messages : [];
        for (const msg of incoming) {
          const fromDigits = normalizePhoneDigits(String(msg?.from || ''));
          if (!fromDigits) continue;
          const senderKey = `+${fromDigits}`;
          const textBody =
            msg?.text?.body ||
            msg?.button?.text ||
            msg?.interactive?.button_reply?.title ||
            msg?.interactive?.list_reply?.title ||
            '';
          if (!String(textBody).trim()) continue;

          if (
            whatsAppState.allowedNumbers.length > 0 &&
            !whatsAppState.allowedNumbers.some((n) => normalizePhoneDigits(n) === fromDigits)
          ) {
            pushWhatsAppLog({
              id: `wa-${Date.now().toString(36)}`,
              direction: 'inbound',
              from: senderKey,
              text: String(textBody).trim(),
              provider: 'meta',
              crmConnected: Boolean(whatsAppState.crm.baseUrl),
              error: 'Sender not in allowedNumbers list.',
              timestamp: new Date().toISOString(),
            });
            continue;
          }

          void (async () => {
            try {
              const result = await runWhatsAppAssistantTurn(senderKey, String(textBody).trim());
              await sendWhatsAppMetaMessage(senderKey, result.reply);
              pushWhatsAppLog({
                id: `wa-${Date.now().toString(36)}`,
                direction: 'inbound',
                from: senderKey,
                text: String(textBody).trim(),
                reply: result.reply,
                provider: 'meta',
                crmConnected: result.crmConnected,
                actions: result.actions,
                timestamp: new Date().toISOString(),
              });
            } catch (err) {
              pushWhatsAppLog({
                id: `wa-${Date.now().toString(36)}`,
                direction: 'inbound',
                from: senderKey,
                text: String(textBody).trim(),
                provider: 'meta',
                crmConnected: Boolean(whatsAppState.crm.baseUrl),
                error: err instanceof Error ? err.message : 'Meta reply failed.',
                timestamp: new Date().toISOString(),
              });
            }
          })();
        }
      }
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
