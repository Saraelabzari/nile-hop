// Tells the page whether real Paymob payments are switched on.
import { paymobReady } from './_prices.js';
export const config = { runtime: 'edge' };

export default function handler() {
  return new Response(JSON.stringify({ paymob: paymobReady() }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
