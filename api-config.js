/* ============================================================================
 * АДАПТЕР БЭКЕНДА «АВТОПАРК CRM» (Этап 7: GAS + задел под PostgreSQL/WireGuard)
 * Подключается в index.html до основного скрипта.
 * Позволяет переключать бэкенд в UI (⚙️ Сервер / PWA) без пересборки фронтенда.
 * ============================================================================ */
(function (global) {
  'use strict';

  const DEFAULT_GAS_API_URL = 'https://script.google.com/macros/s/AKfycbxjqMGkJBR045NHEBrVlgEWOYeCuqmMqOmTMwMJFkR0UKG90HNYVtuktVdDfcwS27x5YQ/exec';
  const DEFAULT_SELFHOST_URL = 'http://10.8.0.1:8080/api/crm';

  const LS_KEYS = {
    mode: 'crm_backend_mode',
    selfhostUrl: 'crm_selfhost_url',
    selfhostToken: 'crm_selfhost_token',
    pwaToken: 'crm_pwa_token'
  };

  function safeGet(key, fallback) {
    try { return localStorage.getItem(key) || fallback || ''; }
    catch (e) { return fallback || ''; }
  }

  function safeSet(key, val) {
    try {
      const s = String(val || '').trim();
      if (!s) localStorage.removeItem(key);
      else localStorage.setItem(key, s);
    } catch (e) {}
  }

  function captureUrlAuthParams() {
    try {
      const url = new URL(global.location.href);
      let dirty = false;
      const pwaKey = url.searchParams.get('pwa_key');
      if (pwaKey && pwaKey.trim().length >= 8) {
        safeSet(LS_KEYS.pwaToken, pwaKey.trim());
        url.searchParams.delete('pwa_key');
        dirty = true;
      }
      const srvMode = url.searchParams.get('backend');
      if (srvMode === 'gas' || srvMode === 'selfhost') {
        safeSet(LS_KEYS.mode, srvMode);
        url.searchParams.delete('backend');
        dirty = true;
      }
      const apiParam = url.searchParams.get('api_url');
      if (apiParam && /^https?:\/\//i.test(apiParam.trim())) {
        safeSet(LS_KEYS.selfhostUrl, apiParam.trim());
        url.searchParams.delete('api_url');
        dirty = true;
      }
      if (dirty && global.history && typeof global.history.replaceState === 'function') {
        global.history.replaceState({}, '', url.pathname + (url.search || '') + (url.hash || ''));
      }
    } catch (e) {}
  }

  captureUrlAuthParams();

  const adapter = {
    DEFAULT_GAS_API_URL,
    DEFAULT_SELFHOST_URL,

    getState() {
      const mode = safeGet(LS_KEYS.mode, 'gas') === 'selfhost' ? 'selfhost' : 'gas';
      return {
        mode,
        gasUrl: DEFAULT_GAS_API_URL,
        selfhostUrl: safeGet(LS_KEYS.selfhostUrl, DEFAULT_SELFHOST_URL),
        selfhostToken: safeGet(LS_KEYS.selfhostToken, ''),
        pwaToken: safeGet(LS_KEYS.pwaToken, '')
      };
    },

    saveState(next) {
      if (!next || typeof next !== 'object') return this.getState();
      if (next.mode === 'gas' || next.mode === 'selfhost') safeSet(LS_KEYS.mode, next.mode);
      if (next.selfhostUrl !== undefined) safeSet(LS_KEYS.selfhostUrl, next.selfhostUrl);
      if (next.selfhostToken !== undefined) safeSet(LS_KEYS.selfhostToken, next.selfhostToken);
      if (next.pwaToken !== undefined) safeSet(LS_KEYS.pwaToken, next.pwaToken);
      return this.getState();
    },

    getActiveUrl() {
      const st = this.getState();
      if (st.mode === 'selfhost' && /^https?:\/\//i.test(st.selfhostUrl)) {
        return st.selfhostUrl.replace(/\/+$/, '');
      }
      return DEFAULT_GAS_API_URL;
    },

    isSelfHost() {
      return this.getState().mode === 'selfhost';
    },

    getExtraHeaders() {
      const st = this.getState();
      if (st.mode === 'selfhost' && st.selfhostToken) {
        return { 'Authorization': 'Bearer ' + st.selfhostToken };
      }
      return {};
    },

    getPwaToken() {
      return this.getState().pwaToken;
    },

    async ping(customMode, customUrl, customToken) {
      const st = this.getState();
      const mode = customMode || st.mode;
      const baseUrl = (mode === 'selfhost' ? (customUrl || st.selfhostUrl) : DEFAULT_GAS_API_URL).replace(/\/+$/, '');
      const tok = customToken !== undefined ? customToken : st.selfhostToken;
      const t0 = Date.now();
      const headers = (mode === 'selfhost' && tok) ? { 'Authorization': 'Bearer ' + tok } : {};

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 9000) : null;
      try {
        const res = await fetch(baseUrl + '?action=ping&_t=' + Date.now(), {
          method: 'GET',
          credentials: 'omit',
          redirect: 'follow',
          headers,
          signal: controller ? controller.signal : undefined
        });
        const text = await res.text();
        const json = JSON.parse(text);
        if (!json || !json.ok) throw new Error((json && json.error) || 'Ответ без ok:true');
        return {
          ok: true,
          latencyMs: Date.now() - t0,
          backend: (json.data && json.data.backend) || mode,
          version: (json.data && json.data.version) || '—'
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  };

  global.CRM_API_CONFIG = adapter;
})(window);
