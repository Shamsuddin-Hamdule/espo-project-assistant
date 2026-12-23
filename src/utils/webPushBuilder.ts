import { GeneratedExtensionFile } from '../types/espo';

function prettyJson(obj: unknown): string {
  return JSON.stringify(obj, null, 4) + '\n';
}

export interface WebPushRouteDef {
  route: string;
  method: string;
  actionClassName: string;
  noAuth: boolean;
}

export function getWebPushRoutes(moduleName: string): WebPushRouteDef[] {
  const apiNs = `Espo\\Modules\\${moduleName}\\Api`;
  return [
    {
      route: '/WebPush/publicKey',
      method: 'get',
      actionClassName: `${apiNs}\\WebPushPublicKey`,
      noAuth: false,
    },
    {
      route: '/WebPush/subscribe',
      method: 'post',
      actionClassName: `${apiNs}\\WebPushSubscribe`,
      noAuth: false,
    },
    {
      route: '/WebPush/unsubscribe',
      method: 'post',
      actionClassName: `${apiNs}\\WebPushUnsubscribe`,
      noAuth: false,
    },
    {
      route: '/WebPush/test',
      method: 'post',
      actionClassName: `${apiNs}\\WebPushTest`,
      noAuth: false,
    },
  ];
}

export interface WebPushBuildParams {
  moduleName: string;
  basePath: string;
  appName: string;
}

