import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FolderOpen,
  Link2,
  Megaphone,
  MessageSquare,
  Paperclip,
  Reply,
  Search,
  Send,
  Settings2,
  Trash2,
  UserPlus,
  Users,
  X,
  Pencil,
} from 'lucide-react';
import { CrmRecord, ProjectRecord, ProjectTask, TeamMember } from '../types/espo';

interface ChatChannel {
  id: string;
  type: 'group' | 'direct' | 'broadcast';
  name: string;
  description?: string;
  projectId?: string;
  memberIds: string[];
  adminIds: string[];
  unreadCount: number;
  lastMessageAt: string;
}

interface ChatMessage {
  id: string;
  channelId: string;
  senderId: string;
  body: string;
  type: 'text' | 'system';
  replyToId?: string;
  linkedRecord?: { entityType: string; id: string; name: string };
  isEdited?: boolean;
  isDeleted?: boolean;
  createdAt: string;
}

interface TeamChatDrawerProps {
  open: boolean;
  onClose: () => void;
  teamMembers: TeamMember[];
  projects: ProjectRecord[];
  tasks: ProjectTask[];
  crmRecords: CrmRecord[];
  onUnreadChange: (count: number) => void;
  onJumpToProject: (projectId: string) => void;
}

const CHAT_STORAGE_KEY = 'espoproject_team_chat_preview_v1';

