import { GeneratedExtensionFile } from '../types/espo';

function prettyJson(obj: unknown): string {
  return JSON.stringify(obj, null, 4) + '\n';
}

export interface PersonalApiKeysBuildParams {
  moduleName: string;
  kebabModule: string;
  basePath: string;
  includeRoutes?: boolean;
}

export function getPersonalApiKeyRoutes(moduleName: string) {
  return [
    {
      route: '/MyApiKeys',
      method: 'get',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\ListMyKeys`,
      noAuth: false,
    },
    {
      route: '/MyApiKeys',
      method: 'post',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\CreateMyKey`,
      noAuth: false,
    },
    {
      route: '/MyApiKeys/:id/revoke',
      method: 'post',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\RevokeMyKey`,
      noAuth: false,
    },
    {
      route: '/MyApiKeys/admin/all',
      method: 'get',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\AdminListKeys`,
      noAuth: false,
    },
    {
      route: '/MyApiKeys/admin/settings',
      method: 'post',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\AdminSaveSettings`,
      noAuth: false,
    },
    {
      route: '/MyApi/me',
      method: 'get',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayMe`,
      noAuth: true,
    },
    {
      route: '/MyApi/:entity',
      method: 'get',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayList`,
      noAuth: true,
    },
    {
      route: '/MyApi/:entity',
      method: 'post',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayCreate`,
      noAuth: true,
    },
    {
      route: '/MyApi/:entity/:id',
      method: 'get',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayRead`,
      noAuth: true,
    },
    {
      route: '/MyApi/:entity/:id',
      method: 'put',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayUpdate`,
      noAuth: true,
    },
    {
      route: '/MyApi/:entity/:id',
      method: 'patch',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayUpdate`,
      noAuth: true,
    },
    {
      route: '/MyApi/:entity/:id',
      method: 'delete',
      actionClassName: `Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys\\GatewayDelete`,
      noAuth: true,
    },
  ];
}

export function buildPersonalApiKeyFiles(
  params: PersonalApiKeysBuildParams
): GeneratedExtensionFile[] {
  const { moduleName, kebabModule, basePath, includeRoutes = true } = params;
  const files: GeneratedExtensionFile[] = [];

  // 1. Scope metadata (hidden from standard REST CRUD so all access enforces owner/admin checks)
  files.push({
    path: `${basePath}/Resources/metadata/scopes/PersonalApiKey.json`,
    language: 'json',
    summary:
      'Defines the PersonalApiKey entity (hidden from main tabs and standard CRUD API so access runs through owner-verified endpoints).',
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

  // 2. EntityDefs: PersonalApiKey (stores SHA-256 hash only — raw secret is never persisted)
  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/PersonalApiKey.json`,
    language: 'json',
    summary:
      'Stores hashed personal API keys, owner User link, expiry, optional scope allowlist, and usage stats.',
    content: prettyJson({
      fields: {
        name: {
          type: 'varchar',
          required: true,
          trim: true,
          maxLength: 120,
        },
        keyPrefix: {
          type: 'varchar',
          maxLength: 32,
          readOnly: true,
        },
        keyHash: {
          type: 'varchar',
          maxLength: 64,
          readOnly: true,
          disabled: true,
          exportDisabled: true,
          layoutDetailDisabled: true,
          layoutListDisabled: true,
          layoutMassUpdateDisabled: true,
          index: 'keyHash',
        },
        status: {
          type: 'enum',
          options: ['Active', 'Revoked'],
          default: 'Active',
        },
        ownerUser: {
          type: 'link',
          required: true,
        },
        expiresAt: {
          type: 'date',
        },
        allowedScopes: {
          type: 'text',
        },
        lastUsedAt: {
          type: 'datetime',
          readOnly: true,
        },
        usageCount: {
          type: 'int',
          min: 0,
          default: 0,
          readOnly: true,
        },
        lastIp: {
          type: 'varchar',
          maxLength: 64,
          readOnly: true,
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
        },
        modifiedBy: {
          type: 'link',
          readOnly: true,
        },
      },
      links: {
        ownerUser: {
          type: 'belongsTo',
          entity: 'User',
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
      indexes: {
        keyHash: {
          unique: true,
          columns: ['keyHash'],
        },
        ownerUserId: {
          columns: ['ownerUserId', 'status'],
        },
      },
      collection: {
        orderBy: 'createdAt',
        order: 'desc',
      },
    }),
  });

  // 3. Entity class
  files.push({
    path: `${basePath}/Entities/PersonalApiKey.php`,
    language: 'php',
    summary: 'ORM entity class for PersonalApiKey records.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Entities;

use Espo\\Core\\ORM\\Entity;

class PersonalApiKey extends Entity
{
    public const ENTITY_TYPE = 'PersonalApiKey';
}
`,
  });

  // 4. routes.json — management routes (authenticated) + Personal API gateway (X-Api-Key authenticated)
  if (includeRoutes) {
    files.push({
      path: `${basePath}/Resources/routes.json`,
      language: 'json',
      summary:
        'Registers self-service MyApiKeys management routes and the personal X-Api-Key gateway (/api/v1/MyApi/*).',
      content: prettyJson(getPersonalApiKeyRoutes(moduleName)),
    });
  }

  // 5. Shared KeyAuthenticator helper
  files.push({
    path: `${basePath}/Classes/PersonalApi/KeyAuthenticator.php`,
    language: 'php',
    summary:
      'Verifies hashed personal API keys, enforces global toggle/expiry/user status/scope allowlist, tracks usage, and strips restricted fields.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Classes\\PersonalApi;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\Unauthorized;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Core\\Utils\\Config;
use Espo\\Core\\Utils\\Metadata;
use Espo\\Entities\\User;
use Espo\\ORM\\Entity;
use Espo\\ORM\\EntityManager;

class KeyAuthenticator
{
    public const BLOCKED_SCOPES = [
        'Settings',
        'Preferences',
        'Extension',
        'AuthToken',
        'AuthLogRecord',
        'PasswordChangeRequest',
        'ActionHistoryRecord',
        'PersonalApiKey',
        'TeamChatChannel',
        'TeamChatMember',
        'TeamChatMessage',
        'PushSubscription',
        'Role',
        'PortalRole',
        'InboundEmail',
        'EmailAccount',
        'Webhook',
        'ScheduledJob',
        'LayoutManager',
        'Import',
        'Portal',
        'UniqueId',
        'ArrayValue',
        'DashletOptions',
    ];

    public const READ_ONLY_SCOPES = [
        'User',
        'Team',
    ];

    private const ALWAYS_HIDDEN_FIELDS = [
        'password',
        'apiKey',
        'secretKey',
        'keyHash',
        'token',
        'twoFactorSecret',
    ];

    private const PROTECTED_WRITE_FIELDS = [
        'id',
        'deleted',
        'createdAt',
        'modifiedAt',
        'createdById',
        'createdByName',
        'modifiedById',
        'modifiedByName',
        'isAdmin',
        'type',
        'password',
        'apiKey',
        'secretKey',
        'keyHash',
        'ownerUserId',
        'ownerUserName',
        'authMethod',
        'twoFactorEnabled',
        'twoFactorSecret',
    ];

    public function __construct(
        private EntityManager $entityManager,
        private Config $config,
        private Metadata $metadata,
        private AclManager $aclManager
    ) {}

    public function isFeatureEnabled(): bool
    {
        return (bool) $this->config->get('personalApiKeysEnabled', true);
    }

    public function canUserOwnKeys(User $user): bool
    {
        if (!$user->get('isActive') || $user->get('deleted')) {
            return false;
        }
        $type = (string) ($user->get('type') ?? 'regular');
        return in_array($type, ['regular', 'admin', 'super-admin'], true);
    }

    public function extractApiKey(Request $request): ?string
    {
        $candidates = [
            $request->getHeader('X-Api-Key'),
            $request->getHeader('X-Personal-Api-Key'),
        ];

        $rawAuth = $request->getHeader('Authorization');
        $auth = is_array($rawAuth) ? implode(' ', $rawAuth) : (string) ($rawAuth ?? '');
        $auth = trim($auth);
        if ($auth !== '' && preg_match('/^Bearer\\s+(.+)$/i', $auth, $m)) {
            $candidates[] = $m[1];
        }

        foreach ($candidates as $raw) {
            $val = is_array($raw) ? trim((string) ($raw[0] ?? '')) : trim((string) ($raw ?? ''));
            if ($val !== '') {
                return $val;
            }
        }

        return null;
    }

    /**
     * @return array{user: User, key: Entity, allowedScopes: list<string>}
     */
    public function authenticate(Request $request): array
    {
        if (!$this->isFeatureEnabled()) {
            throw new Forbidden('Personal API keys are disabled by the administrator.');
        }

        $plainKey = $this->extractApiKey($request);
        if ($plainKey === null || strlen($plainKey) < 20 || strlen($plainKey) > 128 || !str_starts_with($plainKey, 'epk_')) {
            throw new Unauthorized('Missing or invalid personal API key. Send it in the X-Api-Key header.');
        }

        $computedHash = hash('sha256', $plainKey);

        $keyEntity = $this->entityManager
            ->getRDBRepository('PersonalApiKey')
            ->where(['keyHash' => $computedHash])
            ->findOne();

        if (!$keyEntity) {
            throw new Unauthorized('Invalid personal API key.');
        }

        $storedHash = (string) ($keyEntity->get('keyHash') ?? '');
        if ($storedHash === '' || !hash_equals($storedHash, $computedHash)) {
            throw new Unauthorized('Invalid personal API key.');
        }

        if ($keyEntity->get('status') !== 'Active') {
            throw new Unauthorized('This personal API key has been revoked.');
        }

        $expiresAt = (string) ($keyEntity->get('expiresAt') ?? '');
        if ($expiresAt !== '' && $expiresAt < gmdate('Y-m-d')) {
            throw new Unauthorized('This personal API key has expired.');
        }

        $ownerUserId = (string) ($keyEntity->get('ownerUserId') ?? '');
        if ($ownerUserId === '') {
            throw new Unauthorized('Key owner not found.');
        }

        $user = $this->entityManager->getEntityById('User', $ownerUserId);
        if (!$user instanceof User || !$this->canUserOwnKeys($user)) {
            throw new Unauthorized('The user account associated with this API key is inactive.');
        }

        // Track last usage silently without triggering workflows or altering audit fields
        $now = gmdate('Y-m-d H:i:s');
        $count = (int) ($keyEntity->get('usageCount') ?? 0) + 1;
        $ip = '';
        if (method_exists($request, 'getServerParam')) {
            $ip = (string) ($request->getServerParam('REMOTE_ADDR') ?? '');
        }
        if ($ip === '' && isset($_SERVER['REMOTE_ADDR'])) {
            $ip = (string) $_SERVER['REMOTE_ADDR'];
        }
        $ip = substr($ip, 0, 64);

        $keyEntity->set('lastUsedAt', $now);
        $keyEntity->set('usageCount', $count);
        if ($ip !== '') {
            $keyEntity->set('lastIp', $ip);
        }
        $this->entityManager->saveEntity($keyEntity, [
            SaveOption::SILENT => true,
        ]);

        return [
            'user' => $user,
            'key' => $keyEntity,
            'allowedScopes' => $this->parseAllowedScopes($keyEntity->get('allowedScopes')),
        ];
    }

    /**
     * @return list<string>
     */
    public function parseAllowedScopes(mixed $raw): array
    {
        if (is_array($raw)) {
            $decoded = $raw;
        } else {
            $str = trim((string) ($raw ?? ''));
            if ($str === '') {
                return [];
            }
            $decoded = json_decode($str, true);
            if (!is_array($decoded)) {
                return [];
            }
        }

        $out = [];
        foreach ($decoded as $item) {
            if (!is_string($item)) {
                continue;
            }
            $clean = trim($item);
            if ($clean !== '' && preg_match('/^[A-Z][A-Za-z0-9]{1,60}$/', $clean) && !$this->isBlockedScope($clean)) {
                $out[$clean] = true;
            }
        }

        return array_keys($out);
    }

    public function isBlockedScope(string $entityType): bool
    {
        return in_array($entityType, self::BLOCKED_SCOPES, true);
    }

    public function validateEntityType(string $entityType, array $allowedScopes, bool $isWrite = false): string
    {
        $clean = trim($entityType);
        if (!preg_match('/^[A-Z][A-Za-z0-9]{1,60}$/', $clean)) {
            throw new Forbidden('Invalid entity type.');
        }

        if ($this->isBlockedScope($clean)) {
            throw new Forbidden('Access to this system scope is not allowed via personal API keys.');
        }

        if ($isWrite && in_array($clean, self::READ_ONLY_SCOPES, true)) {
            throw new Forbidden('Write operations on ' . $clean . ' are not allowed via personal API keys.');
        }

        if (!$this->metadata->get(['scopes', $clean, 'entity'])) {
            throw new Forbidden('Unknown or non-entity scope: ' . $clean);
        }

        if (count($allowedScopes) > 0 && !in_array($clean, $allowedScopes, true)) {
            throw new Forbidden('This personal API key is not scoped for ' . $clean . '.');
        }

        return $clean;
    }

    public function validateRecordId(string $id): string
    {
        $clean = trim($id);
        if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $clean)) {
            throw new Forbidden('Invalid record identifier.');
        }
        return $clean;
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function sanitizeInputData(array $input, string $entityType, User $user, string $action): array
    {
        $forbiddenFields = $this->aclManager->getScopeForbiddenFieldList($user, $entityType, $action);
        $fieldDefs = $this->metadata->get(['entityDefs', $entityType, 'fields']) ?? [];

        $clean = [];
        foreach ($input as $field => $value) {
            if (!is_string($field) || $field === '') {
                continue;
            }
            if (in_array($field, self::PROTECTED_WRITE_FIELDS, true)) {
                continue;
            }
            if (in_array($field, $forbiddenFields, true)) {
                continue;
            }
            // Allow base field name or {link}Id / {link}Ids / {link}Name
            $isKnown = array_key_exists($field, $fieldDefs)
                || (str_ends_with($field, 'Id') && array_key_exists(substr($field, 0, -2), $fieldDefs))
                || (str_ends_with($field, 'Ids') && array_key_exists(substr($field, 0, -3), $fieldDefs))
                || (str_ends_with($field, 'Name') && array_key_exists(substr($field, 0, -4), $fieldDefs))
                || (str_ends_with($field, 'Type') && array_key_exists(substr($field, 0, -4), $fieldDefs));

            if (!$isKnown) {
                continue;
            }

            $baseField = $field;
            if (!array_key_exists($baseField, $fieldDefs)) {
                if (str_ends_with($field, 'Id')) $baseField = substr($field, 0, -2);
                elseif (str_ends_with($field, 'Ids')) $baseField = substr($field, 0, -3);
                elseif (str_ends_with($field, 'Name')) $baseField = substr($field, 0, -4);
                elseif (str_ends_with($field, 'Type')) $baseField = substr($field, 0, -4);
            }
            if (in_array($baseField, $forbiddenFields, true)) {
                continue;
            }

            $clean[$field] = $value;
        }

        return $clean;
    }

    /**
     * Converts an ORM Entity to an associative array using getValueMap()
     * (Entity::toArray() was removed in EspoCRM 9.0+).
     *
     * @return array<string, mixed>
     */
    public function entityToArray(Entity $entity): array
    {
        $map = $entity->getValueMap();
        if (is_object($map)) {
            return get_object_vars($map);
        }
        return is_array($map) ? $map : [];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public function filterOutputData(array $row, string $entityType, User $user): array
    {
        $forbiddenFields = $this->aclManager->getScopeForbiddenFieldList($user, $entityType, Table::ACTION_READ);
        $out = [];

        foreach ($row as $field => $value) {
            if (!is_string($field)) {
                continue;
            }
            if (in_array($field, self::ALWAYS_HIDDEN_FIELDS, true)) {
                continue;
            }
            if (in_array($field, $forbiddenFields, true)) {
                continue;
            }
            $baseField = $field;
            if (str_ends_with($field, 'Id')) $baseField = substr($field, 0, -2);
            elseif (str_ends_with($field, 'Ids')) $baseField = substr($field, 0, -3);
            elseif (str_ends_with($field, 'Name')) $baseField = substr($field, 0, -4);
            elseif (str_ends_with($field, 'Names')) $baseField = substr($field, 0, -5);
            if ($baseField !== $field && in_array($baseField, $forbiddenFields, true)) {
                continue;
            }
            $out[$field] = $value;
        }

        return $out;
    }

    /**
     * @return list<string>
     */
    public function getAvailableScopesForUser(User $user): array
    {
        $scopes = $this->metadata->get(['scopes']) ?? [];
        $out = [];
        foreach ($scopes as $scope => $defs) {
            if (!is_string($scope) || !is_array($defs)) {
                continue;
            }
            if (empty($defs['entity']) || !empty($defs['disabled'])) {
                continue;
            }
            if ($this->isBlockedScope($scope)) {
                continue;
            }
            if (!$this->aclManager->checkScope($user, $scope, Table::ACTION_READ)) {
                continue;
            }
            $out[] = $scope;
        }
        sort($out);
        return $out;
    }

    /**
     * @return array<string, mixed>
     */
    public function formatKeySummary(Entity $key, bool $includeOwner = false): array
    {
        $data = [
            'id' => $key->getId(),
            'name' => (string) ($key->get('name') ?? ''),
            'keyPrefix' => (string) ($key->get('keyPrefix') ?? ''),
            'status' => (string) ($key->get('status') ?? 'Active'),
            'expiresAt' => $key->get('expiresAt') ?: null,
            'allowedScopes' => $this->parseAllowedScopes($key->get('allowedScopes')),
            'lastUsedAt' => $key->get('lastUsedAt') ?: null,
            'usageCount' => (int) ($key->get('usageCount') ?? 0),
            'lastIp' => $key->get('lastIp') ?: null,
            'createdAt' => $key->get('createdAt') ?: null,
        ];

        if ($includeOwner) {
            $ownerId = (string) ($key->get('ownerUserId') ?? '');
            $owner = $ownerId !== '' ? $this->entityManager->getEntityById('User', $ownerId) : null;
            $data['ownerUserId'] = $ownerId;
            $data['ownerUserName'] = $owner ? (string) ($owner->get('userName') ?? '') : '';
            $data['ownerName'] = $owner ? (string) ($owner->get('name') ?? $owner->get('userName') ?? '') : $ownerId;
        }

        return $data;
    }
}
`,
  });

  // 6. Self-service key management actions (authenticated session, noAuth: false)
  files.push({
    path: `${basePath}/Api/PersonalApiKeys/ListMyKeys.php`,
    language: 'php',
    summary: 'Returns personal API keys owned by the currently logged-in user.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Entities\\User;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class ListMyKeys implements Action
{
    public function __construct(
        private User $user,
        private EntityManager $entityManager,
        private KeyAuthenticator $authenticator
    ) {}

    public function process(Request $request): Response
    {
        $canOwn = $this->authenticator->canUserOwnKeys($this->user);
        $list = [];

        if ($canOwn) {
            $keys = $this->entityManager
                ->getRDBRepository('PersonalApiKey')
                ->where(['ownerUserId' => $this->user->getId()])
                ->order('createdAt', 'DESC')
                ->limit(0, 100)
                ->find();

            foreach ($keys as $key) {
                $list[] = $this->authenticator->formatKeySummary($key, false);
            }
        }

        return ResponseComposer::json([
            'enabled' => $this->authenticator->isFeatureEnabled(),
            'canCreate' => $canOwn && $this->authenticator->isFeatureEnabled(),
            'user' => [
                'id' => $this->user->getId(),
                'userName' => (string) ($this->user->get('userName') ?? ''),
                'name' => (string) ($this->user->get('name') ?? $this->user->get('userName') ?? ''),
                'isAdmin' => $this->user->isAdmin(),
            ],
            'availableScopes' => $canOwn ? $this->authenticator->getAvailableScopesForUser($this->user) : [],
            'keys' => $list,
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/CreateMyKey.php`,
    language: 'php',
    summary: 'Creates a new personal API key for the current user and returns the secret key once.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class CreateMyKey implements Action
{
    public function __construct(
        private User $user,
        private EntityManager $entityManager,
        private AclManager $aclManager,
        private KeyAuthenticator $authenticator
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->authenticator->isFeatureEnabled()) {
            throw new Forbidden('Personal API keys are disabled by the administrator.');
        }
        if (!$this->authenticator->canUserOwnKeys($this->user)) {
            throw new Forbidden('This account type cannot create personal API keys.');
        }

        $body = $request->getParsedBody();
        $name = trim((string) ($body->name ?? ''));
        if ($name === '' || strlen($name) > 120) {
            throw new BadRequest('Please provide a key name between 1 and 120 characters.');
        }

        $expiresAtRaw = trim((string) ($body->expiresAt ?? ''));
        $expiresAt = null;
        if ($expiresAtRaw !== '') {
            if (!preg_match('/^\\d{4}-\\d{2}-\\d{2}$/', $expiresAtRaw)) {
                throw new BadRequest('Expiry date must be in YYYY-MM-DD format.');
            }
            if ($expiresAtRaw < gmdate('Y-m-d')) {
                throw new BadRequest('Expiry date cannot be in the past.');
            }
            $expiresAt = $expiresAtRaw;
        }

        $requestedScopes = $this->authenticator->parseAllowedScopes($body->allowedScopes ?? []);
        $filteredScopes = [];
        foreach ($requestedScopes as $scope) {
            if ($this->aclManager->checkScope($this->user, $scope, Table::ACTION_READ)) {
                $filteredScopes[] = $scope;
            }
        }

        // Prevent runaway key creation per user
        $activeCount = $this->entityManager
            ->getRDBRepository('PersonalApiKey')
            ->where([
                'ownerUserId' => $this->user->getId(),
                'status' => 'Active',
            ])
            ->count();

        if ($activeCount >= 20) {
            throw new BadRequest('You already have 20 active personal API keys. Revoke an unused key first.');
        }

        $plainKey = 'epk_' . bin2hex(random_bytes(24));
        $keyPrefix = substr($plainKey, 0, 12);
        $keyHash = hash('sha256', $plainKey);

        $entity = $this->entityManager->getNewEntity('PersonalApiKey');
        $entity->set([
            'name' => $name,
            'keyPrefix' => $keyPrefix,
            'keyHash' => $keyHash,
            'status' => 'Active',
            'ownerUserId' => $this->user->getId(),
            'expiresAt' => $expiresAt,
            'allowedScopes' => count($filteredScopes) > 0 ? json_encode($filteredScopes) : null,
            'usageCount' => 0,
        ]);

        $this->entityManager->saveEntity($entity, [
            SaveOption::CREATED_BY_ID => $this->user->getId(),
            SaveOption::MODIFIED_BY_ID => $this->user->getId(),
        ]);

        $summary = $this->authenticator->formatKeySummary($entity, false);
        $summary['plainKey'] = $plainKey;

        return ResponseComposer::json([
            'key' => $summary,
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/RevokeMyKey.php`,
    language: 'php',
    summary: 'Revokes a personal API key owned by the user (or any key if caller is an Admin).',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Entities\\User;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class RevokeMyKey implements Action
{
    public function __construct(
        private User $user,
        private EntityManager $entityManager,
        private KeyAuthenticator $authenticator
    ) {}

    public function process(Request $request): Response
    {
        $id = $this->authenticator->validateRecordId((string) ($request->getRouteParam('id') ?? ''));
        $entity = $this->entityManager->getEntityById('PersonalApiKey', $id);
        if (!$entity) {
            throw new NotFound('Personal API key not found.');
        }

        $ownerId = (string) ($entity->get('ownerUserId') ?? '');
        if ($ownerId !== $this->user->getId() && !$this->user->isAdmin()) {
            throw new Forbidden('You can only revoke your own personal API keys.');
        }

        $entity->set('status', 'Revoked');
        $this->entityManager->saveEntity($entity, [
            SaveOption::MODIFIED_BY_ID => $this->user->getId(),
        ]);

        return ResponseComposer::json([
            'ok' => true,
            'key' => $this->authenticator->formatKeySummary($entity, $this->user->isAdmin()),
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/AdminListKeys.php`,
    language: 'php',
    summary: 'Admin-only list of all users personal API keys (never exposes secrets or hashes).',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Entities\\User;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class AdminListKeys implements Action
{
    public function __construct(
        private User $user,
        private EntityManager $entityManager,
        private KeyAuthenticator $authenticator
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->user->isAdmin()) {
            throw new Forbidden('Only Administrators can view all users personal API keys.');
        }

        $keys = $this->entityManager
            ->getRDBRepository('PersonalApiKey')
            ->order('createdAt', 'DESC')
            ->limit(0, 200)
            ->find();

        $list = [];
        foreach ($keys as $key) {
            $list[] = $this->authenticator->formatKeySummary($key, true);
        }

        return ResponseComposer::json([
            'enabled' => $this->authenticator->isFeatureEnabled(),
            'keys' => $list,
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/AdminSaveSettings.php`,
    language: 'php',
    summary: 'Admin-only endpoint to enable or disable self-service personal API keys organization-wide.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\InjectableFactory;
use Espo\\Core\\Utils\\Config\\ConfigWriter;
use Espo\\Entities\\User;

class AdminSaveSettings implements Action
{
    public function __construct(
        private User $user,
        private InjectableFactory $injectableFactory
    ) {}

    public function process(Request $request): Response
    {
        if (!$this->user->isAdmin()) {
            throw new Forbidden('Only Administrators can change personal API key settings.');
        }

        $body = $request->getParsedBody();
        $enabled = (bool) ($body->enabled ?? false);

        $writer = $this->injectableFactory->create(ConfigWriter::class);
        $writer->set('personalApiKeysEnabled', $enabled);
        $writer->save();

        return ResponseComposer::json([
            'ok' => true,
            'enabled' => $enabled,
        ]);
    }
}
`,
  });

  // 7. Personal API Gateway actions (authenticated strictly via X-Api-Key header!)
  files.push({
    path: `${basePath}/Api/PersonalApiKeys/GatewayMe.php`,
    language: 'php',
    summary: 'Returns the identity and permissions of the user authenticated by the personal X-Api-Key.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;

class GatewayMe implements Action
{
    public function __construct(
        private KeyAuthenticator $authenticator
    ) {}

    public function process(Request $request): Response
    {
        $auth = $this->authenticator->authenticate($request);
        $user = $auth['user'];
        $key = $auth['key'];

        return ResponseComposer::json([
            'ok' => true,
            'authenticatedAs' => (string) ($user->get('userName') ?? ''),
            'user' => [
                'id' => $user->getId(),
                'userName' => (string) ($user->get('userName') ?? ''),
                'name' => (string) ($user->get('name') ?? $user->get('userName') ?? ''),
                'emailAddress' => $user->get('emailAddress') ?: null,
                'type' => (string) ($user->get('type') ?? 'regular'),
                'isAdmin' => $user->isAdmin(),
            ],
            'key' => [
                'name' => (string) ($key->get('name') ?? ''),
                'keyPrefix' => (string) ($key->get('keyPrefix') ?? ''),
                'expiresAt' => $key->get('expiresAt') ?: null,
                'allowedScopes' => $auth['allowedScopes'],
                'usageCount' => (int) ($key->get('usageCount') ?? 0),
                'lastUsedAt' => $key->get('lastUsedAt') ?: null,
            ],
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/GatewayList.php`,
    language: 'php',
    summary: 'Lists records on behalf of the personal API key owner using their exact ACLs and team visibility.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Select\\SearchParams;
use Espo\\Core\\Select\\SelectBuilderFactory;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class GatewayList implements Action
{
    public function __construct(
        private KeyAuthenticator $authenticator,
        private AclManager $aclManager,
        private SelectBuilderFactory $selectBuilderFactory,
        private EntityManager $entityManager
    ) {}

    public function process(Request $request): Response
    {
        $auth = $this->authenticator->authenticate($request);
        $user = $auth['user'];

        $entityType = $this->authenticator->validateEntityType(
            (string) ($request->getRouteParam('entity') ?? ''),
            $auth['allowedScopes'],
            false
        );

        if (!$this->aclManager->checkScope($user, $entityType, Table::ACTION_READ)) {
            throw new Forbidden('User does not have read permission for ' . $entityType . '.');
        }

        $params = $request->getQueryParams();
        $rawMaxSize = isset($params['maxSize']) ? (int) $params['maxSize'] : 20;
        $maxSize = max(1, min(200, $rawMaxSize));
        $offset = max(0, isset($params['offset']) ? (int) $params['offset'] : 0);

        $rawSearch = [
            'maxSize' => $maxSize,
            'offset' => $offset,
        ];
        if (!empty($params['orderBy']) && is_string($params['orderBy'])) {
            $rawSearch['orderBy'] = $params['orderBy'];
        }
        if (!empty($params['order']) && is_string($params['order'])) {
            $rawSearch['order'] = strtoupper($params['order']) === 'ASC' ? 'asc' : 'desc';
        }
        if (!empty($params['where']) && is_array($params['where'])) {
            $rawSearch['where'] = $params['where'];
        }
        if (!empty($params['primaryFilter']) && is_string($params['primaryFilter'])) {
            $rawSearch['primaryFilter'] = $params['primaryFilter'];
        }

        $searchParams = SearchParams::fromRaw($rawSearch);

        $query = $this->selectBuilderFactory
            ->create()
            ->from($entityType)
            ->forUser($user)
            ->withStrictAccessControl()
            ->withSearchParams($searchParams)
            ->build();

        $repository = $this->entityManager->getRDBRepository($entityType);
        $collection = $repository->clone($query)->find();
        $total = $repository->clone($query)->count();

        $list = [];
        foreach ($collection as $entity) {
            $list[] = $this->authenticator->filterOutputData(
                $this->authenticator->entityToArray($entity),
                $entityType,
                $user
            );
        }

        return ResponseComposer::json([
            'total' => $total,
            'list' => $list,
            'authenticatedAs' => (string) ($user->get('userName') ?? ''),
        ]);
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/GatewayRead.php`,
    language: 'php',
    summary: 'Reads a single record as the personal API key owner, enforcing entity-level read ACL.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class GatewayRead implements Action
{
    public function __construct(
        private KeyAuthenticator $authenticator,
        private AclManager $aclManager,
        private EntityManager $entityManager
    ) {}

    public function process(Request $request): Response
    {
        $auth = $this->authenticator->authenticate($request);
        $user = $auth['user'];

        $entityType = $this->authenticator->validateEntityType(
            (string) ($request->getRouteParam('entity') ?? ''),
            $auth['allowedScopes'],
            false
        );
        $id = $this->authenticator->validateRecordId((string) ($request->getRouteParam('id') ?? ''));

        $entity = $this->entityManager->getEntityById($entityType, $id);
        if (!$entity) {
            throw new NotFound($entityType . ' record not found.');
        }

        if (!$this->aclManager->checkEntity($user, $entity, Table::ACTION_READ)) {
            throw new Forbidden('User does not have access to this ' . $entityType . ' record.');
        }

        return ResponseComposer::json(
            $this->authenticator->filterOutputData(
                $this->authenticator->entityToArray($entity),
                $entityType,
                $user
            )
        );
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/GatewayCreate.php`,
    language: 'php',
    summary: 'Creates a record attributed directly to the personal API key owner (createdById/modifiedById).',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class GatewayCreate implements Action
{
    public function __construct(
        private KeyAuthenticator $authenticator,
        private AclManager $aclManager,
        private EntityManager $entityManager
    ) {}

    public function process(Request $request): Response
    {
        $auth = $this->authenticator->authenticate($request);
        $user = $auth['user'];

        $entityType = $this->authenticator->validateEntityType(
            (string) ($request->getRouteParam('entity') ?? ''),
            $auth['allowedScopes'],
            true
        );

        if (!$this->aclManager->checkScope($user, $entityType, Table::ACTION_CREATE)) {
            throw new Forbidden('User does not have create permission for ' . $entityType . '.');
        }

        $body = $request->getParsedBody();
        if (!is_object($body)) {
            throw new BadRequest('JSON object body required.');
        }

        $raw = json_decode(json_encode($body), true);
        if (!is_array($raw)) {
            throw new BadRequest('Invalid JSON body.');
        }

        $clean = $this->authenticator->sanitizeInputData($raw, $entityType, $user, Table::ACTION_CREATE);
        $entity = $this->entityManager->getNewEntity($entityType);
        $entity->set($clean);

        if ($entity->hasAttribute('assignedUserId') && empty($entity->get('assignedUserId'))) {
            $entity->set('assignedUserId', $user->getId());
        }

        $this->entityManager->saveEntity($entity, [
            SaveOption::CREATED_BY_ID => $user->getId(),
            SaveOption::MODIFIED_BY_ID => $user->getId(),
        ]);

        return ResponseComposer::json(
            $this->authenticator->filterOutputData(
                $this->authenticator->entityToArray($entity),
                $entityType,
                $user
            )
        );
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/GatewayUpdate.php`,
    language: 'php',
    summary: 'Updates a record as the personal API key owner, enforcing entity-level edit ACL and modifiedById.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Core\\ORM\\Repository\\Option\\SaveOption;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class GatewayUpdate implements Action
{
    public function __construct(
        private KeyAuthenticator $authenticator,
        private AclManager $aclManager,
        private EntityManager $entityManager
    ) {}

    public function process(Request $request): Response
    {
        $auth = $this->authenticator->authenticate($request);
        $user = $auth['user'];

        $entityType = $this->authenticator->validateEntityType(
            (string) ($request->getRouteParam('entity') ?? ''),
            $auth['allowedScopes'],
            true
        );
        $id = $this->authenticator->validateRecordId((string) ($request->getRouteParam('id') ?? ''));

        $entity = $this->entityManager->getEntityById($entityType, $id);
        if (!$entity) {
            throw new NotFound($entityType . ' record not found.');
        }

        if (!$this->aclManager->checkEntity($user, $entity, Table::ACTION_EDIT)) {
            throw new Forbidden('User does not have edit permission for this ' . $entityType . ' record.');
        }

        $body = $request->getParsedBody();
        if (!is_object($body)) {
            throw new BadRequest('JSON object body required.');
        }

        $raw = json_decode(json_encode($body), true);
        if (!is_array($raw)) {
            throw new BadRequest('Invalid JSON body.');
        }

        $clean = $this->authenticator->sanitizeInputData($raw, $entityType, $user, Table::ACTION_EDIT);
        $entity->set($clean);

        $this->entityManager->saveEntity($entity, [
            SaveOption::MODIFIED_BY_ID => $user->getId(),
        ]);

        return ResponseComposer::json(
            $this->authenticator->filterOutputData(
                $this->authenticator->entityToArray($entity),
                $entityType,
                $user
            )
        );
    }
}
`,
  });

  files.push({
    path: `${basePath}/Api/PersonalApiKeys/GatewayDelete.php`,
    language: 'php',
    summary: 'Deletes a record as the personal API key owner, enforcing entity-level delete ACL.',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Api\\PersonalApiKeys;

use Espo\\Core\\Acl\\Table;
use Espo\\Core\\AclManager;
use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\Forbidden;
use Espo\\Core\\Exceptions\\NotFound;
use Espo\\Modules\\${moduleName}\\Classes\\PersonalApi\\KeyAuthenticator;
use Espo\\ORM\\EntityManager;

class GatewayDelete implements Action
{
    public function __construct(
        private KeyAuthenticator $authenticator,
        private AclManager $aclManager,
        private EntityManager $entityManager
    ) {}

    public function process(Request $request): Response
    {
        $auth = $this->authenticator->authenticate($request);
        $user = $auth['user'];

        $entityType = $this->authenticator->validateEntityType(
            (string) ($request->getRouteParam('entity') ?? ''),
            $auth['allowedScopes'],
            true
        );
        $id = $this->authenticator->validateRecordId((string) ($request->getRouteParam('id') ?? ''));

        $entity = $this->entityManager->getEntityById($entityType, $id);
        if (!$entity) {
            throw new NotFound($entityType . ' record not found.');
        }

        if (!$this->aclManager->checkEntity($user, $entity, Table::ACTION_DELETE)) {
            throw new Forbidden('User does not have delete permission for this ' . $entityType . ' record.');
        }

        $entity->set('modifiedById', $user->getId());
        $this->entityManager->removeEntity($entity);

        return ResponseComposer::json([
            'deleted' => true,
            'id' => $id,
            'authenticatedAs' => (string) ($user->get('userName') ?? ''),
        ]);
    }
}
`,
  });

  // 8. User-facing Navbar "My API Keys" view
  files.push({
    path: `files/client/custom/src/views/${kebabModule}/site/navbar/my-api-keys.js`,
    language: 'javascript',
    summary:
      'Navbar key button and modal letting every individual user create, test, copy, and revoke their own personal API keys.',
    content: buildMyApiKeysNavbarView(kebabModule),
  });

  // 9. Admin Panel "Personal API Keys" view
  files.push({
    path: `files/client/custom/src/views/${kebabModule}/admin/personal-api-keys.js`,
    language: 'javascript',
    summary:
      'Admin panel to enable/disable personal API keys globally and inspect or revoke any user key.',
    content: buildAdminPersonalApiKeysView(kebabModule),
  });

  return files;
}

function buildMyApiKeysNavbarView(kebabModule: string): string {
  const viewId = `custom:views/${kebabModule}/site/navbar/my-api-keys`;
  return `define('${viewId}', ['view'], (View) => {
    return class extends View {
        templateContent = '<a href="javascript:" role="button" tabindex="0" class="nav-link my-api-keys-navbar-btn" data-action="openMyApiKeys" title="My Personal API Keys"><span class="fas fa-key"></span></a>';

        events = {
            'click [data-action="openMyApiKeys"]': function (e) {
                e.preventDefault();
                this.openModal();
            },
        };

        setup() {
            super.setup();
            this._loading = false;
            this._saving = false;
            this._enabled = true;
            this._canCreate = true;
            this._keys = [];
            this._availableScopes = [];
            this._user = null;
            this._newKey = null;
            this._testResult = null;
            this._error = '';
            this._formOpen = false;
        }

        esc(val) {
            return this.getHelper().escapeString(String(val === undefined || val === null ? '' : val));
        }

        getBaseGatewayUrl() {
            const origin = (window.location && window.location.origin) ? window.location.origin : '';
            return origin + '/api/v1/MyApi';
        }

        onRemove() {
            $('#espo-my-api-keys-overlay').remove();
            if (super.onRemove) {
                super.onRemove();
            }
        }

        ensureOverlay() {
            let $overlay = $('#espo-my-api-keys-overlay');
            if ($overlay.length > 0) return $overlay;

            $overlay = $(
                '<div id="espo-my-api-keys-overlay" style="display:none;position:fixed;inset:0;z-index:1070;background:rgba(15,23,42,0.45);align-items:center;justify-content:center;padding:16px;">' +
                    '<div role="dialog" aria-modal="true" aria-label="My Personal API Keys" style="width:100%;max-width:720px;max-height:90vh;background:var(--panel-bg,#ffffff);color:var(--text-color,#1e293b);border:1px solid var(--panel-border-color,#cbd5e1);border-radius:10px;box-shadow:0 20px 45px rgba(15,23,42,0.28);display:flex;flex-direction:column;overflow:hidden;">' +
                        '<div style="padding:14px 18px;border-bottom:1px solid var(--panel-border-color,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
                            '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
                                '<span class="fas fa-key" style="color:var(--brand-primary,#2563eb);"></span>' +
                                '<strong style="font-size:15px;">My Personal API Keys</strong>' +
                            '</div>' +
                            '<button type="button" class="btn btn-default btn-xs my-api-close"><span class="fas fa-times"></span></button>' +
                        '</div>' +
                        '<div class="my-api-body" style="flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:18px;"></div>' +
                    '</div>' +
                '</div>'
            );

            $('body').append($overlay);
            $overlay.on('click', (e) => {
                if (e.target === $overlay[0]) {
                    this.closeModal();
                }
            });
            $overlay.find('.my-api-close').on('click', () => this.closeModal());
            return $overlay;
        }

        openModal() {
            const $overlay = this.ensureOverlay();
            this._error = '';
            this._testResult = null;
            $overlay.css('display', 'flex');
            this.loadKeys();
        }

        closeModal() {
            this._newKey = null;
            this._formOpen = false;
            $('#espo-my-api-keys-overlay').hide();
        }

        loadKeys() {
            this._loading = true;
            this.renderBody();
            Espo.Ajax.getRequest('MyApiKeys').then((res) => {
                this._enabled = Boolean(res && res.enabled);
                this._canCreate = Boolean(res && res.canCreate);
                this._keys = Array.isArray(res && res.keys) ? res.keys : [];
                this._availableScopes = Array.isArray(res && res.availableScopes) ? res.availableScopes : [];
                this._user = (res && res.user) || null;
            }).catch((err) => {
                this._error = (err && err.message) ? String(err.message) : 'Failed to load your personal API keys.';
            }).finally(() => {
                this._loading = false;
                if (!this.isRemoved()) this.renderBody();
            });
        }

        renderBody() {
            const $body = $('#espo-my-api-keys-overlay .my-api-body');
            if (!$body.length) return;

            if (this._loading) {
                $body.html('<div style="padding:24px;text-align:center;font-size:13px;opacity:0.75;">Loading your personal API keys...</div>');
                return;
            }

            const gatewayUrl = this.getBaseGatewayUrl();
            const userLabel = this._user ? (this._user.name + ' (@' + this._user.userName + ')') : 'your account';
            let html = '';

            html += '<p style="font-size:12px;line-height:1.5;opacity:0.85;margin:0 0 14px;">' +
                'Connect external tools using your own API key. Requests sent to <code>' + this.esc(gatewayUrl) + '/&lt;Entity&gt;</code> with header <code>X-Api-Key</code> run strictly as <strong>' + this.esc(userLabel) + '</strong> — using your Roles, Teams, and <code>createdBy</code>/<code>modifiedBy</code> audit trail.' +
            '</p>';

            if (this._error) {
                html += '<div class="alert alert-danger" style="font-size:12px;margin-bottom:12px;">' + this.esc(this._error) + '</div>';
            }

            if (!this._enabled) {
                html += '<div class="alert alert-warning" style="font-size:13px;">Personal API keys are currently disabled by your EspoCRM Administrator.</div>';
                $body.html(html);
                return;
            }

            if (this._newKey && this._newKey.plainKey) {
                const curlCmd = 'curl -H "X-Api-Key: ' + this._newKey.plainKey + '" "' + gatewayUrl + '/me"';
                html +=
                    '<div class="alert alert-success" style="font-size:12px;margin-bottom:14px;">' +
                        '<div style="font-weight:600;margin-bottom:6px;">Key created! Copy it now — it will not be shown again:</div>' +
                        '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;">' +
                            '<input type="text" readonly class="form-control input-sm my-api-new-secret" value="' + this.esc(this._newKey.plainKey) + '" style="flex:1;min-width:200px;font-family:monospace;font-size:12px;">' +
                            '<button type="button" class="btn btn-primary btn-sm my-api-copy-key">Copy Key</button>' +
                            '<button type="button" class="btn btn-default btn-sm my-api-test-key">Test Key</button>' +
                        '</div>' +
                        '<div style="font-size:11px;margin-bottom:4px;opacity:0.9;">Quick verification command:</div>' +
                        '<pre style="margin:0;padding:8px;font-size:11px;background:rgba(15,23,42,0.08);border:1px solid rgba(15,23,42,0.12);border-radius:4px;white-space:pre-wrap;word-break:break-all;">' + this.esc(curlCmd) + '</pre>' +
                        (this._testResult
                            ? '<div style="margin-top:8px;font-size:12px;font-weight:600;">' + this.esc(this._testResult) + '</div>'
                            : '') +
                    '</div>';
            }

            if (this._canCreate) {
                if (!this._formOpen) {
                    html += '<div style="margin-bottom:14px;"><button type="button" class="btn btn-primary btn-sm my-api-open-form"><span class="fas fa-plus" style="margin-right:5px;"></span>Create Personal API Key</button></div>';
                } else {
                    let scopesHtml = '';
                    this._availableScopes.slice(0, 40).forEach((scope) => {
                        scopesHtml += '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:normal;margin:0;padding:3px 7px;border:1px solid var(--panel-border-color,#cbd5e1);border-radius:4px;cursor:pointer;">' +
                            '<input type="checkbox" class="my-api-scope-check" value="' + this.esc(scope) + '"> ' + this.esc(scope) +
                        '</label>';
                    });
                    html +=
                        '<form class="my-api-create-form" style="padding:14px;border:1px solid var(--panel-border-color,#cbd5e1);border-radius:8px;margin-bottom:16px;background:var(--main-bg,#f8fafc);">' +
                            '<div class="form-group" style="margin-bottom:10px;">' +
                                '<label style="font-size:12px;font-weight:600;">Key Label</label>' +
                                '<input type="text" class="form-control input-sm my-api-name" required maxlength="120" placeholder="e.g., My Zapier / n8n / Mobile Script">' +
                            '</div>' +
                            '<div class="form-group" style="margin-bottom:10px;">' +
                                '<label style="font-size:12px;font-weight:600;">Optional Expiry Date</label>' +
                                '<input type="date" class="form-control input-sm my-api-expires" style="max-width:200px;">' +
                            '</div>' +
                            '<div class="form-group" style="margin-bottom:12px;">' +
                                '<label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Allowed Entities <span style="font-weight:normal;opacity:0.7;">(leave all unchecked to allow every entity your role can access)</span></label>' +
                                '<div style="display:flex;flex-wrap:wrap;gap:6px;max-height:130px;overflow-y:auto;">' + scopesHtml + '</div>' +
                            '</div>' +
                            '<div style="display:flex;gap:8px;align-items:center;">' +
                                '<button type="submit" class="btn btn-primary btn-sm"' + (this._saving ? ' disabled' : '') + '>' + (this._saving ? 'Creating...' : 'Generate Key') + '</button>' +
                                '<button type="button" class="btn btn-default btn-sm my-api-cancel-form">Cancel</button>' +
                            '</div>' +
                        '</form>';
                }
            }

            if (this._keys.length === 0) {
                html += '<div style="padding:18px;border:1px dashed var(--panel-border-color,#cbd5e1);border-radius:8px;text-align:center;font-size:12px;opacity:0.75;">You have not created any personal API keys yet.</div>';
            } else {
                html += '<div style="overflow-x:auto;"><table class="table table-condensed" style="font-size:12px;margin-bottom:0;">' +
                    '<thead><tr><th>Label</th><th>Key Prefix</th><th>Status</th><th>Scopes</th><th>Last Used</th><th>Calls</th><th></th></tr></thead><tbody>';
                this._keys.forEach((k) => {
                    const isActive = k.status === 'Active';
                    const scopeText = Array.isArray(k.allowedScopes) && k.allowedScopes.length > 0
                        ? k.allowedScopes.join(', ')
                        : 'All role scopes';
                    const expText = k.expiresAt ? ('Exp ' + k.expiresAt) : '';
                    html += '<tr>' +
                        '<td><strong>' + this.esc(k.name) + '</strong>' + (expText ? '<div style="font-size:10px;opacity:0.65;">' + this.esc(expText) + '</div>' : '') + '</td>' +
                        '<td><code>' + this.esc(k.keyPrefix) + '...</code></td>' +
                        '<td><span style="font-weight:600;color:' + (isActive ? '#059669' : '#b91c1c') + ';">' + this.esc(k.status) + '</span></td>' +
                        '<td style="max-width:150px;word-break:break-word;">' + this.esc(scopeText) + '</td>' +
                        '<td>' + this.esc(k.lastUsedAt || 'Never') + '</td>' +
                        '<td>' + this.esc(String(k.usageCount || 0)) + '</td>' +
                        '<td style="text-align:right;">' +
                            (isActive
                                ? '<button type="button" class="btn btn-danger btn-xs my-api-revoke-btn" data-id="' + this.esc(k.id) + '">Revoke</button>'
                                : '') +
                        '</td>' +
                    '</tr>';
                });
                html += '</tbody></table></div>';
            }

            $body.html(html);

            $body.find('.my-api-open-form').on('click', () => {
                this._formOpen = true;
                this._error = '';
                this.renderBody();
            });
            $body.find('.my-api-cancel-form').on('click', () => {
                this._formOpen = false;
                this.renderBody();
            });
            $body.find('.my-api-copy-key').on('click', () => {
                const secret = this._newKey && this._newKey.plainKey;
                if (!secret) return;
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                    navigator.clipboard.writeText(secret).then(() => {
                        Espo.Ui.success('API key copied to clipboard.');
                    }).catch(() => {});
                } else {
                    const $input = $body.find('.my-api-new-secret');
                    $input.trigger('focus');
                    $input[0].select();
                }
            });
            $body.find('.my-api-test-key').on('click', () => {
                const secret = this._newKey && this._newKey.plainKey;
                if (!secret) return;
                this._testResult = 'Testing...';
                this.renderBody();
                fetch(gatewayUrl + '/me', {
                    method: 'GET',
                    headers: { 'X-Api-Key': secret },
                }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))).then(({ ok, d }) => {
                    if (ok && d && d.authenticatedAs) {
                        this._testResult = 'Verified! Connected as ' + (d.user && d.user.name ? d.user.name : d.authenticatedAs) + ' (@' + d.authenticatedAs + ').';
                    } else {
                        this._testResult = 'Test failed: ' + ((d && d.message) ? d.message : 'Unable to verify key.');
                    }
                }).catch((err) => {
                    this._testResult = 'Test failed: ' + (err && err.message ? err.message : 'Network error.');
                }).finally(() => {
                    if (!this.isRemoved()) this.loadKeys();
                });
            });
            $body.find('.my-api-create-form').on('submit', (e) => {
                e.preventDefault();
                if (this._saving) return;
                const name = String($body.find('.my-api-name').val() || '').trim();
                const expiresAt = String($body.find('.my-api-expires').val() || '').trim();
                const allowedScopes = [];
                $body.find('.my-api-scope-check:checked').each((_, el) => {
                    allowedScopes.push(String($(el).val() || ''));
                });
                if (!name) return;

                this._saving = true;
                this._error = '';
                this._testResult = null;
                this.renderBody();

                Espo.Ajax.postRequest('MyApiKeys', {
                    name,
                    expiresAt: expiresAt || undefined,
                    allowedScopes,
                }).then((res) => {
                    this._newKey = (res && res.key) || null;
                    this._formOpen = false;
                    this.loadKeys();
                }).catch((err) => {
                    this._error = (err && err.message) ? String(err.message) : 'Failed to create personal API key.';
                    this.renderBody();
                }).finally(() => {
                    this._saving = false;
                });
            });
            $body.find('.my-api-revoke-btn').on('click', (e) => {
                const id = String($(e.currentTarget).attr('data-id') || '');
                if (!id) return;
                this.confirm('Revoke this personal API key? Any connected tool using it will stop working immediately.', () => {
                    Espo.Ajax.postRequest('MyApiKeys/' + encodeURIComponent(id) + '/revoke', {}).then(() => {
                        if (this._newKey && this._newKey.id === id) {
                            this._newKey = null;
                        }
                        Espo.Ui.success('Personal API key revoked.');
                        this.loadKeys();
                    }).catch((err) => {
                        this._error = (err && err.message) ? String(err.message) : 'Could not revoke key.';
                        this.renderBody();
                    });
                });
            });
        }
    };
});
`;
}

function buildAdminPersonalApiKeysView(kebabModule: string): string {
  const viewId = `custom:views/${kebabModule}/admin/personal-api-keys`;
  return `define('${viewId}', ['view'], (View) => {
    return class extends View {
        templateContent = '<div class="personal-api-admin-wrap" style="max-width:960px;padding:12px 0;"></div>';

        setup() {
            super.setup();
            this._loading = true;
            this._saving = false;
            this._enabled = true;
            this._keys = [];
            this._statusMsg = '';
            this._statusKind = 'info';
        }

        esc(val) {
            return this.getHelper().escapeString(String(val === undefined || val === null ? '' : val));
        }

        afterRender() {
            if (super.afterRender) super.afterRender();
            this.loadData();
        }

        loadData() {
            this._loading = true;
            this.renderContent();
            Espo.Ajax.getRequest('MyApiKeys/admin/all').then((res) => {
                this._enabled = Boolean(res && res.enabled);
                this._keys = Array.isArray(res && res.keys) ? res.keys : [];
            }).catch((err) => {
                this._statusKind = 'danger';
                this._statusMsg = (err && err.message) ? String(err.message) : 'Only Administrators can manage personal API keys.';
            }).finally(() => {
                this._loading = false;
                if (!this.isRemoved()) this.renderContent();
            });
        }

        renderContent() {
            const $wrap = this.$el.find('.personal-api-admin-wrap');
            if (!$wrap.length) return;

            if (!this.getUser().isAdmin()) {
                $wrap.html('<div class="alert alert-danger">Only EspoCRM Administrators can manage personal API keys.</div>');
                return;
            }

            if (this._loading) {
                $wrap.html('<div style="padding:20px;font-size:13px;opacity:0.7;">Loading personal API keys...</div>');
                return;
            }

            const statusHtml = this._statusMsg
                ? '<div class="alert alert-' + this.esc(this._statusKind) + '" style="margin-top:12px;margin-bottom:0;font-size:13px;">' + this.esc(this._statusMsg) + '</div>'
                : '';

            let rowsHtml = '';
            if (this._keys.length === 0) {
                rowsHtml = '<tr><td colspan="7" style="text-align:center;opacity:0.7;padding:18px;">No personal API keys created by users yet.</td></tr>';
            } else {
                this._keys.forEach((k) => {
                    const isActive = k.status === 'Active';
                    const scopeText = Array.isArray(k.allowedScopes) && k.allowedScopes.length > 0
                        ? k.allowedScopes.join(', ')
                        : 'All role scopes';
                    rowsHtml += '<tr>' +
                        '<td><strong>' + this.esc(k.ownerName || k.ownerUserName || k.ownerUserId) + '</strong><div style="font-size:11px;opacity:0.7;">@' + this.esc(k.ownerUserName || '') + '</div></td>' +
                        '<td>' + this.esc(k.name) + '</td>' +
                        '<td><code>' + this.esc(k.keyPrefix) + '...</code></td>' +
                        '<td><span style="font-weight:600;color:' + (isActive ? '#059669' : '#b91c1c') + ';">' + this.esc(k.status) + '</span></td>' +
                        '<td>' + this.esc(scopeText) + '</td>' +
                        '<td>' + this.esc(k.lastUsedAt || 'Never') + ' (' + this.esc(String(k.usageCount || 0)) + ')</td>' +
                        '<td style="text-align:right;">' +
                            (isActive
                                ? '<button type="button" class="btn btn-danger btn-xs admin-revoke-key" data-id="' + this.esc(k.id) + '">Revoke</button>'
                                : '') +
                        '</td>' +
                    '</tr>';
                });
            }

            $wrap.html(
                '<div class="panel panel-default">' +
                    '<div class="panel-heading"><h4 class="panel-title">Personal API Keys (Self-Service for Individual Users)</h4></div>' +
                    '<div class="panel-body">' +
                        '<p class="text-muted" style="font-size:13px;margin-bottom:14px;">Allows regular EspoCRM users to create their own revocable <code>X-Api-Key</code> tokens via the key icon in the top navbar. Requests sent to <code>/api/v1/MyApi/&lt;Entity&gt;</code> enforce that user\\'s exact Roles &amp; Teams and attribute <code>createdBy</code>/<code>modifiedBy</code> directly to them.</p>' +
                        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;padding:12px;background:var(--main-bg,#f8fafc);border:1px solid var(--panel-border-color,#e2e8f0);border-radius:6px;">' +
                            '<label style="margin:0;cursor:pointer;display:flex;align-items:center;gap:8px;">' +
                                '<input type="checkbox" class="admin-personal-api-toggle"' + (this._enabled ? ' checked' : '') + '> ' +
                                '<strong>Enable Personal API Keys for all users</strong>' +
                            '</label>' +
                            '<button type="button" class="btn btn-primary btn-sm admin-personal-api-save"' + (this._saving ? ' disabled' : '') + '>' + (this._saving ? 'Saving...' : 'Save Setting') + '</button>' +
                        '</div>' +
                        '<div style="overflow-x:auto;"><table class="table table-striped table-condensed" style="font-size:12px;margin-bottom:0;">' +
                            '<thead><tr><th>User</th><th>Label</th><th>Prefix</th><th>Status</th><th>Scopes</th><th>Last Used (Calls)</th><th></th></tr></thead>' +
                            '<tbody>' + rowsHtml + '</tbody>' +
                        '</table></div>' +
                        statusHtml +
                    '</div>' +
                '</div>'
            );

            $wrap.find('.admin-personal-api-save').on('click', () => {
                const enabled = Boolean($wrap.find('.admin-personal-api-toggle').prop('checked'));
                this._saving = true;
                this._statusMsg = '';
                this.renderContent();
                Espo.Ajax.postRequest('MyApiKeys/admin/settings', { enabled }).then((res) => {
                    this._enabled = Boolean(res && res.enabled);
                    this._statusKind = 'success';
                    this._statusMsg = this._enabled
                        ? 'Personal API keys enabled for all regular and admin users.'
                        : 'Personal API keys disabled globally.';
                }).catch((err) => {
                    this._statusKind = 'danger';
                    this._statusMsg = (err && err.message) ? String(err.message) : 'Failed to save setting.';
                }).finally(() => {
                    this._saving = false;
                    if (!this.isRemoved()) this.renderContent();
                });
            });

            $wrap.find('.admin-revoke-key').on('click', (e) => {
                const id = String($(e.currentTarget).attr('data-id') || '');
                if (!id) return;
                this.confirm('Revoke this user\\'s personal API key?', () => {
                    Espo.Ajax.postRequest('MyApiKeys/' + encodeURIComponent(id) + '/revoke', {}).then(() => {
                        this._statusKind = 'success';
                        this._statusMsg = 'Key revoked.';
                        this.loadData();
                    }).catch((err) => {
                        this._statusKind = 'danger';
                        this._statusMsg = (err && err.message) ? String(err.message) : 'Could not revoke key.';
                        this.renderContent();
                    });
                });
            });
        }
    };
});
`;
}