export function buildWebPushFiles(params: WebPushBuildParams): GeneratedExtensionFile[] {
  const { moduleName, basePath, appName } = params;
  const cleanAppName = (appName || 'Parkers CRM').trim() || 'Parkers CRM';
  const appNamePhp = cleanAppName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const apiBase = `${basePath}/Api`;
  const apiNs = `Espo\\Modules\\${moduleName}\\Api`;
  const classesNs = `Espo\\Modules\\${moduleName}\\Classes`;
  const serviceFqcn = `${classesNs}\\WebPushService`;
  const files: GeneratedExtensionFile[] = [];

  // 1. Hidden PushSubscription entity metadata
  files.push({
    path: `${basePath}/Resources/metadata/entityDefs/PushSubscription.json`,
    language: 'json',
    summary:
      'Stores per-user browser/device Web Push subscriptions so notifications can ring even when the PWA is closed.',
    content: prettyJson({
      fields: {
        name: {
          type: 'varchar',
          maxLength: 180,
          readOnly: true,
        },
        userId: {
          type: 'varchar',
          maxLength: 64,
          required: true,
          index: true,
        },
        endpoint: {
          type: 'text',
          required: true,
        },
        endpointHash: {
          type: 'varchar',
          maxLength: 64,
          required: true,
          index: true,
        },
        p256dh: {
          type: 'varchar',
          maxLength: 255,
          required: true,
        },
        auth: {
          type: 'varchar',
          maxLength: 255,
          required: true,
        },
        userAgent: {
          type: 'varchar',
          maxLength: 255,
        },
        createdAt: {
          type: 'datetime',
          readOnly: true,
        },
        modifiedAt: {
          type: 'datetime',
          readOnly: true,
        },
      },
      links: {},
      indexes: {
        userEndpointHash: {
          columns: ['userId', 'endpointHash'],
        },
      },
    }),
  });

  files.push({
    path: `${basePath}/Resources/metadata/scopes/PushSubscription.json`,
    language: 'json',
    summary: 'Marks PushSubscription as an internal server-managed entity hidden from navigation and standard ACL.',
    content: prettyJson({
      entity: true,
      layouts: false,
      tab: false,
      acl: false,
      module: moduleName,
      customizable: false,
      importable: false,
      disabled: false,
      type: 'Base',
    }),
  });

  files.push({
    path: `${basePath}/Resources/i18n/en_US/PushSubscription.json`,
    language: 'json',
    summary: 'English labels for PushSubscription.',
    content: prettyJson({
      fields: {
        userId: 'User ID',
        endpoint: 'Push Endpoint',
        p256dh: 'Public Key',
        auth: 'Auth Secret',
        userAgent: 'Device',
      },
    }),
  });

  // 2. Pure PHP 8.3 WebPushService (RFC 8291 aes128gcm + RFC 8292 VAPID ES256)
  files.push({
    path: `${basePath}/Classes/WebPushService.php`,
    language: 'php',
    summary:
      'Auto-generates VAPID ES256 keys (stored server-only in config-internal.php) and sends RFC 8291 encrypted Web Push notifications via PHP OpenSSL + cURL.',
    content: `<?php

namespace ${classesNs};

use Espo\\Core\\InjectableFactory;
use Espo\\Core\\Utils\\Config;
use Espo\\Core\\Utils\\Config\\ConfigWriter;
use Espo\\Core\\Utils\\Log;
use Espo\\ORM\\EntityManager;
use Throwable;

class WebPushService
{
    public const APP_NAME = '${appNamePhp}';
    private const SPKI_P256_PREFIX_HEX = '3059301306072a8648ce3d020106082a8648ce3d030107034200';
    private const CONFIG_PUB_KEY = 'webPushVapidPublicKey';
    private const CONFIG_PRIV_KEY = 'webPushVapidPrivatePem';
    private const CONFIG_SUBJECT = 'webPushVapidSubject';

    public function __construct(
        private Config $config,
        private InjectableFactory $injectableFactory,
        private EntityManager $entityManager,
        private Log $log
    ) {}

    public function isSupported(): bool
    {
        return function_exists('openssl_pkey_new')
            && function_exists('openssl_pkey_derive')
            && function_exists('openssl_encrypt')
            && function_exists('curl_init');
    }

    /**
     * @return array{publicKey: string, privatePem: string, subject: string}|null
     */
    public function ensureVapidKeys(): ?array
    {
        if (!$this->isSupported()) {
            return null;
        }

        $pub = (string) ($this->config->get(self::CONFIG_PUB_KEY) ?? '');
        $priv = (string) ($this->config->get(self::CONFIG_PRIV_KEY) ?? '');
        $sub = (string) ($this->config->get(self::CONFIG_SUBJECT) ?? '');

        if ($pub !== '' && $priv !== '') {
            if ($sub === '') {
                $sub = $this->deriveSubject();
            }
            return ['publicKey' => $pub, 'privatePem' => $priv, 'subject' => $sub];
        }

        $key = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_EC,
            'curve_name' => 'prime256v1',
        ]);
        if (!$key) {
            $this->log->warning('[WebPush] Failed to generate P-256 VAPID keypair.');
            return null;
        }

        $privPem = '';
        if (!openssl_pkey_export($key, $privPem) || $privPem === '') {
            $this->log->warning('[WebPush] Failed to export VAPID private key.');
            return null;
        }

        $details = openssl_pkey_get_details($key);
        if (!is_array($details) || !isset($details['ec']['x'], $details['ec']['y'])) {
            $this->log->warning('[WebPush] Failed to read VAPID EC coordinates.');
            return null;
        }

        $x = str_pad((string) $details['ec']['x'], 32, "\\x00", STR_PAD_LEFT);
        $y = str_pad((string) $details['ec']['y'], 32, "\\x00", STR_PAD_LEFT);
        $rawPublic = "\\x04" . $x . $y;
        $pubB64u = $this->base64UrlEncode($rawPublic);
        $sub = $this->deriveSubject();

        try {
            $writer = $this->injectableFactory->create(ConfigWriter::class);
            $writer->set(self::CONFIG_PUB_KEY, $pubB64u);
            $writer->set(self::CONFIG_PRIV_KEY, $privPem);
            $writer->set(self::CONFIG_SUBJECT, $sub);
            $writer->save();
        } catch (Throwable $e) {
            $this->log->warning('[WebPush] Could not persist VAPID keys: ' . $e->getMessage());
            return null;
        }

        return ['publicKey' => $pubB64u, 'privatePem' => $privPem, 'subject' => $sub];
    }

    public function getPublicKey(): ?string
    {
        $keys = $this->ensureVapidKeys();
        return $keys ? $keys['publicKey'] : null;
    }

    public function isValidPushEndpoint(string $endpoint): bool
    {
        if ($endpoint === '' || strlen($endpoint) > 2048) {
            return false;
        }
        $parts = parse_url($endpoint);
        if (!is_array($parts)) {
            return false;
        }
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        if ($scheme !== 'https' || $host === '') {
            return false;
        }
        if ($host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
            return false;
        }
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            if (!filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return false;
            }
        }
        return true;
    }

    public function countSubscriptionsForUser(string $userId): int
    {
        if ($userId === '' || !$this->entityManager->hasRepository('PushSubscription')) {
            return 0;
        }
        return $this->entityManager->getRDBRepository('PushSubscription')
            ->where(['userId' => $userId])
            ->count();
    }

    /**
     * @param string[] $userIds
     * @param array<string, mixed> $payload
     * @return array{sent: int, failed: int, removed: int}
     */
    public function sendToUsers(array $userIds, array $payload): array
    {
        $unique = [];
        foreach ($userIds as $uid) {
            $uid = trim((string) $uid);
            if ($uid !== '') {
                $unique[$uid] = true;
            }
        }

        $stats = ['sent' => 0, 'failed' => 0, 'removed' => 0];
        foreach (array_keys($unique) as $uid) {
            $res = $this->sendToUser($uid, $payload);
            $stats['sent'] += $res['sent'];
            $stats['failed'] += $res['failed'];
            $stats['removed'] += $res['removed'];
        }
        return $stats;
    }

    /**
     * @param array<string, mixed> $payload
     * @return array{sent: int, failed: int, removed: int}
     */
    public function sendToUser(string $userId, array $payload): array
    {
        $stats = ['sent' => 0, 'failed' => 0, 'removed' => 0];
        if ($userId === '' || !$this->entityManager->hasRepository('PushSubscription')) {
            return $stats;
        }

        $keys = $this->ensureVapidKeys();
        if (!$keys) {
            return $stats;
        }

        $subscriptions = $this->entityManager->getRDBRepository('PushSubscription')
            ->where(['userId' => $userId])
            ->limit(0, 20)
            ->find();

        $jsonPayload = json_encode([
            'title' => (string) ($payload['title'] ?? self::APP_NAME),
            'body' => (string) ($payload['body'] ?? 'You have a new update.'),
            'url' => (string) ($payload['url'] ?? '/'),
            'tag' => (string) ($payload['tag'] ?? 'parkers-crm'),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        if ($jsonPayload === false) {
            return $stats;
        }

        foreach ($subscriptions as $sub) {
            $endpoint = (string) ($sub->get('endpoint') ?? '');
            $p256dh = (string) ($sub->get('p256dh') ?? '');
            $auth = (string) ($sub->get('auth') ?? '');

            if (!$this->isValidPushEndpoint($endpoint)) {
                $this->entityManager->removeEntity($sub);
                $stats['removed']++;
                continue;
            }

            try {
                $status = $this->sendSingle($endpoint, $p256dh, $auth, $jsonPayload, $keys);
                if ($status >= 200 && $status < 300) {
                    $stats['sent']++;
                } elseif ($status === 404 || $status === 410) {
                    $this->entityManager->removeEntity($sub);
                    $stats['removed']++;
                } else {
                    $stats['failed']++;
                }
            } catch (Throwable $e) {
                $stats['failed']++;
                $this->log->warning('[WebPush] Send failed: ' . $e->getMessage());
            }
        }

        return $stats;
    }

    /**
     * @param array{publicKey: string, privatePem: string, subject: string} $keys
     */
    private function sendSingle(
        string $endpoint,
        string $uaPublicB64u,
        string $authB64u,
        string $plaintext,
        array $keys
    ): int {
        $uaPublicRaw = $this->base64UrlDecode($uaPublicB64u);
        $authSecret = $this->base64UrlDecode($authB64u);
        if (strlen($uaPublicRaw) !== 65 || ord($uaPublicRaw[0]) !== 4 || strlen($authSecret) !== 16) {
            return 410;
        }

        $body = $this->encryptPayloadAes128Gcm($plaintext, $uaPublicRaw, $authSecret);
        if ($body === null) {
            return 0;
        }

        $parts = parse_url($endpoint);
        $aud = strtolower((string) ($parts['scheme'] ?? 'https')) . '://' . (string) ($parts['host'] ?? '');
        if (!empty($parts['port'])) {
            $aud .= ':' . (int) $parts['port'];
        }

        $jwt = $this->createVapidJwt($aud, $keys['subject'], $keys['privatePem']);
        if ($jwt === null) {
            return 0;
        }

        $ch = curl_init($endpoint);
        if (!$ch) {
            return 0;
        }

        $headers = [
            'Content-Type: application/octet-stream',
            'Content-Encoding: aes128gcm',
            'TTL: 86400',
            'Urgency: high',
            'Authorization: vapid t=' . $jwt . ', k=' . $keys['publicKey'],
            'Content-Length: ' . strlen($body),
        ];

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ]);

        curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($httpCode === 0 && $curlErr !== '') {
            $this->log->warning('[WebPush] cURL error: ' . $curlErr);
        }

        return $httpCode;
    }

    private function encryptPayloadAes128Gcm(string $plaintext, string $uaPublicRaw, string $authSecret): ?string
    {
        $asKey = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_EC,
            'curve_name' => 'prime256v1',
        ]);
        if (!$asKey) {
            return null;
        }

        $asDetails = openssl_pkey_get_details($asKey);
        if (!is_array($asDetails) || !isset($asDetails['ec']['x'], $asDetails['ec']['y'])) {
            return null;
        }

        $asPublicRaw = "\\x04"
            . str_pad((string) $asDetails['ec']['x'], 32, "\\x00", STR_PAD_LEFT)
            . str_pad((string) $asDetails['ec']['y'], 32, "\\x00", STR_PAD_LEFT);

        $uaSpkiDer = hex2bin(self::SPKI_P256_PREFIX_HEX) . $uaPublicRaw;
        $uaPem = "-----BEGIN PUBLIC KEY-----\\n"
            . chunk_split(base64_encode($uaSpkiDer), 64, "\\n")
            . "-----END PUBLIC KEY-----\\n";

        $uaKey = openssl_pkey_get_public($uaPem);
        if (!$uaKey) {
            return null;
        }

        $sharedSecret = openssl_pkey_derive($uaKey, $asKey, 32);
        if (!is_string($sharedSecret) || $sharedSecret === '') {
            return null;
        }

        $salt = random_bytes(16);
        $keyInfo = "WebPush: info\\x00" . $uaPublicRaw . $asPublicRaw;
        $prkKey = hash_hmac('sha256', $sharedSecret, $authSecret, true);
        $ikm = hash_hmac('sha256', $keyInfo . "\\x01", $prkKey, true);
        $prk = hash_hmac('sha256', $ikm, $salt, true);
        $cek = substr(hash_hmac('sha256', "Content-Encoding: aes128gcm\\x00\\x01", $prk, true), 0, 16);
        $nonce = substr(hash_hmac('sha256', "Content-Encoding: nonce\\x00\\x01", $prk, true), 0, 12);

        $padded = $plaintext . "\\x02";
        $tag = '';
        $ciphertext = openssl_encrypt($padded, 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16);
        if ($ciphertext === false || strlen($tag) !== 16) {
            return null;
        }

        return $salt . pack('N', 4096) . chr(65) . $asPublicRaw . $ciphertext . $tag;
    }

    private function createVapidJwt(string $aud, string $sub, string $privatePem): ?string
    {
        $header = $this->base64UrlEncode((string) json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
        $claims = $this->base64UrlEncode((string) json_encode([
            'aud' => $aud,
            'exp' => time() + 43200,
            'sub' => $sub,
        ], JSON_UNESCAPED_SLASHES));
        $unsigned = $header . '.' . $claims;

        $derSig = '';
        if (!openssl_sign($unsigned, $derSig, $privatePem, OPENSSL_ALGO_SHA256)) {
            return null;
        }

        $rawSig = $this->derToRawSignature($derSig);
        if (strlen($rawSig) !== 64) {
            return null;
        }

        return $unsigned . '.' . $this->base64UrlEncode($rawSig);
    }

    private function derToRawSignature(string $der): string
    {
        $len = strlen($der);
        if ($len < 8 || ord($der[0]) !== 0x30) {
            return '';
        }
        $pos = 1;
        $seqLen = ord($der[$pos++]);
        if ($seqLen & 0x80) {
            $numBytes = $seqLen & 0x7f;
            $pos += $numBytes;
        }
        if ($pos >= $len || ord($der[$pos++]) !== 0x02) {
            return '';
        }
        $rLen = ord($der[$pos++]);
        $r = substr($der, $pos, $rLen);
        $pos += $rLen;

        if ($pos >= $len || ord($der[$pos++]) !== 0x02) {
            return '';
        }
        $sLen = ord($der[$pos++]);
        $s = substr($der, $pos, $sLen);

        $r = str_pad(ltrim($r, "\\x00"), 32, "\\x00", STR_PAD_LEFT);
        $s = str_pad(ltrim($s, "\\x00"), 32, "\\x00", STR_PAD_LEFT);
        if (strlen($r) !== 32 || strlen($s) !== 32) {
            return '';
        }
        return $r . $s;
    }

    private function deriveSubject(): string
    {
        $siteUrl = (string) ($this->config->get('siteUrl') ?? '');
        $host = '';
        if ($siteUrl !== '') {
            $parsed = parse_url($siteUrl);
            if (is_array($parsed) && !empty($parsed['host'])) {
                $host = strtolower((string) $parsed['host']);
            }
        }
        if ($host === '' || $host === 'localhost' || filter_var($host, FILTER_VALIDATE_IP)) {
            $host = 'parkerscrm.local';
        }
        return 'mailto:notifications@' . $host;
    }

    public function base64UrlEncode(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    public function base64UrlDecode(string $b64): string
    {
        $pad = (4 - (strlen($b64) % 4)) % 4;
        $decoded = base64_decode(strtr($b64, '-_', '+/') . str_repeat('=', $pad), true);
        return $decoded === false ? '' : $decoded;
    }
}
`,
  });

  // 3. API Endpoint: GET /WebPush/publicKey
  files.push({
    path: `${apiBase}/WebPushPublicKey.php`,
    language: 'php',
    summary: 'Returns the VAPID public key (auto-generated on first call) and current user device subscription count.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Entities\\User;
use ${serviceFqcn};

class WebPushPublicKey implements Action
{
    public function __construct(
        private WebPushService $webPushService,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $supported = $this->webPushService->isSupported();
        $publicKey = $supported ? $this->webPushService->getPublicKey() : null;
        $userId = (string) ($this->user->getId() ?? '');

        return ResponseComposer::json([
            'supported' => $supported,
            'configured' => $publicKey !== null && $publicKey !== '',
            'publicKey' => $publicKey,
            'subscriptionCount' => $this->webPushService->countSubscriptionsForUser($userId),
        ]);
    }
}
`,
  });

  // 4. API Endpoint: POST /WebPush/subscribe
  files.push({
    path: `${apiBase}/WebPushSubscribe.php`,
    language: 'php',
    summary: 'Saves or updates a Web Push subscription for the authenticated user.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Core\\Exceptions\\BadRequest;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class WebPushSubscribe implements Action
{
    public function __construct(
        private WebPushService $webPushService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $data = $request->getParsedBody();
        $endpoint = trim((string) ($data->endpoint ?? ''));
        $p256dh = trim((string) ($data->keys->p256dh ?? $data->p256dh ?? ''));
        $auth = trim((string) ($data->keys->auth ?? $data->auth ?? ''));
        $userAgent = substr(trim((string) ($data->userAgent ?? $request->getHeader('User-Agent') ?? '')), 0, 250);

        if (!$this->webPushService->isValidPushEndpoint($endpoint)) {
            throw new BadRequest('Invalid HTTPS push endpoint.');
        }

        $rawPub = $this->webPushService->base64UrlDecode($p256dh);
        $rawAuth = $this->webPushService->base64UrlDecode($auth);
        if (strlen($rawPub) !== 65 || ord($rawPub[0]) !== 4 || strlen($rawAuth) !== 16) {
            throw new BadRequest('Invalid push encryption keys.');
        }

        $userId = (string) ($this->user->getId() ?? '');
        $endpointHash = hash('sha256', $endpoint);

        $existing = $this->entityManager->getRDBRepository('PushSubscription')
            ->where([
                'userId' => $userId,
                'endpointHash' => $endpointHash,
            ])
            ->findOne();

        if ($existing) {
            $existing->set([
                'endpoint' => $endpoint,
                'p256dh' => $p256dh,
                'auth' => $auth,
                'userAgent' => $userAgent,
            ]);
            $this->entityManager->saveEntity($existing);
        } else {
            $sub = $this->entityManager->getNewEntity('PushSubscription');
            $sub->set([
                'name' => substr($userAgent !== '' ? $userAgent : 'Web Push Device', 0, 120),
                'userId' => $userId,
                'endpoint' => $endpoint,
                'endpointHash' => $endpointHash,
                'p256dh' => $p256dh,
                'auth' => $auth,
                'userAgent' => $userAgent,
            ]);
            $this->entityManager->saveEntity($sub);
        }

        return ResponseComposer::json([
            'ok' => true,
            'subscriptionCount' => $this->webPushService->countSubscriptionsForUser($userId),
        ]);
    }
}
`,
  });

  // 5. API Endpoint: POST /WebPush/unsubscribe
  files.push({
    path: `${apiBase}/WebPushUnsubscribe.php`,
    language: 'php',
    summary: 'Removes a Web Push subscription belonging to the authenticated user.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Entities\\User;
use Espo\\ORM\\EntityManager;
use ${serviceFqcn};

class WebPushUnsubscribe implements Action
{
    public function __construct(
        private WebPushService $webPushService,
        private EntityManager $entityManager,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $data = $request->getParsedBody();
        $endpoint = trim((string) ($data->endpoint ?? ''));
        $userId = (string) ($this->user->getId() ?? '');

        if ($endpoint !== '') {
            $endpointHash = hash('sha256', $endpoint);
            $existing = $this->entityManager->getRDBRepository('PushSubscription')
                ->where([
                    'userId' => $userId,
                    'endpointHash' => $endpointHash,
                ])
                ->findOne();
            if ($existing) {
                $this->entityManager->removeEntity($existing);
            }
        }

        return ResponseComposer::json([
            'ok' => true,
            'subscriptionCount' => $this->webPushService->countSubscriptionsForUser($userId),
        ]);
    }
}
`,
  });

  // 6. API Endpoint: POST /WebPush/test
  files.push({
    path: `${apiBase}/WebPushTest.php`,
    language: 'php',
    summary: 'Sends an immediate test Web Push alert to the authenticated user devices.',
    content: `<?php

namespace ${apiNs};

use Espo\\Core\\Api\\Action;
use Espo\\Core\\Api\\Request;
use Espo\\Core\\Api\\Response;
use Espo\\Core\\Api\\ResponseComposer;
use Espo\\Entities\\User;
use ${serviceFqcn};

class WebPushTest implements Action
{
    public function __construct(
        private WebPushService $webPushService,
        private User $user
    ) {}

    public function process(Request $request): Response
    {
        $userId = (string) ($this->user->getId() ?? '');
        $stats = $this->webPushService->sendToUser($userId, [
            'title' => WebPushService::APP_NAME,
            'body' => 'Background alerts are active! You will be notified even when the app is closed.',
            'url' => '/',
            'tag' => 'webpush-test-' . time(),
        ]);

        return ResponseComposer::json($stats);
    }
}
`,
  });

  // 7. Hook: Notification AfterSave -> send background push for all EspoCRM bell notifications
  files.push({
    path: `${basePath}/Hooks/Notification/PushNotification.php`,
    language: 'php',
    summary:
      'Automatically dispatches a background Web Push alert whenever EspoCRM creates a new unread Notification (assignments, mentions, updates).',
    content: `<?php

namespace Espo\\Modules\\${moduleName}\\Hooks\\Notification;

use Espo\\Core\\Hook\\Hook\\AfterSave;
use Espo\\ORM\\Entity;
use Espo\\ORM\\Repository\\Option\\SaveOptions;
use ${serviceFqcn};
use Throwable;

class PushNotification implements AfterSave
{
    public function __construct(private readonly WebPushService $webPushService) {}

    public function afterSave(Entity $entity, SaveOptions $options): void
    {
        if (!$entity->isNew() || (bool) $entity->get('read')) {
            return;
        }

        $userId = (string) ($entity->get('userId') ?? '');
        if ($userId === '') {
            return;
        }

        try {
            $type = (string) ($entity->get('type') ?? '');
            $data = $entity->get('data');
            $arr = is_object($data) ? (array) $data : (is_array($data) ? $data : []);

            $entityType = (string) ($arr['entityType'] ?? $entity->get('relatedParentType') ?? $entity->get('relatedType') ?? '');
            $entityId = (string) ($arr['entityId'] ?? $entity->get('relatedParentId') ?? $entity->get('relatedId') ?? '');
            $entityName = trim((string) ($arr['entityName'] ?? ''));
            $userName = trim((string) ($arr['userName'] ?? ''));

            $title = WebPushService::APP_NAME;
            $body = 'You have a new CRM notification.';

            if ($type === 'Assign') {
                $title = $entityType !== '' ? WebPushService::APP_NAME . ' · Assigned ' . $entityType : WebPushService::APP_NAME;
                $body = $entityName !== ''
                    ? ($userName !== '' ? $userName . ' assigned you: ' . $entityName : 'Assigned to you: ' . $entityName)
                    : 'A record was assigned to you.';
            } elseif ($type === 'MentionInPost') {
                $title = WebPushService::APP_NAME . ' · Mention';
                $body = $userName !== '' ? $userName . ' mentioned you' . ($entityName !== '' ? ' on ' . $entityName : '.') : 'You were mentioned in a post.';
            } elseif ($type === 'Note') {
                $title = $entityType !== '' ? WebPushService::APP_NAME . ' · ' . $entityType . ' Update' : WebPushService::APP_NAME;
                $body = $entityName !== ''
                    ? ($userName !== '' ? $userName . ' updated ' . $entityName : 'New update on ' . $entityName)
                    : 'New activity update in your CRM.';
            } elseif ($type === 'EmailReceived') {
                $title = WebPushService::APP_NAME . ' · New Email';
                $body = $entityName !== '' ? $entityName : 'You received a new email.';
            } elseif ($entityName !== '') {
                $body = $entityName;
            }

            $url = '/';
            if ($entityType !== '' && $entityId !== '' && preg_match('/^[A-Za-z0-9_]+$/', $entityType) && preg_match('/^[A-Za-z0-9_-]+$/', $entityId)) {
                $url = '/#' . $entityType . '/view/' . $entityId;
            } elseif ($entityType !== '' && preg_match('/^[A-Za-z0-9_]+$/', $entityType)) {
                $url = '/#' . $entityType;
            }

            $this->webPushService->sendToUser($userId, [
                'title' => $title,
                'body' => mb_substr($body, 0, 180),
                'url' => $url,
                'tag' => 'espo-notif-' . ($entity->getId() ?? uniqid('', true)),
            ]);
        } catch (Throwable $e) {
            // Never block core Notification saves if push delivery fails
        }
    }
}
`,
  });

  return files;
}
