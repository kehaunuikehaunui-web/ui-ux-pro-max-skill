/**
 * KHN LEARN AI — account management (Supabase Edge Function).
 *   supabase functions deploy account
 */
import { createClient } from '@supabase/supabase-js';
import { resolveServerKey } from '@shared/keys.ts';

import { createAccountHandler } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL');
const serverKey = resolveServerKey((name) => Deno.env.get(name));
if (!url || !serverKey) {
  throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEYS (or SUPABASE_SERVICE_ROLE_KEY) are not available to the function');
}

const admin = createClient(url, serverKey, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(
  createAccountHandler({
    async getUser(token) {
      const { data, error } = await admin.auth.getUser(token);
      return error || !data.user ? null : { id: data.user.id };
    },
    async deleteUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error(`auth delete: ${error.message}`);
    },
  }),
);
