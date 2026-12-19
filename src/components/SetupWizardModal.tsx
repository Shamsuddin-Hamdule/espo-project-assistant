import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  FolderPlus,
  Loader2,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Unplug,
  Wand2,
  X,
} from 'lucide-react';
import {
  EspoConnectionConfig,
  ExtensionConfig,
  ProjectTemplate,
} from '../types/espo';
import { PROJECT_TEMPLATES } from '../data/initialWorkspace';

interface SetupWizardModalProps {
  open: boolean;
  onClose: () => void;
  config: ExtensionConfig;
  onUpdateConfig: (next: ExtensionConfig) => void;
  connection: EspoConnectionConfig;
  onUpdateConnection: (next: EspoConnectionConfig) => void;
  onTestConnection: (conn: EspoConnectionConfig) => Promise<{
    ok: boolean;
    userName?: string;
    detectedProjectEntity?: string;
    detectedTaskEntity?: string;
    entityCount?: number;
  }>;
  onPullFromEspo: (conn: EspoConnectionConfig, overrideConfig?: ExtensionConfig) => Promise<{
    projects: number;
    tasks: number;
    teamMembers: number;
    crmRecords: number;
    warnings?: string[];
  }>;
  onDisconnect: () => void;
  onApplyTemplate: (template: ProjectTemplate) => void;
  onDownloadZip: () => Promise<void> | void;
  onOpenWhatsApp?: () => void;
}

