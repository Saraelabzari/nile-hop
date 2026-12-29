// Public booking endpoint used by the website.
//   POST {action:'create', ride, date, riders, phone}  -> {ref, num, total}
//   POST {action:'claim', ref}   the customer says they paid on EasyKash
import { PRICES, EASYKASH_URL } from './_prices.js';
import { sql, ensure, json, dbReady, ipOf, log } from './_db.js';
import { randomInt } from 'node:crypto';

const clean = (v, n) => String(v ?? '').trim().slice(0, n);
const REF_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export async function POST(req) {
  if (!dbReady()) return json({ error: 'Bookings are not switched on yet' }, 503);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  await ensure();
  const s = sql();
  if (b.action === 'create') {
    const tier = PRICES[b.ride];
    if (!tier) return json({ error: 'Unknown ride' }, 400);
    const riders = Math.max(1, Math.min(5, parseInt(b.riders, 10) || 1));
    const date = clean(b.date, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Bad date' }, 400);
    // Only the mobile number is asked for: EasyKash collects the name and email when the customer pays.
    const phone = clean(b.phone, 20).replace(/[^\d+]/g, ''), name = clean(b.name, 80), email = clean(b.email, 120);
    if (!/^\+?\d{10,14}$/.test(phone)) return json({ error: 'Check your mobile number' }, 400);
    const total = tier.perRider ? tier.price * riders : tier.price;
    const ref = `NH-${Array.from({ length: 6 }, () => REF_CHARS[randomInt(REF_CHARS.length)]).join('')}`;
    const [row] = await s`insert into bookings (ref, ride, ride_date, riders, total, name, phone, email)
      values (${ref}, ${b.ride}, ${date}, ${riders}, ${total}, ${name}, ${phone}, ${email}) returning id`;
    await log(null, 'booking created', ref, `${tier.name}, ${riders}, ${total} EGP`, ipOf(req));
    return json({ ref, num: 'W' + String(row.id).padStart(5, '0'), total, payUrl: EASYKASH_URL });
  }
  if (b.action === 'claim') {
    const ref = clean(b.ref, 12);
    const [row] = await s`update bookings set status = 'claimed', claimed_at = now()
      where ref = ${ref} and status = 'awaiting' returning ref`;
    if (row) await log(null, 'customer says paid', ref, null, ipOf(req));
    return json({ ok: true });
  }
  return json({ error: 'Unknown action' }, 400);
}
