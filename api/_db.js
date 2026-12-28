// Database and login helpers. The database address comes from Vercel (DATABASE_URL or POSTGRES_URL), never from this code.
import postgres from 'postgres';
import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(_scrypt);

const URL_ = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const dbReady = () => Boolean(URL_);
let _sql;
export function sql() {
  if (!_sql) _sql = postgres(URL_, { max: 1, idle_timeout: 20, ssl: /localhost|127\.0\.0\.1/.test(URL_) ? false : 'require', prepare: false });
  return _sql;
}
let ensured = false;
export async function ensure() {
  if (ensured) return;
  const s = sql();
  await s.unsafe(`
  create table if not exists users (
    id serial primary key, email text unique not null, name text not null,
    role text not null check (role in ('admin','staff')), pass_hash text not null,
    active boolean not null default true, created_at timestamptz not null default now(), last_login timestamptz);
  create table if not exists sessions (
    token_hash text primary key, user_id int not null references users(id) on delete cascade,
    created_at timestamptz not null default now(), expires_at timestamptz not null);
  create table if not exists bookings (
    id serial primary key, ref text unique not null, ride text not null, ride_date date not null,
    riders int not null, total int not null, name text not null, phone text not null, email text not null,
    status text not null default 'awaiting' check (status in ('awaiting','claimed','paid','used','cancelled')),
    created_at timestamptz not null default now(), claimed_at timestamptz,
    paid_at timestamptz, paid_by int references users(id), used_at timestamptz, used_by int references users(id), note text);
  create table if not exists activity (
    id serial primary key, at timestamptz not null default now(), user_id int references users(id),
    action text not null, booking_ref text, detail text, ip text);
  create index if not exists bookings_created on bookings(created_at desc);
  create index if not exists activity_at on activity(at desc);`);
  ensured = true;
}

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `s1$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkPassword(pw, stored) {
  const [, s, k] = String(stored).split('$');
  if (!s || !k) return false;
  const key = await scrypt(pw, Buffer.from(s, 'base64'), 64);
  const want = Buffer.from(k, 'base64');
  return want.length === key.length && timingSafeEqual(want, key);
}
const sha = (t) => createHash('sha256').update(t).digest('hex');
export const ipOf = (req) => (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;

// A POST from another website is refused, so a logged-in browser can't be tricked into changing data.
export function sameOrigin(req) {
  const o = req.headers.get('origin');
  return !o || o === new URL(req.url).origin;
}
const COOKIE = 'nh_session';
export async function startSession(userId) {
  const token = randomBytes(32).toString('base64url');
  await sql()`insert into sessions (token_hash, user_id, expires_at) values (${sha(token)}, ${userId}, now() + interval '12 hours')`;
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=43200`;
}
export const endCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
const tokenOf = (req) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
export async function currentUser(req) {
  const t = tokenOf(req);
  if (!t) return null;
  const [u] = await sql()`select u.id, u.email, u.name, u.role from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${sha(t)} and s.expires_at > now() and u.active`;
  return u || null;
}
export async function endSession(req) {
  const t = tokenOf(req);
  if (t) await sql()`delete from sessions where token_hash = ${sha(t)}`;
}
export const log = (userId, action, ref, detail, ip) =>
  sql()`insert into activity (user_id, action, booking_ref, detail, ip) values (${userId}, ${action}, ${ref || null}, ${detail || null}, ${ip || null})`;