type WizardStep = 1 | 2 | 3;

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  open,
  onClose,
  config,
  onUpdateConfig,
  connection,
  onUpdateConnection,
  onTestConnection,
  onPullFromEspo,
  onDisconnect,
  onApplyTemplate,
  onDownloadZip,
  onOpenWhatsApp,
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [draft, setDraft] = useState<EspoConnectionConfig>(connection);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  if (!open) return null;

  const studioOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleTest = async () => {
    setTesting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setWarnings([]);
    try {
      const res = await onTestConnection(draft);
      const updatedConn: EspoConnectionConfig = {
        ...draft,
        connectedUser: res.userName,
      };
      setDraft(updatedConn);
      onUpdateConnection(updatedConn);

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
      let nextConfig = config;
      if (
        res.detectedProjectEntity &&
        !reservedBuiltIns.has(res.detectedProjectEntity) &&
        res.detectedProjectEntity !== config.projectEntityName
      ) {
        nextConfig = {
          ...nextConfig,
          projectEntityName: res.detectedProjectEntity,
        };
      }
      if (
        res.detectedTaskEntity &&
        !reservedBuiltIns.has(res.detectedTaskEntity) &&
        res.detectedTaskEntity !== config.taskEntityName
      ) {
        nextConfig = {
          ...nextConfig,
          taskEntityName: res.detectedTaskEntity,
        };
      }
      if (nextConfig !== config) {
        onUpdateConfig(nextConfig);
      }

      setStatusMessage(
        `Connected as ${res.userName || 'API User'} (${
          res.entityCount || 'CRM'
        } entities detected). Ready to sync.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to connect to EspoCRM.'
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSyncPull = async () => {
    setSyncing(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setWarnings([]);
    try {
      const res = await onPullFromEspo(draft);
      const nextConn: EspoConnectionConfig = {
        ...draft,
        lastSyncedAt: new Date().toISOString(),
      };
      setDraft(nextConn);
      onUpdateConnection(nextConn);
      setWarnings(res.warnings || []);
      setStatusMessage(
        `Synced ${res.projects} projects, ${res.tasks} tasks, ${res.teamMembers} users, and ${res.crmRecords} CRM records from live EspoCRM.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Live pull sync failed.'
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Wand2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="setup-wizard-title"
                className="text-base font-semibold text-slate-900"
              >
                EspoProject Setup &amp; Live CRM Sync Wizard
              </h2>
              <p className="text-xs text-slate-500">
                Connect live EspoCRM, enable AI/billing features, or launch a template in seconds.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup wizard"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-6 py-3 border-b border-slate-200 bg-white grid grid-cols-3 gap-2">
          {(
            [
              { id: 1, title: '1. Live EspoCRM API' },
              { id: 2, title: '2. Features & AI Mode' },
              { id: 3, title: '3. Template & Export' },
            ] as { id: WizardStep; title: string }[]
          ).map((item) => {
            const active = step === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`px-3 py-2 rounded-md text-xs font-semibold text-left transition-colors cursor-pointer border ${
                  active
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {item.title}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Connect Directly to Your EspoCRM Instance
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pull real Projects, Tasks, Users, Accounts, Leads, and Opportunities into Studio and sync updates back live.
                  </p>
                </div>
                {connection.connectedUser && (
                  <button
                    type="button"
                    onClick={() => {
                      onDisconnect();
                      setDraft({
                        baseUrl: '',
                        apiKey: '',
                        authMode: 'apiKey',
                        autoSyncEdits: false,
                      });
                      setStatusMessage('Disconnected from EspoCRM.');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  EspoCRM Base URL
                </label>
                <input
                  type="url"
                  value={draft.baseUrl}
                  onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                  placeholder="https://crm.yourcompany.com"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Authentication Method
                  </label>
                  <select
                    value={draft.authMode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        authMode: e.target.value as 'apiKey' | 'basic',
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="apiKey">API Key (Recommended)</option>
                    <option value="basic">Username &amp; Password</option>
                  </select>
                </div>

                {draft.authMode === 'apiKey' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      EspoCRM API Key
                    </label>
                    <input
                      type="password"
                      value={draft.apiKey}
                      onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                      placeholder="Paste X-Api-Key from Administration → API Users"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        value={draft.username || ''}
                        onChange={(e) =>
                          setDraft({ ...draft, username: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Password
                      </label>
                      <input
                        type="password"
                        value={draft.password || ''}
                        onChange={(e) =>
                          setDraft({ ...draft, password: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.autoSyncEdits}
                  onChange={(e) => {
                    const next = { ...draft, autoSyncEdits: e.target.checked };
                    setDraft(next);
                    onUpdateConnection(next);
                  }}
                  className="mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span className="text-xs">
                  <strong className="font-semibold text-slate-800 block">
                    Two-way auto-push edits back to EspoCRM
                  </strong>
                  <span className="text-slate-500">
                    Creating or editing Projects and Tasks in the workspace will immediately sync to your live EspoCRM instance.
                  </span>
                </span>
              </label>

              {errorMessage && (
                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {statusMessage && (
                <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{statusMessage}</span>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
                  {warnings.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing || !draft.baseUrl.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  {testing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-blue-600" />
                  )}
                  Test Connection
                </button>
                <button
                  type="button"
                  onClick={handleSyncPull}
                  disabled={syncing || !draft.baseUrl.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {syncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Pull Live CRM Data Now
                </button>
                <span className="text-[11px] text-slate-400 ml-auto">
                  Credentials stay in your browser &amp; proxy only per request.
                </span>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Enable Project Capabilities &amp; Optional AI Assistant Mode
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  These settings customize both the live Studio workspace and the generated EspoCRM extension package.
                </p>
              </div>

              <div className="space-y-2.5">
                <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50/70">
                  <input
                    type="checkbox"
                    checked={config.enableMilestones ?? true}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, enableMilestones: e.target.checked })
                    }
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <span className="text-xs">
                    <strong className="font-semibold text-slate-900 block">
                      Milestone Tracking &amp; Timeline Schedule Dates
                    </strong>
                    <span className="text-slate-500">
                      Adds <span className="font-mono">isMilestone</span> and <span className="font-mono">startDate</span> fields plus milestone rollup counters on Projects.
                    </span>
                  </span>
                </label>

                <div className="p-3 rounded-lg border border-slate-200 space-y-2">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.enableTimeTracking ?? true}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          enableTimeTracking: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-xs">
                      <strong className="font-semibold text-slate-900 block">
                        Time Tracking &amp; Billable Hours
                      </strong>
                      <span className="text-slate-500">
                        Adds <span className="font-mono">loggedHours</span>, <span className="font-mono">isBillable</span>, and <span className="font-mono">hourlyRate</span> on tasks with automatic total billable amount rollups on Projects.
                      </span>
                    </span>
                  </label>

                  {(config.enableTimeTracking ?? true) && (
                    <div className="pl-6 flex items-center gap-2">
                      <label className="text-xs text-slate-600">
                        Default hourly rate ($):
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={5}
                        value={config.defaultHourlyRate ?? 150}
                        onChange={(e) =>
                          onUpdateConfig({
                            ...config,
                            defaultHourlyRate: Math.max(
                              0,
                              Number.parseFloat(e.target.value) || 0
                            ),
                          })
                        }
                        className="w-24 px-2 py-1 text-xs border border-slate-200 rounded-md tabular-nums"
                      />
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/40 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <strong className="font-semibold text-slate-900 block">
                        Global Admin AI Mode for the In-CRM Assistant
                      </strong>
                      <span className="text-slate-600">
                        Seeds the organization-wide Studio AI Proxy URL on install so every user gets Gemini intent parsing automatically (with local fallback). Admins can manage it anytime in <span className="font-mono">Administration → CRM Assistant</span>.
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      value={config.assistantAiProxyUrl || ''}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          assistantAiProxyUrl: e.target.value.trim(),
                        })
                      }
                      placeholder="https://your-studio-server.example (leave blank for 100% offline NLU)"
                      className="flex-1 min-w-[240px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md"
                    />
                    {studioOrigin && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            ...config,
                            assistantAiProxyUrl: studioOrigin,
                          })
                        }
                        className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                      >
                        Use Studio URL
                      </button>
                    )}
                  </div>
                  {/^https?:\/\/ais-(dev|pre)-/i.test((config.assistantAiProxyUrl || '').trim()) && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                      This is a private AI Studio preview URL (<span className="font-mono">ais-dev</span> / <span className="font-mono">ais-pre</span>). External EspoCRM browsers will get <strong>Failed to fetch</strong> because it blocks unauthenticated cross-origin calls. Use your published/public server URL instead.
                    </p>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(config.assistantAllowUserOverride)}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          assistantAllowUserOverride: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Allow individual users to override this URL</span>
                  </label>
                </div>

                {onOpenWhatsApp && (
                  <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/40 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="text-xs">
                        <strong className="font-semibold text-slate-900 block">
                          Chat with Your Assistant on WhatsApp
                        </strong>
                        <span className="text-slate-600">
                          Connect Meta WhatsApp Cloud API or Twilio Sandbox so users can run CRM commands directly from WhatsApp.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenWhatsApp();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Connect WhatsApp
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Start from a Reusable Project Template &amp; Package Extension
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Instantiate a pre-structured project with milestones and billing defaults, or download your installable EspoCRM extension .zip.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {PROJECT_TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-3.5 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 hover:border-blue-300 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {tpl.name}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          · {tpl.category} · {tpl.tasks.length} tasks (
                          {tpl.tasks.filter((t) => t.isMilestone).length} milestones)
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">{tpl.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyTemplate(tpl);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      Launch Template
                    </button>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Ready to deploy to EspoCRM Administration → Extensions?
                </div>
                <button
                  type="button"
                  onClick={() => void onDownloadZip()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Extension .zip (v{config.version})
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setStep((prev) => (prev > 1 ? ((prev - 1) as WizardStep) : prev))
            }
            disabled={step === 1}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Back
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              Continue to Workspace
            </button>
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev + 1) as WizardStep)}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
              >
                Next Step
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Finish Setup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
