// Team dashboard data. Every call needs a logged-in account.
//   GET ?view=stats | bookings (&status,&q,&date) | lookup&ref= | users | activity | export
//   POST {action:'paid'|'used'|'cancel'|'reopen'|'note', ref, note}
//   POST {action:'add-user'|'set-active'|'set-password'|'set-role', ...}   admins only
import { PRICES } from './_prices.js';
import { sql, ensure, json, dbReady, currentUser, sameOrigin, hashPassword, ipOf, log } from './_db.js';

const RIDE = Object.fromEntries(Object.entries(PRICES).map(([k, v]) => [k, v.name]));
const BOOKING_COLS = (s) => s`b.ref, b.ride, b.ride_date, b.riders, b.total, b.name, b.phone, b.email, b.status, b.note,
  b.created_at, b.claimed_at, b.paid_at, b.used_at, p.name as paid_by_name, x.name as used_by_name`;

async function gate(req) {
  if (!dbReady()) return [null, json({ error: 'not set up' }, 503)];
  await ensure();
  const u = await currentUser(req);
  return u ? [u, null] : [null, json({ error: 'Please log in' }, 401)];
}

export async function GET(req) {
  const [u, bad] = await gate(req); if (bad) return bad;
  const s = sql(), q = new URL(req.url).searchParams, view = q.get('view');
  if (view === 'stats') {
    const [t] = await s`select
      count(*) filter (where created_at::date = (now() at time zone 'Africa/Cairo')::date)::int as booked_today,
      count(*) filter (where status in ('awaiting','claimed'))::int as to_check,
      count(*) filter (where status = 'claimed')::int as claimed,
      coalesce(sum(total) filter (where status in ('paid','used') and (paid_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date),0)::int as paid_today,
      coalesce(sum(total) filter (where status in ('paid','used')),0)::int as paid_all,
      count(*) filter (where status = 'used' and (used_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date)::int as used_today
      from bookings`;
    const byRide = await s`select ride, count(*)::int as tickets, coalesce(sum(riders),0)::int as riders, coalesce(sum(total),0)::int as egp
      from bookings where status in ('paid','used') group by ride order by egp desc`;
    return json({ ...t, byRide: byRide.map((r) => ({ ...r, name: RIDE[r.ride] || r.ride })), me: u });
  }
  if (view === 'bookings' || view === 'export') {
    const status = q.get('status') || '', term = (q.get('q') || '').trim(), date = q.get('date') || '';
    const rows = await s`select ${BOOKING_COLS(s)} from bookings b
      left join users p on p.id = b.paid_by left join users x on x.id = b.used_by
      where (${status} = '' or b.status = ${status})
        and (${date} = '' or b.ride_date = ${date || null}::date)
        and (${term} = '' or b.ref ilike ${'%' + term + '%'} or b.name ilike ${'%' + term + '%'} or b.phone like ${'%' + term.replace(/\D/g, '') + '%'})
      order by b.created_at desc limit ${view === 'export' ? 20000 : 300}`;
    if (view === 'bookings') return json({ rows: rows.map((r) => ({ ...r, ride_name: RIDE[r.ride] || r.ride })) });
    const cols = ['ref', 'created_at', 'ride_date', 'ride_name', 'riders', 'total', 'name', 'phone', 'email', 'status', 'paid_at', 'paid_by_name', 'used_at', 'used_by_name', 'note'];
    const cell = (v) => { const t = v instanceof Date ? v.toISOString() : String(v ?? ''); return /[",\n]|^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };
    const csv = '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(c === 'ride_name' ? RIDE[r.ride] : r[c])).join(','))].join('\n');
    await log(u.id, 'exported bookings', null, `${rows.length} rows`, ipOf(req));
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nile-hop-bookings.csv"', 'Cache-Control': 'no-store' } });
  }
  if (view === 'lookup') {
    const ref = (q.get('ref') || '').trim().toUpperCase().replace(/^NILEHOP\|/, '').split('|')[0];
    const [r] = await s`select ${BOOKING_COLS(s)} from bookings b left join users p on p.id = b.paid_by left join users x on x.id = b.used_by
      where b.ref = ${ref.startsWith('NH-') ? ref : 'NH-' + ref}`;
    return json({ row: r ? { ...r, ride_name: RIDE[r.ride] } : null });
  }
  if (view === 'users') {
    if (u.role !== 'admin') return json({ error: 'Admins only' }, 403);
    return json({ rows: await s`select id, email, name, role, active, created_at, last_login from users order by created_at` });
  }
  if (view === 'activity') {
    if (u.role !== 'admin') return json({ error: 'Admins only' }, 403);
    return json({ rows: await s`select a.at, a.action, a.booking_ref, a.detail, a.ip, u.name as who from activity a
      left join users u on u.id = a.user_id order by a.at desc limit 300` });
  }
  return json({ error: 'Unknown view' }, 400);
}

export async function POST(req) {
  if (!sameOrigin(req)) return json({ error: 'Forbidden' }, 403);
  const [u, bad] = await gate(req); if (bad) return bad;
  let b;
  try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const s = sql(), ip = ipOf(req), ref = String(b.ref || '').trim().toUpperCase();
  const note = b.note == null ? null : String(b.note).trim().slice(0, 300);
  const one = async (q, label) => {
    const [r] = await q;
    if (!r) return json({ error: 'That change is not possible for this booking now' }, 409);
    await log(u.id, label, ref, note, ip);
    return json({ ok: true });
  };
  switch (b.action) {
    case 'paid':   return one(s`update bookings set status='paid', paid_at=now(), paid_by=${u.id} where ref=${ref} and status in ('awaiting','claimed') returning ref`, 'marked paid');
    case 'used':   return one(s`update bookings set status='used', used_at=now(), used_by=${u.id} where ref=${ref} and status='paid' returning ref`, 'marked used');
    case 'note':   return one(s`update bookings set note=${note} where ref=${ref} returning ref`, 'note');
  }
  if (u.role !== 'admin') return json({ error: 'Admins only' }, 403);
  switch (b.action) {
    case 'cancel': return one(s`update bookings set status='cancelled' where ref=${ref} and status <> 'cancelled' returning ref`, 'cancelled');
    case 'reopen': return one(s`update bookings set status='awaiting', paid_at=null, paid_by=null, used_at=null, used_by=null where ref=${ref} returning ref`, 'reopened');
    case 'add-user': {
      const email = String(b.email || '').trim().toLowerCase(), name = String(b.name || '').trim().slice(0, 80), pw = String(b.password || '');
      const role = b.role === 'admin' ? 'admin' : 'staff';
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || pw.length < 10) return json({ error: 'Name, email and a password of 10+ characters are needed' }, 400);
      const [r] = await s`insert into users (email, name, role, pass_hash) values (${email}, ${name}, ${role}, ${await hashPassword(pw)})
        on conflict (email) do nothing returning id`;
      if (!r) return json({ error: 'That email already has an account' }, 409);
      await log(u.id, 'added account', null, `${name} (${role})`, ip);
      return json({ ok: true });
    }
    case 'set-active': case 'set-role': case 'set-password': {
      const id = parseInt(b.id, 10);
      if (id === u.id && b.action !== 'set-password') return json({ error: "You can't change your own access" }, 400);
      let r;
      if (b.action === 'set-active') { [r] = await s`update users set active=${!!b.active} where id=${id} returning name`; if (r && !b.active) await s`delete from sessions where user_id=${id}`; }
      if (b.action === 'set-role') [r] = await s`update users set role=${b.role === 'admin' ? 'admin' : 'staff'} where id=${id} returning name`;
      if (b.action === 'set-password') {
        if (String(b.password || '').length < 10) return json({ error: 'Use 10 or more characters' }, 400);
        [r] = await s`update users set pass_hash=${await hashPassword(String(b.password))} where id=${id} returning name`;
        if (r) await s`delete from sessions where user_id=${id}`;
      }
      if (!r) return json({ error: 'Account not found' }, 404);
      const what = b.action === 'set-active' ? (b.active ? 'enabled account' : 'disabled account') : b.action === 'set-role' ? `role set to ${b.role}` : 'password changed';
      await log(u.id, what, null, r.name, ip);
      return json({ ok: true });
    }
  }
  return json({ error: 'Unknown action' }, 400);
}
