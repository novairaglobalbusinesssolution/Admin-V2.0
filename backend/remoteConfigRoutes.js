const { createClient } = require('@supabase/supabase-js');

/**
 * Server-side admin routes for Remote Themes, Home Layout, and Games Hub config.
 * Uses SUPABASE_SYSTEM_SERVICE_ROLE_KEY strictly on the server (NEVER exposed to frontend).
 */
function getSystemAdminClient() {
  const url = process.env.SUPABASE_SYSTEM_URL;
  const serviceKey = process.env.SUPABASE_SYSTEM_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return null;
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function isValidHttpsOrEmpty(val) {
  const clean = String(val || '').trim();
  return clean === '' || clean.startsWith('https://');
}

function registerRemoteConfigRoutes(app) {
  const requireAdminKey = (req, res, next) => {
    const expected = process.env.ADMIN_API_KEY || 'Novaira002@#';
    const provided =
      req.headers['x-admin-key'] ||
      (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!provided || provided !== expected) {
      return res.status(401).json({ error: 'Unauthorized admin request' });
    }
    return next();
  };

  // GET all themes + config version pointer
  app.get('/api/admin/themes', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const [{ data: themes, error }, { data: version }] = await Promise.all([
        client
          .from('app_themes')
          .select('*')
          .order('priority', { ascending: false })
          .order('updated_at', { ascending: false }),
        client.from('app_config_version').select('*').eq('id', 1).maybeSingle(),
      ]);
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ themes: themes || [], version: version || { themes_version: 0, kill_switch_active: false } });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // CREATE or UPDATE a theme
  app.post('/api/admin/themes', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const body = req.body || {};
      const name = String(body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Theme name is required.' });

      const config = body.config && typeof body.config === 'object' ? body.config : {};
      if (!isValidHttpsOrEmpty(config.header_image_url) || !isValidHttpsOrEmpty(config.home_banner_url)) {
        return res.status(400).json({ error: 'Image URLs must start with https://' });
      }

      const payload = {
        name,
        priority: Number(body.priority) || 0,
        min_app_version: Math.max(1, Number(body.min_app_version) || 1),
        schema_version: Math.max(1, Number(body.schema_version) || 1),
        is_active: Boolean(body.is_active),
        is_default: Boolean(body.is_default),
        is_kill_switch: Boolean(body.is_kill_switch),
        start_at: body.start_at || null,
        end_at: body.end_at || null,
        config,
        updated_at: new Date().toISOString(),
      };

      const query = body.id
        ? client.from('app_themes').update(payload).eq('id', body.id).select().single()
        : client.from('app_themes').insert([payload]).select().single();

      const { data, error } = await query;
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ data });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // DELETE draft (inactive, non-default, non-kill-switch) theme only
  app.delete('/api/admin/themes/:id', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const { data: existing, error: fetchErr } = await client
        .from('app_themes')
        .select('id, is_active, is_default, is_kill_switch')
        .eq('id', req.params.id)
        .maybeSingle();
      if (fetchErr) return res.status(500).json({ error: fetchErr.message });
      if (!existing) return res.status(404).json({ error: 'Theme not found.' });
      if (existing.is_active || existing.is_default || existing.is_kill_switch) {
        return res.status(400).json({ error: 'Only inactive draft themes can be deleted.' });
      }
      const { error } = await client.from('app_themes').delete().eq('id', req.params.id);
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // DUPLICATE a theme as an inactive draft
  app.post('/api/admin/themes/:id/duplicate', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const { data: src, error: fetchErr } = await client
        .from('app_themes')
        .select('*')
        .eq('id', req.params.id)
        .maybeSingle();
      if (fetchErr) return res.status(500).json({ error: fetchErr.message });
      if (!src) return res.status(404).json({ error: 'Theme not found.' });
      const copyPayload = {
        name: `${src.name} (Copy)`,
        priority: src.priority || 0,
        min_app_version: src.min_app_version || 1,
        schema_version: src.schema_version || 1,
        is_active: false,
        is_default: false,
        is_kill_switch: false,
        start_at: src.start_at || null,
        end_at: src.end_at || null,
        config: src.config || {},
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await client.from('app_themes').insert([copyPayload]).select().single();
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ data });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // PUBLISH / DEACTIVATE theme
  app.patch('/api/admin/themes/:id/active', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const { error } = await client
        .from('app_themes')
        .update({ is_active: Boolean(req.body?.is_active), updated_at: new Date().toISOString() })
        .eq('id', req.params.id);
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ROLLBACK to selected previous theme
  app.post('/api/admin/themes/:id/rollback', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const now = new Date().toISOString();
      const { error: offErr } = await client
        .from('app_themes')
        .update({ is_active: false, updated_at: now })
        .neq('id', req.params.id)
        .eq('is_kill_switch', false);
      if (offErr) return res.status(500).json({ error: offErr.message });

      const { error: onErr } = await client
        .from('app_themes')
        .update({ is_active: true, updated_at: now })
        .eq('id', req.params.id);
      if (onErr) return res.status(500).json({ error: onErr.message });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // GET game settings
  app.get('/api/admin/games/:id', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const { data, error } = await client
        .from('game_settings')
        .select('*')
        .eq('id', req.params.id)
        .maybeSingle();
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ data });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // UPSERT game settings
  app.post('/api/admin/games/:id', requireAdminKey, async (req, res) => {
    const client = getSystemAdminClient();
    if (!client) {
      return res.status(503).json({
        error: 'Server missing SUPABASE_SYSTEM_SERVICE_ROLE_KEY in backend environment.',
      });
    }
    try {
      const body = req.body || {};
      if (!isValidHttpsOrEmpty(body.banner_url)) {
        return res.status(400).json({ error: 'Banner URL must start with https://' });
      }
      const prizes = Array.isArray(body.prizes) ? body.prizes : [];
      const totalWeight = prizes.reduce((acc, p) => acc + Math.max(0, Number(p.weight) || 0), 0);
      if (totalWeight <= 0) {
        return res.status(400).json({ error: 'Total prize weight must be greater than 0.' });
      }
      const payload = {
        id: req.params.id,
        is_enabled: Boolean(body.is_enabled),
        banner_url: String(body.banner_url || '').trim() || null,
        daily_free_spins: Math.max(0, Math.min(20, Number(body.daily_free_spins) || 0)),
        daily_ad_spins: Math.max(0, Math.min(10, Number(body.daily_ad_spins) || 0)),
        prizes: prizes.map((p) => ({
          id: String(p.id || '').trim(),
          label: String(p.label || '').trim().slice(0, 24),
          points: Math.max(0, Number(p.points) || 0),
          weight: Math.max(0, Number(p.weight) || 0),
        })),
        updated_at: new Date().toISOString(),
      };
      const { error } = await client.from('game_settings').upsert([payload]);
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ ok: true, data: payload });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });
}

module.exports = { registerRemoteConfigRoutes };
