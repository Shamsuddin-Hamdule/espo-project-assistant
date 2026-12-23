import { GeneratedExtensionFile } from '../types/espo';

function prettyJson(obj: unknown): string {
  return JSON.stringify(obj, null, 4) + '\n';
}

export const PWA_ICON_FILES = [
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'apple-touch-icon.png',
] as const;

export interface PwaBuildParams {
  kebabModule: string;
  appName: string;
  enableWebPush?: boolean;
}

export function buildPwaFiles(params: PwaBuildParams): GeneratedExtensionFile[] {
  const { kebabModule, appName, enableWebPush = true } = params;
  const cleanName = (appName || 'Parkers CRM').trim() || 'Parkers CRM';
  const shortName = cleanName.length > 12 ? cleanName.slice(0, 12).trim() : cleanName;
  const files: GeneratedExtensionFile[] = [];

  // 1. Web App Manifest inside client/custom/pwa/manifest.json
  files.push({
    path: 'files/client/custom/pwa/manifest.json',
    language: 'json',
    summary:
      'Web App Manifest enabling Android, desktop Chrome/Edge, and iOS home-screen installation for the CRM.',
    content: prettyJson({
      id: '/',
      name: cleanName,
      short_name: shortName,
      description: `Install ${cleanName} for fast full-screen mobile and desktop access.`,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#046eb1',
      icons: [
        {
          src: 'pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: 'pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: 'pwa-maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    }),
  });

  // 2. Lightweight Service Worker inside writable client/custom/pwa/
  //    - Never caches /api/ so CRM & Team Chat stay live
  //    - Handles Web Push events so notifications ring even when the PWA is closed
  const appNameJson = JSON.stringify(cleanName);
  files.push({
    path: 'files/client/custom/pwa/espo-pwa-sw.js',
    language: 'javascript',
    summary:
      'Service worker stored inside client/custom/pwa/ (always writable by Extension Manager) that bypasses /api/ and displays background Web Push notifications.',
    content: `const CACHE_NAME = 'espo-pwa-shell-v3';
const DEFAULT_APP_NAME = ${appNameJson};

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            cache.addAll([
                '/client/custom/pwa/manifest.json',
                '/client/custom/pwa/pwa-192x192.png',
                '/client/custom/pwa/apple-touch-icon.png',
            ]).catch(() => undefined)
        )
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    // Never cache live CRM API calls or Team Chat polling
    if (url.pathname.startsWith('/api/')) return;
    event.respondWith(
        fetch(req).catch(() => caches.match(req))
    );
});

self.addEventListener('push', (event) => {
    let payload = {
        title: DEFAULT_APP_NAME,
        body: 'You have a new notification.',
        url: '/',
        tag: 'parkers-crm',
    };

    if (event.data) {
        try {
            const parsed = event.data.json();
            if (parsed && typeof parsed === 'object') {
                payload = {
                    title: parsed.title || DEFAULT_APP_NAME,
                    body: parsed.body || payload.body,
                    url: parsed.url || '/',
                    tag: parsed.tag || 'parkers-crm',
                };
            }
        } catch (_) {
            try {
                const text = event.data.text();
                if (text) payload.body = text;
            } catch (__) {
                // keep defaults
            }
        }
    }

    const safeUrl = (typeof payload.url === 'string' && payload.url.startsWith('/')) ? payload.url : '/';

    event.waitUntil(
        self.registration.showNotification(payload.title, {
            body: payload.body,
            icon: '/client/custom/pwa/pwa-192x192.png',
            badge: '/client/custom/pwa/pwa-192x192.png',
            tag: payload.tag,
            renotify: true,
            vibrate: [200, 100, 200, 100, 300],
            data: { url: safeUrl },
        })
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetUrl = (event.notification.data && event.notification.data.url) || '/';
    const resolved = new URL(targetUrl, self.location.origin).href;

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
            for (const client of windowClients) {
                if (client.url.startsWith(self.location.origin) && 'focus' in client) {
                    if ('navigate' in client) {
                        client.navigate(resolved).catch(() => undefined);
                    }
                    return client.focus();
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(resolved);
            }
            return undefined;
        })
    );
});
`,
  });

  // 3. Navbar view: Install App prompt + iOS guide + Background Push Alerts toggle & test button
  const viewId = `custom:views/${kebabModule}/site/navbar/pwa-install`;
  files.push({
    path: `files/client/custom/src/views/${kebabModule}/site/navbar/pwa-install.js`,
    language: 'javascript',
    summary:
      'Registers the PWA manifest and service worker, offers Install App for web users, and lets users enable/test background Web Push alerts that ring when the app is closed.',
    content: `define('${viewId}', ['view'], (View) => {
    const APP_NAME = ${appNameJson};
    const WEB_PUSH_ENABLED = ${enableWebPush ? 'true' : 'false'};
    const DISMISS_KEY = 'espo_pwa_prompt_dismissed_at';
    const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
    const SW_URL = '/client/custom/pwa/espo-pwa-sw.js';

    function urlBase64ToUint8Array(base64String) {
        const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
        const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = window.atob(base64);
        const outputArray = new Uint8Array(rawData.length);
        for (let i = 0; i < rawData.length; ++i) {
            outputArray[i] = rawData.charCodeAt(i);
        }
        return outputArray;
    }

    return class extends View {
        templateContent =
            '<span style="display:inline-flex;align-items:center;gap:2px;">' +
                '<a href="javascript:" role="button" tabindex="0" class="nav-link espo-pwa-push-btn" data-action="openPushModal" title="Background Push Alerts" style="display:none;position:relative;">' +
                    '<span class="fas fa-volume-up"></span>' +
                    '<span class="espo-pwa-push-dot" style="display:none;position:absolute;top:6px;right:4px;width:7px;height:7px;border-radius:999px;background:#10b981;border:1.5px solid var(--navbar-bg,#fff);"></span>' +
                '</a>' +
                '<a href="javascript:" role="button" tabindex="0" class="nav-link espo-pwa-nav-btn" data-action="installPwa" title="Install App" style="display:none;">' +
                    '<span class="fas fa-download"></span>' +
                '</a>' +
            '</span>';

        events = {
            'click [data-action="installPwa"]': function (e) {
                e.preventDefault();
                this.triggerInstall();
            },
            'click [data-action="openPushModal"]': function (e) {
                e.preventDefault();
                this.openPushModal();
            },
        };

        setup() {
            super.setup();
            this._deferredPrompt = null;
            this._isInstalled = false;
            this._isIOS = false;
            this._swReg = null;
            this._isSubscribed = false;
            this._beforeInstallHandler = (e) => {
                e.preventDefault();
                this._deferredPrompt = e;
                this.updateUI(true);
            };
            this._appInstalledHandler = () => {
                this._isInstalled = true;
                this._deferredPrompt = null;
                this.removeBanner();
                this.updateUI(false);
            };
        }

        esc(val) {
            return this.getHelper().escapeString(String(val === undefined || val === null ? '' : val));
        }

        isStandalone() {
            try {
                return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
                    window.navigator.standalone === true;
            } catch (_) {
                return false;
            }
        }

        isPushApiSupported() {
            return WEB_PUSH_ENABLED
                && typeof window !== 'undefined'
                && 'serviceWorker' in navigator
                && 'PushManager' in window
                && 'Notification' in window;
        }

        wasRecentlyDismissed() {
            try {
                const raw = localStorage.getItem(DISMISS_KEY);
                if (!raw) return false;
                const ts = parseInt(raw, 10);
                return Number.isFinite(ts) && (Date.now() - ts) < DISMISS_TTL_MS;
            } catch (_) {
                return false;
            }
        }

        markDismissed() {
            try {
                localStorage.setItem(DISMISS_KEY, String(Date.now()));
            } catch (_) {
                // ignore storage errors
            }
        }

        injectHeadTags() {
            const ensureTag = (selector, create) => {
                if (!document.head.querySelector(selector)) {
                    document.head.appendChild(create());
                }
            };
            ensureTag('link[rel="manifest"]', () => {
                const el = document.createElement('link');
                el.rel = 'manifest';
                el.href = '/client/custom/pwa/manifest.json';
                return el;
            });
            ensureTag('meta[name="theme-color"]', () => {
                const el = document.createElement('meta');
                el.name = 'theme-color';
                el.content = '#046eb1';
                return el;
            });
            ensureTag('meta[name="mobile-web-app-capable"]', () => {
                const el = document.createElement('meta');
                el.name = 'mobile-web-app-capable';
                el.content = 'yes';
                return el;
            });
            ensureTag('meta[name="apple-mobile-web-app-capable"]', () => {
                const el = document.createElement('meta');
                el.name = 'apple-mobile-web-app-capable';
                el.content = 'yes';
                return el;
            });
            ensureTag('meta[name="apple-mobile-web-app-title"]', () => {
                const el = document.createElement('meta');
                el.name = 'apple-mobile-web-app-title';
                el.content = APP_NAME.slice(0, 12);
                return el;
            });
            ensureTag('link[rel="apple-touch-icon"]', () => {
                const el = document.createElement('link');
                el.rel = 'apple-touch-icon';
                el.href = '/client/custom/pwa/apple-touch-icon.png';
                return el;
            });
        }

        async registerServiceWorker() {
            if (!('serviceWorker' in navigator)) return null;
            try {
                const reg = await navigator.serviceWorker.register(SW_URL, { scope: '/' });
                this._swReg = reg;
                return reg;
            } catch (_) {
                // Without the optional Service-Worker-Allowed: / header, fall back cleanly to default scope.
                try {
                    const reg = await navigator.serviceWorker.register(SW_URL);
                    this._swReg = reg;
                    return reg;
                } catch (err) {
                    console.warn('[EspoPWA] Service worker registration skipped:', err && err.message ? err.message : err);
                    return null;
                }
            }
        }

        async refreshSubscriptionState() {
            if (!this.isPushApiSupported()) {
                this._isSubscribed = false;
                this.updatePushButton();
                return;
            }
            try {
                const reg = this._swReg || await this.registerServiceWorker();
                if (!reg || !reg.pushManager) {
                    this._isSubscribed = false;
                } else {
                    const sub = await reg.pushManager.getSubscription();
                    this._isSubscribed = Boolean(sub);
                }
            } catch (_) {
                this._isSubscribed = false;
            }
            this.updatePushButton();
        }

        updatePushButton() {
            const $pushBtn = this.$el.find('.espo-pwa-push-btn');
            if (!$pushBtn.length) return;
            const showPush = WEB_PUSH_ENABLED && (this.isPushApiSupported() || this._isIOS);
            $pushBtn.toggle(showPush);
            $pushBtn.find('.espo-pwa-push-dot').toggle(this._isSubscribed);
            $pushBtn.attr(
                'title',
                this._isSubscribed ? 'Background Push Alerts: ON' : 'Enable Background Push Alerts'
            );
        }

        afterRender() {
            super.afterRender();
            this._isInstalled = this.isStandalone();
            const ua = (navigator.userAgent || '').toLowerCase();
            this._isIOS = /iphone|ipad|ipod/.test(ua);

            this.injectHeadTags();
            this.registerServiceWorker().then(() => this.refreshSubscriptionState());

            window.removeEventListener('beforeinstallprompt', this._beforeInstallHandler);
            window.removeEventListener('appinstalled', this._appInstalledHandler);
            window.addEventListener('beforeinstallprompt', this._beforeInstallHandler);
            window.addEventListener('appinstalled', this._appInstalledHandler);

            if (!this._isInstalled && this._isIOS) {
                this.updateUI(!this.wasRecentlyDismissed());
            } else {
                this.updateUI(false);
            }
            this.updatePushButton();
        }

        onRemove() {
            window.removeEventListener('beforeinstallprompt', this._beforeInstallHandler);
            window.removeEventListener('appinstalled', this._appInstalledHandler);
            this.removeBanner();
            $('#espo-pwa-ios-modal').remove();
            $('#espo-pwa-push-modal').remove();
            if (super.onRemove) {
                super.onRemove();
            }
        }

        updateUI(showBanner) {
            const $btn = this.$el.find('.espo-pwa-nav-btn');
            const canOffer = !this._isInstalled && (Boolean(this._deferredPrompt) || this._isIOS);
            if ($btn.length) {
                $btn.toggle(canOffer);
            }
            if (canOffer && showBanner && !this.wasRecentlyDismissed()) {
                this.showBanner();
            } else if (!canOffer) {
                this.removeBanner();
            }
            this.updatePushButton();
        }

        removeBanner() {
            $('#espo-pwa-install-banner').remove();
        }

        showBanner() {
            if ($('#espo-pwa-install-banner').length > 0 || this._isInstalled) return;
            const $banner = $(
                '<div id="espo-pwa-install-banner" style="position:fixed;left:16px;bottom:max(16px, env(safe-area-inset-bottom,16px));z-index:1048;max-width:320px;background:#0f172a;color:#ffffff;border:1px solid rgba(255,255,255,0.14);border-radius:10px;padding:12px 14px;box-shadow:0 12px 28px rgba(15,23,42,0.32);display:flex;align-items:center;gap:10px;">' +
                    '<img src="/client/custom/pwa/pwa-192x192.png" alt="" style="width:36px;height:36px;border-radius:8px;flex-shrink:0;" />' +
                    '<div style="flex:1;min-width:0;">' +
                        '<div style="font-size:12px;font-weight:700;line-height:1.25;">Install ' + this.esc(APP_NAME) + '</div>' +
                        '<div style="font-size:11px;color:#cbd5e1;margin-top:2px;">Add to your home screen for quick full-screen access.</div>' +
                        '<div style="display:flex;gap:6px;margin-top:8px;">' +
                            '<button type="button" class="btn btn-primary btn-xs espo-pwa-do-install">Install</button>' +
                            '<button type="button" class="btn btn-default btn-xs espo-pwa-dismiss" style="background:rgba(255,255,255,0.1);color:#e2e8f0;border-color:rgba(255,255,255,0.2);">Not now</button>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );
            $banner.find('.espo-pwa-do-install').on('click', () => this.triggerInstall());
            $banner.find('.espo-pwa-dismiss').on('click', () => {
                this.markDismissed();
                this.removeBanner();
            });
            $('body').append($banner);
        }

        async triggerInstall() {
            if (this._deferredPrompt) {
                try {
                    await this._deferredPrompt.prompt();
                    const choice = await this._deferredPrompt.userChoice;
                    if (choice && choice.outcome === 'accepted') {
                        this._isInstalled = true;
                        this.removeBanner();
                        this.updateUI(false);
                    }
                    this._deferredPrompt = null;
                } catch (err) {
                    console.warn('[EspoPWA] Install prompt failed:', err);
                }
                return;
            }
            if (this._isIOS) {
                this.showIosGuide();
            }
        }

        showIosGuide() {
            $('#espo-pwa-ios-modal').remove();
            const $modal = $(
                '<div id="espo-pwa-ios-modal" style="position:fixed;inset:0;z-index:1080;background:rgba(15,23,42,0.5);display:flex;align-items:center;justify-content:center;padding:16px;">' +
                    '<div role="dialog" aria-modal="true" style="width:100%;max-width:340px;background:var(--panel-bg,#ffffff);color:var(--text-color,#0f172a);border-radius:12px;padding:18px;box-shadow:0 20px 45px rgba(15,23,42,0.3);">' +
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
                            '<strong style="font-size:14px;">Install on iPhone / iPad</strong>' +
                            '<button type="button" class="btn btn-default btn-xs espo-pwa-ios-close"><span class="fas fa-times"></span></button>' +
                        '</div>' +
                        '<ol style="margin:0;padding-left:18px;font-size:12px;line-height:1.6;">' +
                            '<li>Tap the <strong>Share</strong> button in Safari.</li>' +
                            '<li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>' +
                            '<li>Tap <strong>Add</strong> to open ' + this.esc(APP_NAME) + ' like an app.</li>' +
                        '</ol>' +
                    '</div>' +
                '</div>'
            );
            $modal.on('click', (e) => {
                if (e.target === $modal[0]) $modal.remove();
            });
            $modal.find('.espo-pwa-ios-close').on('click', () => $modal.remove());
            $('body').append($modal);
        }

        async openPushModal() {
            await this.refreshSubscriptionState();
            $('#espo-pwa-push-modal').remove();

            const needsIosInstall = this._isIOS && !this._isInstalled && !this.isPushApiSupported();
            const permission = (typeof Notification !== 'undefined') ? Notification.permission : 'default';

            let statusHtml = '';
            let actionsHtml = '';

            if (needsIosInstall) {
                statusHtml = '<div style="padding:10px;border-radius:8px;background:#fef3c7;color:#92400e;font-size:12px;line-height:1.5;">On iPhone / iPad (iOS 16.4+), first tap <strong>Share → Add to Home Screen</strong>, then open <strong>' + this.esc(APP_NAME) + '</strong> from your home screen to enable background alerts.</div>';
            } else if (!this.isPushApiSupported()) {
                statusHtml = '<div style="padding:10px;border-radius:8px;background:#f1f5f9;color:#334155;font-size:12px;">Background push alerts require HTTPS and a supported browser (Chrome, Edge, Firefox, or iOS 16.4+ Safari Home Screen app).</div>';
            } else if (permission === 'denied') {
                statusHtml = '<div style="padding:10px;border-radius:8px;background:#fee2e2;color:#991b1b;font-size:12px;line-height:1.5;">Notifications are blocked in your browser settings. Open your browser site settings for this CRM and allow <strong>Notifications</strong>, then try again.</div>';
            } else if (this._isSubscribed) {
                statusHtml = '<div style="padding:10px;border-radius:8px;background:#dcfce7;color:#166534;font-size:12px;line-height:1.5;"><strong>Alerts are ON</strong> for this device. You will receive Team Chat messages and CRM notifications even when the app is closed.</div>';
                actionsHtml =
                    '<button type="button" class="btn btn-primary btn-sm espo-push-test"><span class="fas fa-bell" style="margin-right:5px;"></span>Send Test Alert</button>' +
                    '<button type="button" class="btn btn-default btn-sm espo-push-disable">Turn Off</button>';
            } else {
                statusHtml = '<div style="padding:10px;border-radius:8px;background:#eff6ff;color:#1e3a8a;font-size:12px;line-height:1.5;">Turn on alerts to hear a sound &amp; vibration for new Team Chat messages, task assignments, and CRM updates — even when <strong>' + this.esc(APP_NAME) + '</strong> is closed.</div>';
                actionsHtml =
                    '<button type="button" class="btn btn-primary btn-sm espo-push-enable"><span class="fas fa-volume-up" style="margin-right:5px;"></span>Enable Background Alerts</button>';
            }

            const $modal = $(
                '<div id="espo-pwa-push-modal" style="position:fixed;inset:0;z-index:1080;background:rgba(15,23,42,0.5);display:flex;align-items:center;justify-content:center;padding:16px;">' +
                    '<div role="dialog" aria-modal="true" style="width:100%;max-width:380px;background:var(--panel-bg,#ffffff);color:var(--text-color,#0f172a);border-radius:12px;padding:18px;box-shadow:0 20px 45px rgba(15,23,42,0.3);">' +
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">' +
                            '<strong style="font-size:14px;"><span class="fas fa-volume-up" style="margin-right:6px;color:#046eb1;"></span>Background Alerts</strong>' +
                            '<button type="button" class="btn btn-default btn-xs espo-push-close"><span class="fas fa-times"></span></button>' +
                        '</div>' +
                        statusHtml +
                        '<div class="espo-push-feedback" style="margin-top:8px;font-size:11px;min-height:14px;"></div>' +
                        '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;justify-content:flex-end;">' +
                            actionsHtml +
                        '</div>' +
                        '<div style="margin-top:10px;font-size:10px;color:#64748b;line-height:1.4;">Sound &amp; vibration follow your phone/OS notification settings (silent or Do Not Disturb mode mutes chimes).</div>' +
                    '</div>' +
                '</div>'
            );

            $modal.on('click', (e) => {
                if (e.target === $modal[0]) $modal.remove();
            });
            $modal.find('.espo-push-close').on('click', () => $modal.remove());

            $modal.find('.espo-push-enable').on('click', async () => {
                const $fb = $modal.find('.espo-push-feedback');
                const $btn = $modal.find('.espo-push-enable').prop('disabled', true);
                $fb.css('color', '#475569').text('Requesting permission...');
                try {
                    const perm = await Notification.requestPermission();
                    if (perm !== 'granted') {
                        $fb.css('color', '#b91c1c').text('Permission was not granted.');
                        $btn.prop('disabled', false);
                        return;
                    }
                    const cfg = await Espo.Ajax.getRequest('WebPush/publicKey');
                    if (!cfg || !cfg.configured || !cfg.publicKey) {
                        $fb.css('color', '#b91c1c').text('Server does not support Web Push (needs PHP OpenSSL + cURL).');
                        $btn.prop('disabled', false);
                        return;
                    }
                    const reg = this._swReg || await this.registerServiceWorker();
                    if (!reg) {
                        $fb.css('color', '#b91c1c').text('Service worker unavailable. Make sure site uses HTTPS.');
                        $btn.prop('disabled', false);
                        return;
                    }
                    let sub = await reg.pushManager.getSubscription();
                    if (!sub) {
                        sub = await reg.pushManager.subscribe({
                            userVisibleOnly: true,
                            applicationServerKey: urlBase64ToUint8Array(cfg.publicKey),
                        });
                    }
                    const subJson = sub.toJSON();
                    await Espo.Ajax.postRequest('WebPush/subscribe', {
                        endpoint: subJson.endpoint,
                        keys: subJson.keys,
                        userAgent: (navigator.userAgent || '').slice(0, 240),
                    });
                    this._isSubscribed = true;
                    this.updatePushButton();
                    this.openPushModal();
                } catch (err) {
                    $fb.css('color', '#b91c1c').text('Could not enable alerts: ' + ((err && err.message) || 'Unknown error'));
                    $btn.prop('disabled', false);
                }
            });

            $modal.find('.espo-push-test').on('click', async () => {
                const $fb = $modal.find('.espo-push-feedback');
                const $btn = $modal.find('.espo-push-test').prop('disabled', true);
                $fb.css('color', '#475569').text('Sending test alert...');
                try {
                    const res = await Espo.Ajax.postRequest('WebPush/test', {});
                    if (res && res.sent > 0) {
                        $fb.css('color', '#15803d').text('Test alert sent! Check your device notifications.');
                    } else {
                        $fb.css('color', '#b91c1c').text('Could not deliver test alert (removed ' + ((res && res.removed) || 0) + ' expired device).');
                    }
                } catch (err) {
                    $fb.css('color', '#b91c1c').text('Test failed: ' + ((err && err.message) || 'Unknown error'));
                } finally {
                    $btn.prop('disabled', false);
                }
            });

            $modal.find('.espo-push-disable').on('click', async () => {
                const $fb = $modal.find('.espo-push-feedback');
                const $btn = $modal.find('.espo-push-disable').prop('disabled', true);
                try {
                    const reg = this._swReg || await this.registerServiceWorker();
                    if (reg && reg.pushManager) {
                        const sub = await reg.pushManager.getSubscription();
                        if (sub) {
                            const endpoint = sub.endpoint;
                            await Espo.Ajax.postRequest('WebPush/unsubscribe', { endpoint }).catch(() => undefined);
                            await sub.unsubscribe().catch(() => undefined);
                        }
                    }
                    this._isSubscribed = false;
                    this.updatePushButton();
                    this.openPushModal();
                } catch (err) {
                    $fb.css('color', '#b91c1c').text('Could not turn off alerts.');
                    $btn.prop('disabled', false);
                }
            });

            $('body').append($modal);
        }
    };
});
`,
  });

  return files;
}
