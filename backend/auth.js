/**
 * backend/auth.js
 *
 * Production server-side authentication for Novaira Admin V2:
 * - bcrypt password verification against `admins` table
 * - Short-lived JWT access token (15m) + refresh token (7d) in httpOnly cookies
 * - Optional Authorization: Bearer <accessToken> support for Electron safeStorage
 * - Double-submit CSRF protection (novaira_csrf cookie + X-CSRF-Token header)
 *   for cookie-authenticated state-changing requests
 * - Rate limiting + account lockout (failed_login_attempts / account_locked_until)
 * - No hardcoded secrets, no localhost bypass, no query-string passwords
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');

const ACCESS_COOKIE = 'novaira_access_token';
const REFRESH_COOKIE = 'novaira_refresh_token';
const CSRF_COOKIE = 'novaira_csrf';

const ACCESS_TTL = process.env.JWT_ACCESS_TTL || '15m';
const REFRESH_TTL = process.env.JWT_REFRESH_TTL || '7d';
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const MAX_FAILED_ATTEMPTS = Number(process.env.AUTH_MAX_FAILED_ATTEMPTS || 5);
const LOCKOUT_MINUTES = Number(process.env.AUTH_LOCKOUT_MINUTES || 15);
const IS_PROD = process.env.NODE_ENV === 'production';

function getAccessSecret() {
  return process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || '';
}

function getRefreshSecret() {
  return process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET || '';
}

function parseCookies(header = '') {
  return Object.fromEntries(
    String(header)
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((c) => {
        const idx = c.indexOf('=');
        if (idx === -1) return [c, ''];
        return [c.slice(0, idx), decodeURIComponent(c.slice(idx + 1))];
      })
  );
}

function baseCookieOptions(httpOnly = true) {
  return {
    httpOnly,
    secure: IS_PROD,
    sameSite: process.env.COOKIE_SAMESITE || 'lax',
    path: '/'
  };
}

function setCsrfCookie(res) {
  const token = crypto.randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, token, baseCookieOptions(false));
  return token;
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...baseCookieOptions(true),
    maxAge: ACCESS_TTL_MS
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...baseCookieOptions(true),
    maxAge: REFRESH_TTL_MS,
    path: '/api/auth'
  });
  return setCsrfCookie(res);
}

function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, baseCookieOptions(true));
  res.clearCookie(REFRESH_COOKIE, { ...baseCookieOptions(true), path: '/api/auth' });
  res.clearCookie(CSRF_COOKIE, baseCookieOptions(false));
}

function signAccessToken(admin) {
  const secret = getAccessSecret();
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not configured on the server.');
  return jwt.sign(
    {
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role || 'admin',
      type: 'access'
    },
    secret,
    { expiresIn: ACCESS_TTL, algorithm: 'HS256' }
  );
}

function signRefreshToken(admin) {
  const secret = getRefreshSecret();
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured on the server.');
  return jwt.sign(
    {
      sub: admin.id,
      type: 'refresh',
      jti: crypto.randomUUID()
    },
    secret,
    { expiresIn: REFRESH_TTL, algorithm: 'HS256' }
  );
}

function isBcryptHash(val) {
  return typeof val === 'string' && /^\$2[aby]\$\d{2}\$/.test(val);
}

function verifyBearerOrCookie(req) {
  const secret = getAccessSecret();
  if (!secret) {
    return { error: 'Server auth is not configured (missing JWT_ACCESS_SECRET).', status: 500 };
  }

  const authHeader = req.headers.authorization || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch) {
    try {
      const payload = jwt.verify(bearerMatch[1].trim(), secret, { algorithms: ['HS256'] });
      if (payload.type !== 'access') {
        return { error: 'Invalid token type.', status: 401 };
      }
      return { user: payload, via: 'bearer' };
    } catch {
      return { error: 'Invalid or expired access token.', status: 401 };
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const accessToken = cookies[ACCESS_COOKIE];
  if (!accessToken) {
    return { error: 'Authentication required.', status: 401 };
  }

  try {
    const payload = jwt.verify(accessToken, secret, { algorithms: ['HS256'] });
    if (payload.type !== 'access') {
      return { error: 'Invalid token type.', status: 401 };
    }
    return { user: payload, via: 'cookie', cookies };
  } catch {
    return { error: 'Session expired. Please refresh or sign in again.', status: 401 };
  }
}

function createAuthMiddleware({ supabaseAuth }) {
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AUTH_RATE_LIMIT_MAX || 10),
    standardHeaders: true,
    legacyHeaders: false,
    message: { status: 'error', error: 'Too many login attempts. Try again in 15 minutes.' }
  });

  function requireAdmin(allowedRoles = null) {
    return (req, res, next) => {
      const result = verifyBearerOrCookie(req);
      if (result.error) {
        return res.status(result.status).json({ status: 'error', error: result.error });
      }

      // Double-submit CSRF check for state-changing requests using cookie auth
      const method = (req.method || 'GET').toUpperCase();
      if (result.via === 'cookie' && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        const csrfCookie = result.cookies?.[CSRF_COOKIE] || '';
        const csrfHeader = String(req.headers['x-csrf-token'] || '');
        if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
          return res.status(403).json({ status: 'error', error: 'Invalid or missing CSRF token.' });
        }
      }

      if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
        const role = String(result.user.role || '').toLowerCase();
        const allowed = allowedRoles.map((r) => String(r).toLowerCase());
        if (!allowed.includes(role)) {
          return res.status(403).json({ status: 'error', error: 'Insufficient role permissions.' });
        }
      }

      req.admin = result.user;
      req.authVia = result.via;
      return next();
    };
  }

  function requireCronOrAdmin(req, res, next) {
    const configuredCron = process.env.CRON_SECRET || '';
    const providedCron = String(req.headers['x-cron-secret'] || '');
    if (configuredCron && providedCron && crypto.timingSafeEqual(
      Buffer.from(configuredCron),
      Buffer.from(providedCron.padEnd(configuredCron.length).slice(0, configuredCron.length))
    ) && providedCron.length === configuredCron.length) {
      req.admin = { sub: 'cron', role: 'system' };
      return next();
    }
    return requireAdmin()(req, res, next);
  }

  function mountAuthRoutes(app) {
    app.get('/api/auth/csrf', (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[CSRF_COOKIE] || setCsrfCookie(res);
      res.json({ status: 'success', csrfToken: token });
    });

    app.post('/api/auth/login', loginLimiter, async (req, res) => {
      try {
        if (!getAccessSecret() || !getRefreshSecret()) {
          return res.status(500).json({
            status: 'error',
            error: 'Server auth is not configured (missing JWT secrets).'
          });
        }

        const email = String(req.body?.email || '').trim().toLowerCase();
        const password = String(req.body?.password || '');
        const clientMode = String(req.body?.client || 'web').toLowerCase();

        if (!email || !password) {
          return res.status(400).json({ status: 'error', error: 'Email and password are required.' });
        }

        const { data: admin, error } = await supabaseAuth
          .from('admins')
          .select('*')
          .eq('email', email)
          .maybeSingle();

        if (error || !admin) {
          return res.status(401).json({ status: 'error', error: 'Invalid email or password.' });
        }

        if (admin.account_locked_until && new Date(admin.account_locked_until) > new Date()) {
          return res.status(423).json({
            status: 'error',
            error: 'Account is temporarily locked due to failed attempts. Try again later.'
          });
        }

        let passwordOk = false;
        const storedHash = admin.password_hash || '';
        const allowLegacyPlaintext = process.env.ALLOW_LEGACY_PLAINTEXT_LOGIN === 'true';

        if (isBcryptHash(storedHash)) {
          passwordOk = await bcrypt.compare(password, storedHash);
        } else if (allowLegacyPlaintext && storedHash) {
          // One-time safe migration: verify plaintext, then upgrade to bcrypt immediately
          const a = Buffer.from(password);
          const b = Buffer.from(storedHash);
          passwordOk = a.length === b.length && crypto.timingSafeEqual(a, b);
          if (passwordOk) {
            const newHash = await bcrypt.hash(password, 12);
            await supabaseAuth
              .from('admins')
              .update({ password_hash: newHash })
              .eq('id', admin.id);
          }
        }

        if (!passwordOk) {
          const attempts = Number(admin.failed_login_attempts || 0) + 1;
          const updatePayload = { failed_login_attempts: attempts };
          if (attempts >= MAX_FAILED_ATTEMPTS) {
            updatePayload.account_locked_until = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
          }
          // Ignore update error if lockout columns are not yet present in schema
          await supabaseAuth.from('admins').update(updatePayload).eq('id', admin.id);
          return res.status(401).json({ status: 'error', error: 'Invalid email or password.' });
        }

        await supabaseAuth
          .from('admins')
          .update({
            last_login_timestamp: new Date().toISOString(),
            failed_login_attempts: 0,
            account_locked_until: null
          })
          .eq('id', admin.id);

        const accessToken = signAccessToken(admin);
        const refreshToken = signRefreshToken(admin);
        const csrfToken = setAuthCookies(res, accessToken, refreshToken);

        const safeAdmin = {
          id: admin.id,
          email: admin.email,
          name: admin.name,
          role: admin.role || 'admin'
        };

        const response = { status: 'success', user: safeAdmin, csrfToken };
        // Electron stores tokens securely via safeStorage and uses Authorization: Bearer
        if (clientMode === 'electron') {
          response.accessToken = accessToken;
          response.refreshToken = refreshToken;
        }
        return res.json(response);
      } catch (err) {
        console.error('[Auth Login Error]:', err.message);
        return res.status(500).json({ status: 'error', error: 'Authentication failed.' });
      }
    });

    app.post('/api/auth/refresh', async (req, res) => {
      try {
        const secret = getRefreshSecret();
        if (!secret) {
          return res.status(500).json({ status: 'error', error: 'Server auth is not configured.' });
        }

        const cookies = parseCookies(req.headers.cookie);
        const token = cookies[REFRESH_COOKIE] || String(req.body?.refreshToken || '');
        if (!token) {
          return res.status(401).json({ status: 'error', error: 'Refresh token missing.' });
        }

        let payload;
        try {
          payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
        } catch {
          clearAuthCookies(res);
          return res.status(401).json({ status: 'error', error: 'Invalid or expired refresh token.' });
        }

        if (payload.type !== 'refresh' || !payload.sub) {
          clearAuthCookies(res);
          return res.status(401).json({ status: 'error', error: 'Invalid refresh token.' });
        }

        const { data: admin, error } = await supabaseAuth
          .from('admins')
          .select('id, email, name, role, account_locked_until')
          .eq('id', payload.sub)
          .maybeSingle();

        if (error || !admin) {
          clearAuthCookies(res);
          return res.status(401).json({ status: 'error', error: 'Admin account not found.' });
        }

        if (admin.account_locked_until && new Date(admin.account_locked_until) > new Date()) {
          clearAuthCookies(res);
          return res.status(423).json({ status: 'error', error: 'Account is locked.' });
        }

        const accessToken = signAccessToken(admin);
        const refreshToken = signRefreshToken(admin);
        const csrfToken = setAuthCookies(res, accessToken, refreshToken);

        const response = {
          status: 'success',
          user: { id: admin.id, email: admin.email, name: admin.name, role: admin.role || 'admin' },
          csrfToken
        };
        if (String(req.body?.client || '').toLowerCase() === 'electron') {
          response.accessToken = accessToken;
          response.refreshToken = refreshToken;
        }
        return res.json(response);
      } catch (err) {
        console.error('[Auth Refresh Error]:', err.message);
        return res.status(500).json({ status: 'error', error: 'Could not refresh session.' });
      }
    });

    app.post('/api/auth/logout', (req, res) => {
      clearAuthCookies(res);
      res.json({ status: 'success' });
    });

    app.get('/api/auth/me', requireAdmin(), (req, res) => {
      res.json({
        status: 'success',
        user: {
          id: req.admin.sub,
          email: req.admin.email,
          name: req.admin.name,
          role: req.admin.role
        }
      });
    });
  }

  return {
    requireAdmin,
    requireCronOrAdmin,
    mountAuthRoutes,
    parseCookies
  };
}

module.exports = { createAuthMiddleware, isBcryptHash };
