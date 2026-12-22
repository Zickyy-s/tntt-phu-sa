import postgres from 'npm:postgres@3.4.7';
import { createApp } from './app.js';

const URL_ = Deno.env.get('SUPABASE_URL'), BUCKET = 'tep';
const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'), KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || keys.default;
const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), { max: 1, prepare: false, idle_timeout: 20, connect_timeout: 15 });
async function storage(method, path, body) {
  const r = await fetch(`${URL_}/storage/v1/${path}`, { method, headers: { apikey: KEY, ...(KEY.startsWith('ey') ? { authorization: `Bearer ${KEY}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`storage ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json();
}
const store = {
  upload: async id => `${URL_}/storage/v1${(await storage('POST', `object/upload/sign/${BUCKET}/${id}`, {})).url}`,
  open: async id => `${URL_}/storage/v1${(await storage('POST', `object/sign/${BUCKET}/${id}`, { expiresIn: 3600 })).signedURL}`,
  remove: ids => storage('DELETE', `object/${BUCKET}`, { prefixes: ids }),
};
Deno.serve(createApp({ sql, store, origins: ['https://zickyy-s.github.io'] }));
