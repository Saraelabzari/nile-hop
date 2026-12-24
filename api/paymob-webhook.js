// Paymob calls this when a payment is processed. It checks Paymob's HMAC signature before trusting it.
// Setting: PAYMOB_HMAC_SECRET (Vercel > Project > Settings > Environment Variables).
export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Use POST', { status: 405 });
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({}));
  const o = body.obj || {};
  const fields = [o.amount_cents, o.created_at, o.currency, o.error_occured, o.has_parent_transaction, o.id,
    o.integration_id, o.is_3d_secure, o.is_auth, o.is_capture, o.is_refunded, o.is_standalone_payment, o.is_voided,
    o.order?.id, o.owner, o.pending, o.source_data?.pan, o.source_data?.sub_type, o.source_data?.type, o.success];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(process.env.PAYMOB_HMAC_SECRET || ''),
    { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(fields.map((v) => String(v)).join('')));
  const hex = [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (!process.env.PAYMOB_HMAC_SECRET || hex !== url.searchParams.get('hmac')) return new Response('bad hmac', { status: 401 });
  // When going live: save the paid booking here and send the ticket by email and WhatsApp.
  return new Response('ok');
}
