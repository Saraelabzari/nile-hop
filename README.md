# Nile Hop website

**Live site:** https://nile-hop.vercel.app (opens in Arabic; English: https://nile-hop.vercel.app/?lang=en)

Booking website for Nile Hop: electric golf car rides along Ahl Misr Walkway, Zamalek. Service starts 25 December 2026.

## What's in it

- `index.html`: the whole site (home, rides, route map, who we serve, booking, events and ads)
- `assets/`: logo and icons (the tickets are drawn in the page as vector graphics)
- `api/`: the payment code for Paymob, run by Vercel

## Putting it online (Vercel)

1. Put these files in a GitHub repository (it can be private).
2. In Vercel: **Add New › Project**, import the repository, Framework Preset **Other**, no build command. Deploy.
3. Every change pushed to the repository goes live by itself.

## Tickets and prices

| Ticket | What it is | Price |
|---|---|---|
| One Way Trip (OW) | One way along the promenade | 100 EGP per rider |
| Private Trip (PT) | Private car, one way, up to 5 people | 500 EGP per car |
| VIP Private Tour | Whole car for 1 hour, up to 5 people | 1,000 EGP per car |
| Kids Trip | One way, children under 8 (half the One Way price) | 50 EGP per child |

Every ride starts from the Nile Hop pick-up point. Tickets cannot be refunded.

## Status

This is a working prototype. The checkout is simulated and **no money is charged**.

### Turning on Paymob

The payment code is already in this project, in the `api` folder, and runs on Vercel. To take real payments:

1. In Vercel open the project, then **Settings › Environment Variables**, and add:
   - `PAYMOB_SECRET_KEY`: the secret key from the Paymob dashboard
   - `PAYMOB_PUBLIC_KEY`: the public key from the Paymob dashboard
   - `PAYMOB_INTEGRATION_IDS`: the card and wallet integration IDs, separated by commas
   - `PAYMOB_HMAC_SECRET`: the HMAC secret from the Paymob dashboard
2. Redeploy the project (Deployments › ⋯ › Redeploy).
3. In the Paymob dashboard, set the transaction processed callback to `https://<your site>/api/paymob-webhook`.

The page switches to real payments by itself once these are set; before that it runs the demo checkout and charges nothing. The price is always worked out on the server, so it can't be changed from the browser.

## Hosting

Served with GitHub Pages from the `main` branch (root folder).

## Languages

The page is in English and Arabic. The button in the top bar switches language; the choice is remembered on that phone or computer. The page opens in Arabic. Open `?lang=en` to start in English.
