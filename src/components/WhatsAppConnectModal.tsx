import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Unplug,
  X,
} from 'lucide-react';
import {
  EspoConnectionConfig,
  ExtensionConfig,
  WhatsAppBridgeStatus,
  WhatsAppProvider,
} from '../types/espo';

interface WhatsAppConnectModalProps {
  open: boolean;
  onClose: () => void;
  assistantName: string;
  config: ExtensionConfig;
  onUpdateConfig: (next: ExtensionConfig) => void;
  connection: EspoConnectionConfig;
  workspaceSnapshot: Record<string, unknown>;
}

export const WhatsAppConnectModal: React.FC<WhatsAppConnectModalProps> = ({
  open,
  onClose,
  assistantName,
  config,
  onUpdateConfig,
  connection,
  workspaceSnapshot,
}) => {
  const [status, setStatus] = useState<WhatsAppBridgeStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingMsg, setTestingMsg] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const [provider, setProvider] = useState<WhatsAppProvider>('meta');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [displayNumber, setDisplayNumber] = useState(config.whatsappBotNumber || '');
  const [twilioAccountSid, setTwilioAccountSid] = useState('');
  const [twilioAuthToken, setTwilioAuthToken] = useState('');
  const [twilioFromNumber, setTwilioFromNumber] = useState('');
  const [allowedNumbers, setAllowedNumbers] = useState('');
  const [roleType, setRoleType] = useState<'Admin' | 'ProjectLead' | 'Member' | 'Viewer'>('Admin');
  const [linkActiveCrm, setLinkActiveCrm] = useState(
    Boolean(connection.baseUrl && (connection.apiKey || (connection.username && connection.password)))
  );

  const [testRecipient, setTestRecipient] = useState('');
  const [simInput, setSimInput] = useState('');
  const [simDeliverLive, setSimDeliverLive] = useState(false);
  const [simReply, setSimReply] = useState<{ text: string; actions: string[] } | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const studioOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = `${studioOrigin}/api/whatsapp/webhook`;

  const applyStatusToForm = (data: WhatsAppBridgeStatus) => {
    setStatus(data);
    setProvider(data.provider);
    setPhoneNumberId(data.phoneNumberId || '');
    setVerifyToken(data.verifyToken || '');
    if (data.displayNumber) setDisplayNumber(data.displayNumber);
    if (data.twilioFromNumber) setTwilioFromNumber(data.twilioFromNumber);
    setAllowedNumbers(data.allowedNumbers.join(', '));
    setRoleType(data.roleType);
    if (!testRecipient && data.allowedNumbers[0]) {
      setTestRecipient(data.allowedNumbers[0]);
    }
  };

  const fetchStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      await fetch('/api/whatsapp/sync-workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceSnapshot, assistantName }),
      }).catch(() => {});

      const res = await fetch('/api/whatsapp/status');
      const data = (await res.json()) as WhatsAppBridgeStatus;
      if (res.ok) {
        applyStatusToForm(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load WhatsApp bridge status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void fetchStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const copyText = (key: string, value: string) => {
    if (!value) return;
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const hasStudioCrmCreds = Boolean(
    connection.baseUrl && (connection.apiKey || (connection.username && connection.password))
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const payload: Record<string, unknown> = {
        provider,
        phoneNumberId,
        verifyToken,
        displayNumber,
        twilioFromNumber,
        allowedNumbers,
        roleType,
        assistantName,
      };
      if (accessToken.trim()) payload.accessToken = accessToken.trim();
      if (appSecret.trim()) payload.appSecret = appSecret.trim();
      if (twilioAccountSid.trim()) payload.twilioAccountSid = twilioAccountSid.trim();
      if (twilioAuthToken.trim()) payload.twilioAuthToken = twilioAuthToken.trim();

      if (linkActiveCrm && hasStudioCrmCreds) {
        payload.crmConnection = {
          baseUrl: connection.baseUrl,
          authMode: connection.authMode,
          apiKey: connection.apiKey,
          username: connection.username,
          password: connection.password,
          projectEntity: config.projectEntityName,
          taskEntity: config.taskEntityName,
          completedStatus: config.completedStatus,
        };
      } else if (!linkActiveCrm) {
        payload.crmConnection = { baseUrl: '' };
      }

      const res = await fetch('/api/whatsapp/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as WhatsAppBridgeStatus & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save WhatsApp configuration.');
      }

      applyStatusToForm(data);
      setAccessToken('');
      setAppSecret('');
      setTwilioAccountSid('');
      setTwilioAuthToken('');

      const botNumber = (
        displayNumber ||
        (provider === 'twilio' ? twilioFromNumber : '')
      )
        .replace(/^whatsapp:/i, '')
        .trim();
      if (botNumber && botNumber !== config.whatsappBotNumber) {
        onUpdateConfig({ ...config, whatsappBotNumber: botNumber });
      }

      setNotice(
        data.configured
          ? 'WhatsApp bridge saved and ready for inbound/outbound messages.'
          : 'Webhook & role settings saved. Add provider token credentials to enable live WhatsApp delivery.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save WhatsApp settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/whatsapp/disconnect', { method: 'POST' });
      const data = (await res.json()) as WhatsAppBridgeStatus;
      applyStatusToForm(data);
      setNotice('Disconnected runtime WhatsApp credentials.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    const target = testRecipient.trim() || allowedNumbers.split(',')[0]?.trim() || '';
    if (!target) {
      setError('Enter your WhatsApp phone number (e.g. +15551234567) to send a test message.');
      return;
    }
    setTestingMsg(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/whatsapp/send-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: target }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: WhatsAppBridgeStatus;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send test message.');
      }
      if (data.status) setStatus(data.status);
      setNotice(`Sent a live WhatsApp greeting to ${target}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test message.');
    } finally {
      setTestingMsg(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = simInput.trim();
    if (!msg) return;
    setSimulating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/whatsapp/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: testRecipient.trim() || allowedNumbers.split(',')[0]?.trim() || '+15550001234',
          message: msg,
          sendLive: simDeliverLive,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        actions?: string[];
        deliveryError?: string;
        status?: WhatsAppBridgeStatus;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Simulation failed.');
      }
      setSimReply({ text: data.reply || '', actions: data.actions || [] });
      setSimInput('');
      if (data.status) setStatus(data.status);
      if (data.deliveryError) {
        setError(`Reply generated, but live WhatsApp send failed: ${data.deliveryError}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to test WhatsApp assistant.');
    } finally {
      setSimulating(false);
    }
  };

  const activeBotDigits = (
    displayNumber ||
    status?.displayNumber ||
    (provider === 'twilio' ? twilioFromNumber || status?.twilioFromNumber : '') ||
    config.whatsappBotNumber ||
    ''
  ).replace(/[^\d]/g, '');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="whatsapp-connect-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/90">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="whatsapp-connect-title" className="text-base font-semibold text-slate-900">
                Connect My WhatsApp · Chat with {assistantName}
              </h2>
              <p className="text-xs text-slate-500">
                Bridge Meta WhatsApp Cloud API or Twilio WhatsApp Sandbox directly to your CRM assistant.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchStatus()}
              disabled={loading}
              title="Refresh WhatsApp status"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200/60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close WhatsApp setup"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Status Summary Strip */}
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  status?.configured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    status?.configured ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                />
                {status?.configured
                  ? `Connected (${status.provider === 'twilio' ? 'Twilio Sandbox' : 'Meta Cloud API'})`
                  : 'Webhook ready · add provider token for live messages'}
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-600">
                CRM Target:{' '}
                <strong className="text-slate-900">
                  {status?.crmLinked ? status.crmBaseUrl : 'Studio Preview Workspace'}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {activeBotDigits && (
                <a
                  href={`https://wa.me/${activeBotDigits}?text=${encodeURIComponent(
                    `Hi ${assistantName}, show my pending tasks`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700"
                >
                  <ExternalLink className="w-3 h-3" />
                  Open in WhatsApp
                </a>
              )}
              {status?.configured && (
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Unplug className="w-3 h-3" />
                  Disconnect
                </button>
              )}
            </div>
          </div>

          {/* Webhook Callback Box */}
          <div className="p-4 rounded-lg border border-blue-200 bg-blue-50/40 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Step 1 · Webhook Endpoint (paste into Meta Developer Portal or Twilio Sandbox)
              </span>
              <span className="text-[11px] text-slate-500">GET &amp; POST</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Callback URL
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={webhookUrl}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('url', webhookUrl)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                  >
                    {copiedKey === 'url' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    Copy
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Verify Token (for Meta Webhook verification)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={verifyToken}
                    onChange={(e) => setVerifyToken(e.target.value)}
                    placeholder="espo-wa-verify-token"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('token', verifyToken)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                  >
                    {copiedKey === 'token' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    Copy
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Credentials & Role Configuration Form */}
          <form onSubmit={handleSave} className="space-y-4 border border-slate-200 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Step 2 · WhatsApp Provider &amp; CRM Permissions
              </span>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setProvider('meta')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer transition-colors ${
                    provider === 'meta'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Meta Cloud API
                </button>
                <button
                  type="button"
                  onClick={() => setProvider('twilio')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer transition-colors ${
                    provider === 'twilio'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Twilio Sandbox
                </button>
              </div>
            </div>

            {provider === 'meta' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Meta Phone Number ID
                  </label>
                  <input
                    type="text"
                    value={phoneNumberId}
                    onChange={(e) => setPhoneNumberId(e.target.value)}
                    placeholder="e.g. 123456789012345"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    WhatsApp Access Token{' '}
                    {status?.hasAccessToken && (
                      <span className="text-emerald-700 font-semibold">(Saved on server)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    placeholder={status?.hasAccessToken ? '•••••••• (leave blank to keep)' : 'EAAG...'}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    WhatsApp Business Number (for wa.me launch link)
                  </label>
                  <input
                    type="text"
                    value={displayNumber}
                    onChange={(e) => setDisplayNumber(e.target.value)}
                    placeholder="+15551234567"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Optional Meta App Secret (verifies X-Hub-Signature-256){' '}
                    {status?.hasAppSecret && (
                      <span className="text-emerald-700 font-semibold">(Saved)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={appSecret}
                    onChange={(e) => setAppSecret(e.target.value)}
                    placeholder={status?.hasAppSecret ? '•••••••• (leave blank to keep)' : 'Optional App Secret'}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Twilio Account SID{' '}
                    {status?.twilioAccountSidPreview && (
                      <span className="text-emerald-700 font-mono">
                        ({status.twilioAccountSidPreview})
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={twilioAccountSid}
                    onChange={(e) => setTwilioAccountSid(e.target.value)}
                    placeholder="ACxxxxxxxxxxxxxxxx"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Twilio Auth Token{' '}
                    {status?.hasTwilioAuthToken && (
                      <span className="text-emerald-700 font-semibold">(Saved)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={twilioAuthToken}
                    onChange={(e) => setTwilioAuthToken(e.target.value)}
                    placeholder={status?.hasTwilioAuthToken ? '••••••••' : 'Auth Token'}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Sandbox / From Number
                  </label>
                  <input
                    type="text"
                    value={twilioFromNumber}
                    onChange={(e) => setTwilioFromNumber(e.target.value)}
                    placeholder="+14155238886"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Allowed WhatsApp Sender Numbers (E.164, comma-separated)
                </label>
                <input
                  type="text"
                  value={allowedNumbers}
                  onChange={(e) => {
                    setAllowedNumbers(e.target.value);
                    if (!testRecipient) setTestRecipient(e.target.value.split(',')[0]?.trim() || '');
                  }}
                  placeholder="+15559876543, +447700900123"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  EspoCRM Role for WhatsApp Users
                </label>
                <select
                  value={roleType}
                  onChange={(e) =>
                    setRoleType(
                      e.target.value as 'Admin' | 'ProjectLead' | 'Member' | 'Viewer'
                    )
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                >
                  <option value="Admin">Administrator (Full Access)</option>
                  <option value="ProjectLead">Project Lead (Create/Edit, No Delete Projects)</option>
                  <option value="Member">Team Member (Tasks &amp; Notes)</option>
                  <option value="Viewer">Guest Viewer (Read-Only)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={linkActiveCrm}
                onChange={(e) => setLinkActiveCrm(e.target.checked)}
                disabled={!hasStudioCrmCreds}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span className="text-slate-700">
                {hasStudioCrmCreds ? (
                  <>
                    Execute WhatsApp commands live against{' '}
                    <strong className="text-slate-900">{connection.baseUrl}</strong>
                  </>
                ) : (
                  <>
                    No live EspoCRM connected in Setup Wizard yet — WhatsApp will answer from your Studio workspace preview
                  </>
                )}
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Tokens stay in server memory only &amp; are never stored in browser storage.
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save WhatsApp Settings
              </button>
            </div>
          </form>

          {error && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {/* Step 3: Send Test & Try WhatsApp Conversation */}
          <div className="border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900">
              Step 3 · Test WhatsApp Delivery &amp; Assistant Replies
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="Your WhatsApp number (e.g. +15559876543)"
                className="flex-1 min-w-[210px] px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
              />
              <button
                type="button"
                onClick={() => void handleSendTest()}
                disabled={testingMsg || !status?.configured}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {testingMsg ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Send Real WhatsApp Greeting
              </button>
            </div>

            <form onSubmit={handleSimulate} className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                  placeholder='Test a WhatsApp message (e.g. "Show overdue tasks" or "Create task Audit on Livvent")'
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-slate-200 rounded-md"
                />
                <button
                  type="submit"
                  disabled={simulating || !simInput.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                >
                  {simulating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Run Bot Turn
                </button>
              </div>
              {status?.configured && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simDeliverLive}
                    onChange={(e) => setSimDeliverLive(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  Also deliver the reply to my WhatsApp phone
                </label>
              )}
            </form>

            {simReply && (
              <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-slate-800 space-y-1.5">
                <div className="font-semibold text-emerald-900">{assistantName} on WhatsApp:</div>
                <div className="whitespace-pre-wrap">{simReply.text}</div>
                {simReply.actions.length > 0 && (
                  <div className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/70">
                    Executed: {simReply.actions.join(' · ')}
                  </div>
                )}
              </div>
            )}

            {status && status.recentMessages.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Recent WhatsApp Bridge Activity
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {status.recentMessages.slice(0, 8).map((item) => (
                    <div
                      key={item.id}
                      className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 text-[11px] flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-slate-500">
                        <span className="font-mono font-medium text-slate-700">
                          {item.direction === 'inbound' ? `From ${item.from}` : `To ${item.from}`} ·{' '}
                          {item.provider}
                        </span>
                        <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <div className="text-slate-800 font-medium">{item.text}</div>
                      {item.reply && <div className="text-slate-600">↳ {item.reply}</div>}
                      {item.error && <div className="text-rose-600">Error: {item.error}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
