# Rove Mile Navigator

A web app that tells you the best way to spend your airline miles on a trip. Pick a route, a date and your miles balance, and it compares nonstop and one-stop routings in economy and business, works out the **cents-per-mile value** of each, and flags which ones you can actually afford.

Built during the Rove internship program as the front end of the [Rewards Redemption Optimizer](https://github.com/AryaSheth100/rewards-redemption-optimizer) project.

## Features

- Search 11 major airports (US, Europe, Middle East, Asia)
- Nonstop + **synthetic one-stop routings** through 13 hubs, filtered to sensible detours
- Economy and business pricing, one way or round trip
- **Cents-per-mile** for every option, with affordable options ranked first and the exact shortfall shown for the rest
- Comparison against non-flight redemptions (gift cards, statement credit)
- "Check live fares" opens a real Google Flights search for the trip
- Feedback form saved to Supabase
- 12 unit tests for the valuation engine

## Run it

```bash
npm install
npm run dev      # http://localhost:8080
npm test         # valuation engine tests
npm run build
```

To store feedback, apply `supabase/migrations/20261130000000_create_feedback.sql` to the Supabase project (SQL editor or `supabase db push`). It creates an insert-only `feedback` table: the public key can submit but can't read submissions.

## How it works

All the logic lives in [`src/lib/redemption.ts`](src/lib/redemption.ts). The UI just renders its output.

1. **Distances.** Every airport has real coordinates. The haversine formula gives the great-circle distance between them (BOS–SFO ≈ 2,700 mi, JFK–LHR ≈ 3,450 mi). Tests check these against published distances to within 1%.
2. **Candidate routings.** Besides the nonstop, the engine tries a connection through each hub and keeps it only if the total distance is at most 15% longer than flying direct. JFK → London can connect in Amsterdam or Paris, for example, but not in Dallas.
3. **Miles required.** Each flown segment is priced on a distance-based award chart (for example, 2,001–3,000 mi costs 17,500 economy / 35,000 business). A connection pays for two segments, which is why one-stop awards usually cost more miles even when the cash fare is lower.
4. **Cash fare.** A distance-based model (base fare + rate per mile, by market and cabin), discounted slightly for connections and scaled by how far ahead you're booking (last-minute = +45%).
5. **Taxes and fees** on award tickets: about $5.60 per US domestic segment, more for international.
6. **Value.** `cents per mile = (cash fare − award fees) ÷ miles required × 100`. Anything under the ~0.7¢ you'd get from gift cards means you shouldn't spend miles on that flight.

Every model constant is in one `ASSUMPTIONS` object so it can be tuned or swapped for live data.

### What changed from the first version

The original results page generated **random** numbers on every load. "Miles required" was a percentage of whatever balance you typed, and the airline names and prices were hard-coded. It's now a deterministic engine with tests. Other fixes:

- Dates no longer shift by a day in US time zones (`toISOString()` converted local midnight to UTC)
- Can't search the same origin and destination, a past date, or a return before departure
- The feedback form actually saves submissions instead of only logging them to the console
- Sorting no longer mutates React state during render
- "Book" button replaced with a working live-fare search link

### Limitations

Cash fares are **estimates**, not live prices, and award availability isn't checked. The companion Python project collects real fares from the Amadeus Flight Offers API. Feeding those into `estimateCashFare` is the natural next step.

## Tech

React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Supabase, Vitest.

## Team

Arya Sheth (project lead), Ali Salman, Ciana Tzou, Kaushal Reddy Duddugunta, Norrissa Cole, Prahas Duggireddy, Shailesh.