function seedChatState(teamMembers: TeamMember[], projects: ProjectRecord[]): {
  channels: ChatChannel[];
  messages: ChatMessage[];
} {
  const me = teamMembers[0]?.id || 'usr-sarah';
  const marcus = teamMembers[1]?.id || 'usr-marcus';
  const elena = teamMembers[2]?.id || 'usr-elena';
  const david = teamMembers[3]?.id || 'usr-david';
  const allIds = teamMembers.map((m) => m.id);
  const firstProj = projects[0];
  const now = Date.now();
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60000).toISOString();

  return {
    channels: [
      {
        id: 'grp-delivery',
        type: 'group',
        name: 'CRM Delivery Squad',
        description: 'Daily coordination for rollouts, migrations, and blockers.',
        projectId: firstProj?.id,
        memberIds: allIds,
        adminIds: [me],
        unreadCount: 2,
        lastMessageAt: iso(8),
      },
      {
        id: 'grp-sales',
        type: 'group',
        name: 'Deal Room',
        description: 'Quick handoffs between Sales and Implementation.',
        memberIds: [me, david, elena].filter(Boolean),
        adminIds: [me],
        unreadCount: 0,
        lastMessageAt: iso(95),
      },
      {
        id: 'dm-marcus',
        type: 'direct',
        name: teamMembers[1]?.name || 'Marcus Vance',
        memberIds: [me, marcus].filter(Boolean),
        adminIds: [],
        unreadCount: 0,
        lastMessageAt: iso(42),
      },
    ],
    messages: [
      {
        id: 'm-1',
        channelId: 'grp-delivery',
        senderId: david,
        body: 'Quick check: are the territory ACL roles ready for staging review today?',
        type: 'text',
        linkedRecord: firstProj
          ? { entityType: 'Project', id: firstProj.id, name: firstProj.name }
          : undefined,
        createdAt: iso(24),
      },
      {
        id: 'm-2',
        channelId: 'grp-delivery',
        senderId: elena,
        body: 'Yes! I just finished verifying all field mappings on the 12k import sheet.',
        type: 'text',
        replyToId: 'm-1',
        createdAt: iso(8),
      },
      {
        id: 'm-3',
        channelId: 'dm-marcus',
        senderId: marcus,
        body: 'Sent over the updated dashboard wireframe notes so we can discuss right in here.',
        type: 'text',
        createdAt: iso(42),
      },
      {
        id: 'm-4',
        channelId: 'grp-sales',
        senderId: me,
        body: 'Use this group for quick deal handoffs without jumping to Slack or WhatsApp.',
        type: 'text',
        createdAt: iso(95),
      },
    ],
  };
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const TeamChatDrawer: React.FC<TeamChatDrawerProps> = ({
  open,
  onClose,
  teamMembers,
  projects,
  tasks,
  crmRecords,
  onUnreadChange,
  onJumpToProject,
}) => {
  const currentUserId = teamMembers[0]?.id || 'usr-sarah';
  const [channels, setChannels] = useState<ChatChannel[]>(() => {
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.channels) && parsed.channels.length > 0) return parsed.channels;
      }
    } catch {
      // ignore storage errors
    }
    return seedChatState(teamMembers, projects).channels;
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.messages)) return parsed.messages;
      }
    } catch {
      // ignore storage errors
    }
    return seedChatState(teamMembers, projects).messages;
  });

  const [activeChannelId, setActiveChannelId] = useState<string>(channels[0]?.id || '');
  const [mode, setMode] = useState<'chat' | 'newGroup' | 'newDm' | 'newBroadcast' | 'groupInfo'>('chat');
  const [mobilePane, setMobilePane] = useState<'list' | 'main'>('list');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string>('');
  const [showAttach, setShowAttach] = useState(false);
  const [attached, setAttached] = useState<{ entityType: string; id: string; name: string } | null>(null);

  // New group form state
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupProjectId, setNewGroupProjectId] = useState('');
  const [newGroupMembers, setNewGroupMembers] = useState<string[]>([]);
  const [groupNameEdit, setGroupNameEdit] = useState('');

  // Broadcast form state
  const [bcTitle, setBcTitle] = useState('');
  const [bcBody, setBcBody] = useState('');
  const [bcAudience, setBcAudience] = useState<'all' | 'selected'>('all');
  const [bcRecipients, setBcRecipients] = useState<string[]>([]);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify({ channels, messages }));
    } catch {
      // ignore quota errors
    }
  }, [channels, messages]);

  useEffect(() => {
    const total = channels.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    onUnreadChange(total);
  }, [channels, onUnreadChange]);

  useEffect(() => {
    if (open && activeChannelId && mode === 'chat') {
      setChannels((prev) =>
        prev.map((c) => (c.id === activeChannelId && c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c))
      );
      setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    }
  }, [open, activeChannelId, mode, messages.length]);

  const userById = useMemo(
    () => new Map(teamMembers.map((m) => [m.id, m])),
    [teamMembers]
  );

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || null,
    [channels, activeChannelId]
  );

  const activeMessages = useMemo(
    () => messages.filter((m) => m.channelId === activeChannelId),
    [messages, activeChannelId]
  );

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...channels]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [channels, search]);

  const broadcasts = filteredChannels.filter((c) => c.type === 'broadcast');
  const groups = filteredChannels.filter((c) => c.type === 'group');
  const dms = filteredChannels.filter((c) => c.type === 'direct');

  const linkableRecords = useMemo(() => {
    const items: { entityType: string; id: string; name: string }[] = [];
    projects.slice(0, 6).forEach((p) => items.push({ entityType: 'Project', id: p.id, name: p.name }));
    tasks.slice(0, 6).forEach((t) => items.push({ entityType: 'ProjectTask', id: t.id, name: t.name }));
    crmRecords.slice(0, 6).forEach((r) => items.push({ entityType: r.entityType, id: r.id, name: r.name }));
    return items;
  }, [projects, tasks, crmRecords]);

  if (!open) return null;

  const getLastMessage = (channelId: string) => {
    const list = messages.filter((m) => m.channelId === channelId);
    return list[list.length - 1];
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text || !activeChannel) return;
    const nowIso = new Date().toISOString();

    if (editingMsgId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === editingMsgId ? { ...m, body: text, isEdited: true } : m))
      );
      setEditingMsgId('');
      setDraft('');
      return;
    }

    const nextMsg: ChatMessage = {
      id: `m-${Date.now().toString(36)}`,
      channelId: activeChannel.id,
      senderId: currentUserId,
      body: text,
      type: 'text',
      replyToId: replyTo?.id,
      linkedRecord: attached || undefined,
      createdAt: nowIso,
    };
    setMessages((prev) => [...prev, nextMsg]);
    setChannels((prev) =>
      prev.map((c) => (c.id === activeChannel.id ? { ...c, lastMessageAt: nowIso } : c))
    );
    setDraft('');
    setReplyTo(null);
    setAttached(null);
    setShowAttach(false);
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newGroupName.trim();
    if (!name) return;
    const id = `grp-${Date.now().toString(36)}`;
    const nowIso = new Date().toISOString();
    const memberIds = Array.from(new Set([currentUserId, ...newGroupMembers]));
    const channel: ChatChannel = {
      id,
      type: 'group',
      name,
      description: newGroupDesc.trim(),
      projectId: newGroupProjectId || undefined,
      memberIds,
      adminIds: [currentUserId],
      unreadCount: 0,
      lastMessageAt: nowIso,
    };
    const creatorName = userById.get(currentUserId)?.name || 'You';
    setChannels((prev) => [channel, ...prev]);
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now().toString(36)}-sys`,
        channelId: id,
        senderId: 'system',
        body: `${creatorName} created group "${name}".`,
        type: 'system',
        createdAt: nowIso,
      },
    ]);
    setActiveChannelId(id);
    setMode('chat');
    setMobilePane('main');
    setNewGroupName('');
    setNewGroupDesc('');
    setNewGroupProjectId('');
    setNewGroupMembers([]);
  };

  const handleSendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    const body = bcBody.trim();
    if (!body) return;
    const otherIds = teamMembers.filter((m) => m.id !== currentUserId).map((m) => m.id);
    const targetIds = bcAudience === 'all' ? otherIds : bcRecipients.filter((id) => id !== currentUserId);
    if (targetIds.length === 0) return;

    const nowIso = new Date().toISOString();
    const id = `bc-${Date.now().toString(36)}`;
    const senderName = userById.get(currentUserId)?.name || 'Admin';
    const title = bcTitle.trim() || 'Team Announcement';
    const channel: ChatChannel = {
      id,
      type: 'broadcast',
      name: title,
      description:
        bcAudience === 'all'
          ? `Broadcast to all users (${targetIds.length}) by ${senderName}`
          : `Broadcast to ${targetIds.length} selected user(s) by ${senderName}`,
      memberIds: Array.from(new Set([currentUserId, ...targetIds])),
      adminIds: [currentUserId],
      unreadCount: 0,
      lastMessageAt: nowIso,
    };
    setChannels((prev) => [channel, ...prev]);
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now().toString(36)}`,
        channelId: id,
        senderId: currentUserId,
        body,
        type: 'text',
        createdAt: nowIso,
      },
    ]);
    setActiveChannelId(id);
    setMode('chat');
    setMobilePane('main');
    setBcTitle('');
    setBcBody('');
    setBcAudience('all');
    setBcRecipients([]);
  };

  const handleOpenDm = (member: TeamMember) => {
    const existing = channels.find(
      (c) => c.type === 'direct' && c.memberIds.includes(currentUserId) && c.memberIds.includes(member.id)
    );
    if (existing) {
      setActiveChannelId(existing.id);
      setMode('chat');
      return;
    }
    const id = `dm-${member.id}`;
    const next: ChatChannel = {
      id,
      type: 'direct',
      name: member.name,
      memberIds: [currentUserId, member.id],
      adminIds: [],
      unreadCount: 0,
      lastMessageAt: new Date().toISOString(),
    };
    setChannels((prev) => [next, ...prev]);
    setActiveChannelId(id);
    setMode('chat');
    setMobilePane('main');
  };

  const renderChannelRow = (ch: ChatChannel) => {
    const isActive = ch.id === activeChannelId && mode === 'chat';
    const last = getLastMessage(ch.id);
    const preview = last
      ? last.isDeleted
        ? 'Message deleted'
        : last.body
      : ch.type === 'group'
      ? `${ch.memberIds.length} members`
      : 'Start chatting...';

    return (
      <button
        key={ch.id}
        type="button"
        onClick={() => {
          setActiveChannelId(ch.id);
          setMode('chat');
          setMobilePane('main');
          setReplyTo(null);
          setEditingMsgId('');
        }}
        className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer ${
          isActive ? 'bg-blue-50 text-slate-900' : 'hover:bg-slate-100 text-slate-700'
        }`}
      >
        <div
          className={`w-8 h-8 shrink-0 flex items-center justify-center text-xs font-bold text-white ${
            ch.type === 'broadcast'
              ? 'rounded-lg bg-amber-600'
              : ch.type === 'group'
              ? 'rounded-lg bg-blue-600'
              : 'rounded-full bg-slate-700'
          }`}
        >
          {ch.type === 'broadcast' ? (
            <Megaphone className="w-4 h-4" />
          ) : ch.type === 'group' ? (
            <Users className="w-4 h-4" />
          ) : (
            initials(ch.name)
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs truncate ${ch.unreadCount > 0 || isActive ? 'font-bold text-slate-900' : 'font-semibold'}`}>
              {ch.name}
            </span>
            {ch.unreadCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                {ch.unreadCount}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 truncate mt-0.5">{preview}</p>
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center sm:p-3 p-0"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Team Chat & Groups Preview"
        className="w-full max-w-[1040px] h-[100dvh] sm:h-[min(86vh,700px)] bg-white border-0 sm:border border-slate-200 rounded-none sm:rounded-xl shadow-2xl flex overflow-hidden"
      >
        {/* Sidebar */}
        <aside
          className={`${
            mobilePane === 'main' ? 'hidden md:flex' : 'flex'
          } w-full md:w-72 shrink-0 bg-slate-50 border-r border-slate-200 flex-col min-h-0`}
        >
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-semibold text-slate-900">Team Chat</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Close Team Chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode('newGroup');
                  setMobilePane('main');
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />+ Group
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('newDm');
                  setMobilePane('main');
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />+ DM
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('newBroadcast');
                setMobilePane('main');
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              New Broadcast
            </button>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chats..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-3">
            {broadcasts.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  Broadcasts ({broadcasts.length})
                </div>
                <div className="space-y-0.5">{broadcasts.map(renderChannelRow)}</div>
              </div>
            )}
            <div>
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Groups ({groups.length})
              </div>
              <div className="space-y-0.5">{groups.map(renderChannelRow)}</div>
            </div>
            <div>
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Direct Messages ({dms.length})
              </div>
              <div className="space-y-0.5">{dms.map(renderChannelRow)}</div>
            </div>
          </div>

          <div className="px-3 py-2 border-t border-slate-200 text-[11px] text-slate-500">
            Preview of the in-EspoCRM Team Chat module
          </div>
        </aside>

        {/* Main Panel */}
        <main
          className={`${
            mobilePane === 'list' ? 'hidden md:flex' : 'flex'
          } flex-1 min-w-0 flex-col min-h-0 bg-white`}
        >
          {mode === 'newBroadcast' && (
            <form onSubmit={handleSendBroadcast} className="flex-1 flex flex-col min-h-0">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-amber-600" />
                  Send Broadcast
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setMode('chat');
                    setMobilePane('list');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title (optional)</label>
                  <input
                    type="text"
                    value={bcTitle}
                    onChange={(e) => setBcTitle(e.target.value)}
                    placeholder="e.g., Office Holiday Notice"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Send To</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBcAudience('all')}
                      className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md border cursor-pointer ${
                        bcAudience === 'all'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      All Users ({teamMembers.filter((m) => m.id !== currentUserId).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBcAudience('selected')}
                      className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md border cursor-pointer ${
                        bcAudience === 'selected'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Selected Users
                    </button>
                  </div>
                </div>
                {bcAudience === 'selected' && (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {teamMembers
                      .filter((m) => m.id !== currentUserId)
                      .map((m) => {
                        const checked = bcRecipients.includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setBcRecipients((prev) =>
                                  e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                )
                              }
                            />
                            <span className="text-xs font-medium text-slate-800">{m.name}</span>
                          </label>
                        );
                      })}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Message *</label>
                  <textarea
                    required
                    rows={4}
                    value={bcBody}
                    onChange={(e) => setBcBody(e.target.value)}
                    placeholder="Write your announcement..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md resize-y"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md cursor-pointer"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    Send Broadcast
                  </button>
                </div>
              </div>
            </form>
          )}

          {mode === 'newGroup' && (
            <form onSubmit={handleCreateGroup} className="flex-1 flex flex-col min-h-0">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  Create Chat Group
                </h2>
                <button
                  type="button"
                  onClick={() => setMode('chat')}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Group Name *</label>
                  <input
                    type="text"
                    required
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="e.g., Q1 Launch Team or Sales Deal Room"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <input
                    type="text"
                    value={newGroupDesc}
                    onChange={(e) => setNewGroupDesc(e.target.value)}
                    placeholder="What is this group for?"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Link to Project (optional)</label>
                  <select
                    value={newGroupProjectId}
                    onChange={(e) => setNewGroupProjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="">— None —</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Add Members (you are added automatically as Group Admin)
                  </label>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {teamMembers
                      .filter((m) => m.id !== currentUserId)
                      .map((m) => {
                        const checked = newGroupMembers.includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setNewGroupMembers((prev) =>
                                  e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                )
                              }
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <div className="w-7 h-7 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">
                              {initials(m.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800">{m.name}</div>
                              <div className="text-[11px] text-slate-500">{m.role}</div>
                            </div>
                          </label>
                        );
                      })}
                  </div>
                </div>
              </div>
              <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('chat')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Create Group
                </button>
              </div>
            </form>
          )}

          {mode === 'newDm' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-blue-600" />
                  Start Direct Message
                </h2>
                <button
                  type="button"
                  onClick={() => setMode('chat')}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-1">
                {teamMembers
                  .filter((m) => m.id !== currentUserId)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleOpenDm(m)}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-full bg-slate-700 text-white text-xs font-bold flex items-center justify-center">
                        {initials(m.name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-slate-900">{m.name}</div>
                        <div className="text-xs text-slate-500">{m.role} · {m.team}</div>
                      </div>
                      <span className="text-xs font-medium text-blue-600">Message</span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {mode === 'groupInfo' && activeChannel && activeChannel.type === 'group' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Group Settings &amp; Members</h2>
                <button
                  type="button"
                  onClick={() => setMode('chat')}
                  className="text-xs font-medium text-blue-600 cursor-pointer"
                >
                  Back to Chat
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Group Name</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={groupNameEdit}
                      onChange={(e) => setGroupNameEdit(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = groupNameEdit.trim();
                        if (!trimmed) return;
                        setChannels((prev) =>
                          prev.map((c) => (c.id === activeChannel.id ? { ...c, name: trimmed } : c))
                        );
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-2">
                    Members ({activeChannel.memberIds.length})
                  </div>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {activeChannel.memberIds.map((uid) => {
                      const m = userById.get(uid);
                      if (!m) return null;
                      return (
                        <div key={uid} className="px-3 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">
                              {initials(m.name)}
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-slate-800">
                                {m.name} {uid === currentUserId ? '(You)' : ''}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {activeChannel.adminIds.includes(uid) ? 'Group Admin' : m.role}
                              </div>
                            </div>
                          </div>
                          {uid !== currentUserId && (
                            <button
                              type="button"
                              onClick={() =>
                                setChannels((prev) =>
                                  prev.map((c) =>
                                    c.id === activeChannel.id
                                      ? { ...c, memberIds: c.memberIds.filter((id) => id !== uid) }
                                      : c
                                  )
                                )
                              }
                              className="text-xs text-rose-600 hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {teamMembers.some((m) => !activeChannel.memberIds.includes(m.id)) && (
                  <div>
                    <div className="text-xs font-semibold text-slate-700 mb-2">Add Teammates</div>
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                      {teamMembers
                        .filter((m) => !activeChannel.memberIds.includes(m.id))
                        .map((m) => (
                          <div key={m.id} className="px-3 py-2 flex items-center justify-between">
                            <span className="text-xs font-medium text-slate-800">{m.name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setChannels((prev) =>
                                  prev.map((c) =>
                                    c.id === activeChannel.id
                                      ? { ...c, memberIds: [...c.memberIds, m.id] }
                                      : c
                                  )
                                )
                              }
                              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                            >
                              + Add
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === 'chat' && activeChannel && (
            <>
              {/* Thread Header */}
              <div className="px-3 sm:px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    className="md:hidden p-1.5 -ml-1 text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
                    aria-label="Back to chat list"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div
                    className={`w-8 h-8 shrink-0 flex items-center justify-center text-xs font-bold text-white ${
                      activeChannel.type === 'broadcast'
                        ? 'rounded-lg bg-amber-600'
                        : activeChannel.type === 'group'
                        ? 'rounded-lg bg-blue-600'
                        : 'rounded-full bg-slate-700'
                    }`}
                  >
                    {activeChannel.type === 'broadcast' ? (
                      <Megaphone className="w-4 h-4" />
                    ) : activeChannel.type === 'group' ? (
                      <Users className="w-4 h-4" />
                    ) : (
                      initials(activeChannel.name)
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 truncate">{activeChannel.name}</span>
                      {activeChannel.type === 'broadcast' && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          Broadcast
                        </span>
                      )}
                      {activeChannel.projectId && projectById.get(activeChannel.projectId) && (
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToProject(activeChannel.projectId!);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer max-w-[160px] truncate"
                        >
                          <FolderOpen className="w-3 h-3 shrink-0" />
                          <span className="truncate">{projectById.get(activeChannel.projectId)!.name}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {activeChannel.type === 'broadcast'
                        ? activeChannel.description || `${activeChannel.memberIds.length} recipients`
                        : activeChannel.type === 'group'
                        ? `${activeChannel.memberIds.length} members${activeChannel.description ? ` · ${activeChannel.description}` : ''}`
                        : 'Direct message inside EspoCRM'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeChannel.type === 'group' && (
                    <button
                      type="button"
                      onClick={() => {
                        setGroupNameEdit(activeChannel.name);
                        setMode('groupInfo');
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Members</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="md:hidden p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                    aria-label="Close Team Chat"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3">
                {activeMessages.length === 0 && (
                  <div className="text-center text-xs text-slate-400 py-12">
                    No messages yet. Say hi to kick off the conversation!
                  </div>
                )}
                {activeMessages.map((msg) => {
                  if (msg.type === 'system') {
                    return (
                      <div key={msg.id} className="text-center text-[11px] text-slate-500">
                        {msg.body}
                      </div>
                    );
                  }
                  const mine = msg.senderId === currentUserId;
                  const sender = userById.get(msg.senderId);
                  const replyRef = msg.replyToId
                    ? activeMessages.find((m) => m.id === msg.replyToId)
                    : undefined;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div className={`flex items-end gap-2 max-w-[78%] ${mine ? 'flex-row-reverse' : ''}`}>
                        {!mine && (
                          <div className="w-6 h-6 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                            {initials(sender?.name || 'U')}
                          </div>
                        )}
                        <div className="min-w-0">
                          {!mine && activeChannel.type === 'group' && (
                            <div className="text-[11px] font-semibold text-slate-600 mb-0.5 pl-1">
                              {sender?.name || 'Teammate'}
                            </div>
                          )}
                          <div
                            className={`px-3 py-2 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap break-words ${
                              mine
                                ? 'bg-blue-600 text-white rounded-br-sm'
                                : 'bg-slate-100 text-slate-900 rounded-bl-sm'
                            }`}
                          >
                            {replyRef && !msg.isDeleted && (
                              <div
                                className={`mb-1.5 pl-2 border-l-2 text-[11px] rounded ${
                                  mine ? 'border-white/60 bg-white/15' : 'border-blue-500 bg-blue-50'
                                } py-1 pr-2`}
                              >
                                <span className="font-semibold">
                                  {userById.get(replyRef.senderId)?.name || 'User'}:
                                </span>{' '}
                                {replyRef.isDeleted ? 'Message deleted' : replyRef.body}
                              </div>
                            )}
                            {msg.isDeleted ? (
                              <span className="italic opacity-75">Message deleted</span>
                            ) : (
                              msg.body
                            )}
                            {msg.linkedRecord && !msg.isDeleted && (
                              <div className="mt-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                                    mine ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700'
                                  }`}
                                >
                                  <Link2 className="w-3 h-3" />
                                  {msg.linkedRecord.entityType}: {msg.linkedRecord.name}
                                </span>
                              </div>
                            )}
                          </div>
                          <div
                            className={`flex items-center gap-2 mt-0.5 text-[10px] text-slate-400 ${
                              mine ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            <span>
                              {formatClock(msg.createdAt)}
                              {msg.isEdited ? ' · edited' : ''}
                            </span>
                            {!msg.isDeleted && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTo(msg);
                                    setEditingMsgId('');
                                  }}
                                  className="hover:text-slate-700 inline-flex items-center gap-0.5 cursor-pointer"
                                >
                                  <Reply className="w-2.5 h-2.5" /> Reply
                                </button>
                                {mine && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsgId(msg.id);
                                      setReplyTo(null);
                                      setDraft(msg.body);
                                    }}
                                    className="hover:text-slate-700 inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <Pencil className="w-2.5 h-2.5" /> Edit
                                  </button>
                                )}
                                {mine && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMessages((prev) =>
                                        prev.map((m) =>
                                          m.id === msg.id ? { ...m, isDeleted: true, body: '' } : m
                                        )
                                      )
                                    }
                                    className="text-rose-500 hover:text-rose-700 inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" /> Delete
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={listEndRef} />
              </div>

              {/* Composer */}
              <div className="p-3 border-t border-slate-200 space-y-2">
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-blue-50 border-l-2 border-blue-600 rounded text-[11px] text-slate-700">
                    <span className="truncate">
                      <strong>Replying to {userById.get(replyTo.senderId)?.name || 'User'}:</strong>{' '}
                      {replyTo.body}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {editingMsgId && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-amber-50 border-l-2 border-amber-500 rounded text-[11px] text-amber-900">
                    <span><strong>Editing message</strong> — press Enter to save</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId('');
                        setDraft('');
                      }}
                      className="text-amber-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {attached && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] text-slate-700">
                    <Link2 className="w-3 h-3 text-blue-600" />
                    <span>{attached.entityType}: {attached.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttached(null)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
                {showAttach && (
                  <div className="p-2 border border-slate-200 rounded-lg bg-slate-50 max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {linkableRecords.map((rec) => (
                      <button
                        key={`${rec.entityType}-${rec.id}`}
                        type="button"
                        onClick={() => {
                          setAttached(rec);
                          setShowAttach(false);
                        }}
                        className="text-left px-2 py-1.5 bg-white border border-slate-200 rounded text-[11px] hover:border-blue-400 truncate cursor-pointer"
                      >
                        <span className="font-semibold text-blue-600">{rec.entityType}:</span> {rec.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2">
                  {!editingMsgId && (
                    <button
                      type="button"
                      onClick={() => setShowAttach((v) => !v)}
                      title="Link a CRM record"
                      className="p-2 text-slate-500 hover:text-slate-800 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                  )}
                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={`Message ${activeChannel.name}...`}
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-md resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleSend}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {editingMsgId ? 'Save' : 'Send'}
                  </button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
};
