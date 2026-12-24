// Creates a Paymob payment intention and returns the link to Paymob's checkout page.
// Settings (Vercel > Project > Settings > Environment Variables), never in this code:
//   PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY, PAYMOB_INTEGRATION_IDS (card and wallet IDs, comma-separated)
import { PRICES, paymobReady } from './_prices.js';
export const config = { runtime: 'edge' };

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!paymobReady()) return json({ error: 'Payments are not switched on yet' }, 503);

  let b;
  try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const tier = PRICES[b.ride];
  if (!tier) return json({ error: 'Unknown ride' }, 400);
  const riders = Math.max(1, Math.min(5, parseInt(b.riders, 10) || 1));
  const amountCents = (tier.perRider ? tier.price * riders : tier.price) * 100;

  const origin = new URL(req.url).origin;            // the site's own address on Vercel
  const ref = `${b.ride.toUpperCase()}-${Date.now()}`;
  const [first, ...rest] = String(b.name || 'Guest').trim().split(/\s+/);

  const intention = {
    amount: amountCents,
    currency: 'EGP',
    payment_methods: process.env.PAYMOB_INTEGRATION_IDS.split(',').map((s) => Number(s.trim())),
    items: [{ name: tier.name, amount: amountCents, description: `${riders} rider(s), ${b.date}`, quantity: 1 }],
    billing_data: {
      first_name: first, last_name: rest.join(' ') || first, email: b.email, phone_number: b.phone,
      country: 'EG', city: 'Cairo', street: 'NA', building: 'NA', floor: 'NA', apartment: 'NA',
    },
    special_reference: ref,
    extras: { ride: b.ride, riders, date: b.date },
    notification_url: `${origin}/api/paymob-webhook`,
    redirection_url: `${origin}/?ref=${encodeURIComponent(ref)}#book`,
  };

  const r = await fetch('https://accept.paymob.com/v1/intention/', {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(intention),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.client_secret) return json({ error: 'Paymob refused the payment', detail: data }, 502);

  const checkoutUrl = `https://accept.paymob.com/unifiedcheckout/?publicKey=${process.env.PAYMOB_PUBLIC_KEY}&clientSecret=${data.client_secret}`;
  return json({ checkoutUrl, ref });
}
