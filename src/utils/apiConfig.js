/**
 * Novaira V2 Admin - Unified API Gateway Client
 * - Web: uses same-origin Vercel /api proxy (httpOnly JWT cookie + double-submit CSRF)
 * - Electron: uses Bearer token stored encrypted via Electron safeStorage
 * - Local dev: hits http://localhost:5000 directly
 * - Zero hardcoded ADMIN_API_KEY in the client bundle.
 */

export const isElectronApp = () =>
  typeof window !== 'undefined' && Boolean(window.novairaSecureAuth);

export const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:5000';
    }
    // Web production uses same-origin Vercel /api proxy so httpOnly cookies work first-party
    if (!isElectronApp()) {
      return '';
    }
  }
  return import.meta.env.VITE_API_URL || 'https://admin-v2-backend.onrender.com';
};

/**
 * Dedicated Email Dispatcher Gateway
 * Routes through Vercel Serverless Functions on web production to bypass Render SMTP port blocks.
 */
export const getMailApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:5000';
    }
    return window.location.origin;
  }
  return '';
};

export function getCsrfToken() {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/(?:^|;\s*)novaira_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export async function getElectronAccessToken() {
  if (!isElectronApp()) return '';
  try {
    const tokens = await window.novairaSecureAuth.loadTokens();
    return tokens?.accessToken || '';
  } catch {
    return '';
  }
}

export const getApiHeaders = (extraHeaders = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders
  };
  const csrf = getCsrfToken();
  if (csrf && !headers['X-CSRF-Token']) {
    headers['X-CSRF-Token'] = csrf;
  }
  return headers;
};

let refreshInFlight = null;

export async function refreshAuthSession() {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const electron = isElectronApp();
      const body = {};
      if (electron) {
        const stored = await window.novairaSecureAuth.loadTokens();
        if (!stored?.refreshToken) return false;
        body.client = 'electron';
        body.refreshToken = stored.refreshToken;
      }

      const res = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: getApiHeaders(),
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        if (electron) await window.novairaSecureAuth.clearTokens();
        return false;
      }

      const data = await res.json();
      if (electron && data?.accessToken && data?.refreshToken) {
        await window.novairaSecureAuth.saveTokens({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken
        });
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

/**
 * Authenticated fetch wrapper with automatic CSRF header, Electron Bearer token,
 * and single retry after silent session refresh on 401.
 */
export async function apiFetch(path, options = {}) {
  const url = path.startsWith('http') ? path : `${getApiBaseUrl()}${path}`;
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...getApiHeaders(options.headers || {}) };

  if (isElectronApp()) {
    const token = await getElectronAccessToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  } else if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    delete headers['X-CSRF-Token'];
  }

  let res = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'include'
  });

  if (res.status === 401 && !path.includes('/api/auth/')) {
    const refreshed = await refreshAuthSession();
    if (refreshed) {
      if (isElectronApp()) {
        const token = await getElectronAccessToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;
      } else {
        const csrf = getCsrfToken();
        if (csrf && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
          headers['X-CSRF-Token'] = csrf;
        }
      }
      res = await fetch(url, {
        ...options,
        method,
        headers,
        credentials: 'include'
      });
    }
  }

  return res;
}
