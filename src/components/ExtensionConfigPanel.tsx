import React, { useState } from 'react';
import { Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ExtensionConfig, RelatedEntityType } from '../types/espo';
import { DEFAULT_EXTENSION_CONFIG } from '../data/initialWorkspace';

const PARENT_ENTITY_OPTIONS: RelatedEntityType[] = [
  'Account',
  'Lead',
  'Opportunity',
  'Contact',
  'Case',
];

interface ExtensionConfigPanelProps {
  config: ExtensionConfig;
  onChange: (next: ExtensionConfig) => void;
  onDownloadZip: () => void;
  fileCount: number;
}

export const ExtensionConfigPanel: React.FC<ExtensionConfigPanelProps> = ({
  config,
  onChange,
  onDownloadZip,
  fileCount,
}) => {
  const [newStatus, setNewStatus] = useState('');

  const update = <K extends keyof ExtensionConfig>(key: K, value: ExtensionConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleAddStatus = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStatus.trim();
    if (!trimmed || config.taskStatuses.includes(trimmed)) return;
    update('taskStatuses', [...config.taskStatuses, trimmed]);
    setNewStatus('');
  };

  const handleRemoveStatus = (status: string) => {
    if (config.taskStatuses.length <= 2) return;
    const filtered = config.taskStatuses.filter((s) => s !== status);
    const nextCompleted =
      config.completedStatus === status ? filtered[filtered.length - 1] : config.completedStatus;
    onChange({
      ...config,
      taskStatuses: filtered,
      completedStatus: nextCompleted,
    });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
      {/* Main Configuration Form */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Extension Configuration
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Customize module metadata, entity identifiers, and task workflow statuses before packaging.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_EXTENSION_CONFIG)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>

        {/* Package Manifest */}
        <section className="p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">01. Package Manifest</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Extension Name
              </label>
              <input
                type="text"
                value={config.extensionName}
                onChange={(e) => update('extensionName', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Module Namespace (PSR-4)
              </label>
              <input
                type="text"
                value={config.moduleName}
                onChange={(e) =>
                  update('moduleName', e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                Espo\Modules\{config.moduleName || 'ProjectManagement'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Version
              </label>
              <input
                type="text"
                value={config.version}
                onChange={(e) => update('version', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Minimum EspoCRM Version
              </label>
              <select
                value={config.minEspoVersion}
                onChange={(e) => update('minEspoVersion', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md bg-white"
              >
                <option value=">=10.0.0">&gt;=10.0.0 (EspoCRM 10.x / 10.1.2)</option>
                <option value=">=10.1.0">&gt;=10.1.0 (EspoCRM 10.1.2+)</option>
                <option value=">=9.0.0">&gt;=9.0.0 (EspoCRM 9.x &amp; 10.x)</option>
                <option value=">=8.0.0">&gt;=8.0.0 (EspoCRM 8.x+)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Author
              </label>
              <input
                type="text"
                value={config.author}
                onChange={(e) => update('author', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Package Description
              </label>
              <input
                type="text"
                value={config.description}
                onChange={(e) => update('description', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>
        </section>

        {/* Entity Names & Labels */}
        <section className="p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            02. Entities &amp; Relationship Schema
          </h2>
          <p className="text-xs text-slate-500">
            If your EspoCRM instance already has an entity named Project, rename the entity key to{' '}
            <span className="font-mono text-slate-700">CProject</span> or{' '}
            <span className="font-mono text-slate-700">DeliveryProject</span> to prevent collisions.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Project Entity Key
              </label>
              <input
                type="text"
                value={config.projectEntityName}
                onChange={(e) =>
                  update('projectEntityName', e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Singular Label
              </label>
              <input
                type="text"
                value={config.projectLabelSingular}
                onChange={(e) => update('projectLabelSingular', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plural Label
              </label>
              <input
                type="text"
                value={config.projectLabelPlural}
                onChange={(e) => update('projectLabelPlural', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Task Entity Key
              </label>
              <input
                type="text"
                value={config.taskEntityName}
                onChange={(e) =>
                  update('taskEntityName', e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
              {config.taskEntityName === 'Task' && (
                <p className="mt-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                  <strong>Task</strong> is a built-in EspoCRM entity. Export automatically uses <strong>ProjectTask</strong> so your native Tasks tab stays separate.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Singular Label
              </label>
              <input
                type="text"
                value={config.taskLabelSingular}
                onChange={(e) => update('taskLabelSingular', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plural Label
              </label>
              <input
                type="text"
                value={config.taskLabelPlural}
                onChange={(e) => update('taskLabelPlural', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>
        </section>

        {/* Task Workflow Statuses */}
        <section className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                03. Task Status Pipeline
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Controls the status dropdown options, Kanban columns, and progress completion trigger.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-600">Completed status:</label>
              <select
                value={config.completedStatus}
                onChange={(e) => update('completedStatus', e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-medium"
              >
                {config.taskStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {config.taskStatuses.map((status, idx) => (
              <div
                key={status}
                className="px-3.5 py-2.5 flex items-center justify-between text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400 font-mono tabular-nums w-5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="font-medium text-slate-800">{status}</span>
                  {status === config.completedStatus && (
                    <span className="text-xs text-emerald-700 font-medium">
                      Counts toward completion
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveStatus(status)}
                  disabled={config.taskStatuses.length <= 2}
                  aria-label={`Remove status ${status}`}
                  className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddStatus} className="flex items-center gap-2">
            <input
              type="text"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              placeholder="Add custom status (e.g., Blocked or QA Testing)"
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Status
            </button>
          </form>
        </section>

        {/* Automation & UI Toggles */}
        <section className="p-6 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 mb-2">
            04. Extension Capabilities
          </h2>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableProgressHook}
              onChange={(e) => update('enableProgressHook', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Track all task rollups on {config.projectLabelSingular} via PHP Hook
              </span>
              <span className="block text-xs text-slate-500">
                Updates <span className="font-mono">totalTasks</span>,{' '}
                <span className="font-mono">openTasks</span>,{' '}
                <span className="font-mono">completedTasks</span>,{' '}
                <span className="font-mono">overdueTasks</span>,{' '}
                <span className="font-mono">totalEstimatedHours</span>, and{' '}
                <span className="font-mono">progress</span> automatically.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableCollaboratorSync ?? true}
              onChange={(e) => update('enableCollaboratorSync', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Auto-add task assignees as {config.projectLabelSingular} Collaborators
              </span>
              <span className="block text-xs text-slate-500">
                Enables EspoCRM&apos;s native <span className="font-mono">collaborators</span> link and automatically relates anyone assigned a task to the parent {config.projectLabelSingular} for Read &amp; Stream access.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableTaskStreamPanels ?? true}
              onChange={(e) => update('enableTaskStreamPanels', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Show {config.projectLabelSingular} Stream &amp; Documents inside {config.taskLabelPlural}
              </span>
              <span className="block text-xs text-slate-500">
                Embeds live <span className="font-mono">Project Stream</span> and{' '}
                <span className="font-mono">Project Documents</span> panels directly on every{' '}
                {config.taskLabelSingular} detail page.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableActivityPosts ?? true}
              onChange={(e) => update('enableActivityPosts', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Auto-log task assignments &amp; completions to {config.projectLabelSingular} Stream
              </span>
              <span className="block text-xs text-slate-500">
                Posts concise update notes to the parent {config.projectLabelSingular} Stream whenever a task is created, reassigned, or completed.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableKanban}
              onChange={(e) => update('enableKanban', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Enable Kanban board for {config.taskLabelPlural}
              </span>
              <span className="block text-xs text-slate-500">
                Adds <span className="font-mono">kanbanViewMode: true</span> and a Kanban card layout grouped by status.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.addToNavigationTabs}
              onChange={(e) => update('addToNavigationTabs', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Register top navigation tabs on install
              </span>
              <span className="block text-xs text-slate-500">
                Adds {config.projectLabelPlural} and {config.taskLabelPlural} to{' '}
                <span className="font-mono">tabList</span> and{' '}
                <span className="font-mono">quickCreateList</span> in{' '}
                <span className="font-mono">AfterInstall.php</span>.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableStream}
              onChange={(e) => update('enableStream', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Enable Activity Stream &amp; @mentions
              </span>
              <span className="block text-xs text-slate-500">
                Lets team members comment on Projects and Tasks and receive notifications when assigned.
              </span>
            </span>
          </label>

          <div className="py-2 space-y-2.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enableParentLink ?? true}
                onChange={(e) => update('enableParentLink', e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">
                  Link {config.projectLabelPlural} to CRM Entities (<span className="font-mono">Related To</span>)
                </span>
                <span className="block text-xs text-slate-500">
                  Adds a polymorphic <span className="font-mono">linkParent</span> field on {config.projectLabelSingular} and adds a {config.projectLabelPlural} sub-panel onto selected CRM entities.
                </span>
              </span>
            </label>

            {(config.enableParentLink ?? true) && (
              <div className="pl-7 flex flex-wrap gap-3">
                {PARENT_ENTITY_OPTIONS.map((entity) => {
                  const selected = (config.parentEntityTypes ?? PARENT_ENTITY_OPTIONS).includes(entity);
                  return (
                    <label
                      key={entity}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(e) => {
                          const current = config.parentEntityTypes ?? PARENT_ENTITY_OPTIONS;
                          const next = e.target.checked
                            ? Array.from(new Set([...current, entity]))
                            : current.filter((item) => item !== entity);
                          if (next.length > 0) {
                            update('parentEntityTypes', next);
                          }
                        }}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-mono">{entity}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="py-2 space-y-2.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enableCrmAssistant ?? true}
                onChange={(e) => update('enableCrmAssistant', e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">
                  Include Chat &amp; Voice Assistant inside EspoCRM Navbar
                </span>
                <span className="block text-xs text-slate-500">
                  Registers a <span className="font-mono">clientNavbar.json</span> button and floating widget in EspoCRM so users can run CRM commands, log emails/meetings/notes, undo actions, and use voice dictation across mobile &amp; desktop.
                </span>
              </span>
            </label>

            {(config.enableCrmAssistant ?? true) && (
              <div className="pl-7 space-y-3">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Global Admin AI Proxy URL (applies to all EspoCRM users by default)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      value={config.assistantAiProxyUrl ?? ''}
                      onChange={(e) => update('assistantAiProxyUrl', e.target.value)}
                      placeholder="https://your-studio-app.example (leave blank for built-in local NLU)"
                      className="flex-1 min-w-[240px] px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                    />
                    {typeof window !== 'undefined' && (
                      <button
                        type="button"
                        onClick={() => update('assistantAiProxyUrl', window.location.origin)}
                        className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                      >
                        Use This Studio URL
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Seeds EspoCRM&apos;s global setting on install so users do not configure it individually. Admins can update it anytime in <span className="font-mono">Administration → CRM Assistant</span>.
                  </p>
                  {/^https?:\/\/ais-(dev|pre)-/i.test((config.assistantAiProxyUrl ?? '').trim()) && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                      This is a private AI Studio preview URL (<span className="font-mono">ais-dev</span> / <span className="font-mono">ais-pre</span>). External EspoCRM browsers will get <strong>Failed to fetch</strong> because it blocks unauthenticated cross-origin calls. Publish the app or deploy <span className="font-mono">server.ts</span> publicly and use that URL instead.
                    </p>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(config.assistantAllowUserOverride)}
                      onChange={(e) => update('assistantAllowUserOverride', e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Allow individual EspoCRM users to override the global AI Proxy URL</span>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Optional WhatsApp Assistant Number (adds quick WhatsApp chat button inside EspoCRM)
                  </label>
                  <input
                    type="text"
                    value={config.whatsappBotNumber ?? ''}
                    onChange={(e) => update('whatsappBotNumber', e.target.value)}
                    placeholder="+15551234567 (Meta Business or Twilio Sandbox number)"
                    className="w-full max-w-md px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}
          </div>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enablePersonalApiKeys ?? true}
              onChange={(e) => update('enablePersonalApiKeys', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Enable Personal API Keys for Individual Users (<span className="font-mono">My API Keys</span>)
              </span>
              <span className="block text-xs text-slate-500">
                Adds a navbar key button so each user can generate and revoke their own <span className="font-mono">epk_...</span> API keys (hashed with SHA-256) and call <span className="font-mono">/api/v1/MyApi/&lt;Entity&gt;</span> as themselves — keeping their exact Roles, Teams, and <span className="font-mono">createdBy</span>/<span className="font-mono">modifiedBy</span> attribution. Includes an Admin kill-switch and key list under <span className="font-mono">Administration → Personal API Keys</span>.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableTeamChat ?? true}
              onChange={(e) => update('enableTeamChat', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Enable Team Chat &amp; Chat Groups inside EspoCRM Navbar
              </span>
              <span className="block text-xs text-slate-500">
                Adds a live chat button with unread badge in the EspoCRM navbar so users can send 1:1 direct messages, create named chat groups linked to {config.projectLabelPlural}, share clickable CRM record links, and reply/edit/delete messages — with zero external chat tools or WebSocket servers required.
              </span>
            </span>
          </label>

          <div className="py-2 space-y-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enablePwaInstall ?? true}
                onChange={(e) => update('enablePwaInstall', e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">
                  Enable Installable App Prompt (PWA) for Web &amp; Mobile Users
                </span>
                <span className="block text-xs text-slate-500">
                  Adds a Web App Manifest, app icons, a service worker in <span className="font-mono">client/custom/pwa/</span> (never caches <span className="font-mono">/api/</span> calls), an in-CRM <strong>Install App</strong> banner, and iPhone/iPad Safari Add to Home Screen instructions.
                </span>
              </span>
            </label>
            {(config.enablePwaInstall ?? true) && (
              <div className="pl-7 space-y-3">
                <div className="max-w-sm">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    App Name (Launcher &amp; Install Prompt)
                  </label>
                  <input
                    type="text"
                    value={config.pwaAppName ?? 'Parkers CRM'}
                    onChange={(e) => update('pwaAppName', e.target.value)}
                    placeholder="Parkers CRM"
                    maxLength={32}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-md"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    First 12 characters appear under the home-screen icon.
                  </p>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.enableWebPush ?? true}
                    onChange={(e) => update('enableWebPush', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    <span className="block text-xs font-semibold text-slate-800">
                      Enable Background Push Alerts (rings even when PWA is closed)
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Sends real encrypted Web Push alerts directly from PHP for new Team Chat messages and EspoCRM notifications (task assignments, mentions, updates) with zero external push service required.
                    </span>
                  </span>
                </label>
              </div>
            )}
          </div>

          <label className="flex items-start gap-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enableMilestones ?? true}
              onChange={(e) => update('enableMilestones', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">
                Enable Milestone Tracking &amp; Task Start Dates
              </span>
              <span className="block text-xs text-slate-500">
                Adds <span className="font-mono">isMilestone</span> and <span className="font-mono">startDate</span> fields on {config.taskLabelPlural} plus <span className="font-mono">milestoneCount</span> rollups on {config.projectLabelPlural}.
              </span>
            </span>
          </label>

          <div className="py-2 space-y-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enableTimeTracking ?? true}
                onChange={(e) => update('enableTimeTracking', e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-medium text-slate-800">
                  Enable Time Tracking &amp; Billable Hours on {config.taskLabelPlural}
                </span>
                <span className="block text-xs text-slate-500">
                  Adds <span className="font-mono">loggedHours</span>, <span className="font-mono">isBillable</span>, and <span className="font-mono">hourlyRate</span> fields plus automatic <span className="font-mono">totalLoggedHours</span> and <span className="font-mono">totalBillableAmount</span> rollups on {config.projectLabelSingular}.
                </span>
              </span>
            </label>

            {(config.enableTimeTracking ?? true) && (
              <div className="pl-7 flex items-center gap-2">
                <label className="text-xs text-slate-600">Default Hourly Rate ($):</label>
                <input
                  type="number"
                  min={0}
                  step={5}
                  value={config.defaultHourlyRate ?? 150}
                  onChange={(e) =>
                    update('defaultHourlyRate', Math.max(0, Number.parseFloat(e.target.value) || 0))
                  }
                  className="w-24 px-2.5 py-1 text-xs border border-slate-200 rounded-md tabular-nums"
                />
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Right Column: Package Summary & Architecture Map */}
      <aside className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Entity Relationship Model</h2>
          <p className="text-xs text-slate-500 mt-1">
            Generated metadata links Projects, Tasks, Documents, and Collaborators natively.
          </p>
        </div>

        <div className="space-y-3 text-xs border-y border-slate-200 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-slate-900">
              {config.projectEntityName || 'Project'}
            </span>
            <span className="text-slate-500 text-right">hasMany → projectTasks</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-slate-900">
              {config.projectEntityName || 'Project'}
            </span>
            <span className="text-slate-500 text-right">hasMany → collaborators (User)</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-slate-900">
              {config.projectEntityName || 'Project'}
            </span>
            <span className="text-slate-500 text-right">hasMany → documents (Document)</span>
          </div>
          {(config.enableParentLink ?? true) && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900">
                {config.projectEntityName || 'Project'}
              </span>
              <span className="text-slate-500 text-right">
                belongsToParent → {(config.parentEntityTypes ?? PARENT_ENTITY_OPTIONS).join(', ')}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-slate-900">
              {config.taskEntityName || 'ProjectTask'}
            </span>
            <span className="text-slate-500 text-right">belongsTo → project / assignedUser</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-slate-900">
              {config.taskEntityName || 'ProjectTask'}
            </span>
            <span className="text-slate-500 text-right">panels → Project Stream &amp; Docs</span>
          </div>
        </div>

        <div className="space-y-2 text-xs text-slate-600">
          <div className="flex items-center justify-between">
            <span>Generated package files</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {fileCount} files
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Target EspoCRM</span>
            <span className="font-mono text-slate-900">{config.minEspoVersion}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>PHP compatibility</span>
            <span className="font-mono text-slate-900">
              {config.minEspoVersion.includes('10.') ? '>=8.3' : '>=8.1'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Download Extension .zip
        </button>
      </aside>
    </div>
  );
};
