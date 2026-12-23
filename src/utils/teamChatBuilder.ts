import { GeneratedExtensionFile } from '../types/espo';

function prettyJson(obj: unknown): string {
  return JSON.stringify(obj, null, 4) + '\n';
}

export interface TeamChatBuildParams {
  moduleName: string;
  kebabModule: string;
  basePath: string;
  projectEntity: string;
  projectLabelSingular: string;
  taskEntity: string;
  taskLabelSingular: string;
  parentEntityTypes: string[];
}

export interface RouteEntry {
  route: string;
  method: string;
  actionClassName: string;
  noAuth: boolean;
}

export function getTeamChatRoutes(moduleName: string): RouteEntry[] {
  const ns = `Espo\\Modules\\${moduleName}\\Api\\TeamChat`;
  return [
    {
      route: '/TeamChat/bootstrap',
      method: 'get',
      actionClassName: `${ns}\\Bootstrap`,
      noAuth: false,
    },
    {
      route: '/TeamChat/unread',
      method: 'get',
      actionClassName: `${ns}\\Unread`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/direct',
      method: 'post',
      actionClassName: `${ns}\\CreateDirect`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/group',
      method: 'post',
      actionClassName: `${ns}\\CreateGroup`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/:id',
      method: 'patch',
      actionClassName: `${ns}\\UpdateChannel`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/:id/members',
      method: 'post',
      actionClassName: `${ns}\\AddMembers`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/:id/members/:userId',
      method: 'delete',
      actionClassName: `${ns}\\RemoveMember`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/:id/messages',
      method: 'get',
      actionClassName: `${ns}\\ListMessages`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/:id/messages',
      method: 'post',
      actionClassName: `${ns}\\SendMessage`,
      noAuth: false,
    },
    {
      route: '/TeamChat/channels/:id/read',
      method: 'post',
      actionClassName: `${ns}\\MarkRead`,
      noAuth: false,
    },
    {
      route: '/TeamChat/messages/:id',
      method: 'patch',
      actionClassName: `${ns}\\EditMessage`,
      noAuth: false,
    },
    {
      route: '/TeamChat/messages/:id',
      method: 'delete',
      actionClassName: `${ns}\\DeleteMessage`,
      noAuth: false,
    },
    {
      route: '/TeamChat/admin/overview',
      method: 'get',
      actionClassName: `${ns}\\AdminOverview`,
      noAuth: false,
    },
    {
      route: '/TeamChat/admin/settings',
      method: 'post',
      actionClassName: `${ns}\\AdminSaveSettings`,
      noAuth: false,
    },
    {
      route: '/TeamChat/broadcast',
      method: 'post',
      actionClassName: `${ns}\\Broadcast`,
      noAuth: false,
    },
  ];
}

export function buildTeamChatFiles(params: TeamChatBuildParams): GeneratedExtensionFile[] {
  const {
    moduleName,
    kebabModule,
    basePath,
    projectEntity,
    projectLabelSingular,
    taskEntity,
    taskLabelSingular,
    parentEntityTypes,
  } = params;
  const files: GeneratedExtensionFile[] = [];
  const allowedLinkEntities = Array.from(
    new Set([projectEntity, taskEntity, ...parentEntityTypes, 'Account', 'Case', 'Opportunity', 'Lead', 'Contact'])
  ).filter((e) => /^[A-Z][A-Za-z0-9]{1,50}$/.test(e));

  // 1. Scopes (hidden from tabs & standard CRUD API so participant checks are strictly enforced)
  for (const entity of ['TeamChatChannel', 'TeamChatMember', 'TeamChatMessage']) {
    files.push({
      path: `${basePath}/Resources/metadata/scopes/${entity}.json`,
      language: 'json',
      summary: `Defines the ${entity} entity (hidden from standard CRUD API so access runs through membership-verified chat endpoints).`,
      content: prettyJson({
        entity: true,
        layouts: false,
        tab: false,
        acl: false,
        aclPortal: false,
        customizable: false,
        importable: false,
        notifications: false,
        object: false,
        stream: false,
        disabled: false,
        type: 'Base',
        module: moduleName,
      }),
    });
  }

  // 2. EntityDefs: TeamChatChannel
  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/TeamChatChannel.json`,
    language: 'json',
    summary: 'Stores direct message threads and internal chat groups, linked project metadata, and latest message summary.',
    content: prettyJson({
      fields: {
        name: { type: 'varchar', trim: true, maxLength: 120 },
        channelType: {
          type: 'enum',
          options: ['direct', 'group', 'broadcast'],
          default: 'group',
        },
        description: { type: 'text', maxLength: 500 },
        dmKey: { type: 'varchar', maxLength: 120, index: 'dmKey' },
        projectId: { type: 'varchar', maxLength: 64 },
        projectName: { type: 'varchar', maxLength: 160 },
        lastMessageAt: { type: 'datetime', index: 'lastMessageAt' },
        lastMessagePreview: { type: 'varchar', maxLength: 240 },
        lastMessageById: { type: 'varchar', maxLength: 64 },
        lastMessageByName: { type: 'varchar', maxLength: 120 },
        isArchived: { type: 'bool', default: false },
        createdAt: { type: 'datetime', readOnly: true },
        modifiedAt: { type: 'datetime', readOnly: true },
        createdBy: { type: 'link', readOnly: true },
        modifiedBy: { type: 'link', readOnly: true },
      },
      links: {
        createdBy: { type: 'belongsTo', entity: 'User' },
        modifiedBy: { type: 'belongsTo', entity: 'User' },
        members: { type: 'hasMany', entity: 'TeamChatMember', foreign: 'channel' },
        messages: { type: 'hasMany', entity: 'TeamChatMessage', foreign: 'channel' },
      },
      indexes: {
        dmKey: { unique: true, columns: ['dmKey'] },
        lastMessageAt: { columns: ['lastMessageAt'] },
        channelType: { columns: ['channelType', 'isArchived'] },
      },
      collection: {
        orderBy: 'lastMessageAt',
        order: 'desc',
      },
    }),
  });

  // 3. EntityDefs: TeamChatMember
  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/TeamChatMember.json`,
    language: 'json',
    summary: 'Tracks channel membership, group admin role, and per-user last-read timestamp for unread counts.',
    content: prettyJson({
      fields: {
        channel: { type: 'link', required: true },
        user: { type: 'link', required: true },
        role: { type: 'enum', options: ['admin', 'member'], default: 'member' },
        lastReadAt: { type: 'datetime' },
        joinedAt: { type: 'datetime' },
        isMuted: { type: 'bool', default: false },
        createdAt: { type: 'datetime', readOnly: true },
        modifiedAt: { type: 'datetime', readOnly: true },
      },
      links: {
        channel: { type: 'belongsTo', entity: 'TeamChatChannel', foreign: 'members' },
        user: { type: 'belongsTo', entity: 'User' },
      },
      indexes: {
        channelUser: { unique: true, columns: ['channelId', 'userId'] },
        userId: { columns: ['userId', 'deleted'] },
        channelId: { columns: ['channelId', 'deleted'] },
      },
    }),
  });

  // 4. EntityDefs: TeamChatMessage
  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/TeamChatMessage.json`,
    language: 'json',
    summary: 'Stores internal chat messages, reply references, optional CRM record mentions, and soft-delete state.',
    content: prettyJson({
      fields: {
        channel: { type: 'link', required: true },
        sender: { type: 'link' },
        senderName: { type: 'varchar', maxLength: 120 },
        body: { type: 'text', required: true },
        messageType: { type: 'enum', options: ['text', 'system'], default: 'text' },
        replyToMessageId: { type: 'varchar', maxLength: 64 },
        replyToPreview: { type: 'varchar', maxLength: 180 },
        replyToSenderName: { type: 'varchar', maxLength: 120 },
        relatedEntityType: { type: 'varchar', maxLength: 64 },
        relatedEntityId: { type: 'varchar', maxLength: 64 },
        relatedEntityName: { type: 'varchar', maxLength: 180 },
        isEdited: { type: 'bool', default: false },
        editedAt: { type: 'datetime' },
        isDeleted: { type: 'bool', default: false },
        createdAt: { type: 'datetime', readOnly: true },
        modifiedAt: { type: 'datetime', readOnly: true },
      },
      links: {
        channel: { type: 'belongsTo', entity: 'TeamChatChannel', foreign: 'messages' },
        sender: { type: 'belongsTo', entity: 'User' },
      },
      indexes: {
        channelCreated: { columns: ['channelId', 'createdAt'] },
        senderId: { columns: ['senderId'] },
      },
      collection: {
        orderBy: 'createdAt',
        order: 'asc',
      },
    }),
  });

  // 5. Entity classes
  for (const entity of ['TeamChatChannel', 'TeamChatMember', 'TeamChatMessage']) {
    files.push({
      path: `${basePath}/Entities/${entity}.php`,
      language: 'php',
      summary: `ORM entity class for ${entity}.`,
      content: `<?php

namespace Espo\\Modules\\${moduleName}\\Entities;

use Espo\\Core\\ORM\\Entity;

