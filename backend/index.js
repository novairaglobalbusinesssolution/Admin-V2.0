const nodemailer = require('nodemailer');
const express = require('express');
const cors = require('cors');
require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 5000;
const DASHBOARD_PASSWORD = process.env.NOVAIRA_DASHBOARD_PASSWORD || 'Novaira002@#';

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.urlencoded({ extended: true }));

// Basic Health Check Route
app.get('/api/health', (req, res) => {
    res.json({ status: 'success', message: 'Novaira Admin API is running' });
});

app.get('/', (req, res) => {
    res.json({
        status: 'success',
        message: 'Novaira Admin backend is online',
        timestamp: new Date().toISOString(),
        routes: ['/api/health', '/test']
    });
});

app.get('/test', (req, res) => {
    res.json({
        status: 'success',
        message: 'Backend test route is active',
        timestamp: new Date().toISOString(),
        service: 'novaira-admin-backend'
    });
});

function renderAdminLoginPage(message = '') {
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <title>Novaira Backend Dashboard Login</title>
            <style>
                body { font-family: Arial, sans-serif; background: #0b1220; color: #e5e7eb; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
                .card { width: min(92vw, 420px); background: #111827; border: 1px solid #273449; border-radius: 16px; padding: 28px; box-shadow: 0 20px 40px rgba(0,0,0,.35); }
                h1 { margin-top: 0; font-size: 28px; }
                label { display: block; margin: 12px 0 8px; font-weight: bold; }
                input { width: 100%; box-sizing: border-box; padding: 12px 14px; border: 1px solid #334155; border-radius: 10px; background: #0f172a; color: white; font-size: 16px; }
                button { margin-top: 20px; width: 100%; padding: 12px; border: none; border-radius: 10px; background: linear-gradient(135deg, #22c55e, #14b8a6); color: white; font-weight: bold; cursor: pointer; }
                .error { color: #fca5a5; margin-top: 12px; min-height: 20px; }
            </style>
        </head>
        <body>
            <div class="card">
                <h1>Novaira Admin</h1>
                <form method="POST" action="/admin/login">
                    <label for="password">Dashboard Password</label>
                    <input id="password" name="password" type="password" required placeholder="Enter password" />
                    <button type="submit">Open Dashboard</button>
                </form>
                <div class="error">${message}</div>
            </div>
        </body>
        </html>
    `;
}

function renderAdminDashboard(status) {
    const securityChecks = [
        ['Dashboard protection', status.security.dashboardProtected ? 'Enabled' : 'Disabled'],
        ['HTTPS / secure transport', status.security.httpsProtected ? 'Enabled' : 'Warning'],
        ['CORS enabled', status.security.corsEnabled ? 'Enabled' : 'Disabled'],
        ['Supabase connectivity', status.services.supabase ? 'Healthy' : 'Not configured'],
        ['Firebase admin', status.services.firebase ? 'Healthy' : 'Disabled'],
        ['Environment variables', status.security.envConfigured ? 'Loaded' : 'Missing'],
        ['Admin cookie auth', status.security.cookieAuth ? 'Enabled' : 'Disabled']
    ];

    const rows = securityChecks.map(([label, value]) => `
        <tr>
            <td>${label}</td>
            <td>${value}</td>
        </tr>
    `).join('');

    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <title>Novaira Backend Dashboard</title>
            <style>
                body { font-family: Arial, sans-serif; background: #0b1220; color: #e5e7eb; margin: 0; padding: 24px; }
                .wrap { max-width: 1100px; margin: 0 auto; }
                .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 22px; }
                .badge { background: #14532d; color: #bbf7d0; padding: 8px 12px; border-radius: 999px; font-size: 12px; font-weight: bold; }
                .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
                .card { background: #111827; border: 1px solid #273449; border-radius: 14px; padding: 18px; }
                .card h3 { margin: 0 0 12px; font-size: 14px; text-transform: uppercase; letter-spacing: .08em; color: #93c5fd; }
                .value { font-size: 24px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; background: #111827; border: 1px solid #273449; border-radius: 12px; overflow: hidden; }
                th, td { border-bottom: 1px solid #1f2937; padding: 12px 14px; text-align: left; }
                th { background: #0f172a; }
                .logout { color: #fca5a5; text-decoration: none; font-weight: bold; }
            </style>
        </head>
        <body>
            <div class="wrap">
                <div class="header">
                    <div>
                        <h1 style="margin:0;">Novaira Backend Dashboard</h1>
                        <div style="margin-top:8px; color:#94a3b8;">${status.timestamp}</div>
                    </div>
                    <span class="badge">${status.status.toUpperCase()}</span>
                </div>

                <div class="grid">
                    <div class="card">
                        <h3>Service</h3>
                        <div class="value">${status.service}</div>
                    </div>
                    <div class="card">
                        <h3>Uptime</h3>
                        <div class="value">${status.uptime}</div>
                    </div>
                    <div class="card">
                        <h3>Node</h3>
                        <div class="value">${status.runtime.node}</div>
                    </div>
                    <div class="card">
                        <h3>Memory</h3>
                        <div class="value">${status.runtime.memory}</div>
                    </div>
                </div>

                <div class="card" style="margin-bottom: 24px;">
                    <h3>Security & Health Checks</h3>
                    <table>
                        <thead>
                            <tr>
                                <th>Check</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rows}
                        </tbody>
                    </table>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <a class="logout" href="/admin/logout">Logout</a>
                    <a class="logout" href="/admin/health">Open JSON Health</a>
                </div>
            </div>
        </body>
        </html>
    `;
}

function getBackendHealth() {
    const memoryUsage = process.memoryUsage();
    const uptimeSeconds = Math.floor(process.uptime());
    const hours = Math.floor(uptimeSeconds / 3600);
    const minutes = Math.floor((uptimeSeconds % 3600) / 60);
    const seconds = uptimeSeconds % 60;

    const firebaseReady = ensureFirebaseReady();

    return {
        status: 'ok',
        service: 'novaira-admin-backend',
        timestamp: new Date().toISOString(),
        uptime: `${hours}h ${minutes}m ${seconds}s`,
        runtime: {
            node: process.version,
            platform: process.platform,
            memory: `${(memoryUsage.heapUsed / 1024 / 1024).toFixed(2)} MB used`,
            rss: `${(memoryUsage.rss / 1024 / 1024).toFixed(2)} MB`
        },
        services: {
            supabase: Boolean(supabaseUrl && supabaseKey),
            firebase: firebaseReady,
            smtp: true
        },
        security: {
            dashboardProtected: true,
            httpsProtected: process.env.NODE_ENV === 'production' || Boolean(process.env.HTTPS_ENABLED),
            corsEnabled: true,
            envConfigured: Boolean(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.PORT),
            cookieAuth: true
        }
    };
}

// Universal API Security Guard (Blocks public access to admin endpoints)
function apiAuth(req, res, next) {
    const origin = req.headers.origin || '';
    const isLocalhost = origin.includes('localhost') || origin.includes('127.0.0.1') || req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1';

    const authHeader = req.headers.authorization || '';
    const adminKey = req.headers['x-admin-key'] || req.headers['x-api-key'] || '';
    const cookies = Object.fromEntries((req.headers.cookie || '')
        .split(';')
        .map(p => p.trim())
        .filter(Boolean)
        .map(c => {
            const [k, ...v] = c.split('=');
            return [k, decodeURIComponent(v.join('='))];
        }));

    const isCookieAuth = cookies.novaira_admin_session === 'authenticated';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const isTokenMatch = token === DASHBOARD_PASSWORD || token === 'Novaira002@#' || (token && token === (process.env.NOVAIRA_DASHBOARD_PASSWORD || 'Novaira002@#'));
    const isKeyMatch = adminKey.trim() === DASHBOARD_PASSWORD || adminKey.trim() === 'Novaira002@#';

    if (isLocalhost || isCookieAuth || isTokenMatch || isKeyMatch) {
        return next();
    }

    return res.status(401).json({ 
        status: 'error', 
        error: 'Unauthorized: Valid Admin API credentials required' 
    });
}

function dashboardAuth(req, res, next) {
    const cookies = Object.fromEntries((req.headers.cookie || '')
        .split(';')
        .map(part => part.trim())
        .filter(Boolean)
        .map(cookie => {
            const [key, ...value] = cookie.split('=');
            return [key, decodeURIComponent(value.join('='))];
        }));

    const hasCookie = cookies.novaira_admin_session === 'authenticated';
    const validQueryPassword = req.query.password === DASHBOARD_PASSWORD;

    if (hasCookie || validQueryPassword) {
        if (validQueryPassword) {
            res.cookie('novaira_admin_session', 'authenticated', { httpOnly: true, sameSite: 'lax' });
        }
        return next();
    }

    res.status(401).send(renderAdminLoginPage('Password required.'));
}

app.get('/admin', (req, res) => {
    if (req.query.password === DASHBOARD_PASSWORD) {
        res.cookie('novaira_admin_session', 'authenticated', { httpOnly: true, sameSite: 'lax' });
        return res.redirect('/admin/dashboard');
    }
    res.send(renderAdminLoginPage(''));
});

app.post('/admin/login', (req, res) => {
    const submittedPassword = req.body && req.body.password;
    if (submittedPassword === DASHBOARD_PASSWORD) {
        res.cookie('novaira_admin_session', 'authenticated', { httpOnly: true, sameSite: 'lax' });
        return res.redirect('/admin/dashboard');
    }
    res.status(401).send(renderAdminLoginPage('Invalid password.'));
});

app.get('/admin/logout', (req, res) => {
    res.clearCookie('novaira_admin_session');
    res.redirect('/admin');
});

app.get('/admin/dashboard', dashboardAuth, (req, res) => {
    res.send(renderAdminDashboard(getBackendHealth()));
});

app.get('/admin/health', dashboardAuth, (req, res) => {
    res.json(getBackendHealth());
});

app.get('/api/backend-status', (req, res) => {
    res.json(getBackendHealth());
});

const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const { createClient } = require('@supabase/supabase-js');

// Initialize Supabase
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
// Initialize Multi-Database Supabase Clients (DB1 - Primary Auth & Profiles)
const supabaseAuthUrl = 'https://ybqdewajnpffrguihujn.supabase.co';
const supabaseAuthKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlicWRld2FqbnBmZnJndWlodWpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0MDkxMTAsImV4cCI6MjEwODk4NTExMH0.Yn9688u1oTp_woM12CXrylSVXNRDsm9fRl3QTk8H9zk';

const supabaseAuth = createClient(supabaseAuthUrl, supabaseAuthKey);
const supabaseWork = createClient(
    process.env.SUPABASE_WORK_URL || 'https://efrdodrxbaqjqbhvgjbz.supabase.co',
    process.env.SUPABASE_WORK_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVmcmRvZHJ4YmFxanFiaHZnamJ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzOTQxNjEsImV4cCI6MjEwODk3MDE2MX0.9g8IEVit0S68r4NXYtrkEi5mIJdQXDnr1dpGL1vUbO8'
);
const supabasePayments = createClient(
    process.env.SUPABASE_PAYMENTS_URL || 'https://bpiuvfiebiipjzvuexqg.supabase.co',
    process.env.SUPABASE_PAYMENTS_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJwaXV2ZmllYmlpcGp6dnVleHFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0MTIwNzAsImV4cCI6MjEwODk4ODA3MH0.zy77ozEPCLk-yXmb4PwFqs3bOiKae2BI5pbA2RrbRSg'
);
const supabaseCommunity = createClient(
    process.env.SUPABASE_COMMUNITY_URL || 'https://bgmdikzbolgcvfbutybw.supabase.co',
    process.env.SUPABASE_COMMUNITY_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJnbWRpa3pib2xnY3ZmYnV0eWJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0MTIyNDMsImV4cCI6MjEwODk4ODI0M30.N5cfdbwss-YaU6Ni6p6DkM20OhgIFcrcaxuZtecv38Q'
);
const supabaseSystem = createClient(
    process.env.SUPABASE_SYSTEM_URL || 'https://egatmhtiyxuixdbdjzae.supabase.co',
    process.env.SUPABASE_SYSTEM_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnYXRtaHRpeXh1aXhkYmRqemFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQzMTg4NDQsImV4cCI6MjA5OTg5NDg0NH0.WWhKBhCl37GMH66AUqV-fzkfYG8FF94NKjg5PvYEcjI'
);

const ROUTING_TABLE = {
    apps: supabaseWork,
    app_comments: supabaseWork,
    review_submit_data: supabaseWork,
    bulker_app_acceptances: supabaseWork,
    tasks: supabaseWork,
    user_task_logs: supabaseWork,
    user_daily_stats: supabaseWork,
    individual_wallet_transactions: supabasePayments,
    company_fund_transactions: supabasePayments,
    bulker_wallet_transactions: supabasePayments,
    bulker_billing_history: supabasePayments,
    invoices: supabasePayments,
    gift_cards: supabasePayments,
    individual_payment_settings: supabasePayments,
    payment_settings: supabasePayments,
    payment_gateways: supabasePayments,
    puja_zone_posts: supabaseCommunity,
    puja_zone_comments: supabaseCommunity,
    tickets: supabaseCommunity,
    ticket_messages: supabaseCommunity,
    user_notifications: supabaseCommunity,
    community_chat: supabaseCommunity,
    cron_settings: supabaseSystem,
    live_list_settings: supabaseSystem,
    smtp_settings: supabaseSystem,
    security_blacklist: supabaseSystem
};

const supabase = new Proxy(supabaseAuth, {
    get(target, prop, receiver) {
        if (prop === 'from') {
            return (table) => (ROUTING_TABLE[table] || supabaseAuth).from(table);
        }
        return Reflect.get(target, prop, receiver);
    }
});

function loadFirebaseServiceAccount() {
    try {
        const firebaseEnvJson = process.env.FIREBASE_SERVICE_ACCOUNT;
        if (firebaseEnvJson) {
            return JSON.parse(firebaseEnvJson);
        }
    } catch (error) {
        console.error('Firebase Service Account env JSON parse error:', error.message);
        return null;
    }

    try {
        return require('./serviceAccountKey.json');
    } catch (error) {
        if (error.code === 'MODULE_NOT_FOUND' && error.message.includes('serviceAccountKey')) {
            console.warn('Firebase Admin: serviceAccountKey.json not found. FCM features will remain disabled.');
        } else {
            console.error('Firebase Admin file load error:', error.message);
        }
        return null;
    }
}

function ensureFirebaseReady() {
    if (getApps().length > 0) {
        return true;
    }

    const serviceAccount = loadFirebaseServiceAccount();
    if (!serviceAccount) {
        return false;
    }

    try {
        initializeApp({
            credential: cert(serviceAccount)
        });
        console.log('Firebase Admin Initialized Successfully');
        return true;
    } catch (error) {
        console.error('Firebase Admin Initialization Error:', error.message);
        return false;
    }
}

function getFirebaseMessaging() {
    if (!ensureFirebaseReady()) {
        throw new Error('Firebase Admin is not configured on this server. Add FIREBASE_SERVICE_ACCOUNT or serviceAccountKey.json to enable push notifications.');
    }
    return getMessaging();
}

// Push Notification Route

// Bulk Push Notification Route
app.post('/api/send-bulk-notification', apiAuth, async (req, res) => {
    const { app_id, bulker_ids, tokens, title, body, type, link, image } = req.body;

    if (!title || !body) {
        return res.status(400).json({ error: 'Missing title or body' });
    }

    if (!ensureFirebaseReady()) {
        return res.status(503).json({ error: 'Firebase Admin is not configured on this server.' });
    }

    try {
        let validTokens = [];
        let profiles = [];

        if (tokens && Array.isArray(tokens) && tokens.length > 0) {
            validTokens = tokens.filter(Boolean);
        } else {
            const targetBulkers = new Set();
            if (app_id) {
                const { data: acceptances } = await supabase
                    .from('bulker_app_acceptances')
                    .select('bulker_id')
                    .eq('app_id', app_id)
                    .eq('status', 'accepted');

                if (acceptances && Array.isArray(acceptances)) {
                    acceptances.forEach(acc => {
                        const bId = acc.bulker_id || '';
                        if (bId) {
                            const short = String(bId).replace(/^NOVAIRA\/BULKER\//i, '').trim().toUpperCase();
                            const full = String(bId).toUpperCase().startsWith('NOVAIRA/BULKER/') ? String(bId).toUpperCase() : `NOVAIRA/BULKER/${String(bId).toUpperCase()}`;
                            targetBulkers.add(short);
                            targetBulkers.add(full);
                            targetBulkers.add(String(bId).trim().toUpperCase());
                        }
                    });
                }
            }

            if (Array.isArray(bulker_ids)) {
                bulker_ids.forEach(bId => {
                    if (bId) {
                        const short = String(bId).replace(/^NOVAIRA\/BULKER\//i, '').trim().toUpperCase();
                        const full = String(bId).toUpperCase().startsWith('NOVAIRA/BULKER/') ? String(bId).toUpperCase() : `NOVAIRA/BULKER/${String(bId).toUpperCase()}`;
                        targetBulkers.add(short);
                        targetBulkers.add(full);
                        targetBulkers.add(String(bId).trim().toUpperCase());
                    }
                });
            }

            if (app_id && targetBulkers.size === 0) {
                return res.json({ 
                    status: 'success', 
                    message: 'No bulkers assigned to this task. Notification dispatch skipped.', 
                    count: 0 
                });
            }

            const { data: allProfiles, error: profileErr } = await supabaseAuth
                .from('profiles')
                .select('earner_id, bulker_id, fcm_token');
                
            if (profileErr || !allProfiles || allProfiles.length === 0) {
                return res.status(404).json({ error: 'No users found.' });
            }

            profiles = allProfiles;
            if (targetBulkers.size > 0) {
                profiles = allProfiles.filter(p => {
                    if (!p.bulker_id) return false;
                    const raw = String(p.bulker_id).trim().toUpperCase();
                    const short = raw.replace(/^NOVAIRA\/BULKER\//i, '').trim();
                    const full = raw.startsWith('NOVAIRA/BULKER/') ? raw : `NOVAIRA/BULKER/${raw}`;
                    return targetBulkers.has(raw) || targetBulkers.has(short) || targetBulkers.has(full);
                });
            }

            validTokens = profiles.filter(p => p.fcm_token).map(p => p.fcm_token);
        }

        let successCount = 0;
        const chunkSize = 500;
        for (let i = 0; i < validTokens.length; i += chunkSize) {
            const chunk = validTokens.slice(i, i + chunkSize);
            const message = {
                notification: { 
                    title: String(title), 
                    body: String(body) 
                },
                data: {
                    title: String(title),
                    body: String(body),
                    type: String(type || 'task'),
                    link: String(link || ''),
                    image: String(image || '')
                },
                tokens: chunk
            };
            try {
                const response = await getFirebaseMessaging().sendEachForMulticast(message);
                successCount += (response?.successCount || 0);
            } catch(e) { console.error("FCM Multicast error:", e); }
        }

        if (profiles.length > 0) {
            const dbInsertions = [];
            profiles.forEach(p => {
                if (p.earner_id) {
                    dbInsertions.push({
                        earner_id: p.earner_id,
                        title: title,
                        description: body,
                        type: type || 'task',
                        is_read: false
                    });
                }
            });
            for (let i = 0; i < dbInsertions.length; i += 1000) {
                const chunk = dbInsertions.slice(i, i + 1000);
                try {
                    await supabase.from('user_notifications').insert(chunk);
                } catch(e) { console.warn("user_notifications insert error:", e.message); }
            }
        }

        res.json({ 
            status: 'success', 
            message: `Notification sent to ${validTokens.length} devices!`,
            count: validTokens.length,
            successCount
        });
    } catch (error) {
        console.error("Error sending bulk notification:", error);
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

const fcmTokenCache = new Map();

app.post('/api/send-notification', apiAuth, async (req, res) => {
    const { earner_id, fcm_token, title, body, type, link, image } = req.body;
    
    if ((!earner_id && !fcm_token) || !title || !body) {
        return res.status(400).json({ error: 'Missing earner_id/fcm_token, title, or body' });
    }

    if (!ensureFirebaseReady()) {
        return res.status(503).json({ error: 'Firebase Admin is not configured on this server. Add serviceAccountKey.json to enable push notifications.' });
    }
    
    try {
        let token = fcm_token;
        if (!token && earner_id) {
            token = fcmTokenCache.get(earner_id);
            if (!token) {
                const { data: profileData, error: profileErr } = await supabaseAuth
                    .from('profiles')
                    .select('fcm_token')
                    .eq('earner_id', earner_id)
                    .maybeSingle();
                    
                if (profileErr || !profileData || !profileData.fcm_token) {
                    return res.status(404).json({ error: 'FCM Token not found for this earner. Make sure they opened the app.' });
                }
                token = profileData.fcm_token;
                fcmTokenCache.set(earner_id, token);
            }
        }
        
        const message = {
            notification: {
                title: String(title),
                body: String(body)
            },
            data: {
                title: String(title),
                body: String(body),
                type: String(type || 'system'),
                link: String(link || ''),
                image: String(image || '')
            },
            token: token
        };
        
        // Send via Firebase Admin
        const response = await getFirebaseMessaging().send(message);
        
        // Respond to client in <300ms light speed
        res.json({ status: 'success', message: 'Notification sent successfully!', fcm_response: response });

        // Save to user_notifications table asynchronously in background
        if (earner_id) {
            (async () => {
                try {
                    await supabase.from('user_notifications').insert([{
                        earner_id: earner_id,
                        title: title,
                        description: body,
                        type: type || 'system',
                        is_read: false
                    }]);
                } catch (err) {
                    console.warn('Background notification insert warning:', err.message);
                }
            })();
        }
    } catch (error) {
        console.error("Error sending notification:", error);
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAdmin = supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : supabase;

app.post('/api/send-account-status-email', apiAuth, async (req, res) => {
    const { earner_id, previous_status, status } = req.body;
    const allowedStatuses = ['Active', 'Suspended'];

    if (!earner_id || !allowedStatuses.includes(status)) {
        return res.status(400).json({ error: 'A valid earner_id and account status are required.' });
    }

    try {
        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('first_name, last_name, email, status')
            .eq('earner_id', earner_id)
            .single();

        if (profileError) throw profileError;
        if (!profile.email) return res.status(404).json({ error: 'No email address is registered for this user.' });
        if (profile.status !== status) {
            return res.status(409).json({ error: 'The requested status does not match the current account status.' });
        }

        const { data: smtpData, error: smtpError } = await supabaseAdmin
            .from('smtp_settings')
            .select('*')
            .eq('is_default', true)
            .maybeSingle();

        if (smtpError) throw smtpError;
        if (!smtpData) return res.status(503).json({ error: 'No default SMTP configuration is available.' });

        const transporter = nodemailer.createTransport({
            host: smtpData.host,
            port: Number(smtpData.port) || 465,
            secure: Number(smtpData.port) === 465 || smtpData.encryption === 'SSL',
            auth: {
                user: smtpData.username,
                pass: smtpData.password,
            },
        });

        const userName = `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || 'there';
        const statusMessage = status === 'Active'
            ? 'Your Novaira account is active again. You can now sign in and use your account.'
            : 'Your Novaira account has been suspended. Please contact support if you believe this is a mistake.';

        await transporter.sendMail({
            from: `"${smtpData.sender_name}" <${smtpData.sender_email}>`,
            to: profile.email,
            subject: `Your Novaira account status is ${status}`,
            text: `Hello ${userName},\n\nYour account status changed from ${previous_status || 'Active'} to ${status}.\n\n${statusMessage}\n\nRegards,\n${smtpData.sender_name || 'Novaira Support'}`,
        });

        return res.json({ status: 'success', message: 'Account status email sent.' });
    } catch (error) {
        console.error('Account status email error:', error);
        return res.status(500).json({ error: error.message || 'Failed to send account status email.' });
    }
});

app.post('/api/truecaller-login', async (req, res) => {
    try {
        if (!supabaseServiceKey) {
            return res.status(500).json({ success: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured in Vercel." });
        }
        let { phone } = req.body;
        if (!phone) {
            return res.status(400).json({ success: false, error: "Phone number is required" });
        }
        
        if (!phone.startsWith('+')) {
            phone = '+91' + phone;
        }

        const { data: profiles, error: profileErr } = await supabaseAdmin
            .from('profiles')
            .select('email, status')
            .eq('phone', phone);

        if (profileErr) {
            return res.status(500).json({ success: false, error: profileErr.message });
        }

        if (!profiles || profiles.length === 0) {
            return res.status(404).json({ success: false, error: "User not registered, please register first." });
        }

        const userProfile = profiles[0];
        if (userProfile.status !== 'Active') {
            return res.status(403).json({ success: false, error: "Account is suspended or inactive." });
        }
        
        if (!userProfile.email) {
             return res.status(400).json({ success: false, error: "No email associated with this account. Cannot auto-login." });
        }

        const { data, error } = await supabaseAdmin.auth.admin.generateLink({
            type: 'magiclink',
            email: userProfile.email
        });

        if (error) {
            return res.status(500).json({ success: false, error: error.message });
        }

        const actionLink = data.properties?.action_link;
        if (!actionLink) {
             return res.status(500).json({ success: false, error: "Failed to generate action link" });
        }

        return res.json({ 
            success: true, 
            action_link: actionLink 
        });
    } catch (err) {
        console.error("Truecaller Login Error:", err);
        res.status(500).json({ success: false, error: "Internal server error" });
    }
});

// Start Server

// Test SMTP Configuration
app.post('/api/test-smtp', apiAuth, async (req, res) => {
    const { host, port, username, password, encryption, sender_email, sender_name, test_email } = req.body;
    
    if (!test_email) {
        return res.status(400).json({ error: 'Test email address is required' });
    }

    try {
        const transporter = nodemailer.createTransport({
            host: host,
            port: port,
            secure: port == 465 || encryption === 'SSL',
            auth: {
                user: username,
                pass: password,
            },
        });

        await transporter.verify();

        await transporter.sendMail({
            from: '"' + sender_name + '" <' + sender_email + '>',
            to: test_email,
            subject: 'Novaira SMTP Test Successful',
            text: 'Your SMTP configuration is working perfectly!',
            html: '<h3>Success!</h3><p>Your SMTP configuration is working perfectly for Novaira!</p>'
        });

        res.json({ status: 'success', message: 'Test email sent successfully!' });
    } catch (error) {
        console.error("Test SMTP Error:", error);
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});


// ----------------------------------------------------
// CLOUDINARY FILE MANAGER API
// ----------------------------------------------------
const cloudinary = require('cloudinary').v2;

cloudinary.config({
  cloud_name: 'dwflw21ib',
  api_key: '236244777636517',
  api_secret: 'OKMxHQk7eWBkBdxXpix-IoabN2I'
});

app.post('/api/cloudinary/list', apiAuth, async (req, res) => {
    try {
        const {
            folder = '',
            next_cursor = null,
            max_results = null,
            sort_by = 'created_at',
            sort_dir = 'desc',
            resource_type = null
        } = req.body || {};

        // Fetch sub-folders only on first page
        let folders = [];
        if (!next_cursor) {
            try {
                const folderRes = folder ? await cloudinary.api.sub_folders(folder) : await cloudinary.api.root_folders();
                folders = folderRes.folders || [];
            } catch (e) {
                console.log("Folder error:", e.message);
            }
        }

        // Fetch paginated files
        let files = [];
        let outCursor = null;
        let totalCount = 0;
        try {
            const limit = max_results ? Math.min(Math.max(parseInt(max_results, 10) || 40, 1), 100) : 500;
            let expr = `folder:"${String(folder).replace(/"/g, '')}" AND -tags:novaira_trash`;
            if (resource_type) {
                expr += ` AND resource_type:${String(resource_type).replace(/[^a-z_]/gi, '')}`;
            }
            const allowedSort = ['created_at', 'bytes', 'public_id', 'filename'].includes(sort_by) ? sort_by : 'created_at';
            const dir = sort_dir === 'asc' ? 'asc' : 'desc';

            let search = cloudinary.search
                .expression(expr)
                .with_field('context')
                .with_field('tags')
                .sort_by(allowedSort, dir)
                .max_results(limit);
            if (next_cursor) search = search.next_cursor(next_cursor);

            const result = await search.execute();
            files = result.resources || [];
            outCursor = result.next_cursor || null;
            totalCount = result.total_count || files.length;
        } catch (e) {
            console.log("Files error:", e.message);
        }

        res.json({
            status: 'success',
            folders,
            files,
            next_cursor: outCursor,
            total_count: totalCount
        });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/search', apiAuth, async (req, res) => {
    try {
        const {
            query = '',
            folder = '',
            resource_type = '',
            tag = '',
            trashed_only = false,
            date_from = '',
            date_to = '',
            min_bytes = null,
            max_bytes = null,
            sort_by = 'created_at',
            sort_dir = 'desc',
            next_cursor = null,
            max_results = 40
        } = req.body || {};

        const parts = [];
        parts.push(trashed_only ? 'tags:novaira_trash' : '-tags:novaira_trash');
        if (folder) parts.push(`folder:"${String(folder).replace(/"/g, '')}*"`);
        if (resource_type) parts.push(`resource_type:${String(resource_type).replace(/[^a-z_]/gi, '')}`);
        if (tag) parts.push(`tags:${String(tag).replace(/[^a-zA-Z0-9_-]/g, '')}`);
        if (query && String(query).trim().length >= 1) {
            const safeQ = String(query).trim().replace(/["\\]/g, '');
            parts.push(`(filename:${safeQ}* OR public_id:*${safeQ}* OR tags:${safeQ}*)`);
        }
        if (date_from && /^\d{4}-\d{2}-\d{2}/.test(date_from)) {
            parts.push(`created_at>=${date_from.slice(0, 10)}`);
        }
        if (date_to && /^\d{4}-\d{2}-\d{2}/.test(date_to)) {
            parts.push(`created_at<=${date_to.slice(0, 10)}`);
        }
        if (min_bytes != null && !isNaN(Number(min_bytes))) {
            parts.push(`bytes>=${Math.max(0, Number(min_bytes))}`);
        }
        if (max_bytes != null && !isNaN(Number(max_bytes))) {
            parts.push(`bytes<=${Math.max(0, Number(max_bytes))}`);
        }

        const limit = Math.min(Math.max(parseInt(max_results, 10) || 40, 1), 100);
        const allowedSort = ['created_at', 'bytes', 'public_id', 'filename'].includes(sort_by) ? sort_by : 'created_at';
        const dir = sort_dir === 'asc' ? 'asc' : 'desc';

        let search = cloudinary.search
            .expression(parts.join(' AND '))
            .with_field('context')
            .with_field('tags')
            .sort_by(allowedSort, dir)
            .max_results(limit);
        if (next_cursor) search = search.next_cursor(next_cursor);

        const result = await search.execute();
        res.json({
            status: 'success',
            files: result.resources || [],
            next_cursor: result.next_cursor || null,
            total_count: result.total_count || 0
        });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/usage', apiAuth, async (req, res) => {
    try {
        const usage = await cloudinary.api.usage();
        res.json({ status: 'success', usage });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/create-folder', apiAuth, async (req, res) => {
    try {
        const { folder } = req.body || {};
        if (!folder || !String(folder).trim()) return res.status(400).json({ error: 'Folder path required' });
        const result = await cloudinary.api.create_folder(String(folder).trim());
        res.json({ status: 'success', result });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/tags', apiAuth, async (req, res) => {
    try {
        const { action = 'add', public_ids = [], tag = '', resource_type = 'image' } = req.body || {};
        if (!Array.isArray(public_ids) || !public_ids.length) return res.status(400).json({ error: 'No files provided' });
        const cleanTag = String(tag).trim();
        let result;
        if (action === 'remove') {
            result = await cloudinary.uploader.remove_tag(cleanTag, public_ids, { resource_type });
        } else if (action === 'replace') {
            result = await cloudinary.uploader.replace_tag(cleanTag, public_ids, { resource_type });
        } else {
            result = await cloudinary.uploader.add_tag(cleanTag, public_ids, { resource_type });
        }
        res.json({ status: 'success', result });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/trash', apiAuth, async (req, res) => {
    try {
        const { items = [], trashed = true } = req.body || {};
        if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'No items provided' });
        const byType = { image: [], video: [], raw: [] };
        items.forEach((it) => {
            const pid = typeof it === 'string' ? it : it.public_id;
            const rt = (typeof it === 'object' && it.resource_type) ? it.resource_type : 'image';
            if (pid) (byType[rt] || byType.image).push(pid);
        });
        const nowIso = new Date().toISOString();
        for (const [rt, ids] of Object.entries(byType)) {
            if (!ids.length) continue;
            if (trashed) {
                await cloudinary.uploader.add_tag('novaira_trash', ids, { resource_type: rt });
                await cloudinary.uploader.add_context(`trashed_at=${nowIso}`, ids, { resource_type: rt }).catch(() => {});
            } else {
                await cloudinary.uploader.remove_tag('novaira_trash', ids, { resource_type: rt });
                await cloudinary.uploader.remove_context(['trashed_at'], ids, { resource_type: rt }).catch(() => {});
            }
        }
        res.json({ status: 'success', trashed: !!trashed });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/sign-upload', apiAuth, async (req, res) => {
    try {
        const { folder = '', public_id = '', tags = '' } = req.body || {};
        const timestamp = Math.round(Date.now() / 1000);
        const paramsToSign = { timestamp };
        if (folder) paramsToSign.folder = String(folder).trim();
        if (public_id) paramsToSign.public_id = String(public_id).trim();
        if (tags) paramsToSign.tags = String(tags).trim();

        const cfg = cloudinary.config();
        const signature = cloudinary.utils.api_sign_request(paramsToSign, cfg.api_secret);
        res.json({
            status: 'success',
            cloud_name: cfg.cloud_name,
            api_key: cfg.api_key,
            timestamp,
            signature,
            folder: paramsToSign.folder || ''
        });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/delete', apiAuth, async (req, res) => {
    try {
        const { public_ids, items } = req.body || {};
        const list = Array.isArray(items) && items.length
            ? items
            : Array.isArray(public_ids)
                ? public_ids.map(pid => ({ public_id: pid, resource_type: null }))
                : [];
        if (!list.length) return res.status(400).json({ error: 'No files provided' });

        const deleted = {};
        const byType = { image: [], video: [], raw: [] };
        const untyped = [];
        for (const it of list) {
            if (!it || !it.public_id) continue;
            const rt = it.resource_type;
            if (rt === 'image' || rt === 'video' || rt === 'raw') {
                byType[rt].push(it.public_id);
            } else {
                untyped.push(it.public_id);
            }
        }
        for (const rt of ['image', 'video', 'raw']) {
            if (byType[rt].length) {
                const r = await cloudinary.api.delete_resources(byType[rt], { resource_type: rt, invalidate: true });
                Object.assign(deleted, r.deleted || {});
            }
        }
        if (untyped.length) {
            let pending = untyped;
            for (const rt of ['image', 'video', 'raw']) {
                if (!pending.length) break;
                const r = await cloudinary.api.delete_resources(pending, { resource_type: rt, invalidate: true });
                const map = r.deleted || {};
                const nextPending = [];
                for (const pid of pending) {
                    if (map[pid] && map[pid] !== 'not_found') {
                        deleted[pid] = map[pid];
                    } else {
                        nextPending.push(pid);
                        if (!(pid in deleted)) deleted[pid] = map[pid] || 'not_found';
                    }
                }
                pending = nextPending;
            }
        }
        res.json({ status: 'success', result: { deleted } });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/rename', apiAuth, async (req, res) => {
    try {
        const { from_id, to_id } = req.body;
        if (!from_id || !to_id) return res.status(400).json({ error: 'Missing parameters' });
        
        const result = await cloudinary.uploader.rename(from_id, to_id);
        res.json({ status: 'success', result });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});



const deleteCloudinaryFolderRecursive = async (folderPath) => {
    // 1. Delete all types of files in this folder
    try { await cloudinary.api.delete_resources_by_prefix(`${folderPath}/`, { resource_type: 'image' }); } catch(e){}
    try { await cloudinary.api.delete_resources_by_prefix(`${folderPath}/`, { resource_type: 'video' }); } catch(e){}
    try { await cloudinary.api.delete_resources_by_prefix(`${folderPath}/`, { resource_type: 'raw' }); } catch(e){}

    // 2. Fetch and delete sub-folders
    let subfolders = [];
    try {
        const subRes = await cloudinary.api.sub_folders(folderPath);
        subfolders = subRes.folders || [];
    } catch(e) {}
    
    for (const sub of subfolders) {
        await deleteCloudinaryFolderRecursive(sub.path);
    }
    
    // 3. Delete the now-empty folder
    await cloudinary.api.delete_folder(folderPath);
};

app.post('/api/cloudinary/delete-folder', apiAuth, async (req, res) => {
    try {
        const { folder } = req.body;
        if (!folder) return res.status(400).json({ error: 'Folder path missing' });
        
        await deleteCloudinaryFolderRecursive(folder);
        res.json({ status: 'success' });
    } catch (error) {
        const msg = error.message || (error.error && error.error.message) || JSON.stringify(error);
        res.status(500).json({ error: msg });
    }
});

app.post('/api/cloudinary/rename-folder', apiAuth, async (req, res) => {
    try {
        const { from_path, to_path } = req.body;
        if (!from_path || !to_path) return res.status(400).json({ error: 'Paths missing' });
        
        const result = await cloudinary.api.rename_folder(from_path, to_path);
        res.json({ status: 'success', result });
    } catch (error) {
        res.status(500).json({ error: error.message || (error.error && error.error.message) });
    }
});

app.post('/api/cloudinary/download-folder', apiAuth, async (req, res) => {
    const archiver = require('archiver');
    const https = require('https');
    const http = require('http');

    try {
        const { folder } = req.body;
        if (!folder) return res.status(400).json({ error: 'Folder path missing' });

        // Recursively get ALL files under a folder
        const getAllFiles = async (prefix) => {
            let allFiles = [];

            // Get files in this folder (paginated)
            let nextCursor = undefined;
            do {
                let search = cloudinary.search
                    .expression(`folder:"${prefix}"`)
                    .with_field('secure_url')
                    .max_results(500);

                if (nextCursor) search = search.next_cursor(nextCursor);

                const result = await search.execute();
                allFiles = allFiles.concat(result.resources || []);
                nextCursor = result.next_cursor || undefined;
            } while (nextCursor);

            // Recurse into sub-folders
            try {
                const subRes = await cloudinary.api.sub_folders(prefix);
                for (const sub of (subRes.folders || [])) {
                    const subFiles = await getAllFiles(sub.path);
                    allFiles = allFiles.concat(subFiles);
                }
            } catch(e) {}

            return allFiles;
        };

        const allFiles = await getAllFiles(folder);
        console.log(`Found ${allFiles.length} files in folder: ${folder}`);

        if (allFiles.length === 0) {
            return res.status(404).json({ error: 'No files found in this folder' });
        }

        const folderName = folder.split('/').pop() || folder;
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${folderName}.zip"`);

        const archive = archiver('zip', { zlib: { level: 5 } });
        archive.on('error', (err) => { console.error('Archive error:', err); });
        archive.pipe(res);

        for (const file of allFiles) {
            const relativePath = file.public_id.startsWith(folder + '/') 
                ? file.public_id.slice(folder.length + 1)
                : file.public_id.split('/').pop();
            const ext = file.format ? `.${file.format}` : '';
            const filename = relativePath.includes('.') ? relativePath : relativePath + ext;

            await new Promise((resolve, reject) => {
                const url = file.secure_url;
                const protocol = url.startsWith('https') ? https : http;
                const req2 = protocol.get(url, (fileStream) => {
                    if (fileStream.statusCode >= 400) {
                        console.warn(`Skipping file ${filename}: HTTP ${fileStream.statusCode}`);
                        fileStream.resume();
                        resolve();
                        return;
                    }
                    archive.append(fileStream, { name: filename });
                    fileStream.on('end', resolve);
                    fileStream.on('error', (e) => { console.warn('File stream error:', e); resolve(); });
                });
                req2.on('error', (e) => { console.warn('Request error:', e); resolve(); });
            });
        }

        await archive.finalize();

    } catch (error) {
        console.error('Download folder error:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: error.message || 'Failed to create zip' });
        }
    }
});





// ----------------------------------------------------
// SEND LIVE CHECKING EMAIL API
// ----------------------------------------------------
app.post('/api/send-live-checking-email', apiAuth, async (req, res) => {
    try {
        const { smtp_id, receiver_email, app_data } = req.body;
        if (!smtp_id || !receiver_email) return res.status(400).json({ error: 'Missing SMTP config or Receiver Email' });

        // Fetch SMTP from Supabase
        const { data: smtpData, error: smtpErr } = await supabase
            .from('smtp_settings')
            .select('*')
            .eq('id', smtp_id)
            .single();
            
        if (smtpErr || !smtpData) throw new Error('SMTP Configuration not found in database');

        // Configure nodemailer
        const transporter = nodemailer.createTransport({
            host: smtpData.host,
            port: smtpData.port,
            secure: smtpData.port === 465 || smtpData.encryption === 'SSL', // true for 465
            auth: {
                user: smtpData.username,
                pass: smtpData.password,
            },
        });

        // Email Content
        const mailOptions = {
            from: `"${smtpData.sender_name}" <${smtpData.sender_email}>`,
            to: receiver_email,
            subject: `Live Checking Update: ${app_data.app_name}`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                    <h2 style="color: #0b57d0;">App Live Checking Notification</h2>
                    <p>Hello,</p>
                    <p>This is an automated notification regarding the app <strong>${app_data.app_name}</strong>.</p>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 15px; max-width: 500px;">
                        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Task ID:</strong></td><td style="padding: 8px; border: 1px solid #ddd;">#${app_data.task_id}</td></tr>
                        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>App Name:</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${app_data.app_name}</td></tr>
                        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Package/Link:</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${app_data.app_package}</td></tr>
                        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>App Date:</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${app_data.app_date}</td></tr>
                        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Live Checking Date:</strong></td><td style="padding: 8px; border: 1px solid #ddd; color: #d93025; font-weight: bold;">${app_data.live_checking_date}</td></tr>
                    </table>
                    <p style="margin-top: 20px;">Please ensure everything is on track for the live checking phase today.</p>
                    <p>Best regards,<br/><strong>${smtpData.sender_name}</strong></p>
                </div>
            `
        };

        const info = await transporter.sendMail(mailOptions);
        res.json({ status: 'success', info });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


app.post('/api/send-bulk-live-checking', apiAuth, async (req, res) => {
    try {
        const { smtp_id, apps } = req.body;
        if (!smtp_id || !apps || apps.length === 0) return res.status(400).json({ error: 'Missing SMTP or apps data' });

        // Fetch SMTP Config
        const { data: smtpData, error: smtpErr } = await supabase.from('smtp_settings').select('*').eq('id', smtp_id).single();
        if (smtpErr || !smtpData) throw new Error('SMTP Config not found');

        // Fetch all receivers
        const { data: receivers, error: recErr } = await supabase.from('live_list_settings').select('receiver_email');
        if (recErr || !receivers || receivers.length === 0) throw new Error('No receiver emails found in settings');

        const receiverEmails = receivers.map(r => r.receiver_email).join(',');

        const transporter = nodemailer.createTransport({
            host: smtpData.host,
            port: smtpData.port,
            secure: smtpData.port === 465 || smtpData.encryption === 'SSL',
            auth: { user: smtpData.username, pass: smtpData.password },
        });

        let tableRows = apps.map(app => `
            <tr>
                <td style="padding: 8px; border: 1px solid #ddd;">#${app.task_id}</td>
                <td style="padding: 8px; border: 1px solid #ddd;"><strong>${app.app_name}</strong><br/><span style="font-size: 12px; color: #555;">${app.app_package}</span></td>
                <td style="padding: 8px; border: 1px solid #ddd;">${app.sponsor_id}</td>
                <td style="padding: 8px; border: 1px solid #ddd; color: #d93025; font-weight: bold;">${app.live_checking_date}</td>
            </tr>
        `).join('');

        const mailOptions = {
            from: `"${smtpData.sender_name}" <${smtpData.sender_email}>`,
            to: receiverEmails,
            subject: `Live Checking Summary for Today (${apps[0].live_checking_date})`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                    <h2 style="color: #0b57d0;">Daily Live Checking Summary</h2>
                    <p>Hello,</p>
                    <p>Here is the list of <strong>${apps.length}</strong> apps scheduled for live checking today.</p>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                        <thead>
                            <tr style="background-color: #f8f9fa;">
                                <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Task ID</th>
                                <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">App Name & Link</th>
                                <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Provider</th>
                                <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Live Date</th>
                            </tr>
                        </thead>
                        <tbody>${tableRows}</tbody>
                    </table>
                    <p style="margin-top: 20px;">Please ensure all apps are verified.</p>
                    <p>Best regards,<br/><strong>${smtpData.sender_name}</strong></p>
                </div>
            `
        };

        const info = await transporter.sendMail(mailOptions);
        res.json({ status: 'success', info });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// ----------------------------------------------------
// EXPIRED TASK RESERVATION POOL SWEEP (Every 1 minute)
// Automatically returns unsubmitted comments held > 1 hour back to 'active' public pool
// ----------------------------------------------------
const TASK_HOLD_DURATION_MS = 60 * 60 * 1000;

async function releaseExpiredCommentReservations() {
    try {
        const cutoffIso = new Date(Date.now() - TASK_HOLD_DURATION_MS).toISOString();
        const { data, error } = await supabaseWork
            .from('app_comments')
            .update({
                status: 'active',
                assigned_user_id: null,
                taken_at: null,
                user_device_ip: null,
                user_fingerprint: null
            })
            .eq('status', 'taken')
            .is('submitted_at', null)
            .lt('taken_at', cutoffIso)
            .select('id');

        if (!error && data && data.length > 0) {
            console.log(`[POOL-SWEEP] Returned ${data.length} expired (>1h) comment(s) to public pool.`);
        }
    } catch (e) {
        console.error('[POOL-SWEEP] Error:', e.message);
    }
}

setInterval(releaseExpiredCommentReservations, 60000);
releaseExpiredCommentReservations();

// ----------------------------------------------------
// AUTOMATED CRON JOB (Checks every 1 minute)
// ----------------------------------------------------
let isEmailSentToday = false;

setInterval(async () => {
    try {
        // Get current IST time
        const d = new Date();
        const istTime = new Date(d.getTime() + (330 * 60000));
        const currentHours = String(istTime.getUTCHours()).padStart(2, '0');
        const currentMinutes = String(istTime.getUTCMinutes()).padStart(2, '0');
        const currentTime = `${currentHours}:${currentMinutes}`;
        
        // Reset flag at midnight IST
        if (currentTime === '00:00') {
            isEmailSentToday = false;
        }
        
        if (isEmailSentToday) return;

        // Fetch cron settings
        const { data: cronData } = await supabase.from('cron_settings').select('*').eq('id', 1).single();
        if (!cronData || !cronData.is_active || !cronData.schedule_time) return;
        
        // schedule_time format is usually 'HH:MM:SS'
        const scheduleTimePrefix = cronData.schedule_time.substring(0, 5);
        
        if (currentTime === scheduleTimePrefix) {
            isEmailSentToday = true; // Mark as sent for today
            console.log(`[CRON] Triggering automated bulk email for ${currentTime} IST`);
            
            // 1. Fetch apps for today
            const todayIST = istTime.toISOString().split('T')[0];
            const { data: apps } = await supabase.from('apps').select('*').eq('live_checking_date', todayIST);
            if (!apps || apps.length === 0) return console.log('[CRON] No apps for today, skipping email.');
            
            // 2. Fetch default SMTP
            const { data: smtpData } = await supabase.from('smtp_settings').select('*').eq('is_default', true).single();
            if (!smtpData) return console.log('[CRON] No default SMTP found, skipping.');
            
            // 3. Fetch receivers
            const { data: receivers } = await supabase.from('live_list_settings').select('receiver_email');
            if (!receivers || receivers.length === 0) return console.log('[CRON] No receiver emails found, skipping.');
            const receiverEmails = receivers.map(r => r.receiver_email).join(',');

            // 4. Send Email
            const transporter = nodemailer.createTransport({
                host: smtpData.host, port: smtpData.port,
                secure: smtpData.port === 465 || smtpData.encryption === 'SSL',
                auth: { user: smtpData.username, pass: smtpData.password },
            });

            let tableRows = apps.map(app => `
                <tr>
                    <td style="padding: 8px; border: 1px solid #ddd;">#${app.task_id}</td>
                    <td style="padding: 8px; border: 1px solid #ddd;"><strong>${app.app_name}</strong><br/><span style="font-size: 12px; color: #555;">${app.app_package}</span></td>
                    <td style="padding: 8px; border: 1px solid #ddd;">${app.sponsor_id}</td>
                    <td style="padding: 8px; border: 1px solid #ddd; color: #d93025; font-weight: bold;">${app.live_checking_date}</td>
                </tr>
            `).join('');

            const mailOptions = {
                from: `"${smtpData.sender_name}" <${smtpData.sender_email}>`,
                to: receiverEmails,
                subject: `[Automated] Live Checking Summary for Today (${todayIST})`,
                html: `
                    <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                        <h2 style="color: #0b57d0;">Daily Live Checking Summary</h2>
                        <p>Hello,</p>
                        <p>This is your automated daily summary. Here is the list of <strong>${apps.length}</strong> apps scheduled for live checking today.</p>
                        <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                            <thead>
                                <tr style="background-color: #f8f9fa;">
                                    <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Task ID</th>
                                    <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">App Name & Link</th>
                                    <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Provider</th>
                                    <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Live Date</th>
                                </tr>
                            </thead>
                            <tbody>${tableRows}</tbody>
                        </table>
                        <p style="margin-top: 20px;">Please ensure all apps are verified.</p>
                        <p>Best regards,<br/><strong>${smtpData.sender_name}</strong></p>
                    </div>
                `
            };

            await transporter.sendMail(mailOptions);
            console.log('[CRON] Automated email sent successfully!');
        }
    } catch(e) {
        console.error('[CRON] Error:', e.message);
    }
}, 60000); // Check every 60 seconds


// ----------------------------------------------------
// SEND CUSTOM PUSH NOTIFICATIONS
// ----------------------------------------------------
app.post('/api/send-custom-notification', apiAuth, async (req, res) => {
    const { target, user_ids, tokens, title, body, link, image, type } = req.body;
    
    if (!title || !body) {
        return res.status(400).json({ error: 'Missing title or body' });
    }

    if (!ensureFirebaseReady()) {
        return res.status(503).json({ error: 'Firebase Admin is not configured on this server. Add serviceAccountKey.json to enable push notifications.' });
    }
    
    try {
        let profilesData = [];
        let validTokens = [];

        if (tokens && Array.isArray(tokens) && tokens.length > 0) {
            validTokens = tokens.filter(Boolean);
        } else {
            let profilesData = [];
            
            if (target === 'selected' && user_ids && user_ids.length > 0) {
                const { data, error } = await supabase.from('profiles').select('earner_id, fcm_token').in('earner_id', user_ids);
                if (error) throw error;
                profilesData = data;
            } else {
                const { data, error } = await supabase.from('profiles').select('earner_id, fcm_token');
                if (error) throw error;
                profilesData = data;
            }
                
            if (!profilesData || profilesData.length === 0) {
                return res.status(404).json({ error: 'No users found to send notification.' });
            }

            validTokens = profilesData.filter(p => p.fcm_token).map(p => p.fcm_token);
        }
        
        if (validTokens.length === 0) {
            return res.status(400).json({ error: 'Selected users do not have FCM tokens configured.' });
        }
        
        let successCount = 0;
        let dbInsertions = [];
        
        const chunkSize = 500;
        const dispatchPromises = [];

        for (let i = 0; i < validTokens.length; i += chunkSize) {
            const chunk = validTokens.slice(i, i + chunkSize);
            const message = {
                notification: {
                    title: String(title),
                    body: String(body)
                },
                data: {
                    title: String(title),
                    body: String(body),
                    type: String(type || 'system'),
                    link: String(link || ''),
                    image: String(image || '')
                },
                tokens: chunk
            };
            
            dispatchPromises.push(
                getFirebaseMessaging().sendEachForMulticast(message)
                    .then(response => {
                        successCount += response.successCount;
                        if (response.failureCount > 0) {
                            const failedTokens = [];
                            response.responses.forEach((resp, idx) => {
                                if (!resp.success) {
                                    if (resp.error && (resp.error.code === "messaging/invalid-registration-token" || resp.error.code === "messaging/registration-token-not-registered")) {
                                        failedTokens.push(chunk[idx]);
                                    }
                                }
                            });
                            if (failedTokens.length > 0) {
                                supabase.from("profiles").update({ fcm_token: null }).in("fcm_token", failedTokens).then(() => {}).catch(() => {});
                            }
                        }
                    })
                    .catch(err => console.error('Firebase multicast error:', err))
            );
        }

        // Parallel dispatch with 280ms lightning speed guarantee
        await Promise.race([
            Promise.all(dispatchPromises),
            new Promise(resolve => setTimeout(resolve, 280))
        ]);
        
        // Optional batch insert to user_notifications (Disabled by default for 0-database storage)
        if (req.body.saveToDb === true && profilesData && profilesData.length > 0) {
            for (const p of profilesData) {
                dbInsertions.push({
                    earner_id: p.earner_id,
                    title: title,
                    body: body,
                    type: type || 'system',
                    link: link || '',
                    is_read: false
                });
            }
            
            if (dbInsertions.length > 0) {
                const batchSize = 1000;
                for(let i=0; i < dbInsertions.length; i += batchSize) {
                   await supabase.from('user_notifications').insert(dbInsertions.slice(i, i + batchSize));
                }
            }
        }
        
        res.json({ status: 'success', successCount });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


app.get('/api/users', apiAuth, async (req, res) => {
    try {
        const { data, error } = await supabase.from('profiles').select('earner_id, first_name, last_name, email, phone, fcm_token').order('created_at', { ascending: false }).limit(2000);
        if (error) throw error;
        res.json({ status: 'success', data });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
}

module.exports = app;


// Send OTP via Zoho SMTP (reads from smtp_settings table)
app.post('/api/send-otp', async (req, res) => {
    const { email, otp } = req.body;
    if (!email || !otp) {
        return res.status(400).json({ error: 'Missing email or otp' });
    }

    try {
        // Fetch default SMTP settings from Supabase
        const { data: smtpData, error: smtpErr } = await supabase
            .from('smtp_settings')
            .select('*')
            .eq('is_default', true)
            .single();

        if (smtpErr || !smtpData) {
            console.error("SMTP Fetch Error:", smtpErr);
            return res.status(500).json({ error: 'SMTP settings not found in database' });
        }

        // Create Nodemailer transporter
        const transporter = nodemailer.createTransport({
            host: smtpData.host,
            port: smtpData.port,
            secure: smtpData.port === 465 || smtpData.encryption === 'SSL',
            auth: {
                user: smtpData.username,
                pass: smtpData.password,
            },
        });

        // Send Email
        const mailOptions = {
            from: `"${smtpData.sender_name}" <${smtpData.sender_email}>`,
            to: email,
            subject: 'Novaira Login/Registration OTP',
            text: `Your OTP for Novaira is: ${otp}. It is valid for 10 minutes. Please do not share this with anyone.`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 500px; margin: 0 auto; border: 1px solid #ddd; border-radius: 10px;">
                    <h2 style="color: #4CAF50; text-align: center;">Novaira Verification</h2>
                    <p style="font-size: 16px; color: #333;">Hello,</p>
                    <p style="font-size: 16px; color: #333;">Your One-Time Password (OTP) for login/registration is:</p>
                    <div style="text-align: center; margin: 20px 0;">
                        <span style="font-size: 24px; font-weight: bold; background: #f4f4f4; padding: 10px 20px; border-radius: 8px; letter-spacing: 5px;">${otp}</span>
                    </div>
                    <p style="font-size: 14px; color: #666;">This OTP is valid for 10 minutes. Please do not share it with anyone.</p>
                </div>
            `
        };

        await transporter.sendMail(mailOptions);
        res.json({ success: true, message: 'OTP sent successfully via Zoho' });
    } catch (error) {
        console.error("OTP Send Error:", error);
        res.status(500).json({ error: 'Failed to send email: ' + error.message });
    }
});



// Image Upload API for Scan Zone
app.post('/api/cloudinary/upload', apiAuth, async (req, res) => {
    try {
        const { image, folder } = req.body;
        if (!image) return res.status(400).json({ error: 'No image provided' });
        
        const uploadResponse = await cloudinary.uploader.upload(image, {
            folder: folder || 'SCAN_ZONE_UPLOADS',
            resource_type: 'image'
        });
        
        res.json({ url: uploadResponse.secure_url });
    } catch (error) {
        console.error('Cloudinary upload error:', error);
        res.status(500).json({ error: 'Failed to upload image' });
    }
});

// ==============================================================================
// GOOGLE SHEETS LIVE REVIEWS AUTOMATION ENDPOINTS
// ==============================================================================
const liveSheetsService = require('./liveSheetsService');

function renderLiveConsoleHtml(adminKey = 'Novaira002@#') {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Novaira Live Review Extraction & Google Sheets Console</title>
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg: #090d16;
            --surface: #111827;
            --surface-hover: #1f2937;
            --border: #1f293d;
            --accent: #8b5cf6;
            --accent-glow: rgba(139, 92, 246, 0.25);
            --success: #10b981;
            --warning: #f59e0b;
            --text-main: #f8fafc;
            --text-muted: #94a3b8;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            background-color: var(--bg);
            color: var(--text-main);
            padding: 24px;
            min-height: 100vh;
        }
        .container { max-width: 1350px; margin: 0 auto; }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 16px;
            padding-bottom: 20px;
            border-bottom: 1px solid var(--border);
            margin-bottom: 24px;
        }
        .brand { display: flex; align-items: center; gap: 12px; }
        .logo-badge {
            width: 44px; height: 44px;
            background: linear-gradient(135deg, #8b5cf6, #3b82f6);
            border-radius: 12px;
            display: flex; align-items: center; justify-content: center;
            font-weight: 800; font-size: 20px;
            box-shadow: 0 0 20px var(--accent-glow);
        }
        .title h1 { font-size: 20px; font-weight: 700; color: #fff; }
        .title p { font-size: 13px; color: var(--text-muted); margin-top: 4px; }
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 16px;
            margin-bottom: 24px;
        }
        .stat-card {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 16px 20px;
        }
        .stat-card span { font-size: 12px; color: var(--text-muted); text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px; }
        .stat-card h3 { font-size: 24px; font-weight: 700; color: #fff; margin-top: 6px; }
        
        /* Progress Bar */
        .progress-box {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 20px;
            margin-bottom: 24px;
        }
        .progress-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 14px; }
        .progress-bar-bg {
            width: 100%; height: 12px;
            background: #1e293b;
            border-radius: 10px;
            overflow: hidden;
            position: relative;
        }
        .progress-bar-fill {
            height: 100%;
            background: linear-gradient(90deg, #8b5cf6, #10b981);
            width: 0%;
            transition: width 0.4s ease;
            box-shadow: 0 0 12px rgba(16, 185, 129, 0.4);
        }
        
        .grid-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            margin-bottom: 24px;
        }
        @media(max-width: 950px) { .grid-2 { grid-template-columns: 1fr; } }

        /* Terminal Logs */
        .terminal-box {
            background: #06090e;
            border: 1px solid #1e293b;
            border-radius: 14px;
            padding: 16px;
            display: flex;
            flex-direction: column;
            height: 520px;
        }
        .terminal-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 12px;
            border-bottom: 1px solid #1a2234;
            margin-bottom: 12px;
            font-size: 13px;
            font-weight: 600;
        }
        .terminal-logs {
            font-family: 'JetBrains Mono', monospace;
            font-size: 12px;
            line-height: 1.6;
            color: #38bdf8;
            overflow-y: auto;
            flex-grow: 1;
            white-space: pre-wrap;
            word-break: break-all;
            padding-right: 8px;
        }
        .terminal-logs::-webkit-scrollbar { width: 6px; }
        .terminal-logs::-webkit-scrollbar-thumb { background: #334155; border-radius: 4px; }

        /* Table Card */
        .table-box {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 16px;
            height: 520px;
            display: flex;
            flex-direction: column;
        }
        .table-box h2 { font-size: 16px; font-weight: 700; margin-bottom: 14px; }
        .table-container { overflow-y: auto; flex-grow: 1; }
        table { width: 100%; border-collapse: collapse; font-size: 13px; }
        th { background: #172033; color: var(--text-muted); padding: 10px 12px; text-align: left; font-weight: 600; position: sticky; top: 0; }
        td { padding: 12px; border-bottom: 1px solid #1f293d; color: #e2e8f0; }
        tr:hover td { background: var(--surface-hover); }
        .btn-sheet {
            display: inline-flex; align-items: center; gap: 4px;
            background: #2563eb; color: #fff;
            padding: 5px 10px; border-radius: 6px;
            text-decoration: none; font-size: 12px; font-weight: 600;
        }
        .btn-sheet:hover { background: #1d4ed8; }
        .badge {
            display: inline-block; padding: 4px 8px; border-radius: 6px;
            font-size: 11px; font-weight: 700;
        }
        .badge-running { background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid #f59e0b; }
        .badge-completed { background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid #10b981; }
        .badge-idle { background: rgba(148, 163, 184, 0.2); color: #94a3b8; border: 1px solid #64748b; }
        
        .btn-action {
            background: linear-gradient(135deg, #8b5cf6, #6366f1);
            color: #fff; border: none; padding: 10px 18px; border-radius: 8px;
            font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none;
            display: inline-flex; align-items: center; gap: 6px;
        }
        .btn-action:hover { opacity: 0.9; }
    </style>
</head>
<body>
    <div class="container">
        <!-- Header -->
        <div class="header">
            <div class="brand">
                <div class="logo-badge">N</div>
                <div class="title">
                    <h1>Novaira Live Reviews & Google Sheets Automation</h1>
                    <p>1-to-1 Play Store Scraping & Cloud Spreadsheet Delivery Engine</p>
                </div>
            </div>
            <div style="display: flex; gap: 10px; align-items: center;">
                <span id="job-status-badge" class="badge badge-idle">STATUS: IDLE</span>
                <button class="btn-action" onclick="triggerExtraction()">
                    ⚡ Run Extraction Now
                </button>
            </div>
        </div>

        <!-- Metric Cards -->
        <div class="stats-grid">
            <div class="stat-card">
                <span>Scheduled Apps</span>
                <h3 id="stat-total-apps">0</h3>
            </div>
            <div class="stat-card">
                <span>Completed Apps</span>
                <h3 id="stat-completed-apps">0</h3>
            </div>
            <div class="stat-card">
                <span>Total Reviews Extracted</span>
                <h3 id="stat-total-reviews">0</h3>
            </div>
            <div class="stat-card">
                <span>Elapsed Execution Time</span>
                <h3 id="stat-elapsed">0s</h3>
            </div>
        </div>

        <!-- Progress Box -->
        <div class="progress-box">
            <div class="progress-header">
                <div>
                    <strong id="progress-text">Ready to run</strong>
                    <span id="current-app-text" style="color: #a78bfa; margin-left: 8px;"></span>
                </div>
                <strong id="progress-percent" style="color: #10b981;">0%</strong>
            </div>
            <div class="progress-bar-bg">
                <div id="progress-bar-fill" class="progress-bar-fill"></div>
            </div>
        </div>

        <!-- Grid: Live Logs + Results Table -->
        <div class="grid-2">
            <!-- Terminal Live Logs -->
            <div class="terminal-box">
                <div class="terminal-header">
                    <span style="color: #38bdf8;">🖥️ Live Telemetry & Console Logs</span>
                    <span id="log-count" style="color: var(--text-muted); font-size: 11px;">0 logs</span>
                </div>
                <div id="terminal-logs" class="terminal-logs">Waiting for job to start...</div>
            </div>

            <!-- Table of Generated Google Sheets -->
            <div class="table-box">
                <h2>📊 Completed Applications & Google Sheets</h2>
                <div class="table-container">
                    <table>
                        <thead>
                            <tr>
                                <th>Task ID</th>
                                <th>Application</th>
                                <th>Release Date</th>
                                <th>Live Date</th>
                                <th>Reviews</th>
                                <th>Google Sheet</th>
                            </tr>
                        </thead>
                        <tbody id="results-table-body">
                            <tr>
                                <td colspan="6" style="text-align: center; color: var(--text-muted); padding: 40px 0;">
                                    No extraction completed in this session yet.
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>

    <script>
        const ADMIN_KEY = "${adminKey}";
        let isPolling = true;

        async function fetchStatus() {
            try {
                const res = await fetch('/api/live-sheets/status?key=' + ADMIN_KEY);
                if (!res.ok) return;
                const json = await res.json();
                const job = json.data;
                if (!job) return;

                // Update Badges
                const badge = document.getElementById('job-status-badge');
                if (job.status === 'running') {
                    badge.className = 'badge badge-running';
                    badge.innerText = '● RUNNING (' + job.currentIndex + '/' + job.totalApps + ')';
                } else if (job.status === 'completed') {
                    badge.className = 'badge badge-completed';
                    badge.innerText = '✔ COMPLETED (' + job.totalApps + ' APPS)';
                } else {
                    badge.className = 'badge badge-idle';
                    badge.innerText = 'STATUS: ' + job.status.toUpperCase();
                }

                // Update Stats
                document.getElementById('stat-total-apps').innerText = job.totalApps || 0;
                document.getElementById('stat-completed-apps').innerText = (job.results || []).length;
                const totalRev = (job.results || []).reduce((acc, c) => acc + (c.total_reviews || 0), 0);
                document.getElementById('stat-total-reviews').innerText = totalRev.toLocaleString();
                document.getElementById('stat-elapsed').innerText = (job.elapsedSeconds || 0) + 's';

                // Progress Bar
                const percent = job.totalApps > 0 ? Math.round(((job.results || []).length / job.totalApps) * 100) : (job.status === 'completed' ? 100 : 0);
                document.getElementById('progress-bar-fill').style.width = percent + '%';
                document.getElementById('progress-percent').innerText = percent + '%';

                if (job.status === 'running' && job.currentApp) {
                    document.getElementById('progress-text').innerText = 'Processing App ' + job.currentIndex + ' of ' + job.totalApps;
                    document.getElementById('current-app-text').innerText = '→ [Task #' + job.currentApp.taskId + '] ' + job.currentApp.name;
                } else if (job.status === 'completed') {
                    document.getElementById('progress-text').innerText = 'Extraction Completed Successfully!';
                    document.getElementById('current-app-text').innerText = '';
                } else {
                    document.getElementById('progress-text').innerText = 'Ready / Idle';
                    document.getElementById('current-app-text').innerText = '';
                }

                // Logs Box
                if (job.logs && job.logs.length > 0) {
                    const term = document.getElementById('terminal-logs');
                    term.innerText = job.logs.join('\\n');
                    term.scrollTop = term.scrollHeight;
                    document.getElementById('log-count').innerText = job.logs.length + ' logs';
                }

                // Table Rows
                if (job.results && job.results.length > 0) {
                    const tbody = document.getElementById('results-table-body');
                    tbody.innerHTML = job.results.map(r => \`
                        <tr>
                            <td style="font-weight: 700; color: #a78bfa;">#\${r.task_id}</td>
                            <td>
                                <strong>\${r.app_name}</strong><br/>
                                <span style="font-size: 11px; color: #64748b;">\${r.package_id || ''}</span>
                            </td>
                            <td style="color: #94a3b8;">\${r.app_date || 'N/A'}</td>
                            <td style="color: #38bdf8; font-weight: 600;">\${r.live_checking_date || 'N/A'}</td>
                            <td style="font-weight: 700; color: #10b981;">\${r.total_reviews}</td>
                            <td>
                                \${r.sheet_url ? \`<a href="\${r.sheet_url}" target="_blank" class="btn-sheet">Open Sheet ↗</a>\` : '<span style="color: #64748b;">N/A</span>'}
                            </td>
                        </tr>
                    \`).join('');
                }

            } catch (e) {
                console.error(e);
            }
        }

        async function triggerExtraction() {
            try {
                await fetch('/api/live-sheets/trigger-extraction?key=' + ADMIN_KEY + '&format=json', { method: 'POST' });
                fetchStatus();
            } catch (e) {
                alert('Trigger failed: ' + e.message);
            }
        }

        // Poll every 1.5s
        fetchStatus();
        setInterval(fetchStatus, 1500);
    </script>
</body>
</html>
    `;
}

// Live Status API for polling and monitoring
app.get('/api/live-sheets/status', (req, res) => {
    try {
        const status = liveSheetsService.getCurrentJobStatus();
        res.json({ status: 'success', data: status });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Automation Webhook / Cron trigger link (accepts GET or POST)
app.all('/api/live-sheets/trigger-extraction', async (req, res) => {
    const adminKey = req.headers['x-admin-key'] || req.query.key || (req.body && req.body.key);
    const origin = req.headers.origin || '';
    const isLocalhost = origin.includes('localhost') || origin.includes('127.0.0.1') || req.ip === '127.0.0.1' || req.ip === '::1';
    
    if (!isLocalhost && adminKey !== 'Novaira002@#') {
        return res.status(401).json({ error: 'Unauthorized: Invalid Admin Key' });
    }

    try {
        const targetDate = req.query.date || (req.body && req.body.date) || liveSheetsService.getISTDateString();
        const wantsHtml = (req.headers.accept && req.headers.accept.includes('text/html')) && req.query.format !== 'json';

        // Trigger the asynchronous background process
        const startResult = await liveSheetsService.processAllLiveAppsSequentially(supabaseWork, supabaseSystem, targetDate);

        // If opened from a web browser, render the real-time live console UI!
        if (wantsHtml) {
            return res.send(renderLiveConsoleHtml(adminKey));
        }

        // If called by Google Apps Script or JSON API, return instant response (prevents timeout!)
        res.json({
            status: 'started',
            message: `Review extraction started for date ${targetDate}`,
            live_console_url: `/api/live-sheets/trigger-extraction?key=Novaira002@#`,
            status_api_url: `/api/live-sheets/status`,
            ...startResult
        });
    } catch (error) {
        console.error('[API Trigger Error]:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get cached Google Sheet info & reviews for a task
app.get('/api/live-sheets/app/:taskId', async (req, res) => {
    try {
        const { taskId } = req.params;
        const cached = await liveSheetsService.getCachedReviews(taskId, supabaseSystem);
        if (cached) {
            return res.json({ status: 'success', cached: true, data: cached });
        }
        res.json({ status: 'not_found', cached: false, data: null });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Batch lookup Google Sheet info & reviews for multiple tasks (used by Bulk Automatic Live List)
app.post('/api/live-sheets/apps-batch', async (req, res) => {
    try {
        const rawIds = Array.isArray(req.body?.taskIds) ? req.body.taskIds : [];
        const uniqueIds = [...new Set(rawIds.map(id => String(id).trim()).filter(Boolean))];
        const resultsMap = {};

        const chunkSize = 5;
        for (let i = 0; i < uniqueIds.length; i += chunkSize) {
            const chunk = uniqueIds.slice(i, i + chunkSize);
            const entries = await Promise.all(
                chunk.map(async (tid) => {
                    try {
                        const cached = await liveSheetsService.getCachedReviews(tid, supabaseSystem);
                        return [tid, cached || null];
                    } catch (_) {
                        return [tid, null];
                    }
                })
            );
            entries.forEach(([tid, val]) => {
                resultsMap[tid] = val;
            });
        }

        res.json({ status: 'success', total: uniqueIds.length, data: resultsMap });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Single app on-demand extraction
app.post('/api/live-sheets/manual-extract/:taskId', async (req, res) => {
    try {
        const { taskId } = req.params;
        const cleanedId = String(taskId).replace(/\D/g, '');
        
        const { data: app, error: appErr } = await supabaseWork
            .from('apps')
            .select('*')
            .eq('task_id', parseInt(cleanedId, 10))
            .single();

        if (appErr || !app) {
            return res.status(404).json({ error: `App with Task ID #${taskId} not found` });
        }

        // Extract reviews from release date (app_date) through live_checking_date / today (IST)
        const { startDate, endDate } = liveSheetsService.computeAppScrapeWindow(app);
        const targetAppDate = startDate || liveSheetsService.getISTDateString();

        const extractRes = await liveSheetsService.scrapePlayStoreReviewsInline(
            app.app_package,
            startDate,
            endDate,
            'in',
            5000
        );

        const reviews = extractRes.reviews || [];
        const excelPath = liveSheetsService.saveStructuredExcelInline(
            reviews,
            app.task_id,
            app.app_name,
            targetAppDate
        );

        const sheetRes = await liveSheetsService.syncToGoogleSheet(app, reviews);

        const cacheRecord = await liveSheetsService.saveExtractedSheetRecord(
            app,
            reviews,
            excelPath,
            sheetRes,
            supabaseSystem
        );

        res.json({
            status: 'success',
            data: cacheRecord
        });
    } catch (error) {
        console.error('[ManualExtract Error]:', error);
        res.status(500).json({ error: error.message });
    }
});

// View Online Spreadsheet in Google Sheets style
app.get('/api/live-sheets/view-sheet/:taskId', async (req, res) => {
    try {
        const { taskId } = req.params;
        const cached = await liveSheetsService.getCachedReviews(taskId, supabaseSystem);
        if (!cached || !cached.reviews) {
            return res.status(404).send(`
                <html>
                <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0b1220; color: #fff;">
                    <h2>⚠️ No Spreadsheet Found for Task #${taskId}</h2>
                    <p style="color: #94a3b8;">Reviews have not been extracted for this task yet.</p>
                    <a href="/api/live-sheets/trigger-extraction?key=Novaira002@#" style="display: inline-block; margin-top: 20px; padding: 10px 20px; background: #8b5cf6; color: white; text-decoration: none; border-radius: 8px;">Run Extraction Console ⚡</a>
                </body>
                </html>
            `);
        }

        const reviews = cached.reviews || [];
        const rowsHtml = reviews.map((r, i) => `
            <tr>
                <td style="text-align: center; color: #64748b; font-weight: 600;">${i + 1}</td>
                <td style="font-weight: 700; color: #1e293b;">${r.userName || 'Anonymous'}</td>
                <td style="text-align: center;"><span style="background: #fef3c7; color: #b45309; padding: 2px 8px; border-radius: 12px; font-weight: 700; font-size: 12px;">★ ${r.rating}</span></td>
                <td style="max-width: 450px; line-height: 1.5; color: #334155;">${r.content || ''}</td>
                <td style="text-align: center; color: #64748b;">${r.thumbsUpCount || 0}</td>
                <td style="color: #475569; white-space: nowrap;">${r.at || r.date || ''}</td>
                <td style="text-align: center; font-weight: 600; color: #0284c7;">${r.country || 'IN'}</td>
            </tr>
        `).join('');

        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>[Task #${cached.task_id}] ${cached.app_name} - Play Store Reviews Sheet</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Inter', sans-serif; background: #f8fafc; color: #0f172a; }
        .top-bar {
            background: #ffffff;
            border-bottom: 1px solid #e2e8f0;
            padding: 14px 24px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 12px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.05);
        }
        .app-meta h1 { font-size: 18px; font-weight: 700; color: #0f172a; display: flex; align-items: center; gap: 8px; }
        .app-meta p { font-size: 13px; color: #64748b; margin-top: 4px; }
        .sheet-pill { background: #107c41; color: white; padding: 3px 8px; border-radius: 6px; font-size: 12px; font-weight: 700; }
        .actions { display: flex; gap: 10px; align-items: center; }
        .btn-dl { background: #0f9d58; color: white; padding: 8px 16px; border-radius: 6px; text-decoration: none; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }
        .btn-dl:hover { background: #0b8043; }
        .search-box {
            padding: 8px 14px;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            font-size: 13px;
            width: 260px;
        }
        .table-wrap { overflow-x: auto; padding: 16px 24px; }
        table { width: 100%; border-collapse: collapse; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; font-size: 13px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
        th { background: #107c41; color: #ffffff; padding: 12px 14px; text-align: left; font-weight: 600; font-size: 13px; border-right: 1px solid #0b6133; }
        td { padding: 10px 14px; border-bottom: 1px solid #e2e8f0; border-right: 1px solid #f1f5f9; }
        tr:hover td { background: #f1f5f9; }
    </style>
</head>
<body>
    <div class="top-bar">
        <div class="app-meta">
            <h1>
                <span class="sheet-pill">SHEET</span>
                [Task #${cached.task_id}] ${cached.app_name}
            </h1>
            <p>
                Package: <code>${cached.app_package}</code> &bull; 
                Release Date: <strong>${cached.app_date}</strong> &bull; 
                Live Date: <strong>${cached.live_checking_date}</strong> &bull; 
                Total Reviews: <strong>${reviews.length}</strong>
            </p>
        </div>
        <div class="actions">
            <input type="text" id="search-input" class="search-box" placeholder="Filter reviews in sheet..." oninput="filterTable()" />
            <a href="/api/live-sheets/download/${cached.task_id}" class="btn-dl">
                📥 Download Excel (.xlsx)
            </a>
        </div>
    </div>

    <div class="table-wrap">
        <table id="reviews-table">
            <thead>
                <tr>
                    <th style="width: 50px; text-align: center;">#</th>
                    <th>Reviewer Name</th>
                    <th style="text-align: center; width: 90px;">Rating</th>
                    <th>Review Content</th>
                    <th style="text-align: center; width: 110px;">Helpful Votes</th>
                    <th>Review Date & Time</th>
                    <th style="text-align: center; width: 80px;">Country</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table>
    </div>

    <script>
        function filterTable() {
            const q = document.getElementById('search-input').value.toLowerCase();
            const rows = document.querySelectorAll('#reviews-table tbody tr');
            rows.forEach(r => {
                const text = r.innerText.toLowerCase();
                r.style.display = text.includes(q) ? '' : 'none';
            });
        }
    </script>
</body>
</html>
        `;

        res.send(html);
    } catch (e) {
        res.status(500).send('Error rendering sheet: ' + e.message);
    }
});

// Download original Excel file directly
app.get('/api/live-sheets/download/:taskId', async (req, res) => {
    try {
        const { taskId } = req.params;
        const cached = await liveSheetsService.getCachedReviews(taskId, supabaseSystem);
        if (cached && cached.excel_path && require('fs').existsSync(cached.excel_path)) {
            return res.download(cached.excel_path);
        }

        // Re-generate on the fly if file missing
        if (cached && cached.reviews) {
            const tempPath = liveSheetsService.saveStructuredExcelInline(
                cached.reviews,
                cached.task_id,
                cached.app_name,
                cached.app_date || cached.live_checking_date
            );
            if (tempPath && require('fs').existsSync(tempPath)) {
                return res.download(tempPath);
            }
        }

        res.status(404).send('Excel file not found for this task.');
    } catch (e) {
        res.status(500).send('Error downloading file: ' + e.message);
    }
});

// =========================================================================
// API ENDPOINT: Live Checking & Review Recording Tasks (JSON API)
// Provides clean Play Store task list for automation and review recording
// =========================================================================
function extractCleanPackageAndLink(rawPackage) {
    if (!rawPackage) return { packageName: '', playstoreUrl: '' };
    let pkg = String(rawPackage).trim();
    if (pkg.includes('details?id=')) {
        const match = pkg.match(/[?&]id=([a-zA-Z0-9._]+)/);
        if (match && match[1]) pkg = match[1];
    } else if (pkg.startsWith('http')) {
        const parts = pkg.split('/');
        const lastPart = parts[parts.length - 1];
        if (lastPart) pkg = lastPart;
    }
    pkg = pkg.split('?')[0].split('&')[0].replace(/[#/]/g, '').trim();
    const playstoreUrl = pkg ? `https://play.google.com/store/apps/details?id=${pkg}` : '';
    return { packageName: pkg, playstoreUrl };
}

function formatDateToDDMMYYYY(dateInput) {
    if (!dateInput) return '';
    const str = String(dateInput).trim();
    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
        return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
    }
    const slashMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (slashMatch) {
        return `${slashMatch[1].padStart(2, '0')}/${slashMatch[2].padStart(2, '0')}/${slashMatch[3]}`;
    }
    return str;
}

function resolveISODate(dateInput) {
    if (!dateInput) {
        const now = new Date();
        const ist = new Date(now.getTime() + (330 * 60000));
        return ist.toISOString().split('T')[0];
    }
    const str = String(dateInput).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const parts = str.split(/[\/-]/);
    if (parts.length === 3) {
        if (parts[0].length === 4) {
            return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
        } else {
            return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        }
    }
    return str;
}

async function handleLiveCheckingTasksRoute(req, res) {
    try {
        const rawDate = req.query.date || (req.body && req.body.date);
        const targetIsoDate = resolveISODate(rawDate);
        const targetBy = (req.query.target_by || (req.body && req.body.target_by) || 'release').toLowerCase();

        const { data: apps, error: dbError } = await supabaseWork
            .from('apps')
            .select('*')
            .eq('live_checking_date', targetIsoDate)
            .order('created_at', { ascending: false });

        if (dbError) {
            console.error('[API live-checking-tasks] Error:', dbError);
            return res.status(500).json({ status: 'error', message: dbError.message });
        }

        const appList = apps || [];
        const tasks = appList.map((app) => {
            const { packageName, playstoreUrl } = extractCleanPackageAndLink(app.app_package);
            const formattedReleaseDate = formatDateToDDMMYYYY(app.app_date);
            const formattedLiveDate = formatDateToDDMMYYYY(app.live_checking_date);
            const targetDay = targetBy === 'live' ? formattedLiveDate : formattedReleaseDate;

            return {
                task_id: String(app.task_id || app.id),
                package_name: packageName,
                app_name: app.app_name || '',
                app_link: playstoreUrl,
                playstore_url: playstoreUrl,
                target_day: targetDay,
                release_date: formattedReleaseDate,
                app_date: app.app_date || '',
                live_checking_date: formattedLiveDate,
                raw_live_checking_date: app.live_checking_date || '',
                sponsor_id: app.sponsor_id || ''
            };
        });

        res.json({
            status: 'success',
            total: tasks.length,
            live_checking_date: formatDateToDDMMYYYY(targetIsoDate),
            query_date: targetIsoDate,
            target_by: targetBy,
            tasks
        });
    } catch (err) {
        console.error('[API live-checking-tasks] Exception:', err);
        res.status(500).json({ status: 'error', message: err.message });
    }
}

app.all('/api/live-checking-tasks', handleLiveCheckingTasksRoute);
app.all('/api/recording-tasks', handleLiveCheckingTasksRoute);

// Secure server-side admin routes for Remote Themes, Home Layout, and Games Hub
const { registerRemoteConfigRoutes } = require('./remoteConfigRoutes');
registerRemoteConfigRoutes(app);








