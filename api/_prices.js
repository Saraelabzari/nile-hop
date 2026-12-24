// Ticket prices. The price is always worked out here on the server, never taken from the browser.
export const PRICES = {
  ow:   { name: 'One Way Trip',        price: 100,  perRider: true  },
  kids: { name: 'Kids Trip (under 8)', price: 50,   perRider: true  },
  pt:   { name: 'Private Trip',        price: 500,  perRider: false },
  vip:  { name: 'VIP Private Tour',    price: 1000, perRider: false },
};

// Real payments are on only when all Paymob settings are filled in on Vercel.
export const paymobReady = () =>
  Boolean(process.env.PAYMOB_SECRET_KEY && process.env.PAYMOB_PUBLIC_KEY && process.env.PAYMOB_INTEGRATION_IDS);