class ${entity} extends Entity
{
    public const ENTITY_TYPE = '${entity}';
}
`,
    });
  }

  // 6. Shared ChatService
  const allowedEntitiesPhp = allowedLinkEntities.map((e) => `'${e}'`).join(', ');
  files.push({
    path: `${basePath}/Classes/TeamChat/ChatService.php`,
    language: 'php',
    summary: 'Shared service enforcing internal-user access, channel membership checks, unread counts, and message validation.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Classes\\TeamChat;

use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Core\\Utils\\Config;
use Espo\\Entities\\User;
use Espo\\ORM\\Entity;
use Espo\\ORM\\EntityManager;

class ChatService
{
    public const MAX_MESSAGE_LENGTH = 4000;
    public const MAX_GROUP_NAME_LENGTH = 100;
    public const MAX_GROUP_DESC_LENGTH = 500;
    public const MAX_GROUP_MEMBERS = 100;
    public const ALLOWED_LINK_ENTITIES = [${allowedEntitiesPhp}];

    public function __construct(
        private EntityManager $entityManager,
        private Config $config
    ) {}

    public function isFeatureEnabled(): bool
    {
        return (bool) $this->config->get('teamChatEnabled', true);
    }

    public function requireFeatureEnabled(): void
    {
        if (!$this->isFeatureEnabled()) {
            throw new Forbidden('Team Chat is currently disabled by the administrator.');
        }
    }

    public function canUseChat(User $user): bool
    {
        if (!$user->get('isActive') || $user->get('deleted')) {
            return false;
        }
        $type = (string) ($user->get('type') ?? 'regular');
        return in_array($type, ['regular', 'admin', 'super-admin'], true);
    }

    public function requireChatUser(User $user): void
    {
        $this->requireFeatureEnabled();
        if (!$this->canUseChat($user)) {
            throw new Forbidden('Your account cannot access internal Team Chat.');
        }
    }

    /**
     * @return string[]
     */
    public function getAllowedBroadcastUserIds(): array
    {
        $raw = $this->config->get('teamChatBroadcastUserIds', []);
        if (!is_array($raw)) {
            return [];
        }
        $clean = [];
        foreach ($raw as $id) {
            if (is_string($id) && preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
                $clean[$id] = true;
            }
        }
        return array_keys($clean);
    }

    public function canBroadcast(User $user): bool
    {
        if (!$this->canUseChat($user)) {
            return false;
        }
        if ($user->isAdmin()) {
            return true;
        }
        $uid = (string) ($user->getId() ?? '');
        return $uid !== '' && in_array($uid, $this->getAllowedBroadcastUserIds(), true);
    }

    public function requireBroadcaster(User $user): void
    {
        $this->requireChatUser($user);
        if (!$this->canBroadcast($user)) {
            throw new Forbidden('Only administrators and allowed users can send broadcasts.');
        }
    }

    public function getUserDisplayName(User $user): string
    {
        $name = trim((string) ($user->get('name') ?? ''));
        if ($name !== '') {
            return $name;
        }
        $first = trim((string) ($user->get('firstName') ?? ''));
        $last = trim((string) ($user->get('lastName') ?? ''));
        $full = trim($first . ' ' . $last);
        if ($full !== '') {
            return $full;
        }
        return (string) ($user->get('userName') ?? 'User');
    }

    public function buildDmKey(string $userIdA, string $userIdB): string
    {
        $pair = [$userIdA, $userIdB];
        sort($pair, SORT_STRING);
        return $pair[0] . ':' . $pair[1];
    }

    public function requireChannel(string $channelId): Entity
    {
        $id = trim($channelId);
        if ($id === '' || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
            throw new NotFound('Chat channel not found.');
        }
        $channel = $this->entityManager->getEntityById('TeamChatChannel', $id);
        if (!$channel || $channel->get('deleted')) {
            throw new NotFound('Chat channel not found.');
        }
        return $channel;
    }

    /**
     * @return array{channel: Entity, member: Entity}
     */
    public function requireMembership(string $channelId, User $user): array
    {
        $this->requireChatUser($user);
        $channel = $this->requireChannel($channelId);
        $member = $this->entityManager
            ->getRDBRepository('TeamChatMember')
            ->where([
                'channelId' => $channel->getId(),
                'userId' => $user->getId(),
                'deleted' => false,
            ])
            ->findOne();

        if (!$member) {
            throw new Forbidden('You are not a member of this chat channel.');
        }

        return [
            'channel' => $channel,
            'member' => $member,
        ];
    }

    public function requireGroupAdmin(Entity $channel, Entity $member, User $user): void
    {
        if ($channel->get('channelType') !== 'group') {
            throw new BadRequest('This action is only available for group chats.');
        }
        if ((string) ($member->get('role') ?? 'member') !== 'admin') {
            throw new Forbidden('Only a group admin can manage this group.');
        }
    }

    public function requireValidActiveUser(string $userId): User
    {
        $id = trim($userId);
        if ($id === '' || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
            throw new BadRequest('Invalid user ID.');
        }
        $target = $this->entityManager->getEntityById('User', $id);
        if (!$target instanceof User || !$this->canUseChat($target)) {
            throw new NotFound('Selected user was not found or is inactive.');
        }
        return $target;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listDirectoryUsers(): array
    {
        $collection = $this->entityManager
            ->getRDBRepository('User')
            ->where([
                'isActive' => true,
                'deleted' => false,
                'type' => ['regular', 'admin', 'super-admin'],
            ])
            ->order('name', 'ASC')
            ->limit(0, 200)
            ->find();

        $out = [];
        foreach ($collection as $u) {
            if (!$u instanceof User) {
                continue;
            }
            $out[] = [
                'id' => (string) $u->getId(),
                'name' => $this->getUserDisplayName($u),
                'userName' => (string) ($u->get('userName') ?? ''),
                'title' => (string) ($u->get('title') ?? ''),
                'emailAddress' => (string) ($u->get('emailAddress') ?? ''),
                'isAdmin' => (bool) ($u->get('type') === 'admin' || $u->get('type') === 'super-admin'),
            ];
        }
        return $out;
    }

    /**
     * @return array{channels: list<array<string, mixed>>, unreadTotal: int}
     */
    public function listUserChannels(User $user): array
    {
        $userId = (string) $user->getId();
        $memberships = $this->entityManager
            ->getRDBRepository('TeamChatMember')
            ->where([
                'userId' => $userId,
                'deleted' => false,
            ])
            ->find();

        $memberByChannel = [];
        $channelIds = [];
        foreach ($memberships as $m) {
            $cid = (string) ($m->get('channelId') ?? '');
            if ($cid === '') {
                continue;
            }
            $memberByChannel[$cid] = $m;
            $channelIds[] = $cid;
        }

        if (count($channelIds) === 0) {
            return ['channels' => [], 'unreadTotal' => 0];
        }

        $channels = $this->entityManager
            ->getRDBRepository('TeamChatChannel')
            ->where([
                'id' => $channelIds,
                'deleted' => false,
                'isArchived' => false,
            ])
            ->find();

        // Fetch all memberships for these channels in one query
        $allMembers = $this->entityManager
            ->getRDBRepository('TeamChatMember')
            ->where([
                'channelId' => $channelIds,
                'deleted' => false,
            ])
            ->find();

        $memberIdsByChannel = [];
        $userIdSet = [];
        foreach ($allMembers as $am) {
            $cid = (string) ($am->get('channelId') ?? '');
            $uid = (string) ($am->get('userId') ?? '');
            if ($cid === '' || $uid === '') {
                continue;
            }
            $memberIdsByChannel[$cid][] = [
                'userId' => $uid,
                'role' => (string) ($am->get('role') ?? 'member'),
            ];
            $userIdSet[$uid] = true;
        }

        $userNameMap = [];
        $userTitleMap = [];
        if (count($userIdSet) > 0) {
            $users = $this->entityManager
                ->getRDBRepository('User')
                ->where(['id' => array_keys($userIdSet)])
                ->find();
            foreach ($users as $u) {
                if ($u instanceof User) {
                    $userNameMap[(string) $u->getId()] = $this->getUserDisplayName($u);
                    $userTitleMap[(string) $u->getId()] = (string) ($u->get('title') ?? '');
                }
            }
        }

        $items = [];
        $unreadTotal = 0;
        foreach ($channels as $ch) {
            $cid = (string) $ch->getId();
            $myMember = $memberByChannel[$cid] ?? null;
            if (!$myMember) {
                continue;
            }

            $unreadCount = $this->countUnread($cid, $userId, (string) ($myMember->get('lastReadAt') ?? ''));
            $unreadTotal += $unreadCount;

            $chMembersRaw = $memberIdsByChannel[$cid] ?? [];
            $chMembers = [];
            $otherUser = null;
            foreach ($chMembersRaw as $entry) {
                $uid = $entry['userId'];
                $memberInfo = [
                    'userId' => $uid,
                    'name' => $userNameMap[$uid] ?? 'Unknown User',
                    'title' => $userTitleMap[$uid] ?? '',
                    'role' => $entry['role'],
                ];
                $chMembers[] = $memberInfo;
                if ($ch->get('channelType') === 'direct' && $uid !== $userId) {
                    $otherUser = $memberInfo;
                }
            }

            $displayName = (string) ($ch->get('name') ?? '');
            if ($ch->get('channelType') === 'direct') {
                $displayName = $otherUser ? $otherUser['name'] : 'Direct Message';
            } elseif ($displayName === '') {
                $displayName = 'Untitled Group';
            }

            $lastMsgAt = (string) ($ch->get('lastMessageAt') ?? '');
            $sortKey = $lastMsgAt !== '' ? $lastMsgAt : (string) ($ch->get('createdAt') ?? '');

            $items[] = [
                'id' => $cid,
                'name' => $displayName,
                'rawName' => (string) ($ch->get('name') ?? ''),
                'channelType' => (string) ($ch->get('channelType') ?? 'group'),
                'description' => (string) ($ch->get('description') ?? ''),
                'projectId' => (string) ($ch->get('projectId') ?? ''),
                'projectName' => (string) ($ch->get('projectName') ?? ''),
                'myRole' => (string) ($myMember->get('role') ?? 'member'),
                'lastReadAt' => (string) ($myMember->get('lastReadAt') ?? ''),
                'lastMessageAt' => $lastMsgAt,
                'lastMessagePreview' => (string) ($ch->get('lastMessagePreview') ?? ''),
                'lastMessageById' => (string) ($ch->get('lastMessageById') ?? ''),
                'lastMessageByName' => (string) ($ch->get('lastMessageByName') ?? ''),
                'unreadCount' => $unreadCount,
                'memberCount' => count($chMembers),
                'members' => $chMembers,
                'otherUser' => $otherUser,
                'createdAt' => (string) ($ch->get('createdAt') ?? ''),
                '_sortKey' => $sortKey,
            ];
        }

        usort($items, static function (array $a, array $b): int {
            return strcmp((string) $b['_sortKey'], (string) $a['_sortKey']);
        });

        foreach ($items as &$item) {
            unset($item['_sortKey']);
        }
        unset($item);

        return [
            'channels' => $items,
            'unreadTotal' => $unreadTotal,
        ];
    }

    public function countUnread(string $channelId, string $userId, string $lastReadAt): int
    {
        $where = [
            'channelId' => $channelId,
            'deleted' => false,
            'isDeleted' => false,
            'messageType' => 'text',
            'senderId!=' => $userId,
        ];
        if ($lastReadAt !== '') {
            $where['createdAt>'] = $lastReadAt;
        }
        return (int) $this->entityManager
            ->getRDBRepository('TeamChatMessage')
            ->where($where)
            ->count();
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeMessage(Entity $msg): array
    {
        $isDeleted = (bool) $msg->get('isDeleted');
        return [
            'id' => (string) $msg->getId(),
            'channelId' => (string) ($msg->get('channelId') ?? ''),
            'senderId' => (string) ($msg->get('senderId') ?? ''),
            'senderName' => (string) ($msg->get('senderName') ?? 'System'),
            'body' => $isDeleted ? '' : (string) ($msg->get('body') ?? ''),
            'messageType' => (string) ($msg->get('messageType') ?? 'text'),
            'replyToMessageId' => (string) ($msg->get('replyToMessageId') ?? ''),
            'replyToPreview' => (string) ($msg->get('replyToPreview') ?? ''),
            'replyToSenderName' => (string) ($msg->get('replyToSenderName') ?? ''),
            'relatedEntityType' => $isDeleted ? '' : (string) ($msg->get('relatedEntityType') ?? ''),
            'relatedEntityId' => $isDeleted ? '' : (string) ($msg->get('relatedEntityId') ?? ''),
            'relatedEntityName' => $isDeleted ? '' : (string) ($msg->get('relatedEntityName') ?? ''),
            'isEdited' => (bool) $msg->get('isEdited'),
            'editedAt' => (string) ($msg->get('editedAt') ?? ''),
            'isDeleted' => $isDeleted,
            'createdAt' => (string) ($msg->get('createdAt') ?? ''),
        ];
    }

    public function postSystemMessage(Entity $channel, string $text): Entity
    {
        $now = gmdate('Y-m-d H:i:s');
        $msg = $this->entityManager->getNewEntity('TeamChatMessage');
        $msg->set([
            'channelId' => $channel->getId(),
            'senderId' => null,
            'senderName' => 'System',
            'body' => $this->truncate($text, 500),
            'messageType' => 'system',
            'isEdited' => false,
            'isDeleted' => false,
        ]);
        $this->entityManager->saveEntity($msg, [SaveOption::SILENT => true]);

        $channel->set([
            'lastMessageAt' => $now,
            'lastMessagePreview' => $this->truncate($text, 220),
            'lastMessageById' => '',
            'lastMessageByName' => 'System',
        ]);
        $this->entityManager->saveEntity($channel, [SaveOption::SILENT => true]);

        return $msg;
    }

    public function normalizePreview(string $text): string
    {
        $singleLine = preg_replace('/\\s+/u', ' ', trim($text));
        return $this->truncate((string) ($singleLine ?? trim($text)), 180);
    }

    public function truncate(string $text, int $maxLen): string
    {
        if (function_exists('mb_strlen') && function_exists('mb_substr')) {
            if (mb_strlen($text) <= $maxLen) {
                return $text;
            }
            return mb_substr($text, 0, max(0, $maxLen - 1)) . '…';
        }
        if (strlen($text) <= $maxLen) {
            return $text;
        }
        return substr($text, 0, max(0, $maxLen - 3)) . '...';
    }

    public function validateRelatedEntityType(?string $type): string
    {
        $clean = trim((string) ($type ?? ''));
        if ($clean === '') {
            return '';
        }
        if (!in_array($clean, self::ALLOWED_LINK_ENTITIES, true)) {
            throw new BadRequest('Unsupported CRM entity type for chat link.');
        }
        return $clean;
    }
}
`,
  });

  // 7. API Actions
  const apiBase = `${basePath}/Api/TeamChat`;
  const apiNs = `Espo\\Modules\\${moduleName}\\Api\\TeamChat`;
  const serviceFqcn = `Espo\\Modules\\${moduleName}\\Classes\\TeamChat\\ChatService`;

  files.push({
    path: `${apiBase}/Bootstrap.php`,
    language: 'php',
    summary: 'Loads enabled status, current user, accessible channels, unread counts, and active internal user directory.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Entities\\User;
use ${serviceFqcn};

class Bootstrap implements Action
{
    public function __construct(
        private ChatService $chatService,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->chatService->isFeatureEnabled()) {
            return ResponseComposer::json([
                'enabled' => false,
                'channels' => [],
                'unreadTotal' => 0,
                'users' => [],
            ]);
        }

        $this->chatService->requireChatUser($this->user);
        $list = $this->chatService->listUserChannels($this->user);

        return ResponseComposer::json([
            'enabled' => true,
            'currentUser' => [
                'id' => (string) $this->user->getId(),
                'name' => $this->chatService->getUserDisplayName($this->user),
                'userName' => (string) ($this->user->get('userName') ?? ''),
                'isAdmin' => $this->user->isAdmin(),
                'canBroadcast' => $this->chatService->canBroadcast($this->user),
            ],
            'channels' => $list['channels'],
            'unreadTotal' => $list['unreadTotal'],
            'users' => $this->chatService->listDirectoryUsers(),
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/Unread.php`,
    language: 'php',
    summary: 'Lightweight polling endpoint returning unread message count for the logged-in user.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Entities\\User;
use ${serviceFqcn};

class Unread implements Action
{
    public function __construct(
        private ChatService $chatService,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->chatService->isFeatureEnabled() || !$this->chatService->canUseChat($this->user)) {
            return ResponseComposer::json([
                'enabled' => $this->chatService->isFeatureEnabled(),
                'unreadTotal' => 0,
                'channels' => [],
            ]);
        }

        $list = $this->chatService->listUserChannels($this->user);
        $counts = [];
        foreach ($list['channels'] as $ch) {
            if (($ch['unreadCount'] ?? 0) > 0) {
                $counts[$ch['id']] = $ch['unreadCount'];
            }
        }

        return ResponseComposer::json([
            'enabled' => true,
            'unreadTotal' => $list['unreadTotal'],
            'unreadByChannel' => $counts,
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/CreateDirect.php`,
    language: 'php',
    summary: 'Finds or creates a private 1:1 direct message channel between the caller and another active user.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class CreateDirect implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $this->chatService->requireChatUser($this->user);
        $data = $request->getParsedBody();
        $targetUserId = trim((string) ($data->userId ?? ''));
        $myId = (string) $this->user->getId();

        if ($targetUserId === '' || $targetUserId === $myId) {
            throw new BadRequest('Select another teammate to start a direct message.');
        }

        $targetUser = $this->chatService->requireValidActiveUser($targetUserId);
        $dmKey = $this->chatService->buildDmKey($myId, (string) $targetUser->getId());

        $existing = $this->entityManager
            ->getRDBRepository('TeamChatChannel')
            ->where(['dmKey' => $dmKey])
            ->findOne();

        if ($existing) {
            if ($existing->get('isArchived') || $existing->get('deleted')) {
                $existing->set(['isArchived' => false, 'deleted' => false]);
                $this->entityManager->saveEntity($existing, [SaveOption::SILENT => true]);
            }
            $channelId = (string) $existing->getId();
        } else {
            $now = gmdate('Y-m-d H:i:s');
            $channel = $this->entityManager->getNewEntity('TeamChatChannel');
            $channel->set([
                'name' => '',
                'channelType' => 'direct',
                'dmKey' => $dmKey,
                'lastMessageAt' => $now,
                'lastMessagePreview' => '',
                'isArchived' => false,
            ]);
            $this->entityManager->saveEntity($channel, [SaveOption::SILENT => true]);
            $channelId = (string) $channel->getId();

            foreach ([$myId, (string) $targetUser->getId()] as $uid) {
                $member = $this->entityManager->getNewEntity('TeamChatMember');
                $member->set([
                    'channelId' => $channelId,
                    'userId' => $uid,
                    'role' => 'member',
                    'joinedAt' => $now,
                    'lastReadAt' => $uid === $myId ? $now : null,
                ]);
                $this->entityManager->saveEntity($member, [SaveOption::SILENT => true]);
            }
        }

        $list = $this->chatService->listUserChannels($this->user);
        $found = null;
        foreach ($list['channels'] as $ch) {
            if ($ch['id'] === $channelId) {
                $found = $ch;
                break;
            }
        }

        return ResponseComposer::json([
            'channelId' => $channelId,
            'channel' => $found,
            'channels' => $list['channels'],
            'unreadTotal' => $list['unreadTotal'],
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/CreateGroup.php`,
    language: 'php',
    summary: 'Creates a named chat group, assigns the creator as group admin, adds selected members, and optionally links a Project.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class CreateGroup implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $this->chatService->requireChatUser($this->user);
        $data = $request->getParsedBody();

        $name = trim((string) ($data->name ?? ''));
        if ($name === '') {
            throw new BadRequest('Please enter a group name.');
        }
        $name = $this->chatService->truncate($name, ChatService::MAX_GROUP_NAME_LENGTH);

        $description = trim((string) ($data->description ?? ''));
        $description = $this->chatService->truncate($description, ChatService::MAX_GROUP_DESC_LENGTH);

        $projectId = trim((string) ($data->projectId ?? ''));
        $projectName = '';
        if ($projectId !== '') {
            if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $projectId)) {
                throw new BadRequest('Invalid project ID.');
            }
            $project = $this->entityManager->getEntityById('${projectEntity}', $projectId);
            if ($project && !$project->get('deleted')) {
                $projectName = $this->chatService->truncate((string) ($project->get('name') ?? ''), 160);
            } else {
                $projectId = '';
            }
        }

        $myId = (string) $this->user->getId();
        $rawMemberIds = is_array($data->memberIds ?? null) ? $data->memberIds : [];
        $validMemberIds = [$myId => true];
        foreach ($rawMemberIds as $rawId) {
            if (!is_string($rawId)) {
                continue;
            }
            $uid = trim($rawId);
            if ($uid === '' || isset($validMemberIds[$uid])) {
                continue;
            }
            if (count($validMemberIds) >= ChatService::MAX_GROUP_MEMBERS) {
                break;
            }
            $target = $this->chatService->requireValidActiveUser($uid);
            $validMemberIds[(string) $target->getId()] = true;
        }

        $now = gmdate('Y-m-d H:i:s');
        $channel = $this->entityManager->getNewEntity('TeamChatChannel');
        $channel->set([
            'name' => $name,
            'channelType' => 'group',
            'description' => $description,
            'projectId' => $projectId !== '' ? $projectId : null,
            'projectName' => $projectName !== '' ? $projectName : null,
            'lastMessageAt' => $now,
            'isArchived' => false,
        ]);
        $this->entityManager->saveEntity($channel, [SaveOption::SILENT => true]);
        $channelId = (string) $channel->getId();

        foreach (array_keys($validMemberIds) as $uid) {
            $member = $this->entityManager->getNewEntity('TeamChatMember');
            $member->set([
                'channelId' => $channelId,
                'userId' => $uid,
                'role' => $uid === $myId ? 'admin' : 'member',
                'joinedAt' => $now,
                'lastReadAt' => $uid === $myId ? $now : null,
            ]);
            $this->entityManager->saveEntity($member, [SaveOption::SILENT => true]);
        }

        $creatorName = $this->chatService->getUserDisplayName($this->user);
        $this->chatService->postSystemMessage($channel, $creatorName . ' created group "' . $name . '".');

        $list = $this->chatService->listUserChannels($this->user);
        $found = null;
        foreach ($list['channels'] as $ch) {
            if ($ch['id'] === $channelId) {
                $found = $ch;
                break;
            }
        }

        return ResponseComposer::json([
            'channelId' => $channelId,
            'channel' => $found,
            'channels' => $list['channels'],
            'unreadTotal' => $list['unreadTotal'],
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/UpdateChannel.php`,
    language: 'php',
    summary: 'Allows a group admin to rename a group, edit its description, or archive it.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class UpdateChannel implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $channelId = (string) ($request->getRouteParam('id') ?? '');
        $ctx = $this->chatService->requireMembership($channelId, $this->user);
        $channel = $ctx['channel'];
        $member = $ctx['member'];
        $this->chatService->requireGroupAdmin($channel, $member, $this->user);

        $data = $request->getParsedBody();
        $changes = [];

        if (property_exists($data, 'name')) {
            $name = trim((string) ($data->name ?? ''));
            if ($name === '') {
                throw new BadRequest('Group name cannot be empty.');
            }
            $name = $this->chatService->truncate($name, ChatService::MAX_GROUP_NAME_LENGTH);
            if ($name !== (string) ($channel->get('name') ?? '')) {
                $channel->set('name', $name);
                $changes[] = 'renamed the group to "' . $name . '"';
            }
        }

        if (property_exists($data, 'description')) {
            $desc = $this->chatService->truncate(trim((string) ($data->description ?? '')), ChatService::MAX_GROUP_DESC_LENGTH);
            $channel->set('description', $desc);
        }

        if (property_exists($data, 'isArchived')) {
            $archived = (bool) $data->isArchived;
            $channel->set('isArchived', $archived);
            if ($archived) {
                $changes[] = 'archived the group';
            }
        }

        $this->entityManager->saveEntity($channel, [SaveOption::SILENT => true]);

        if (count($changes) > 0) {
            $actor = $this->chatService->getUserDisplayName($this->user);
            $this->chatService->postSystemMessage($channel, $actor . ' ' . implode(' and ', $changes) . '.');
        }

        $list = $this->chatService->listUserChannels($this->user);
        return ResponseComposer::json([
            'updated' => true,
            'channels' => $list['channels'],
            'unreadTotal' => $list['unreadTotal'],
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/AddMembers.php`,
    language: 'php',
    summary: 'Allows a group admin to add active internal users to a chat group.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class AddMembers implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $channelId = (string) ($request->getRouteParam('id') ?? '');
        $ctx = $this->chatService->requireMembership($channelId, $this->user);
        $channel = $ctx['channel'];
        $member = $ctx['member'];
        $this->chatService->requireGroupAdmin($channel, $member, $this->user);

        $data = $request->getParsedBody();
        $rawIds = is_array($data->userIds ?? null) ? $data->userIds : [];
        if (count($rawIds) === 0) {
            throw new BadRequest('Select at least one user to add.');
        }

        $existingCount = (int) $this->entityManager
            ->getRDBRepository('TeamChatMember')
            ->where(['channelId' => $channel->getId(), 'deleted' => false])
            ->count();

        $now = gmdate('Y-m-d H:i:s');
        $addedNames = [];
        foreach ($rawIds as $rawId) {
            if (!is_string($rawId)) {
                continue;
            }
            if ($existingCount >= ChatService::MAX_GROUP_MEMBERS) {
                break;
            }
            $target = $this->chatService->requireValidActiveUser($rawId);
            $tid = (string) $target->getId();

            $existing = $this->entityManager
                ->getRDBRepository('TeamChatMember')
                ->where(['channelId' => $channel->getId(), 'userId' => $tid])
                ->findOne();

            if ($existing && !$existing->get('deleted')) {
                continue;
            }

            if ($existing) {
                $existing->set([
                    'deleted' => false,
                    'role' => 'member',
                    'joinedAt' => $now,
                    'lastReadAt' => $now,
                ]);
                $this->entityManager->saveEntity($existing, [SaveOption::SILENT => true]);
            } else {
                $newMember = $this->entityManager->getNewEntity('TeamChatMember');
                $newMember->set([
                    'channelId' => $channel->getId(),
                    'userId' => $tid,
                    'role' => 'member',
                    'joinedAt' => $now,
                    'lastReadAt' => $now,
                ]);
                $this->entityManager->saveEntity($newMember, [SaveOption::SILENT => true]);
            }
            $addedNames[] = $this->chatService->getUserDisplayName($target);
            $existingCount++;
        }

        if (count($addedNames) > 0) {
            $actor = $this->chatService->getUserDisplayName($this->user);
            $this->chatService->postSystemMessage($channel, $actor . ' added ' . implode(', ', $addedNames) . '.');
        }

        $list = $this->chatService->listUserChannels($this->user);
        return ResponseComposer::json([
            'addedCount' => count($addedNames),
            'channels' => $list['channels'],
            'unreadTotal' => $list['unreadTotal'],
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/RemoveMember.php`,
    language: 'php',
    summary: 'Allows a member to leave a group or a group admin to remove another member.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class RemoveMember implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $channelId = (string) ($request->getRouteParam('id') ?? '');
        $targetUserId = trim((string) ($request->getRouteParam('userId') ?? ''));
        $ctx = $this->chatService->requireMembership($channelId, $this->user);
        $channel = $ctx['channel'];
        $myMember = $ctx['member'];

        if ($channel->get('channelType') !== 'group') {
            throw new BadRequest('Members cannot be removed from a direct message.');
        }

        $myId = (string) $this->user->getId();
        $isSelf = $targetUserId === $myId;
        if (!$isSelf) {
            $this->chatService->requireGroupAdmin($channel, $myMember, $this->user);
        }

        $targetMember = $this->entityManager
            ->getRDBRepository('TeamChatMember')
            ->where([
                'channelId' => $channel->getId(),
                'userId' => $targetUserId,
                'deleted' => false,
            ])
            ->findOne();

        if (!$targetMember) {
            throw new NotFound('Member not found in this group.');
        }

        $this->entityManager->removeEntity($targetMember);

        // If the removed member was an admin, promote the earliest remaining member so the group stays manageable
        if ((string) ($targetMember->get('role') ?? '') === 'admin') {
            $remainingAdmins = (int) $this->entityManager
                ->getRDBRepository('TeamChatMember')
                ->where(['channelId' => $channel->getId(), 'role' => 'admin', 'deleted' => false])
                ->count();
            if ($remainingAdmins === 0) {
                $nextMember = $this->entityManager
                    ->getRDBRepository('TeamChatMember')
                    ->where(['channelId' => $channel->getId(), 'deleted' => false])
                    ->order('joinedAt', 'ASC')
                    ->findOne();
                if ($nextMember) {
                    $nextMember->set('role', 'admin');
                    $this->entityManager->saveEntity($nextMember, [SaveOption::SILENT => true]);
                }
            }
        }

        $actor = $this->chatService->getUserDisplayName($this->user);
        if ($isSelf) {
            $this->chatService->postSystemMessage($channel, $actor . ' left the group.');
        } else {
            $targetUser = $this->entityManager->getEntityById('User', $targetUserId);
            $targetName = $targetUser instanceof User ? $this->chatService->getUserDisplayName($targetUser) : 'a member';
            $this->chatService->postSystemMessage($channel, $actor . ' removed ' . $targetName . '.');
        }

        $list = $this->chatService->listUserChannels($this->user);
        return ResponseComposer::json([
            'removed' => true,
            'leftGroup' => $isSelf,
            'channels' => $list['channels'],
            'unreadTotal' => $list['unreadTotal'],
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/ListMessages.php`,
    language: 'php',
    summary: 'Fetches messages in a channel for verified members with cursor-based pagination.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class ListMessages implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $channelId = (string) ($request->getRouteParam('id') ?? '');
        $ctx = $this->chatService->requireMembership($channelId, $this->user);
        $channel = $ctx['channel'];
        $member = $ctx['member'];

        $limit = (int) ($request->getQueryParam('limit') ?? 60);
        if ($limit < 1) {
            $limit = 60;
        }
        if ($limit > 100) {
            $limit = 100;
        }

        $before = trim((string) ($request->getQueryParam('before') ?? ''));
        $after = trim((string) ($request->getQueryParam('after') ?? ''));
        $markRead = ((string) ($request->getQueryParam('markRead') ?? '1')) !== '0';

        $where = [
            'channelId' => $channel->getId(),
            'deleted' => false,
        ];

        $messages = [];
        $hasMore = false;
        if ($after !== '' && preg_match('/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$/', $after)) {
            $where['createdAt>'] = $after;
            $rows = $this->entityManager
                ->getRDBRepository('TeamChatMessage')
                ->where($where)
                ->order('createdAt', 'ASC')
                ->limit(0, $limit)
                ->find();
            foreach ($rows as $row) {
                $messages[] = $this->chatService->serializeMessage($row);
            }
        } else {
            if ($before !== '' && preg_match('/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$/', $before)) {
                $where['createdAt<'] = $before;
            }
            $rows = $this->entityManager
                ->getRDBRepository('TeamChatMessage')
                ->where($where)
                ->order('createdAt', 'DESC')
                ->limit(0, $limit + 1)
                ->find();
            $arr = [];
            foreach ($rows as $row) {
                $arr[] = $this->chatService->serializeMessage($row);
            }
            if (count($arr) > $limit) {
                $hasMore = true;
                array_pop($arr);
            }
            $messages = array_reverse($arr);
        }

        if ($markRead) {
            $now = gmdate('Y-m-d H:i:s');
            $member->set('lastReadAt', $now);
            $this->entityManager->saveEntity($member, [SaveOption::SILENT => true]);
        }

        return ResponseComposer::json([
            'channelId' => (string) $channel->getId(),
            'messages' => $messages,
            'hasMore' => $hasMore,
            'serverTime' => gmdate('Y-m-d H:i:s'),
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/SendMessage.php`,
    language: 'php',
    summary: 'Validates membership, saves a new chat message (with optional reply or CRM record link), and updates channel preview.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\InjectableFactory;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};
use Throwable;

class SendMessage implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private InjectableFactory $injectableFactory,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $channelId = (string) ($request->getRouteParam('id') ?? '');
        $ctx = $this->chatService->requireMembership($channelId, $this->user);
        $channel = $ctx['channel'];
        $member = $ctx['member'];

        if ((string) ($channel->get('channelType') ?? 'group') === 'broadcast') {
            $this->chatService->requireBroadcaster($this->user);
        }

        $data = $request->getParsedBody();
        $body = trim((string) ($data->body ?? ''));
        if ($body === '') {
            throw new BadRequest('Message cannot be empty.');
        }
        $body = $this->chatService->truncate($body, ChatService::MAX_MESSAGE_LENGTH);

        $replyToId = trim((string) ($data->replyToMessageId ?? ''));
        $replyToPreview = '';
        $replyToSenderName = '';
        if ($replyToId !== '') {
            $parentMsg = $this->entityManager->getEntityById('TeamChatMessage', $replyToId);
            if ($parentMsg && !$parentMsg->get('deleted') && (string) $parentMsg->get('channelId') === (string) $channel->getId()) {
                $replyToPreview = $parentMsg->get('isDeleted')
                    ? 'Message deleted'
                    : $this->chatService->normalizePreview((string) ($parentMsg->get('body') ?? ''));
                $replyToSenderName = (string) ($parentMsg->get('senderName') ?? 'User');
            } else {
                $replyToId = '';
            }
        }

        $relType = $this->chatService->validateRelatedEntityType((string) ($data->relatedEntityType ?? ''));
        $relId = '';
        $relName = '';
        if ($relType !== '') {
            $candidateId = trim((string) ($data->relatedEntityId ?? ''));
            if ($candidateId !== '' && preg_match('/^[A-Za-z0-9_-]{1,64}$/', $candidateId)) {
                $relId = $candidateId;
                $relName = $this->chatService->truncate(trim((string) ($data->relatedEntityName ?? '')), 180);
                if ($relName === '') {
                    $relName = $relType;
                }
            } else {
                $relType = '';
            }
        }

        $now = gmdate('Y-m-d H:i:s');
        $senderName = $this->chatService->getUserDisplayName($this->user);

        $msg = $this->entityManager->getNewEntity('TeamChatMessage');
        $msg->set([
            'channelId' => $channel->getId(),
            'senderId' => $this->user->getId(),
            'senderName' => $senderName,
            'body' => $body,
            'messageType' => 'text',
            'replyToMessageId' => $replyToId !== '' ? $replyToId : null,
            'replyToPreview' => $replyToPreview !== '' ? $replyToPreview : null,
            'replyToSenderName' => $replyToSenderName !== '' ? $replyToSenderName : null,
            'relatedEntityType' => $relType !== '' ? $relType : null,
            'relatedEntityId' => $relId !== '' ? $relId : null,
            'relatedEntityName' => $relName !== '' ? $relName : null,
            'isEdited' => false,
            'isDeleted' => false,
        ]);
        $this->entityManager->saveEntity($msg, [SaveOption::SILENT => true]);

        $preview = $this->chatService->normalizePreview($body);
        $channel->set([
            'lastMessageAt' => $now,
            'lastMessagePreview' => $preview,
            'lastMessageById' => (string) $this->user->getId(),
            'lastMessageByName' => $senderName,
        ]);
        $this->entityManager->saveEntity($channel, [SaveOption::SILENT => true]);

        $member->set('lastReadAt', $now);
        $this->entityManager->saveEntity($member, [SaveOption::SILENT => true]);

        try {
            $pushClass = 'Espo\\\\Modules\\\\${moduleName}\\\\Classes\\\\WebPushService';
            if (class_exists($pushClass)) {
                $members = $this->entityManager->getRDBRepository('TeamChatMember')
                    ->where(['channelId' => $channel->getId()])
                    ->limit(0, 100)
                    ->find();
                $recipients = [];
                $myId = (string) ($this->user->getId() ?? '');
                foreach ($members as $m) {
                    $uid = (string) ($m->get('userId') ?? '');
                    if ($uid !== '' && $uid !== $myId) {
                        $recipients[] = $uid;
                    }
                }
                if (!empty($recipients)) {
                    $pushService = $this->injectableFactory->create($pushClass);
                    $chType = (string) ($channel->get('channelType') ?? 'direct');
                    $channelName = trim((string) ($channel->get('name') ?? ''));
                    if ($chType === 'broadcast') {
                        $pushTitle = '📢 ' . ($channelName !== '' ? $channelName : 'Announcement') . ' · ' . $senderName;
                    } elseif ($chType === 'group' && $channelName !== '') {
                        $pushTitle = $channelName . ' · ' . $senderName;
                    } else {
                        $pushTitle = $senderName;
                    }
                    $pushService->sendToUsers($recipients, [
                        'title' => $pushTitle,
                        'body' => $preview !== '' ? $preview : 'New chat message',
                        'url' => '/#TeamChat',
                        'tag' => 'teamchat-' . (string) $channel->getId(),
                    ]);
                }
            }
        } catch (Throwable $e) {
            // Never block chat delivery if push dispatch fails
        }

        return ResponseComposer::json([
            'message' => $this->chatService->serializeMessage($msg),
            'serverTime' => $now,
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/MarkRead.php`,
    language: 'php',
    summary: 'Marks all messages in a channel as read for the authenticated member.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class MarkRead implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $channelId = (string) ($request->getRouteParam('id') ?? '');
        $ctx = $this->chatService->requireMembership($channelId, $this->user);
        $member = $ctx['member'];

        $now = gmdate('Y-m-d H:i:s');
        $member->set('lastReadAt', $now);
        $this->entityManager->saveEntity($member, [SaveOption::SILENT => true]);

        return ResponseComposer::json([
            'ok' => true,
            'lastReadAt' => $now,
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/EditMessage.php`,
    language: 'php',
    summary: 'Allows a message sender to edit their own chat message.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class EditMessage implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $this->chatService->requireChatUser($this->user);
        $messageId = trim((string) ($request->getRouteParam('id') ?? ''));
        $msg = $this->entityManager->getEntityById('TeamChatMessage', $messageId);
        if (!$msg || $msg->get('deleted') || $msg->get('isDeleted') || $msg->get('messageType') !== 'text') {
            throw new NotFound('Message not found.');
        }

        $this->chatService->requireMembership((string) $msg->get('channelId'), $this->user);

        if ((string) $msg->get('senderId') !== (string) $this->user->getId()) {
            throw new Forbidden('You can only edit your own messages.');
        }

        $data = $request->getParsedBody();
        $body = trim((string) ($data->body ?? ''));
        if ($body === '') {
            throw new BadRequest('Message cannot be empty.');
        }
        $body = $this->chatService->truncate($body, ChatService::MAX_MESSAGE_LENGTH);

        $msg->set([
            'body' => $body,
            'isEdited' => true,
            'editedAt' => gmdate('Y-m-d H:i:s'),
        ]);
        $this->entityManager->saveEntity($msg, [SaveOption::SILENT => true]);

        return ResponseComposer::json([
            'message' => $this->chatService->serializeMessage($msg),
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/DeleteMessage.php`,
    language: 'php',
    summary: 'Soft-deletes a message when requested by its sender or a group admin.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class DeleteMessage implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $this->chatService->requireChatUser($this->user);
        $messageId = trim((string) ($request->getRouteParam('id') ?? ''));
        $msg = $this->entityManager->getEntityById('TeamChatMessage', $messageId);
        if (!$msg || $msg->get('deleted') || $msg->get('messageType') !== 'text') {
            throw new NotFound('Message not found.');
        }

        $ctx = $this->chatService->requireMembership((string) $msg->get('channelId'), $this->user);
        $isOwner = (string) $msg->get('senderId') === (string) $this->user->getId();
        $isGroupAdmin = $ctx['channel']->get('channelType') === 'group' && (string) ($ctx['member']->get('role') ?? '') === 'admin';

        if (!$isOwner && !$isGroupAdmin) {
            throw new Forbidden('You can only delete your own messages.');
        }

        $msg->set([
            'body' => '[deleted]',
            'isDeleted' => true,
            'relatedEntityType' => null,
            'relatedEntityId' => null,
            'relatedEntityName' => null,
        ]);
        $this->entityManager->saveEntity($msg, [SaveOption::SILENT => true]);

        return ResponseComposer::json([
            'message' => $this->chatService->serializeMessage($msg),
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/Broadcast.php`,
    language: 'php',
    summary: 'Allows admins and permitted users to send a broadcast announcement to all active internal users or a selected subset, triggering unread badges and background Web Push.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\InjectableFactory;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};
use Throwable;

class Broadcast implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private InjectableFactory $injectableFactory,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $this->chatService->requireBroadcaster($this->user);

        $data = $request->getParsedBody();
        $body = trim((string) ($data->body ?? ''));
        if ($body === '') {
            throw new BadRequest('Broadcast message cannot be empty.');
        }
        $body = $this->chatService->truncate($body, ChatService::MAX_MESSAGE_LENGTH);

        $title = trim((string) ($data->title ?? ''));
        if ($title === '') {
            $title = 'Team Announcement';
        }
        $title = $this->chatService->truncate($title, 100);

        $audience = ((string) ($data->audience ?? 'all')) === 'selected' ? 'selected' : 'all';
        $myId = (string) ($this->user->getId() ?? '');
        $senderName = $this->chatService->getUserDisplayName($this->user);

        $recipientIds = [];
        if ($audience === 'all') {
            $allUsers = $this->entityManager->getRDBRepository('User')
                ->where([
                    'isActive' => true,
                    'deleted' => false,
                    'type' => ['regular', 'admin', 'super-admin'],
                ])
                ->limit(0, 500)
                ->find();
            foreach ($allUsers as $u) {
                $uid = (string) ($u->getId() ?? '');
                if ($uid !== '' && $uid !== $myId) {
                    $recipientIds[$uid] = true;
                }
            }
        } else {
            $rawIds = $data->recipientIds ?? [];
            if (!is_array($rawIds) || count($rawIds) === 0) {
                throw new BadRequest('Select at least one recipient for the broadcast.');
            }
            foreach ($rawIds as $rawId) {
                $uid = trim((string) $rawId);
                if ($uid === '' || $uid === $myId || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $uid)) {
                    continue;
                }
                $target = $this->entityManager->getEntityById('User', $uid);
                if ($target instanceof User && $this->chatService->canUseChat($target)) {
                    $recipientIds[$uid] = true;
                }
            }
        }

        $finalRecipientIds = array_keys($recipientIds);
        if (count($finalRecipientIds) === 0) {
            throw new BadRequest('No eligible active recipients found.');
        }

        $now = gmdate('Y-m-d H:i:s');
        $preview = $this->chatService->normalizePreview($body);
        $desc = $audience === 'all'
            ? 'Broadcast to all users (' . count($finalRecipientIds) . ') by ' . $senderName
            : 'Broadcast to ' . count($finalRecipientIds) . ' selected user(s) by ' . $senderName;

        $channel = $this->entityManager->getNewEntity('TeamChatChannel');
        $channel->set([
            'name' => $title,
            'channelType' => 'broadcast',
            'description' => $desc,
            'lastMessageAt' => $now,
            'lastMessagePreview' => $preview,
            'lastMessageById' => $myId,
            'lastMessageByName' => $senderName,
            'isArchived' => false,
        ]);
        $this->entityManager->saveEntity($channel, [SaveOption::SILENT => true]);

        $senderMember = $this->entityManager->getNewEntity('TeamChatMember');
        $senderMember->set([
            'channelId' => $channel->getId(),
            'userId' => $myId,
            'role' => 'admin',
            'lastReadAt' => $now,
            'joinedAt' => $now,
        ]);
        $this->entityManager->saveEntity($senderMember, [SaveOption::SILENT => true]);

        foreach ($finalRecipientIds as $uid) {
            $m = $this->entityManager->getNewEntity('TeamChatMember');
            $m->set([
                'channelId' => $channel->getId(),
                'userId' => $uid,
                'role' => 'member',
                'lastReadAt' => null,
                'joinedAt' => $now,
            ]);
            $this->entityManager->saveEntity($m, [SaveOption::SILENT => true]);
        }

        $msg = $this->entityManager->getNewEntity('TeamChatMessage');
        $msg->set([
            'channelId' => $channel->getId(),
            'senderId' => $myId,
            'senderName' => $senderName,
            'body' => $body,
            'messageType' => 'text',
            'isEdited' => false,
            'isDeleted' => false,
        ]);
        $this->entityManager->saveEntity($msg, [SaveOption::SILENT => true]);

        try {
            $pushClass = 'Espo\\\\Modules\\\\${moduleName}\\\\Classes\\\\WebPushService';
            if (class_exists($pushClass)) {
                $pushService = $this->injectableFactory->create($pushClass);
                $pushService->sendToUsers($finalRecipientIds, [
                    'title' => '📢 ' . $title . ' · ' . $senderName,
                    'body' => $preview !== '' ? $preview : 'New broadcast announcement',
                    'url' => '/#TeamChat',
                    'tag' => 'broadcast-' . (string) $channel->getId(),
                ]);
            }
        } catch (Throwable $e) {
            // Never fail broadcast creation if push delivery fails
        }

        return ResponseComposer::json([
            'channelId' => (string) $channel->getId(),
            'recipientCount' => count($finalRecipientIds),
            'message' => $this->chatService->serializeMessage($msg),
            'serverTime' => $now,
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/AdminOverview.php`,
    language: 'php',
    summary: 'Admin-only overview of Team Chat status, usage counts, and broadcast permission allow-list.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class AdminOverview implements Action
{
    public function __construct(
        private ChatService $chatService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->user->isAdmin()) {
            throw new Forbidden('Administrator access required.');
        }

        $groupCount = (int) $this->entityManager
            ->getRDBRepository('TeamChatChannel')
            ->where(['channelType' => 'group', 'deleted' => false, 'isArchived' => false])
            ->count();

        $dmCount = (int) $this->entityManager
            ->getRDBRepository('TeamChatChannel')
            ->where(['channelType' => 'direct', 'deleted' => false, 'isArchived' => false])
            ->count();

        $broadcastCount = (int) $this->entityManager
            ->getRDBRepository('TeamChatChannel')
            ->where(['channelType' => 'broadcast', 'deleted' => false, 'isArchived' => false])
            ->count();

        $messageCount = (int) $this->entityManager
            ->getRDBRepository('TeamChatMessage')
            ->where(['deleted' => false, 'isDeleted' => false, 'messageType' => 'text'])
            ->count();

        $users = [];
        $allUsers = $this->entityManager->getRDBRepository('User')
            ->where([
                'isActive' => true,
                'deleted' => false,
                'type' => ['regular', 'admin', 'super-admin'],
            ])
            ->order('name', 'ASC')
            ->limit(0, 200)
            ->find();

        foreach ($allUsers as $u) {
            if ($u instanceof User) {
                $users[] = [
                    'id' => (string) $u->getId(),
                    'name' => $this->chatService->getUserDisplayName($u),
                    'userName' => (string) ($u->get('userName') ?? ''),
                    'isAdmin' => $u->isAdmin(),
                ];
            }
        }

        return ResponseComposer::json([
            'enabled' => $this->chatService->isFeatureEnabled(),
            'groupCount' => $groupCount,
            'dmCount' => $dmCount,
            'broadcastCount' => $broadcastCount,
            'messageCount' => $messageCount,
            'broadcastUserIds' => $this->chatService->getAllowedBroadcastUserIds(),
            'users' => $users,
        ]);
    }
}
`,
  });

  files.push({
    path: `${apiBase}/AdminSaveSettings.php`,
    language: 'php',
    summary: 'Admin-only endpoint to enable/disable internal Team Chat and configure which non-admin users may send broadcasts.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\DataManager;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Utils\\Config\\ConfigWriter;
use Espo\\Entities\\User;

class AdminSaveSettings implements Action
{
    public function __construct(
        private ConfigWriter $configWriter,
        private DataManager $dataManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->user->isAdmin()) {
            throw new Forbidden('Administrator access required.');
        }

        $data = $request->getParsedBody();
        $enabled = (bool) ($data->enabled ?? true);

        $rawBroadcastIds = $data->broadcastUserIds ?? null;
        $cleanBroadcastIds = null;
        if (is_array($rawBroadcastIds)) {
            $dedup = [];
            foreach ($rawBroadcastIds as $id) {
                $s = trim((string) $id);
                if ($s !== '' && preg_match('/^[A-Za-z0-9_-]{1,64}$/', $s)) {
                    $dedup[$s] = true;
                }
            }
            $cleanBroadcastIds = array_keys($dedup);
        }

        $this->configWriter->set('teamChatEnabled', $enabled);
        if ($cleanBroadcastIds !== null) {
            $this->configWriter->set('teamChatBroadcastUserIds', $cleanBroadcastIds);
        }
        $this->configWriter->save();
        $this->dataManager->clearCache();

        return ResponseComposer::json([
            'ok' => true,
            'enabled' => $enabled,
            'broadcastUserIds' => $cleanBroadcastIds ?? [],
        ]);
    }
}
`,
  });

  // 8. Frontend Navbar View (Team Chat & Groups drawer)
  files.push({
    path: `files/client/custom/src/views/${kebabModule}/site/navbar/team-chat.js`,
    language: 'javascript',
    summary: 'Navbar Team Chat button with live unread badge and full in-CRM Direct Messages & Chat Groups workspace.',
    content: buildTeamChatNavbarView({
      kebabModule,
      projectEntity,
      projectLabelSingular,
      taskEntity,
      taskLabelSingular,
      allowedLinkEntities,
    }),
  });

  // 9. Admin Settings View
  files.push({
    path: `files/client/custom/src/views/${kebabModule}/admin/team-chat-settings.js`,
    language: 'javascript',
    summary: 'Admin panel to enable or disable internal Team Chat and view aggregate group/message counts.',
    content: buildTeamChatAdminView(kebabModule),
  });

  return files;
}

function buildTeamChatNavbarView(opts: {
  kebabModule: string;
  projectEntity: string;
  projectLabelSingular: string;
  taskEntity: string;
  taskLabelSingular: string;
  allowedLinkEntities: string[];
}): string {
  const { kebabModule, projectEntity, projectLabelSingular, taskEntity, taskLabelSingular, allowedLinkEntities } = opts;
  const viewId = `custom:views/${kebabModule}/site/navbar/team-chat`;
  const linkEntitiesJson = JSON.stringify(allowedLinkEntities);
  const projectEntityJson = JSON.stringify(projectEntity);
  const projectLabelJson = JSON.stringify(projectLabelSingular);
  const taskEntityJson = JSON.stringify(taskEntity);
  const taskLabelJson = JSON.stringify(taskLabelSingular);

  return `define('${viewId}', ['view'], (View) => {
    const LINK_ENTITIES = ${linkEntitiesJson};
    const PROJECT_ENTITY = ${projectEntityJson};
    const PROJECT_LABEL = ${projectLabelJson};
    const TASK_ENTITY = ${taskEntityJson};
    const TASK_LABEL = ${taskLabelJson};

    return class extends View {
        templateContent =
            '<a href="javascript:" role="button" tabindex="0" class="nav-link team-chat-navbar-btn" data-action="openTeamChat" title="Team Chat &amp; Groups" style="position:relative;">' +
                '<span class="fas fa-comments"></span>' +
                '<span class="team-chat-nav-badge" style="display:none;position:absolute;top:4px;right:2px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#ef4444;color:#fff;font-size:10px;font-weight:700;line-height:16px;text-align:center;">0</span>' +
            '</a>';

        events = {
            'click [data-action="openTeamChat"]': function (e) {
                e.preventDefault();
                this.openDrawer();
            },
        };

        setup() {
            super.setup();
            this._isOpen = false;
            this._enabled = true;
            this._currentUser = null;
            this._channels = [];
            this._users = [];
            this._unreadTotal = 0;
            this._activeChannelId = '';
            this._messagesByChannel = {};
            this._hasMoreByChannel = {};
            this._searchQuery = '';
            this._mode = 'chat'; // chat | newGroup | newDm | newBroadcast | groupInfo
            this._replyTo = null;
            this._editingMsgId = '';
            this._attachedRecord = null;
            this._showAttachPicker = false;
            this._attachEntity = PROJECT_ENTITY;
            this._attachResults = [];
            this._attachSearch = '';
            this._projectOptions = [];
            this._loading = false;
            this._loadingMessages = false;
            this._sending = false;
            this._error = '';
            this._pollTimer = null;
            this._unreadTimer = null;
            this._lastServerTime = '';
            this._newGroupName = '';
            this._newGroupDesc = '';
            this._newGroupProjectId = '';
            this._newGroupMemberIds = {};
            this._bcTitle = '';
            this._bcBody = '';
            this._bcAudience = 'all';
            this._bcRecipientIds = {};
            this._bcSearch = '';
            this._dmSearch = '';
            this._memberAddSearch = '';
            this._mobileShowMain = false;
            this._visibilityHandler = () => {
                if (!document.hidden) {
                    this.pollUnread();
                    if (this._isOpen && this._activeChannelId) {
                        this.pollActiveMessages();
                    }
                }
            };
        }

        ensureFloatingStyles() {
            if ($('#espo-team-chat-styles').length > 0) return;
            const css =
                '#espo-team-chat-fab:hover{background:#1d4ed8 !important;transform:translateY(-1px);}' +
                '.tc-mobile-back,.tc-mobile-close{display:none;}' +
                '.tc-msg-bubble-wrap{max-width:78%;}' +
                '@media (max-width:640px){' +
                    '#espo-team-chat-fab{right:14px !important;padding:9px 12px !important;}' +
                    '#espo-team-chat-fab.tc-fab-stacked{bottom:max(64px, calc(env(safe-area-inset-bottom,16px) + 48px)) !important;}' +
                    '#espo-team-chat-fab.tc-fab-solo{bottom:max(16px, env(safe-area-inset-bottom,16px)) !important;}' +
                '}' +
                '@media (max-width:720px){' +
                    '#espo-team-chat-overlay{padding:0 !important;align-items:stretch !important;justify-content:stretch !important;}' +
                    '#espo-team-chat-overlay .tc-dialog{width:100vw !important;max-width:100vw !important;height:100dvh !important;max-height:100dvh !important;border-radius:0 !important;border:none !important;box-shadow:none !important;}' +
                    '#espo-team-chat-overlay .tc-sidebar{width:100% !important;max-width:100% !important;min-width:0 !important;border-right:none !important;}' +
                    '#espo-team-chat-overlay:not(.tc-show-main) .tc-main{display:none !important;}' +
                    '#espo-team-chat-overlay.tc-show-main .tc-sidebar{display:none !important;}' +
                    '#espo-team-chat-overlay.tc-show-main .tc-main{width:100% !important;display:flex !important;}' +
                    '#espo-team-chat-overlay .tc-mobile-back,#espo-team-chat-overlay .tc-mobile-close{display:inline-flex !important;align-items:center;justify-content:center;flex-shrink:0;}' +
                    '#espo-team-chat-overlay .tc-header{padding:10px 12px !important;padding-top:max(10px, env(safe-area-inset-top,10px)) !important;gap:8px !important;}' +
                    '#espo-team-chat-overlay .tc-sidebar-top{padding-top:max(12px, env(safe-area-inset-top,12px)) !important;}' +
                    '#espo-team-chat-overlay .tc-messages{padding:12px 10px !important;}' +
                    '#espo-team-chat-overlay .tc-msg-bubble-wrap{max-width:88% !important;}' +
                    '#espo-team-chat-overlay .tc-composer-wrap{padding:8px 10px max(10px, env(safe-area-inset-bottom,10px)) !important;}' +
                    '#espo-team-chat-overlay .tc-input,#espo-team-chat-overlay .tc-search,#espo-team-chat-overlay .tc-dm-search,#espo-team-chat-overlay .tc-grp-name,#espo-team-chat-overlay .tc-grp-desc,#espo-team-chat-overlay .tc-attach-search{font-size:16px !important;}' +
                    '#espo-team-chat-overlay .tc-composer-hint{display:none !important;}' +
                    '#espo-team-chat-overlay .tc-send-label{display:none !important;}' +
                    '#espo-team-chat-overlay .tc-send{min-width:40px;height:38px;}' +
                    '#espo-team-chat-overlay .tc-toggle-attach{min-width:38px;height:38px;}' +
                    '#espo-team-chat-overlay .tc-members-label{display:none !important;}' +
                    '#espo-team-chat-overlay .tc-project-chip{max-width:140px;overflow:hidden;text-overflow:ellipsis;}' +
                '}';
            $('head').append('<style id="espo-team-chat-styles">' + css + '</style>');
        }

        ensureFloatingButton() {
            this.ensureFloatingStyles();
            let $fab = $('#espo-team-chat-fab');
            if ($fab.length === 0) {
                $fab = $(
                    '<button id="espo-team-chat-fab" type="button" aria-label="Open Team Chat &amp; Groups" ' +
                    'style="position:fixed;bottom:22px;right:22px;z-index:1049;display:inline-flex;align-items:center;gap:8px;padding:10px 14px;' +
                    'background:#2563eb;color:#ffffff;border:1px solid rgba(255,255,255,0.2);border-radius:10px;font-size:12px;font-weight:600;' +
                    'box-shadow:0 10px 25px rgba(37,99,235,0.3);cursor:pointer;line-height:1;transition:transform 0.12s ease,background 0.12s ease;">' +
                        '<span class="fas fa-comments" style="font-size:14px;"></span>' +
                        '<span>Team Chat</span>' +
                        '<span class="tc-fab-badge" style="display:none;min-width:17px;height:17px;padding:0 5px;border-radius:999px;background:#ef4444;color:#ffffff;font-size:10px;font-weight:700;line-height:17px;text-align:center;">0</span>' +
                    '</button>'
                );
                $fab.on('click', (e) => {
                    e.preventDefault();
                    this.openDrawer();
                });
                $('body').append($fab);
            }
            this.syncFloatingButton();
            return $fab;
        }

        syncFloatingButton() {
            const $fab = $('#espo-team-chat-fab');
            if ($fab.length === 0) return;
            const hasBotFab = $('#espo-crm-assistant-fab').length > 0;
            $fab.toggleClass('tc-fab-stacked', hasBotFab);
            $fab.toggleClass('tc-fab-solo', !hasBotFab);
            $fab.css('bottom', hasBotFab ? '68px' : '22px');
            if (this._isOpen || !this._enabled) {
                $fab.hide();
            } else {
                $fab.css('display', 'inline-flex');
            }
        }

        afterRender() {
            super.afterRender();
            this.ensureFloatingButton();
            this.updateBadge();
            this.startUnreadPolling();
            document.removeEventListener('visibilitychange', this._visibilityHandler);
            document.addEventListener('visibilitychange', this._visibilityHandler);
            setTimeout(() => this.syncFloatingButton(), 350);
        }

        onRemove() {
            this.stopTimers();
            document.removeEventListener('visibilitychange', this._visibilityHandler);
            $('#espo-team-chat-overlay').remove();
            $('#espo-team-chat-fab').remove();
            $('#espo-team-chat-styles').remove();
            if (super.onRemove) {
                super.onRemove();
            }
        }

        stopTimers() {
            if (this._pollTimer) {
                clearInterval(this._pollTimer);
                this._pollTimer = null;
            }
            if (this._unreadTimer) {
                clearInterval(this._unreadTimer);
                this._unreadTimer = null;
            }
        }

        startUnreadPolling() {
            if (this._unreadTimer) clearInterval(this._unreadTimer);
            this.pollUnread();
            this._unreadTimer = setInterval(() => {
                if (!document.hidden && !this._isOpen) {
                    this.pollUnread();
                }
            }, 12000);
        }

        startThreadPolling() {
            if (this._pollTimer) clearInterval(this._pollTimer);
            this._pollTimer = setInterval(() => {
                if (!document.hidden && this._isOpen && this._activeChannelId && this._mode === 'chat') {
                    this.pollActiveMessages();
                }
            }, 3500);
        }

        esc(val) {
            return this.getHelper().escapeString(String(val === undefined || val === null ? '' : val));
        }

        initials(name) {
            const parts = String(name || '?').trim().split(/\\s+/).filter(Boolean);
            if (parts.length === 0) return '?';
            if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
            return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
        }

        avatarColor(seed) {
            const palette = ['#2563eb', '#0891b2', '#7c3aed', '#059669', '#d97706', '#dc2626', '#4f46e5', '#0d9488'];
            let h = 0;
            const s = String(seed || 'u');
            for (let i = 0; i < s.length; i++) {
                h = ((h << 5) - h) + s.charCodeAt(i);
                h |= 0;
            }
            return palette[Math.abs(h) % palette.length];
        }

        formatTime(iso) {
            if (!iso) return '';
            const safe = String(iso).replace(' ', 'T');
            const d = new Date(safe.endsWith('Z') ? safe : safe + 'Z');
            if (isNaN(d.getTime())) return '';
            const now = new Date();
            const sameDay = d.toDateString() === now.toDateString();
            if (sameDay) {
                return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            }
            return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
        }

        formatClock(iso) {
            if (!iso) return '';
            const safe = String(iso).replace(' ', 'T');
            const d = new Date(safe.endsWith('Z') ? safe : safe + 'Z');
            if (isNaN(d.getTime())) return '';
            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }

        formatDayLabel(iso) {
            if (!iso) return '';
            const safe = String(iso).replace(' ', 'T');
            const d = new Date(safe.endsWith('Z') ? safe : safe + 'Z');
            if (isNaN(d.getTime())) return '';
            const now = new Date();
            if (d.toDateString() === now.toDateString()) return 'Today';
            const y = new Date(now);
            y.setDate(now.getDate() - 1);
            if (d.toDateString() === y.toDateString()) return 'Yesterday';
            return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
        }

        safeEntityHref(entityType, entityId) {
            if (!entityType || !entityId) return '#';
            if (!/^[A-Z][A-Za-z0-9]{1,50}$/.test(String(entityType))) return '#';
            return '#' + encodeURIComponent(String(entityType)) + '/view/' + encodeURIComponent(String(entityId));
        }

        updateBadge() {
            const n = this._unreadTotal || 0;
            const label = n > 99 ? '99+' : String(n);
            const $navBadge = this.$el.find('.team-chat-nav-badge');
            const $fabBadge = $('#espo-team-chat-fab .tc-fab-badge');
            if (n > 0) {
                if ($navBadge.length) $navBadge.text(label).show();
                if ($fabBadge.length) $fabBadge.text(label).show();
            } else {
                if ($navBadge.length) $navBadge.hide();
                if ($fabBadge.length) $fabBadge.hide();
            }
            this.syncFloatingButton();
        }

        async pollUnread() {
            try {
                const res = await Espo.Ajax.getRequest('TeamChat/unread');
                this._enabled = res && res.enabled !== false;
                this._unreadTotal = (res && res.unreadTotal) || 0;
                this.updateBadge();
                if (this._isOpen && res && res.unreadByChannel) {
                    let changed = false;
                    this._channels.forEach((ch) => {
                        const next = res.unreadByChannel[ch.id] || 0;
                        if (ch.unreadCount !== next) {
                            ch.unreadCount = next;
                            changed = true;
                        }
                    });
                    if (changed) this.renderSidebar();
                }
            } catch (err) {
                console.error('[TeamChat] unread poll failed:', err);
            }
        }

        setMobilePane(showMain) {
            this._mobileShowMain = Boolean(showMain);
            const $overlay = $('#espo-team-chat-overlay');
            if ($overlay.length) {
                $overlay.toggleClass('tc-show-main', this._mobileShowMain);
            }
        }

        ensureOverlay() {
            let $overlay = $('#espo-team-chat-overlay');
            if ($overlay.length > 0) return $overlay;

            $overlay = $(
                '<div id="espo-team-chat-overlay" style="display:none;position:fixed;inset:0;z-index:1065;background:rgba(15,23,42,0.48);align-items:center;justify-content:center;padding:12px;">' +
                    '<div class="tc-dialog" role="dialog" aria-modal="true" aria-label="Team Chat &amp; Groups" style="width:100%;max-width:1060px;height:min(88vh,740px);background:var(--panel-bg,#ffffff);color:var(--text-color,#1e293b);border:1px solid var(--panel-border-color,#cbd5e1);border-radius:12px;box-shadow:0 24px 60px rgba(15,23,42,0.3);display:flex;overflow:hidden;">' +
                        '<aside class="tc-sidebar" style="width:290px;max-width:38%;min-width:210px;border-right:1px solid var(--panel-border-color,#e2e8f0);display:flex;flex-direction:column;background:var(--gray-lighter,#f8fafc);min-height:0;"></aside>' +
                        '<main class="tc-main" style="flex:1;min-width:0;display:flex;flex-direction:column;min-height:0;background:var(--panel-bg,#ffffff);"></main>' +
                    '</div>' +
                '</div>'
            );

            $('body').append($overlay);
            $overlay.on('click', (e) => {
                if (e.target === $overlay[0]) {
                    this.closeDrawer();
                }
            });
            return $overlay;
        }

        async openDrawer() {
            this._isOpen = true;
            this._error = '';
            this.syncFloatingButton();
            const isMobile = window.innerWidth <= 720;
            this.setMobilePane(!isMobile && Boolean(this._activeChannelId));
            const $overlay = this.ensureOverlay();
            $overlay.toggleClass('tc-show-main', this._mobileShowMain);
            $overlay.css('display', 'flex');
            this.renderShell();
            await this.loadBootstrap(true);
            this.startThreadPolling();
        }

        closeDrawer() {
            this._isOpen = false;
            if (this._pollTimer) {
                clearInterval(this._pollTimer);
                this._pollTimer = null;
            }
            $('#espo-team-chat-overlay').hide();
            this.syncFloatingButton();
            this.pollUnread();
        }

        async loadBootstrap(selectFirst) {
            this._loading = true;
            this.renderSidebar();
            try {
                const res = await Espo.Ajax.getRequest('TeamChat/bootstrap');
                this._enabled = res && res.enabled !== false;
                this._currentUser = (res && res.currentUser) || null;
                this._channels = (res && Array.isArray(res.channels)) ? res.channels : [];
                this._users = (res && Array.isArray(res.users)) ? res.users : [];
                this._unreadTotal = (res && res.unreadTotal) || 0;
                this._error = '';
                this.updateBadge();

                if (selectFirst && !this._activeChannelId && this._channels.length > 0) {
                    this._activeChannelId = this._channels[0].id;
                }
                if (this._activeChannelId) {
                    const exists = this._channels.some((c) => c.id === this._activeChannelId);
                    if (!exists) {
                        this._activeChannelId = this._channels[0] ? this._channels[0].id : '';
                    }
                }
                this.renderShell();
                if (this._activeChannelId && this._mode === 'chat') {
                    await this.loadMessages(this._activeChannelId, false);
                }
            } catch (err) {
                console.error('[TeamChat] bootstrap failed:', err);
                this._error = (err && err.message) || 'Unable to load Team Chat.';
                this.renderShell();
            } finally {
                this._loading = false;
                this.renderSidebar();
            }
        }

        async loadProjectOptions() {
            if (this._projectOptions.length > 0) return;
            try {
                const res = await Espo.Ajax.getRequest(PROJECT_ENTITY, {
                    maxSize: 50,
                    orderBy: 'modifiedAt',
                    order: 'desc',
                    select: 'id,name',
                });
                this._projectOptions = (res && Array.isArray(res.list)) ? res.list : [];
            } catch (err) {
                console.error('[TeamChat] failed to load project options:', err);
                this._projectOptions = [];
            }
        }

        getActiveChannel() {
            return this._channels.find((c) => c.id === this._activeChannelId) || null;
        }

        async selectChannel(channelId) {
            if (!channelId) return;
            this._activeChannelId = channelId;
            this._mode = 'chat';
            this._replyTo = null;
            this._editingMsgId = '';
            this._attachedRecord = null;
            this._showAttachPicker = false;
            this.setMobilePane(true);
            this.renderShell();
            await this.loadMessages(channelId, false);
        }

        async loadMessages(channelId, loadOlder) {
            if (!channelId) return;
            this._loadingMessages = !loadOlder;
            if (!loadOlder) this.renderMain();
            try {
                const existing = this._messagesByChannel[channelId] || [];
                const params = { limit: 60, markRead: '1' };
                if (loadOlder && existing.length > 0) {
                    params.before = existing[0].createdAt;
                }
                const res = await Espo.Ajax.getRequest('TeamChat/channels/' + encodeURIComponent(channelId) + '/messages', params);
                const fetched = (res && Array.isArray(res.messages)) ? res.messages : [];
                this._lastServerTime = (res && res.serverTime) || this._lastServerTime;
                this._hasMoreByChannel[channelId] = Boolean(res && res.hasMore);

                if (loadOlder) {
                    const seen = {};
                    existing.forEach((m) => { seen[m.id] = true; });
                    const merged = fetched.filter((m) => !seen[m.id]).concat(existing);
                    this._messagesByChannel[channelId] = merged;
                } else {
                    this._messagesByChannel[channelId] = fetched;
                }

                const ch = this._channels.find((c) => c.id === channelId);
                if (ch && ch.unreadCount > 0) {
                    this._unreadTotal = Math.max(0, this._unreadTotal - ch.unreadCount);
                    ch.unreadCount = 0;
                    this.updateBadge();
                    this.renderSidebar();
                }
            } catch (err) {
                console.error('[TeamChat] loadMessages failed:', err);
                this._error = (err && err.message) || 'Could not load messages.';
            } finally {
                this._loadingMessages = false;
                if (this._activeChannelId === channelId && this._mode === 'chat') {
                    this.renderMain(!loadOlder);
                }
            }
        }

        async pollActiveMessages() {
            const cid = this._activeChannelId;
            if (!cid || this._sending) return;
            try {
                // Refresh channel list gently for previews & unread badges on other channels
                const boot = await Espo.Ajax.getRequest('TeamChat/bootstrap');
                if (boot && Array.isArray(boot.channels)) {
                    this._channels = boot.channels;
                    this._unreadTotal = boot.unreadTotal || 0;
                    this.updateBadge();
                    this.renderSidebar();
                }

                const res = await Espo.Ajax.getRequest('TeamChat/channels/' + encodeURIComponent(cid) + '/messages', {
                    limit: 60,
                    markRead: '1',
                });
                const fetched = (res && Array.isArray(res.messages)) ? res.messages : [];
                const prev = this._messagesByChannel[cid] || [];
                const prevSig = prev.map((m) => m.id + ':' + (m.isEdited ? '1' : '0') + ':' + (m.isDeleted ? '1' : '0')).join('|');
                const nextSig = fetched.map((m) => m.id + ':' + (m.isEdited ? '1' : '0') + ':' + (m.isDeleted ? '1' : '0')).join('|');
                if (prevSig !== nextSig && this._activeChannelId === cid && this._mode === 'chat') {
                    const $list = $('#espo-team-chat-overlay .tc-messages');
                    const nearBottom = !$list.length || ($list[0].scrollHeight - $list.scrollTop() - $list.outerHeight() < 120);
                    this._messagesByChannel[cid] = fetched;
                    this.renderMessagesOnly(nearBottom);
                }
            } catch (err) {
                console.error('[TeamChat] active poll failed:', err);
            }
        }

        renderShell() {
            this.renderSidebar();
            this.renderMain(true);
        }

        renderSidebar() {
            const $side = $('#espo-team-chat-overlay .tc-sidebar');
            if (!$side.length) return;

            const q = this._searchQuery.trim().toLowerCase();
            const broadcasts = this._channels.filter((c) => c.channelType === 'broadcast' && (!q || (c.name || '').toLowerCase().includes(q) || (c.lastMessagePreview || '').toLowerCase().includes(q)));
            const groups = this._channels.filter((c) => c.channelType === 'group' && (!q || (c.name || '').toLowerCase().includes(q) || (c.projectName || '').toLowerCase().includes(q)));
            const dms = this._channels.filter((c) => c.channelType === 'direct' && (!q || (c.name || '').toLowerCase().includes(q)));
            const canBroadcast = Boolean(this._currentUser && this._currentUser.canBroadcast);

            const renderItem = (c) => {
                const active = c.id === this._activeChannelId && this._mode === 'chat';
                const unread = c.unreadCount || 0;
                const badge = unread > 0
                    ? '<span style="min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#ef4444;color:#fff;font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + (unread > 99 ? '99+' : unread) + '</span>'
                    : '';
                const icon = c.channelType === 'broadcast'
                    ? '<span style="width:32px;height:32px;border-radius:8px;background:#d97706;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;"><span class="fas fa-bullhorn"></span></span>'
                    : (c.channelType === 'group'
                        ? '<span style="width:32px;height:32px;border-radius:8px;background:' + this.avatarColor(c.id) + ';color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;"><span class="fas fa-users"></span></span>'
                        : '<span style="width:32px;height:32px;border-radius:999px;background:' + this.avatarColor(c.name) + ';color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0;">' + this.esc(this.initials(c.name)) + '</span>');
                const preview = c.lastMessagePreview
                    ? (c.lastMessageByName && (c.channelType === 'group' || c.channelType === 'broadcast') && c.lastMessageByName !== 'System' ? this.esc(c.lastMessageByName.split(' ')[0]) + ': ' : '') + this.esc(c.lastMessagePreview)
                    : (c.channelType === 'group' ? this.esc(c.memberCount + ' members') : (c.channelType === 'broadcast' ? 'Announcement' : 'Start chatting...'));

                return (
                    '<button type="button" class="tc-channel-item" data-channel-id="' + this.esc(c.id) + '" style="width:100%;text-align:left;padding:9px 10px;border:none;border-radius:8px;background:' + (active ? 'rgba(37,99,235,0.12)' : 'transparent') + ';display:flex;align-items:center;gap:9px;cursor:pointer;margin-bottom:2px;">' +
                        icon +
                        '<div style="flex:1;min-width:0;">' +
                            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                                '<span style="font-size:13px;font-weight:' + (unread > 0 || active ? '700' : '600') + ';color:var(--text-color,#0f172a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + this.esc(c.name) + '</span>' +
                                '<span style="font-size:10px;color:#64748b;flex-shrink:0;">' + this.esc(this.formatTime(c.lastMessageAt)) + '</span>' +
                            '</div>' +
                            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px;">' +
                                '<span style="font-size:11px;color:' + (unread > 0 ? 'var(--text-color,#1e293b)' : '#64748b') + ';font-weight:' + (unread > 0 ? '600' : '400') + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + preview + '</span>' +
                                badge +
                            '</div>' +
                        '</div>' +
                    '</button>'
                );
            };

            $side.html(
                '<div class="tc-sidebar-top" style="padding:12px 12px 10px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;flex-direction:column;gap:8px;">' +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                        '<div style="display:flex;align-items:center;gap:7px;min-width:0;">' +
                            '<span class="fas fa-comments" style="color:#2563eb;font-size:15px;"></span>' +
                            '<strong style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Team Chat</strong>' +
                        '</div>' +
                        '<button type="button" class="btn btn-default btn-xs tc-close" title="Close"><span class="fas fa-times"></span></button>' +
                    '</div>' +
                    '<div style="display:flex;gap:6px;">' +
                        '<button type="button" class="btn btn-primary btn-xs tc-new-group" style="flex:1;"><span class="fas fa-users"></span> + Group</button>' +
                        '<button type="button" class="btn btn-default btn-xs tc-new-dm" style="flex:1;"><span class="fas fa-user-plus"></span> + DM</button>' +
                    '</div>' +
                    (canBroadcast
                        ? '<button type="button" class="btn btn-xs tc-new-broadcast" style="width:100%;background:#d97706;color:#fff;border:none;font-weight:600;padding:5px 8px;border-radius:6px;"><span class="fas fa-bullhorn" style="margin-right:5px;"></span>New Broadcast</button>'
                        : '') +
                    '<input type="text" class="form-control input-sm tc-search" placeholder="Search chats..." value="' + this.esc(this._searchQuery) + '" style="font-size:12px;" />' +
                '</div>' +
                '<div style="flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:8px;">' +
                    (this._loading && this._channels.length === 0
                        ? '<div style="padding:20px 8px;text-align:center;font-size:12px;color:#64748b;">Loading chats...</div>'
                        : (broadcasts.length > 0
                            ? '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#b45309;padding:4px 8px;">Broadcasts (' + broadcasts.length + ')</div>' +
                              broadcasts.map(renderItem).join('') +
                              '<div style="height:6px;"></div>'
                            : '') +
                          '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;padding:4px 8px;">Groups (' + groups.length + ')</div>' +
                          (groups.length > 0 ? groups.map(renderItem).join('') : '<div style="padding:6px 10px 10px;font-size:11px;color:#94a3b8;">No groups yet. Click + Group.</div>') +
                          '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;padding:10px 8px 4px;">Direct Messages (' + dms.length + ')</div>' +
                          (dms.length > 0 ? dms.map(renderItem).join('') : '<div style="padding:6px 10px;font-size:11px;color:#94a3b8;">No direct chats yet. Click + DM.</div>')
                    ) +
                '</div>'
            );

            $side.find('.tc-close').on('click', () => this.closeDrawer());
            $side.find('.tc-new-group').on('click', async () => {
                this._mode = 'newGroup';
                this._newGroupName = '';
                this._newGroupDesc = '';
                this._newGroupProjectId = '';
                this._newGroupMemberIds = {};
                this._error = '';
                this.setMobilePane(true);
                await this.loadProjectOptions();
                this.renderMain();
            });
            $side.find('.tc-new-dm').on('click', () => {
                this._mode = 'newDm';
                this._dmSearch = '';
                this._error = '';
                this.setMobilePane(true);
                this.renderMain();
            });
            $side.find('.tc-new-broadcast').on('click', () => {
                this._mode = 'newBroadcast';
                this._bcTitle = '';
                this._bcBody = '';
                this._bcAudience = 'all';
                this._bcRecipientIds = {};
                this._bcSearch = '';
                this._error = '';
                this.setMobilePane(true);
                this.renderMain();
            });
            $side.find('.tc-search').on('input', (e) => {
                this._searchQuery = e.target.value || '';
                const pos = e.target.selectionStart || this._searchQuery.length;
                this.renderSidebar();
                const $inp = $('#espo-team-chat-overlay .tc-search');
                $inp.focus();
                if ($inp[0] && $inp[0].setSelectionRange) {
                    $inp[0].setSelectionRange(pos, pos);
                }
            });
            $side.find('.tc-channel-item').on('click', (e) => {
                const cid = $(e.currentTarget).attr('data-channel-id');
                this.selectChannel(cid);
            });
        }

        renderMain(scrollBottom) {
            const $main = $('#espo-team-chat-overlay .tc-main');
            if (!$main.length) return;

            if (!this._enabled) {
                $main.html(
                    '<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:32px;text-align:center;">' +
                        '<div><div style="font-size:16px;font-weight:700;margin-bottom:6px;">Team Chat is disabled</div>' +
                        '<div style="font-size:13px;color:#64748b;">An administrator can turn it back on under Administration → Team Chat.</div></div>' +
                    '</div>'
                );
                return;
            }

            if (this._mode === 'newGroup') {
                this.renderNewGroupView($main);
                return;
            }
            if (this._mode === 'newDm') {
                this.renderNewDmView($main);
                return;
            }
            if (this._mode === 'newBroadcast') {
                this.renderNewBroadcastView($main);
                return;
            }
            if (this._mode === 'groupInfo') {
                this.renderGroupInfoView($main);
                return;
            }

            const ch = this.getActiveChannel();
            if (!ch) {
                $main.html(
                    '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px;text-align:center;gap:12px;">' +
                        '<span class="fas fa-comments" style="font-size:36px;color:#cbd5e1;"></span>' +
                        '<div style="font-size:16px;font-weight:700;">Welcome to Team Chat</div>' +
                        '<div style="font-size:13px;color:#64748b;max-width:380px;">Message teammates directly or create project chat groups — right inside EspoCRM without switching apps.</div>' +
                        '<div style="display:flex;gap:8px;margin-top:4px;flex-wrap:wrap;justify-content:center;">' +
                            '<button type="button" class="btn btn-primary btn-sm tc-empty-group"><span class="fas fa-users"></span> Create Chat Group</button>' +
                            '<button type="button" class="btn btn-default btn-sm tc-empty-dm"><span class="fas fa-user-plus"></span> Start Direct Message</button>' +
                        '</div>' +
                    '</div>'
                );
                $main.find('.tc-empty-group').on('click', async () => {
                    this._mode = 'newGroup';
                    await this.loadProjectOptions();
                    this.renderMain();
                });
                $main.find('.tc-empty-dm').on('click', () => {
                    this._mode = 'newDm';
                    this.renderMain();
                });
                return;
            }

            const projectChip = ch.projectId
                ? '<a href="' + this.esc(this.safeEntityHref(PROJECT_ENTITY, ch.projectId)) + '" class="tc-jump-link tc-project-chip" style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(37,99,235,0.1);color:#1d4ed8;text-decoration:none;white-space:nowrap;">' +
                    '<span class="fas fa-folder-open"></span> ' + this.esc(ch.projectName || PROJECT_LABEL) +
                  '</a>'
                : '';

            $main.html(
                '<div class="tc-header" style="padding:12px 16px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
                    '<div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">' +
                        '<button type="button" class="btn btn-default btn-xs tc-mobile-back" title="Back to chats" style="min-width:30px;height:30px;"><span class="fas fa-arrow-left"></span></button>' +
                        (ch.channelType === 'broadcast'
                            ? '<span style="width:34px;height:34px;border-radius:8px;background:#d97706;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;"><span class="fas fa-bullhorn"></span></span>'
                            : (ch.channelType === 'group'
                                ? '<span style="width:34px;height:34px;border-radius:8px;background:' + this.avatarColor(ch.id) + ';color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;"><span class="fas fa-users"></span></span>'
                                : '<span style="width:34px;height:34px;border-radius:999px;background:' + this.avatarColor(ch.name) + ';color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;">' + this.esc(this.initials(ch.name)) + '</span>')) +
                        '<div style="min-width:0;flex:1;">' +
                            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">' +
                                '<strong style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;">' + this.esc(ch.name) + '</strong>' +
                                (ch.channelType === 'broadcast' ? '<span style="font-size:10px;padding:1px 7px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:700;text-transform:uppercase;">Broadcast</span>' : '') +
                                projectChip +
                            '</div>' +
                            '<div style="font-size:11px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                                (ch.channelType === 'broadcast'
                                    ? this.esc(ch.description || (ch.memberCount + ' recipients'))
                                    : (ch.channelType === 'group'
                                        ? this.esc(ch.memberCount + ' members' + (ch.description ? ' · ' + ch.description : ''))
                                        : this.esc((ch.otherUser && ch.otherUser.title) ? ch.otherUser.title : 'Direct message'))) +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
                        (ch.channelType === 'group'
                            ? '<button type="button" class="btn btn-default btn-xs tc-group-info" title="Members &amp; settings" style="min-height:30px;"><span class="fas fa-cog"></span><span class="tc-members-label"> Members</span></button>'
                            : '') +
                        '<button type="button" class="btn btn-default btn-xs tc-mobile-close" title="Close" style="min-width:30px;height:30px;"><span class="fas fa-times"></span></button>' +
                    '</div>' +
                '</div>' +
                (this._error ? '<div style="padding:8px 16px;background:#fef2f2;color:#b91c1c;font-size:12px;border-bottom:1px solid #fecaca;">' + this.esc(this._error) + '</div>' : '') +
                '<div class="tc-messages" style="flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:14px 16px;display:flex;flex-direction:column;gap:8px;"></div>' +
                '<div class="tc-composer-wrap" style="border-top:1px solid var(--panel-border-color,#e2e8f0);padding:10px 14px;background:var(--panel-bg,#ffffff);"></div>'
            );

            $main.find('.tc-mobile-back').on('click', () => {
                this.setMobilePane(false);
                this.renderSidebar();
            });
            $main.find('.tc-mobile-close').on('click', () => this.closeDrawer());
            $main.find('.tc-group-info').on('click', () => {
                this._mode = 'groupInfo';
                this._memberAddSearch = '';
                this._error = '';
                this.renderMain();
            });
            $main.find('.tc-jump-link').on('click', () => this.closeDrawer());

            this.renderMessagesOnly(scrollBottom);
            this.renderComposer();
        }

        renderMessagesOnly(scrollBottom) {
            const $list = $('#espo-team-chat-overlay .tc-messages');
            if (!$list.length) return;
            const ch = this.getActiveChannel();
            if (!ch) return;

            if (this._loadingMessages) {
                $list.html('<div style="text-align:center;color:#64748b;font-size:12px;padding:24px;">Loading messages...</div>');
                return;
            }

            const msgs = this._messagesByChannel[ch.id] || [];
            const myId = this._currentUser ? this._currentUser.id : '';
            const isGroupAdmin = ch.channelType === 'group' && ch.myRole === 'admin';
            const parts = [];

            if (this._hasMoreByChannel[ch.id]) {
                parts.push(
                    '<div style="text-align:center;margin-bottom:6px;">' +
                        '<button type="button" class="btn btn-default btn-xs tc-load-older">Load older messages</button>' +
                    '</div>'
                );
            }

            if (msgs.length === 0) {
                parts.push('<div style="text-align:center;color:#94a3b8;font-size:12px;padding:36px 12px;">No messages yet. Say hi to kick off the conversation!</div>');
            }

            let lastDay = '';
            msgs.forEach((m) => {
                const day = this.formatDayLabel(m.createdAt);
                if (day && day !== lastDay) {
                    lastDay = day;
                    parts.push(
                        '<div style="display:flex;align-items:center;gap:10px;margin:8px 0 4px;">' +
                            '<div style="flex:1;height:1px;background:var(--panel-border-color,#e2e8f0);"></div>' +
                            '<span style="font-size:10px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.04em;">' + this.esc(day) + '</span>' +
                            '<div style="flex:1;height:1px;background:var(--panel-border-color,#e2e8f0);"></div>' +
                        '</div>'
                    );
                }

                if (m.messageType === 'system') {
                    parts.push(
                        '<div style="text-align:center;font-size:11px;color:#64748b;padding:2px 10px;">' +
                            this.esc(m.body) +
                        '</div>'
                    );
                    return;
                }

                const mine = m.senderId === myId;
                const replyBlock = m.replyToMessageId
                    ? '<div style="border-left:3px solid ' + (mine ? 'rgba(255,255,255,0.65)' : '#2563eb') + ';padding:3px 8px;margin-bottom:5px;border-radius:3px;background:' + (mine ? 'rgba(255,255,255,0.14)' : 'rgba(37,99,235,0.06)') + ';font-size:11px;">' +
                        '<strong>' + this.esc(m.replyToSenderName || 'User') + ':</strong> ' + this.esc(m.replyToPreview || '') +
                      '</div>'
                    : '';

                const linkBlock = (!m.isDeleted && m.relatedEntityType && m.relatedEntityId)
                    ? '<div style="margin-top:6px;">' +
                        '<a href="' + this.esc(this.safeEntityHref(m.relatedEntityType, m.relatedEntityId)) + '" class="tc-msg-link" style="display:inline-flex;align-items:center;gap:5px;font-size:11px;padding:3px 8px;border-radius:6px;background:' + (mine ? 'rgba(255,255,255,0.18)' : 'rgba(37,99,235,0.09)') + ';color:' + (mine ? '#ffffff' : '#1d4ed8') + ';text-decoration:none;font-weight:600;">' +
                            '<span class="fas fa-link"></span> ' + this.esc(m.relatedEntityType + ': ' + (m.relatedEntityName || m.relatedEntityId)) +
                        '</a>' +
                      '</div>'
                    : '';

                const actions = !m.isDeleted
                    ? '<div style="display:flex;align-items:center;gap:6px;margin-top:3px;justify-content:' + (mine ? 'flex-end' : 'flex-start') + ';font-size:10px;color:#94a3b8;">' +
                        '<span>' + this.esc(this.formatClock(m.createdAt)) + (m.isEdited ? ' · edited' : '') + '</span>' +
                        '<button type="button" class="tc-act-reply" data-msg-id="' + this.esc(m.id) + '" style="border:none;background:none;padding:0 2px;color:#64748b;cursor:pointer;">Reply</button>' +
                        (mine ? '<button type="button" class="tc-act-edit" data-msg-id="' + this.esc(m.id) + '" style="border:none;background:none;padding:0 2px;color:#64748b;cursor:pointer;">Edit</button>' : '') +
                        (mine || isGroupAdmin ? '<button type="button" class="tc-act-del" data-msg-id="' + this.esc(m.id) + '" style="border:none;background:none;padding:0 2px;color:#dc2626;cursor:pointer;">Delete</button>' : '') +
                      '</div>'
                    : '<div style="font-size:10px;color:#94a3b8;margin-top:2px;text-align:' + (mine ? 'right' : 'left') + ';">' + this.esc(this.formatClock(m.createdAt)) + '</div>';

                const bodyHtml = m.isDeleted
                    ? '<em style="opacity:0.7;">Message deleted</em>'
                    : this.esc(m.body).replace(/\\n/g, '<br>');

                parts.push(
                    '<div style="display:flex;flex-direction:column;align-items:' + (mine ? 'flex-end' : 'flex-start') + ';">' +
                        '<div class="tc-msg-bubble-wrap" style="display:flex;align-items:flex-end;gap:7px;' + (mine ? 'flex-direction:row-reverse;' : '') + '">' +
                            (!mine
                                ? '<span style="width:26px;height:26px;border-radius:999px;background:' + this.avatarColor(m.senderName) + ';color:#fff;font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + this.esc(this.initials(m.senderName)) + '</span>'
                                : '') +
                            '<div style="min-width:0;">' +
                                (!mine && ch.channelType === 'group'
                                    ? '<div style="font-size:11px;font-weight:600;color:#475569;margin-bottom:2px;padding-left:2px;">' + this.esc(m.senderName) + '</div>'
                                    : '') +
                                '<div style="padding:8px 12px;border-radius:12px;' + (mine ? 'background:#2563eb;color:#ffffff;border-bottom-right-radius:4px;' : 'background:#f1f5f9;color:#0f172a;border-bottom-left-radius:4px;') + 'font-size:13px;line-height:1.42;word-break:break-word;">' +
                                    replyBlock +
                                    bodyHtml +
                                    linkBlock +
                                '</div>' +
                                actions +
                            '</div>' +
                        '</div>' +
                    '</div>'
                );
            });

            $list.html(parts.join(''));
            $list.find('.tc-load-older').on('click', () => this.loadMessages(ch.id, true));
            $list.find('.tc-msg-link').on('click', () => this.closeDrawer());
            $list.find('.tc-act-reply').on('click', (e) => {
                const id = $(e.currentTarget).attr('data-msg-id');
                const found = msgs.find((x) => x.id === id);
                if (found) {
                    this._replyTo = found;
                    this._editingMsgId = '';
                    this.renderComposer();
                    $('#espo-team-chat-overlay .tc-input').focus();
                }
            });
            $list.find('.tc-act-edit').on('click', (e) => {
                const id = $(e.currentTarget).attr('data-msg-id');
                const found = msgs.find((x) => x.id === id);
                if (found) {
                    this._editingMsgId = found.id;
                    this._replyTo = null;
                    this.renderComposer();
                    const $inp = $('#espo-team-chat-overlay .tc-input');
                    $inp.val(found.body).focus();
                }
            });
            $list.find('.tc-act-del').on('click', async (e) => {
                const id = $(e.currentTarget).attr('data-msg-id');
                if (!id) return;
                try {
                    const res = await Espo.Ajax.deleteRequest('TeamChat/messages/' + encodeURIComponent(id));
                    if (res && res.message) {
                        this._messagesByChannel[ch.id] = (this._messagesByChannel[ch.id] || []).map((x) => x.id === id ? res.message : x);
                        this.renderMessagesOnly(false);
                    }
                } catch (err) {
                    console.error('[TeamChat] delete failed:', err);
                    this._error = (err && err.message) || 'Could not delete message.';
                    this.renderMain(false);
                }
            });

            if (scrollBottom) {
                $list[0].scrollTop = $list[0].scrollHeight;
            }
        }

        renderComposer() {
            const $wrap = $('#espo-team-chat-overlay .tc-composer-wrap');
            if (!$wrap.length) return;
            const ch = this.getActiveChannel();
            if (!ch) return;

            if (ch.channelType === 'broadcast' && !(this._currentUser && this._currentUser.canBroadcast)) {
                $wrap.html(
                    '<div style="padding:10px 12px;border-radius:8px;background:#fef3c7;color:#92400e;font-size:12px;text-align:center;">' +
                        '<span class="fas fa-bullhorn" style="margin-right:6px;"></span>Broadcast announcement — replies are disabled.' +
                    '</div>'
                );
                return;
            }

            const replyBanner = this._replyTo
                ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 10px;margin-bottom:7px;background:#eff6ff;border-left:3px solid #2563eb;border-radius:4px;font-size:11px;">' +
                    '<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><strong>Replying to ' + this.esc(this._replyTo.senderName) + ':</strong> ' + this.esc(this._replyTo.body.slice(0, 100)) + '</div>' +
                    '<button type="button" class="tc-clear-reply" style="border:none;background:none;cursor:pointer;color:#64748b;"><span class="fas fa-times"></span></button>' +
                  '</div>'
                : '';

            const editBanner = this._editingMsgId
                ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 10px;margin-bottom:7px;background:#fefce8;border-left:3px solid #ca8a04;border-radius:4px;font-size:11px;">' +
                    '<span><strong>Editing message</strong> — press Enter to save</span>' +
                    '<button type="button" class="tc-clear-edit" style="border:none;background:none;cursor:pointer;color:#64748b;"><span class="fas fa-times"></span></button>' +
                  '</div>'
                : '';

            const attachedChip = this._attachedRecord
                ? '<div style="display:inline-flex;align-items:center;gap:6px;padding:3px 9px;margin-bottom:7px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:999px;font-size:11px;">' +
                    '<span class="fas fa-link" style="color:#2563eb;"></span>' +
                    '<span>' + this.esc(this._attachedRecord.entityType + ': ' + this._attachedRecord.name) + '</span>' +
                    '<button type="button" class="tc-clear-attach" style="border:none;background:none;cursor:pointer;color:#64748b;padding:0;"><span class="fas fa-times"></span></button>' +
                  '</div>'
                : '';

            const pickerHtml = this._showAttachPicker
                ? '<div style="margin-bottom:8px;padding:8px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;">' +
                    '<div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;">' +
                        '<select class="form-control input-sm tc-attach-entity" style="width:150px;font-size:12px;">' +
                            LINK_ENTITIES.map((ent) => {
                                const lbl = ent === PROJECT_ENTITY ? PROJECT_LABEL : (ent === TASK_ENTITY ? TASK_LABEL : ent);
                                return '<option value="' + this.esc(ent) + '"' + (ent === this._attachEntity ? ' selected' : '') + '>' + this.esc(lbl) + '</option>';
                            }).join('') +
                        '</select>' +
                        '<input type="text" class="form-control input-sm tc-attach-search" placeholder="Search record..." value="' + this.esc(this._attachSearch) + '" style="flex:1;min-width:140px;font-size:12px;" />' +
                        '<button type="button" class="btn btn-default btn-xs tc-attach-go">Search</button>' +
                        '<button type="button" class="btn btn-default btn-xs tc-attach-close">Close</button>' +
                    '</div>' +
                    '<div class="tc-attach-results" style="max-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:3px;">' +
                        (this._attachResults.length > 0
                            ? this._attachResults.map((r) =>
                                '<button type="button" class="tc-attach-pick" data-id="' + this.esc(r.id) + '" data-name="' + this.esc(r.name || r.id) + '" style="text-align:left;padding:5px 8px;border:1px solid #e2e8f0;border-radius:5px;background:#fff;font-size:12px;cursor:pointer;">' +
                                    this.esc(r.name || r.id) +
                                '</button>'
                              ).join('')
                            : '<div style="font-size:11px;color:#64748b;padding:4px;">Search to link a CRM record to your message.</div>') +
                    '</div>' +
                  '</div>'
                : '';

            $wrap.html(
                replyBanner +
                editBanner +
                attachedChip +
                pickerHtml +
                '<div style="display:flex;align-items:flex-end;gap:8px;">' +
                    (!this._editingMsgId
                        ? '<button type="button" class="btn btn-default btn-sm tc-toggle-attach" title="Link a CRM record"><span class="fas fa-paperclip"></span></button>'
                        : '') +
                    '<textarea class="form-control tc-input" rows="1" placeholder="Message ' + this.esc(ch.name) + '..." style="flex:1;min-width:0;resize:none;min-height:38px;max-height:110px;font-size:13px;line-height:1.4;"></textarea>' +
                    '<button type="button" class="btn btn-primary btn-sm tc-send"' + (this._sending ? ' disabled' : '') + ' style="flex-shrink:0;">' +
                        (this._editingMsgId ? 'Save' : '<span class="fas fa-paper-plane"></span><span class="tc-send-label"> Send</span>') +
                    '</button>' +
                '</div>' +
                '<div class="tc-composer-hint" style="font-size:10px;color:#94a3b8;margin-top:4px;">Enter to send · Shift+Enter for new line</div>'
            );

            $wrap.find('.tc-clear-reply').on('click', () => { this._replyTo = null; this.renderComposer(); });
            $wrap.find('.tc-clear-edit').on('click', () => { this._editingMsgId = ''; this.renderComposer(); });
            $wrap.find('.tc-clear-attach').on('click', () => { this._attachedRecord = null; this.renderComposer(); });
            $wrap.find('.tc-toggle-attach').on('click', async () => {
                this._showAttachPicker = !this._showAttachPicker;
                this.renderComposer();
                if (this._showAttachPicker && this._attachResults.length === 0) {
                    await this.searchAttachRecords();
                }
            });
            $wrap.find('.tc-attach-entity').on('change', async (e) => {
                this._attachEntity = e.target.value;
                await this.searchAttachRecords();
            });
            $wrap.find('.tc-attach-search').on('input', (e) => { this._attachSearch = e.target.value || ''; });
            $wrap.find('.tc-attach-search').on('keydown', async (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    await this.searchAttachRecords();
                }
            });
            $wrap.find('.tc-attach-go').on('click', () => this.searchAttachRecords());
            $wrap.find('.tc-attach-close').on('click', () => { this._showAttachPicker = false; this.renderComposer(); });
            $wrap.find('.tc-attach-pick').on('click', (e) => {
                this._attachedRecord = {
                    entityType: this._attachEntity,
                    id: $(e.currentTarget).attr('data-id'),
                    name: $(e.currentTarget).attr('data-name'),
                };
                this._showAttachPicker = false;
                this.renderComposer();
                $('#espo-team-chat-overlay .tc-input').focus();
            });

            const $input = $wrap.find('.tc-input');
            $input.on('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    this.submitMessage();
                }
            });
            $wrap.find('.tc-send').on('click', () => this.submitMessage());
        }

        async searchAttachRecords() {
            try {
                const params = { maxSize: 12, orderBy: 'modifiedAt', order: 'desc', select: 'id,name' };
                const q = this._attachSearch.trim();
                if (q) {
                    params.where = [{ type: 'contains', attribute: 'name', value: q }];
                }
                const res = await Espo.Ajax.getRequest(this._attachEntity, params);
                this._attachResults = (res && Array.isArray(res.list)) ? res.list : [];
                this.renderComposer();
            } catch (err) {
                console.error('[TeamChat] attach search failed:', err);
                this._attachResults = [];
                this.renderComposer();
            }
        }

        async submitMessage() {
            const ch = this.getActiveChannel();
            const $input = $('#espo-team-chat-overlay .tc-input');
            if (!ch || !$input.length || this._sending) return;
            const text = String($input.val() || '').trim();
            if (!text) return;

            this._sending = true;
            this._error = '';
            try {
                if (this._editingMsgId) {
                    const res = await Espo.Ajax.patchRequest('TeamChat/messages/' + encodeURIComponent(this._editingMsgId), { body: text });
                    if (res && res.message) {
                        this._messagesByChannel[ch.id] = (this._messagesByChannel[ch.id] || []).map((x) => x.id === this._editingMsgId ? res.message : x);
                    }
                    this._editingMsgId = '';
                    this.renderMessagesOnly(false);
                    this.renderComposer();
                } else {
                    const payload = { body: text };
                    if (this._replyTo) payload.replyToMessageId = this._replyTo.id;
                    if (this._attachedRecord) {
                        payload.relatedEntityType = this._attachedRecord.entityType;
                        payload.relatedEntityId = this._attachedRecord.id;
                        payload.relatedEntityName = this._attachedRecord.name;
                    }
                    const res = await Espo.Ajax.postRequest('TeamChat/channels/' + encodeURIComponent(ch.id) + '/messages', payload);
                    if (res && res.message) {
                        this._messagesByChannel[ch.id] = (this._messagesByChannel[ch.id] || []).concat([res.message]);
                        ch.lastMessageAt = res.message.createdAt;
                        ch.lastMessagePreview = text.replace(/\\s+/g, ' ').slice(0, 140);
                        ch.lastMessageById = res.message.senderId;
                        ch.lastMessageByName = res.message.senderName;
                    }
                    this._replyTo = null;
                    this._attachedRecord = null;
                    this.renderSidebar();
                    this.renderMessagesOnly(true);
                    this.renderComposer();
                    $('#espo-team-chat-overlay .tc-input').focus();
                }
            } catch (err) {
                console.error('[TeamChat] send failed:', err);
                this._error = (err && err.message) || 'Failed to send message.';
                this.renderMain(false);
            } finally {
                this._sending = false;
            }
        }

        renderNewBroadcastView($main) {
            const myId = this._currentUser ? this._currentUser.id : '';
            const others = this._users.filter((u) => u.id !== myId);
            const q = (this._bcSearch || '').trim().toLowerCase();
            const filtered = others.filter((u) => !q || (u.name || '').toLowerCase().includes(q) || (u.userName || '').toLowerCase().includes(q));
            const selectedCount = this._bcAudience === 'all' ? others.length : Object.keys(this._bcRecipientIds).length;

            $main.html(
                '<div style="padding:14px 18px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                    '<strong style="font-size:15px;"><span class="fas fa-bullhorn" style="color:#d97706;margin-right:6px;"></span>Send Broadcast</strong>' +
                    '<button type="button" class="btn btn-default btn-xs tc-bc-cancel">Cancel</button>' +
                '</div>' +
                '<div style="flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:18px;display:flex;flex-direction:column;gap:14px;">' +
                    (this._error ? '<div style="padding:8px 12px;background:#fef2f2;color:#b91c1c;border-radius:6px;font-size:12px;">' + this.esc(this._error) + '</div>' : '') +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Title (optional)</label>' +
                        '<input type="text" class="form-control tc-bc-title" placeholder="e.g., Office Holiday Notice" value="' + this.esc(this._bcTitle) + '" maxlength="100" />' +
                    '</div>' +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:6px;">Send To</label>' +
                        '<div style="display:flex;gap:8px;">' +
                            '<button type="button" class="btn btn-sm tc-bc-aud-all" style="flex:1;' + (this._bcAudience === 'all' ? 'background:#d97706;color:#fff;border:1px solid #d97706;font-weight:600;' : 'background:#fff;color:#334155;border:1px solid #cbd5e1;') + '">All Users (' + others.length + ')</button>' +
                            '<button type="button" class="btn btn-sm tc-bc-aud-sel" style="flex:1;' + (this._bcAudience === 'selected' ? 'background:#d97706;color:#fff;border:1px solid #d97706;font-weight:600;' : 'background:#fff;color:#334155;border:1px solid #cbd5e1;') + '">Selected Users</button>' +
                        '</div>' +
                    '</div>' +
                    (this._bcAudience === 'selected'
                        ? '<div>' +
                            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
                                '<input type="text" class="form-control input-sm tc-bc-search" placeholder="Search users..." value="' + this.esc(this._bcSearch) + '" style="flex:1;" />' +
                                '<button type="button" class="btn btn-default btn-xs tc-bc-sel-all">All</button>' +
                                '<button type="button" class="btn btn-default btn-xs tc-bc-sel-none">Clear</button>' +
                            '</div>' +
                            '<div style="border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;max-height:180px;overflow-y:auto;">' +
                                (filtered.length > 0
                                    ? filtered.map((u) =>
                                        '<label style="display:flex;align-items:center;gap:9px;padding:8px 12px;border-bottom:1px solid #f1f5f9;margin:0;cursor:pointer;">' +
                                            '<input type="checkbox" class="tc-bc-user" value="' + this.esc(u.id) + '"' + (this._bcRecipientIds[u.id] ? ' checked' : '') + ' />' +
                                            '<span style="font-size:13px;font-weight:500;">' + this.esc(u.name) + '</span>' +
                                        '</label>'
                                    ).join('')
                                    : '<div style="padding:12px;font-size:12px;color:#94a3b8;">No matching users.</div>') +
                            '</div>' +
                          '</div>'
                        : '') +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Message *</label>' +
                        '<textarea class="form-control tc-bc-body" rows="4" placeholder="Write your announcement..." maxlength="4000" style="resize:vertical;">' + this.esc(this._bcBody) + '</textarea>' +
                    '</div>' +
                    '<div style="display:flex;justify-content:flex-end;gap:8px;">' +
                        '<button type="button" class="btn btn-default tc-bc-cancel">Cancel</button>' +
                        '<button type="button" class="btn tc-bc-send" style="background:#d97706;color:#fff;border:none;font-weight:600;"' + (this._sending ? ' disabled' : '') + '><span class="fas fa-bullhorn" style="margin-right:5px;"></span>Send to ' + selectedCount + ' User' + (selectedCount === 1 ? '' : 's') + '</button>' +
                    '</div>' +
                '</div>'
            );

            $main.find('.tc-bc-cancel').on('click', () => {
                this._mode = 'chat';
                this._error = '';
                this.setMobilePane(false);
                this.renderMain();
            });
            $main.find('.tc-bc-title').on('input', (e) => { this._bcTitle = e.target.value || ''; });
            $main.find('.tc-bc-body').on('input', (e) => { this._bcBody = e.target.value || ''; });
            $main.find('.tc-bc-aud-all').on('click', () => {
                this._bcAudience = 'all';
                this.renderNewBroadcastView($main);
            });
            $main.find('.tc-bc-aud-sel').on('click', () => {
                this._bcAudience = 'selected';
                this.renderNewBroadcastView($main);
            });
            $main.find('.tc-bc-search').on('input', (e) => {
                this._bcSearch = e.target.value || '';
                const pos = e.target.selectionStart || this._bcSearch.length;
                this.renderNewBroadcastView($main);
                const $inp = $main.find('.tc-bc-search');
                $inp.focus();
                if ($inp[0] && $inp[0].setSelectionRange) $inp[0].setSelectionRange(pos, pos);
            });
            $main.find('.tc-bc-sel-all').on('click', () => {
                others.forEach((u) => { this._bcRecipientIds[u.id] = true; });
                this.renderNewBroadcastView($main);
            });
            $main.find('.tc-bc-sel-none').on('click', () => {
                this._bcRecipientIds = {};
                this.renderNewBroadcastView($main);
            });
            $main.find('.tc-bc-user').on('change', (e) => {
                const uid = e.target.value;
                if (e.target.checked) this._bcRecipientIds[uid] = true;
                else delete this._bcRecipientIds[uid];
                this.renderNewBroadcastView($main);
            });
            $main.find('.tc-bc-send').on('click', async () => {
                const body = (this._bcBody || '').trim();
                if (!body) {
                    this._error = 'Please enter a broadcast message.';
                    this.renderNewBroadcastView($main);
                    return;
                }
                const recipientIds = Object.keys(this._bcRecipientIds);
                if (this._bcAudience === 'selected' && recipientIds.length === 0) {
                    this._error = 'Please select at least one user.';
                    this.renderNewBroadcastView($main);
                    return;
                }
                this._sending = true;
                this._error = '';
                this.renderNewBroadcastView($main);
                try {
                    const res = await Espo.Ajax.postRequest('TeamChat/broadcast', {
                        title: (this._bcTitle || '').trim() || 'Team Announcement',
                        body,
                        audience: this._bcAudience,
                        recipientIds,
                    });
                    await this.loadBootstrap(true);
                    this._mode = 'chat';
                    this._bcTitle = '';
                    this._bcBody = '';
                    this._bcRecipientIds = {};
                    if (res && res.channelId) {
                        await this.selectChannel(res.channelId);
                    } else {
                        this.renderShell();
                    }
                } catch (err) {
                    this._error = (err && err.message) || 'Could not send broadcast.';
                    this.renderNewBroadcastView($main);
                } finally {
                    this._sending = false;
                }
            });
        }

        renderNewGroupView($main) {
            const myId = this._currentUser ? this._currentUser.id : '';
            const others = this._users.filter((u) => u.id !== myId);

            $main.html(
                '<div style="padding:14px 18px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;">' +
                    '<strong style="font-size:15px;"><span class="fas fa-users" style="color:#2563eb;margin-right:6px;"></span>Create Chat Group</strong>' +
                    '<button type="button" class="btn btn-default btn-xs tc-cancel-mode">Cancel</button>' +
                '</div>' +
                '<div style="flex:1;min-height:0;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:14px;">' +
                    (this._error ? '<div style="padding:8px 12px;background:#fef2f2;color:#b91c1c;border-radius:6px;font-size:12px;">' + this.esc(this._error) + '</div>' : '') +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Group Name *</label>' +
                        '<input type="text" class="form-control tc-grp-name" placeholder="e.g., Sales Deal Room or Q1 Launch Team" value="' + this.esc(this._newGroupName) + '" maxlength="100" />' +
                    '</div>' +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Description</label>' +
                        '<input type="text" class="form-control tc-grp-desc" placeholder="What is this group for?" value="' + this.esc(this._newGroupDesc) + '" maxlength="300" />' +
                    '</div>' +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Link to ' + this.esc(PROJECT_LABEL) + ' (optional)</label>' +
                        '<select class="form-control tc-grp-proj">' +
                            '<option value="">— No linked ' + this.esc(PROJECT_LABEL.toLowerCase()) + ' —</option>' +
                            this._projectOptions.map((p) =>
                                '<option value="' + this.esc(p.id) + '"' + (p.id === this._newGroupProjectId ? ' selected' : '') + '>' + this.esc(p.name) + '</option>'
                            ).join('') +
                        '</select>' +
                    '</div>' +
                    '<div>' +
                        '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:6px;">Add Members (you are automatically added as Group Admin)</label>' +
                        '<div style="border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;max-height:220px;overflow-y:auto;">' +
                            (others.length > 0
                                ? others.map((u) =>
                                    '<label style="display:flex;align-items:center;gap:9px;padding:8px 12px;border-bottom:1px solid #f1f5f9;margin:0;cursor:pointer;">' +
                                        '<input type="checkbox" class="tc-grp-member" value="' + this.esc(u.id) + '"' + (this._newGroupMemberIds[u.id] ? ' checked' : '') + ' />' +
                                        '<span style="width:26px;height:26px;border-radius:999px;background:' + this.avatarColor(u.name) + ';color:#fff;font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + this.esc(this.initials(u.name)) + '</span>' +
                                        '<div style="min-width:0;flex:1;">' +
                                            '<div style="font-size:13px;font-weight:600;">' + this.esc(u.name) + '</div>' +
                                            '<div style="font-size:11px;color:#64748b;">' + this.esc(u.title || u.userName) + '</div>' +
                                        '</div>' +
                                    '</label>'
                                  ).join('')
                                : '<div style="padding:14px;font-size:12px;color:#64748b;">No other active users found yet.</div>') +
                        '</div>' +
                    '</div>' +
                '</div>' +
                '<div style="padding:12px 18px;border-top:1px solid var(--panel-border-color,#e2e8f0);display:flex;justify-content:flex-end;gap:8px;">' +
                    '<button type="button" class="btn btn-default btn-sm tc-cancel-mode">Cancel</button>' +
                    '<button type="button" class="btn btn-primary btn-sm tc-create-grp">Create Group</button>' +
                '</div>'
            );

            $main.find('.tc-cancel-mode').on('click', () => {
                this._mode = 'chat';
                if (window.innerWidth <= 720) {
                    this.setMobilePane(false);
                }
                this.renderMain();
            });
            $main.find('.tc-grp-name').on('input', (e) => { this._newGroupName = e.target.value || ''; });
            $main.find('.tc-grp-desc').on('input', (e) => { this._newGroupDesc = e.target.value || ''; });
            $main.find('.tc-grp-proj').on('change', (e) => { this._newGroupProjectId = e.target.value || ''; });
            $main.find('.tc-grp-member').on('change', (e) => {
                const uid = e.target.value;
                if (e.target.checked) this._newGroupMemberIds[uid] = true;
                else delete this._newGroupMemberIds[uid];
            });
            $main.find('.tc-create-grp').on('click', async () => {
                const name = this._newGroupName.trim();
                if (!name) {
                    this._error = 'Please enter a group name.';
                    this.renderNewGroupView($main);
                    return;
                }
                try {
                    const res = await Espo.Ajax.postRequest('TeamChat/channels/group', {
                        name: name,
                        description: this._newGroupDesc.trim(),
                        projectId: this._newGroupProjectId,
                        memberIds: Object.keys(this._newGroupMemberIds),
                    });
                    if (res && Array.isArray(res.channels)) {
                        this._channels = res.channels;
                        this._unreadTotal = res.unreadTotal || 0;
                    }
                    this._activeChannelId = (res && res.channelId) || this._activeChannelId;
                    this._mode = 'chat';
                    this._error = '';
                    this.renderShell();
                    if (this._activeChannelId) await this.loadMessages(this._activeChannelId, false);
                } catch (err) {
                    console.error('[TeamChat] create group failed:', err);
                    this._error = (err && err.message) || 'Could not create group.';
                    this.renderNewGroupView($main);
                }
            });
        }

        renderNewDmView($main) {
            const myId = this._currentUser ? this._currentUser.id : '';
            const q = this._dmSearch.trim().toLowerCase();
            const list = this._users.filter((u) => u.id !== myId && (!q || u.name.toLowerCase().includes(q) || (u.userName || '').toLowerCase().includes(q) || (u.title || '').toLowerCase().includes(q)));

            $main.html(
                '<div style="padding:14px 18px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;">' +
                    '<strong style="font-size:15px;"><span class="fas fa-user-plus" style="color:#2563eb;margin-right:6px;"></span>Start Direct Message</strong>' +
                    '<button type="button" class="btn btn-default btn-xs tc-cancel-mode">Cancel</button>' +
                '</div>' +
                '<div style="padding:12px 18px;border-bottom:1px solid #f1f5f9;">' +
                    '<input type="text" class="form-control input-sm tc-dm-search" placeholder="Search teammates by name or role..." value="' + this.esc(this._dmSearch) + '" />' +
                '</div>' +
                '<div style="flex:1;min-height:0;overflow-y:auto;padding:10px 14px;">' +
                    (list.length > 0
                        ? list.map((u) =>
                            '<button type="button" class="tc-dm-pick" data-uid="' + this.esc(u.id) + '" style="width:100%;text-align:left;padding:10px 12px;border:1px solid transparent;border-radius:8px;background:transparent;display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:2px;">' +
                                '<span style="width:34px;height:34px;border-radius:999px;background:' + this.avatarColor(u.name) + ';color:#fff;font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + this.esc(this.initials(u.name)) + '</span>' +
                                '<div style="flex:1;min-width:0;">' +
                                    '<div style="font-size:13px;font-weight:600;color:var(--text-color,#0f172a);">' + this.esc(u.name) + '</div>' +
                                    '<div style="font-size:11px;color:#64748b;">' + this.esc(u.title || u.emailAddress || u.userName) + '</div>' +
                                '</div>' +
                                '<span class="btn btn-default btn-xs">Message</span>' +
                            '</button>'
                          ).join('')
                        : '<div style="padding:24px;text-align:center;font-size:12px;color:#64748b;">No matching teammates found.</div>') +
                '</div>'
            );

            $main.find('.tc-cancel-mode').on('click', () => {
                this._mode = 'chat';
                if (window.innerWidth <= 720) {
                    this.setMobilePane(false);
                }
                this.renderMain();
            });
            $main.find('.tc-dm-search').on('input', (e) => {
                this._dmSearch = e.target.value || '';
                const pos = e.target.selectionStart || this._dmSearch.length;
                this.renderNewDmView($main);
                const $inp = $main.find('.tc-dm-search');
                $inp.focus();
                if ($inp[0] && $inp[0].setSelectionRange) $inp[0].setSelectionRange(pos, pos);
            });
            $main.find('.tc-dm-pick').on('click', async (e) => {
                const uid = $(e.currentTarget).attr('data-uid');
                try {
                    const res = await Espo.Ajax.postRequest('TeamChat/channels/direct', { userId: uid });
                    if (res && Array.isArray(res.channels)) {
                        this._channels = res.channels;
                        this._unreadTotal = res.unreadTotal || 0;
                    }
                    this._activeChannelId = (res && res.channelId) || '';
                    this._mode = 'chat';
                    this.renderShell();
                    if (this._activeChannelId) await this.loadMessages(this._activeChannelId, false);
                } catch (err) {
                    console.error('[TeamChat] open DM failed:', err);
                    this._error = (err && err.message) || 'Could not start direct message.';
                    this.renderMain();
                }
            });
        }

        renderGroupInfoView($main) {
            const ch = this.getActiveChannel();
            if (!ch || ch.channelType !== 'group') {
                this._mode = 'chat';
                this.renderMain();
                return;
            }
            const myId = this._currentUser ? this._currentUser.id : '';
            const isAdmin = ch.myRole === 'admin';
            const memberIds = {};
            (ch.members || []).forEach((m) => { memberIds[m.userId] = true; });
            const q = this._memberAddSearch.trim().toLowerCase();
            const candidates = this._users.filter((u) => !memberIds[u.id] && (!q || u.name.toLowerCase().includes(q) || (u.userName || '').toLowerCase().includes(q)));

            $main.html(
                '<div style="padding:14px 18px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;">' +
                    '<strong style="font-size:15px;"><span class="fas fa-users" style="color:#2563eb;margin-right:6px;"></span>Group Settings &amp; Members</strong>' +
                    '<button type="button" class="btn btn-default btn-xs tc-back-chat">Back to Chat</button>' +
                '</div>' +
                '<div style="flex:1;min-height:0;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:16px;">' +
                    (this._error ? '<div style="padding:8px 12px;background:#fef2f2;color:#b91c1c;border-radius:6px;font-size:12px;">' + this.esc(this._error) + '</div>' : '') +
                    (isAdmin
                        ? '<div style="display:grid;gap:8px;">' +
                            '<label style="font-size:12px;font-weight:600;margin:0;">Group Name</label>' +
                            '<div style="display:flex;gap:8px;">' +
                                '<input type="text" class="form-control input-sm tc-edit-gname" value="' + this.esc(ch.rawName || ch.name) + '" maxlength="100" />' +
                                '<button type="button" class="btn btn-primary btn-sm tc-save-gname">Save</button>' +
                            '</div>' +
                            '<label style="font-size:12px;font-weight:600;margin:4px 0 0;">Description</label>' +
                            '<input type="text" class="form-control input-sm tc-edit-gdesc" value="' + this.esc(ch.description || '') + '" maxlength="300" />' +
                          '</div>'
                        : '<div><strong style="font-size:15px;">' + this.esc(ch.name) + '</strong><div style="font-size:12px;color:#64748b;margin-top:2px;">' + this.esc(ch.description || 'No description') + '</div></div>') +
                    '<div>' +
                        '<div style="font-size:12px;font-weight:700;margin-bottom:6px;">Members (' + (ch.members || []).length + ')</div>' +
                        '<div style="border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;overflow:hidden;">' +
                            (ch.members || []).map((m) =>
                                '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border-bottom:1px solid #f1f5f9;">' +
                                    '<div style="display:flex;align-items:center;gap:9px;min-width:0;">' +
                                        '<span style="width:28px;height:28px;border-radius:999px;background:' + this.avatarColor(m.name) + ';color:#fff;font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + this.esc(this.initials(m.name)) + '</span>' +
                                        '<div style="min-width:0;">' +
                                            '<div style="font-size:13px;font-weight:600;">' + this.esc(m.name) + (m.userId === myId ? ' (You)' : '') + '</div>' +
                                            '<div style="font-size:11px;color:#64748b;">' + this.esc(m.role === 'admin' ? 'Group Admin' : (m.title || 'Member')) + '</div>' +
                                        '</div>' +
                                    '</div>' +
                                    (isAdmin && m.userId !== myId
                                        ? '<button type="button" class="btn btn-default btn-xs tc-rm-member" data-uid="' + this.esc(m.userId) + '" style="color:#dc2626;">Remove</button>'
                                        : '') +
                                '</div>'
                            ).join('') +
                        '</div>' +
                    '</div>' +
                    (isAdmin
                        ? '<div>' +
                            '<div style="font-size:12px;font-weight:700;margin-bottom:6px;">Add Teammates</div>' +
                            '<input type="text" class="form-control input-sm tc-add-search" placeholder="Filter users..." value="' + this.esc(this._memberAddSearch) + '" style="margin-bottom:6px;" />' +
                            '<div style="max-height:150px;overflow-y:auto;border:1px solid var(--panel-border-color,#e2e8f0);border-radius:8px;">' +
                                (candidates.length > 0
                                    ? candidates.map((u) =>
                                        '<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 12px;border-bottom:1px solid #f1f5f9;">' +
                                            '<span style="font-size:12px;font-weight:600;">' + this.esc(u.name) + '</span>' +
                                            '<button type="button" class="btn btn-default btn-xs tc-add-one" data-uid="' + this.esc(u.id) + '">+ Add</button>' +
                                        '</div>'
                                      ).join('')
                                    : '<div style="padding:10px;font-size:12px;color:#64748b;">All active teammates are already in this group.</div>') +
                            '</div>' +
                          '</div>'
                        : '') +
                '</div>' +
                '<div style="padding:12px 18px;border-top:1px solid var(--panel-border-color,#e2e8f0);display:flex;justify-content:space-between;align-items:center;">' +
                    '<button type="button" class="btn btn-default btn-sm tc-leave-group" style="color:#dc2626;">Leave Group</button>' +
                    '<button type="button" class="btn btn-primary btn-sm tc-back-chat">Done</button>' +
                '</div>'
            );

            $main.find('.tc-back-chat').on('click', () => { this._mode = 'chat'; this.renderMain(false); });
            $main.find('.tc-save-gname').on('click', async () => {
                try {
                    const res = await Espo.Ajax.patchRequest('TeamChat/channels/' + encodeURIComponent(ch.id), {
                        name: String($main.find('.tc-edit-gname').val() || '').trim(),
                        description: String($main.find('.tc-edit-gdesc').val() || '').trim(),
                    });
                    if (res && Array.isArray(res.channels)) this._channels = res.channels;
                    this._error = '';
                    this.renderSidebar();
                    this.renderGroupInfoView($main);
                } catch (err) {
                    this._error = (err && err.message) || 'Could not update group.';
                    this.renderGroupInfoView($main);
                }
            });
            $main.find('.tc-add-search').on('input', (e) => {
                this._memberAddSearch = e.target.value || '';
                const pos = e.target.selectionStart || this._memberAddSearch.length;
                this.renderGroupInfoView($main);
                const $inp = $main.find('.tc-add-search');
                $inp.focus();
                if ($inp[0] && $inp[0].setSelectionRange) $inp[0].setSelectionRange(pos, pos);
            });
            $main.find('.tc-add-one').on('click', async (e) => {
                const uid = $(e.currentTarget).attr('data-uid');
                try {
                    const res = await Espo.Ajax.postRequest('TeamChat/channels/' + encodeURIComponent(ch.id) + '/members', { userIds: [uid] });
                    if (res && Array.isArray(res.channels)) this._channels = res.channels;
                    this.renderSidebar();
                    this.renderGroupInfoView($main);
                } catch (err) {
                    this._error = (err && err.message) || 'Could not add member.';
                    this.renderGroupInfoView($main);
                }
            });
            $main.find('.tc-rm-member').on('click', async (e) => {
                const uid = $(e.currentTarget).attr('data-uid');
                try {
                    const res = await Espo.Ajax.deleteRequest('TeamChat/channels/' + encodeURIComponent(ch.id) + '/members/' + encodeURIComponent(uid));
                    if (res && Array.isArray(res.channels)) this._channels = res.channels;
                    this.renderSidebar();
                    this.renderGroupInfoView($main);
                } catch (err) {
                    this._error = (err && err.message) || 'Could not remove member.';
                    this.renderGroupInfoView($main);
                }
            });
            $main.find('.tc-leave-group').on('click', async () => {
                try {
                    const res = await Espo.Ajax.deleteRequest('TeamChat/channels/' + encodeURIComponent(ch.id) + '/members/' + encodeURIComponent(myId));
                    if (res && Array.isArray(res.channels)) {
                        this._channels = res.channels;
                        this._unreadTotal = res.unreadTotal || 0;
                    }
                    this._activeChannelId = this._channels[0] ? this._channels[0].id : '';
                    this._mode = 'chat';
                    this.renderShell();
                } catch (err) {
                    this._error = (err && err.message) || 'Could not leave group.';
                    this.renderGroupInfoView($main);
                }
            });
        }
    };
});
`;
}

function buildTeamChatAdminView(kebabModule: string): string {
  const viewId = `custom:views/${kebabModule}/admin/team-chat-settings`;
  return `define('${viewId}', ['view'], (View) => {
    return class extends View {
        templateContent = '<div class="team-chat-admin-root" style="max-width:760px;"></div>';

        setup() {
            super.setup();
            this._loading = true;
            this._saving = false;
            this._enabled = true;
            this._broadcastUserIds = {};
            this._users = [];
            this._stats = { groupCount: 0, dmCount: 0, broadcastCount: 0, messageCount: 0 };
            this._notice = '';
            this._error = '';
        }

        async afterRender() {
            super.afterRender();
            this.renderPanel();
            try {
                const res = await Espo.Ajax.getRequest('TeamChat/admin/overview');
                this._enabled = res && res.enabled !== false;
                this._stats = {
                    groupCount: (res && res.groupCount) || 0,
                    dmCount: (res && res.dmCount) || 0,
                    broadcastCount: (res && res.broadcastCount) || 0,
                    messageCount: (res && res.messageCount) || 0,
                };
                this._users = (res && Array.isArray(res.users)) ? res.users : [];
                this._broadcastUserIds = {};
                ((res && Array.isArray(res.broadcastUserIds)) ? res.broadcastUserIds : []).forEach((id) => {
                    this._broadcastUserIds[id] = true;
                });
            } catch (err) {
                console.error('[TeamChat Admin] load failed:', err);
                this._error = (err && err.message) || 'Failed to load Team Chat overview.';
            } finally {
                this._loading = false;
                this.renderPanel();
            }
        }

        renderPanel() {
            const $root = this.$el.find('.team-chat-admin-root');
            if (!$root.length) return;
            const esc = (v) => this.getHelper().escapeString(String(v === undefined || v === null ? '' : v));
            const nonAdmins = this._users.filter((u) => !u.isAdmin);

            $root.html(
                '<div class="panel panel-default">' +
                    '<div class="panel-heading"><h4 class="panel-title">Team Chat, Groups &amp; Broadcasts</h4></div>' +
                    '<div class="panel-body" style="display:flex;flex-direction:column;gap:16px;">' +
                        '<p style="margin:0;color:#64748b;font-size:13px;">Built-in internal messaging for your EspoCRM users — 1:1 direct messages, named chat groups, optional project links, and one-way broadcasts. Private message contents stay strictly visible only to channel members.</p>' +
                        (this._notice ? '<div class="alert alert-success" style="margin:0;padding:8px 12px;">' + esc(this._notice) + '</div>' : '') +
                        (this._error ? '<div class="alert alert-danger" style="margin:0;padding:8px 12px;">' + esc(this._error) + '</div>' : '') +
                        '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;">' +
                            '<div style="padding:12px;border:1px solid #e2e8f0;border-radius:8px;text-align:center;">' +
                                '<div style="font-size:22px;font-weight:700;">' + esc(this._stats.groupCount) + '</div>' +
                                '<div style="font-size:12px;color:#64748b;">Active Groups</div>' +
                            '</div>' +
                            '<div style="padding:12px;border:1px solid #e2e8f0;border-radius:8px;text-align:center;">' +
                                '<div style="font-size:22px;font-weight:700;">' + esc(this._stats.dmCount) + '</div>' +
                                '<div style="font-size:12px;color:#64748b;">Direct Chats</div>' +
                            '</div>' +
                            '<div style="padding:12px;border:1px solid #e2e8f0;border-radius:8px;text-align:center;">' +
                                '<div style="font-size:22px;font-weight:700;color:#b45309;">' + esc(this._stats.broadcastCount) + '</div>' +
                                '<div style="font-size:12px;color:#64748b;">Broadcasts</div>' +
                            '</div>' +
                            '<div style="padding:12px;border:1px solid #e2e8f0;border-radius:8px;text-align:center;">' +
                                '<div style="font-size:22px;font-weight:700;">' + esc(this._stats.messageCount) + '</div>' +
                                '<div style="font-size:12px;color:#64748b;">Messages Sent</div>' +
                            '</div>' +
                        '</div>' +
                        '<label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;margin:0;">' +
                            '<input type="checkbox" class="tc-adm-enabled"' + (this._enabled ? ' checked' : '') + ' />' +
                            '<span>Enable Team Chat, Groups &amp; Broadcasts for all internal users</span>' +
                        '</label>' +
                        '<div style="border-top:1px solid #e2e8f0;padding-top:14px;">' +
                            '<div style="font-weight:600;font-size:13px;margin-bottom:4px;"><span class="fas fa-bullhorn" style="color:#d97706;margin-right:6px;"></span>Who Can Send Broadcasts</div>' +
                            '<p style="margin:0 0 8px;color:#64748b;font-size:12px;">All <strong>Administrators</strong> can always send broadcasts. Select any additional users below who should be allowed to broadcast to all or selected users.</p>' +
                            '<div style="border:1px solid #e2e8f0;border-radius:8px;max-height:220px;overflow-y:auto;">' +
                                (nonAdmins.length > 0
                                    ? nonAdmins.map((u) =>
                                        '<label style="display:flex;align-items:center;gap:9px;padding:8px 12px;border-bottom:1px solid #f1f5f9;margin:0;cursor:pointer;">' +
                                            '<input type="checkbox" class="tc-adm-bc-user" value="' + esc(u.id) + '"' + (this._broadcastUserIds[u.id] ? ' checked' : '') + ' />' +
                                            '<span style="font-size:13px;">' + esc(u.name) + ' <span style="color:#94a3b8;font-size:11px;">(@' + esc(u.userName) + ')</span></span>' +
                                        '</label>'
                                    ).join('')
                                    : '<div style="padding:12px;font-size:12px;color:#94a3b8;">No non-admin active users found.</div>') +
                            '</div>' +
                        '</div>' +
                        '<div>' +
                            '<button type="button" class="btn btn-primary tc-adm-save"' + (this._saving || this._loading ? ' disabled' : '') + '>' + (this._saving ? 'Saving...' : 'Save Settings') + '</button>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );

            $root.find('.tc-adm-bc-user').on('change', (e) => {
                const uid = e.target.value;
                if (e.target.checked) this._broadcastUserIds[uid] = true;
                else delete this._broadcastUserIds[uid];
            });

            $root.find('.tc-adm-save').on('click', async () => {
                this._saving = true;
                this._notice = '';
                this._error = '';
                const next = Boolean($root.find('.tc-adm-enabled').prop('checked'));
                const broadcastUserIds = Object.keys(this._broadcastUserIds);
                this.renderPanel();
                try {
                    await Espo.Ajax.postRequest('TeamChat/admin/settings', {
                        enabled: next,
                        broadcastUserIds,
                    });
                    this._enabled = next;
                    this._notice = 'Team Chat & Broadcast permissions saved.';
                } catch (err) {
                    console.error('[TeamChat Admin] save failed:', err);
                    this._error = (err && err.message) || 'Failed to save settings.';
                } finally {
                    this._saving = false;
                    this.renderPanel();
                }
            });
        }
    };
});
`;
}
