// Logins for the Nile Hop team.
//   GET                          -> {user} or {user:null, needsSetup}
//   POST {action:'login', email, password}
//   POST {action:'logout'}
//   POST {action:'setup', code, name, email, password}  creates the first admin, once, with the
//        ADMIN_SETUP_CODE set on Vercel. Only works while there are no accounts yet.
import { sql, ensure, json, dbReady, hashPassword, checkPassword, startSession, endSession, endCookie, currentUser, sameOrigin, ipOf, log } from './_db.js';

export async function GET(req) {
  if (!dbReady()) return json({ error: 'not set up', dbReady: false }, 503);
  await ensure();
  const user = await currentUser(req);
  const [{ n }] = await sql()`select count(*)::int as n from users`;
  return json({ user, needsSetup: n === 0 });
}

export async function POST(req) {
  if (!dbReady()) return json({ error: 'not set up' }, 503);
  if (!sameOrigin(req)) return json({ error: 'Forbidden' }, 403);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  await ensure();
  const s = sql(), ip = ipOf(req);
  const email = String(b.email || '').trim().toLowerCase();

  if (b.action === 'login') {
    const [{ fails }] = await s`select count(*)::int as fails from activity
      where action = 'login failed' and detail = ${email} and at > now() - interval '15 minutes'`;
    if (fails >= 8) return json({ error: 'Too many tries. Wait 15 minutes.' }, 429);
    const [u] = await s`select id, pass_hash, active from users where email = ${email}`;
    if (!u || !u.active || !(await checkPassword(String(b.password || ''), u.pass_hash))) {
      await log(u?.id || null, 'login failed', null, email, ip);
      return json({ error: 'Wrong email or password' }, 401);
    }
    await s`update users set last_login = now() where id = ${u.id}`;
    await log(u.id, 'logged in', null, null, ip);
    return json({ ok: true }, 200, { 'Set-Cookie': await startSession(u.id) });
  }
  if (b.action === 'logout') {
    const u = await currentUser(req);
    await endSession(req);
    if (u) await log(u.id, 'logged out', null, null, ip);
    return json({ ok: true }, 200, { 'Set-Cookie': endCookie });
  }
  if (b.action === 'setup') {
    const code = process.env.ADMIN_SETUP_CODE;
    if (!code) return json({ error: 'Add ADMIN_SETUP_CODE on Vercel first' }, 400);
    if (String(b.code || '') !== code) { await log(null, 'setup failed', null, email, ip); return json({ error: 'Wrong setup code' }, 401); }
    const [{ n }] = await s`select count(*)::int as n from users`;
    if (n > 0) return json({ error: 'Already set up. Log in instead.' }, 409);
    const pw = String(b.password || ''), name = String(b.name || '').trim().slice(0, 80);
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || pw.length < 10) return json({ error: 'Name, email and a password of 10+ characters are needed' }, 400);
    const [u] = await s`insert into users (email, name, role, pass_hash) values (${email}, ${name}, 'admin', ${await hashPassword(pw)}) returning id`;
    await log(u.id, 'first admin created', null, email, ip);
    return json({ ok: true }, 200, { 'Set-Cookie': await startSession(u.id) });
  }
  return json({ error: 'Unknown action' }, 400);
}
