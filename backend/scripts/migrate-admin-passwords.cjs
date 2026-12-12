/**
 * Dry-run-by-default admin password migration script.
 * Usage:
 *   node backend/scripts/migrate-admin-passwords.cjs          # dry-run (reads only)
 *   node backend/scripts/migrate-admin-passwords.cjs --apply  # hashes plaintext rows to bcrypt
 *
 * Requires SUPABASE_AUTH_URL and SUPABASE_AUTH_SERVICE_ROLE_KEY in environment.
 * Never prints passwords or hashes.
 */
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const APPLY = process.argv.includes('--apply');
const url = process.env.SUPABASE_AUTH_URL;
const key = process.env.SUPABASE_AUTH_SERVICE_ROLE_KEY || process.env.SUPABASE_AUTH_SECRET_KEY;

if (!url || !key) {
  console.error('Missing SUPABASE_AUTH_URL or SUPABASE_AUTH_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const isBcrypt = (v) => typeof v === 'string' && /^\$2[aby]\$\d{2}\$/.test(v);

(async () => {
  const { data: admins, error } = await supabase
    .from('admins')
    .select('id, email, password_hash, failed_login_attempts, account_locked_until');

  if (error) {
    console.error('Query failed (verify service role key and columns):', error.message);
    process.exit(1);
  }

  let alreadyHashed = 0;
  let needsMigration = 0;
  let migrated = 0;

  for (const admin of admins || []) {
    if (isBcrypt(admin.password_hash)) {
      alreadyHashed++;
      continue;
    }
    if (!admin.password_hash) {
      console.warn(`[SKIP] id=${admin.id} email=${admin.email} has empty password_hash`);
      continue;
    }
    needsMigration++;
    if (APPLY) {
      const hash = await bcrypt.hash(String(admin.password_hash), 12);
      const { error: upErr } = await supabase
        .from('admins')
        .update({ password_hash: hash })
        .eq('id', admin.id);
      if (upErr) {
        console.error(`[ERROR] id=${admin.id}: ${upErr.message}`);
      } else {
        migrated++;
        console.log(`[MIGRATED] id=${admin.id} email=${admin.email}`);
      }
    } else {
      console.log(`[DRY-RUN] Would hash password for id=${admin.id} email=${admin.email}`);
    }
  }

  console.log({
    mode: APPLY ? 'APPLY' : 'DRY-RUN',
    total: (admins || []).length,
    alreadyHashed,
    needsMigration,
    migrated
  });
})();
