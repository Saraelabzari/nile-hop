// Ticket prices. The price is always worked out here on the server, never taken from the browser.
export const PRICES = {
  ow:   { name: 'One Way Trip',        price: 100,  perRider: true  },
  kids: { name: 'Kids Trip (under 8)', price: 50,   perRider: true  },
  pt:   { name: 'Private Trip',        price: 500,  perRider: false },
  vip:  { name: 'VIP Private Tour',    price: 1000, perRider: false },
};
// The EasyKash payment page customers are sent to.
export const EASYKASH_URL = 'https://www.easykash.net/Nile%20Hope/pay';
