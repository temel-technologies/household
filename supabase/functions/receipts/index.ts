// Reads parking receipts. It runs here so the Claude key never reaches the app; the photo isn't kept by this function.
import { createClient } from '@supabase/supabase-js';
import { corsHeaders } from '@supabase/supabase-js/cors';
import { z } from 'zod';

import { ReceiptError } from './errors.ts';
import { readReceipt } from './read.ts';

const Body = z.object({
  // ~6 MB picture once decoded; the app shrinks photos well below this
  image: z.string().min(100).max(8_000_000),
  // the person's own calendar day, which can differ from the server's
  today: z.iso.date(),
});

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders });

async function handle(req: Request): Promise<unknown> {
  const authorization = req.headers.get('Authorization') ?? '';
  // apikey is the app's own public key, sent by supabase-js with every call
  const key = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: auth } = await db.auth.getUser(authorization.replace(/^Bearer /i, ''));
  if (!auth.user) throw new ReceiptError('signed_out', 'Sign in again.', 401);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ReceiptError('bad_request', "That request wasn't understood.");

  const { data: allowed, error } = await db.rpc('receipt_count_use');
  if (error) throw new ReceiptError('unavailable', "Couldn't check today's limit. Try again.", 503);
  if (!allowed) throw new ReceiptError('daily_limit', "That's the limit for reading receipts today. It resets tomorrow.", 429);

  return await readReceipt(parsed.data.image, parsed.data.today);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    return reply(await handle(req));
  } catch (e) {
    if (e instanceof ReceiptError) return reply({ code: e.code, message: e.message }, e.status);
    console.error(e);
    return reply({ code: 'unavailable', message: 'Something went wrong. Try again.' }, 500);
  }
});
