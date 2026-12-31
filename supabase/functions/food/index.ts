// The Food module's server side: reads photos and recipe links, and searches for dinner ideas.
// It lives here so the Claude and Spoonacular keys never reach the app.
import { createClient } from '@supabase/supabase-js';
import { corsHeaders } from '@supabase/supabase-js/cors';
import { z } from 'zod';

import { FoodError } from './errors.ts';
import { fetchRecipePage } from './page.ts';
import { readFood } from './read.ts';
import { recipeDetails, searchIdeas } from './spoonacular.ts';

const Known = z.array(z.object({ id: z.string().max(40), name: z.string().max(80), unit: z.string().max(5), pack_size: z.number() })).max(600);

const Body = z.discriminatedUnion('action', [
  // ~6 MB picture once decoded; the app shrinks photos well below this
  z.object({ action: z.literal('photo'), image: z.string().min(100).max(8_000_000), mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']), foods: Known }),
  z.object({ action: z.literal('link'), url: z.string().min(4).max(2000), foods: Known }),
  z.object({
    action: z.literal('ideas'),
    include: z.array(z.string().max(80)).max(5),
    maxCalories: z.number().int().positive().nullable(),
    maxMinutes: z.number().int().positive().nullable(),
    vegetarian: z.boolean(),
    page: z.number().int().min(0).max(20),
  }),
  z.object({ action: z.literal('details'), ids: z.array(z.number().int().positive()).min(1).max(14) }),
]);

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders });

async function handle(req: Request): Promise<unknown> {
  const authorization = req.headers.get('Authorization') ?? '';
  // apikey is the app's own public key, sent by supabase-js with every call
  const key = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: auth } = await db.auth.getUser(authorization.replace(/^Bearer /i, ''));
  if (!auth.user) throw new FoodError('signed_out', 'Sign in again.', 401);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new FoodError('bad_request', "That request wasn't understood.");
  const body = parsed.data;

  // counts per household and day, and fails for anyone without a household
  const { data: allowed, error } = await db.rpc('food_count_use', { p_kind: body.action === 'photo' || body.action === 'link' ? 'read' : 'search' });
  if (error) throw new FoodError('unavailable', "Couldn't check your household. Try again.", 503);
  if (!allowed) throw new FoodError('daily_limit', "That's the limit for today. It resets tomorrow.", 429);

  switch (body.action) {
    case 'photo':
      return await readFood({ image: { data: body.image, mediaType: body.mediaType } }, body.foods);
    case 'link': {
      const page = await fetchRecipePage(body.url);
      const read = await readFood({ page: page.text }, body.foods);
      if (read.kind !== 'recipe' || !read.recipe) throw new FoodError('unreadable', "There's no recipe on that page.", 422);
      return { ...read, image: page.image, url: page.url, site: page.site };
    }
    case 'ideas':
      return { ideas: await searchIdeas(body) };
    case 'details':
      return { ideas: await recipeDetails(body.ids) };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    return reply(await handle(req));
  } catch (e) {
    if (e instanceof FoodError) return reply({ code: e.code, message: e.message }, e.status);
    console.error(e);
    return reply({ code: 'unavailable', message: 'Something went wrong. Try again.' }, 500);
  }
});
