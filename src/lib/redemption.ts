// Redemption valuation engine.
//
// Given an origin, destination, travel date and a miles balance, this module
// builds every sensible itinerary (nonstop + one-stop "synthetic" routings
// through major hubs), prices each one in cash and in miles, and ranks them by
// cents-per-mile (cpm) value.
//
// Everything here is deterministic: the same search always gives the same
// answer. Cash fares are *estimates* from a distance-based fare model, not live
// prices. The model constants live in ASSUMPTIONS so they are easy to audit or
// replace with live data (see README).

export interface Airport {
  code: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  domesticRegion: "US" | "INTL";
}

export const AIRPORTS: Record<string, Airport> = {
  BOS: { code: "BOS", city: "Boston", country: "USA", lat: 42.3656, lon: -71.0096, domesticRegion: "US" },
  JFK: { code: "JFK", city: "New York", country: "USA", lat: 40.6413, lon: -73.7781, domesticRegion: "US" },
  SFO: { code: "SFO", city: "San Francisco", country: "USA", lat: 37.6213, lon: -122.379, domesticRegion: "US" },
  LAX: { code: "LAX", city: "Los Angeles", country: "USA", lat: 33.9416, lon: -118.4085, domesticRegion: "US" },
  ORD: { code: "ORD", city: "Chicago", country: "USA", lat: 41.9742, lon: -87.9073, domesticRegion: "US" },
  ATL: { code: "ATL", city: "Atlanta", country: "USA", lat: 33.6407, lon: -84.4277, domesticRegion: "US" },
  DFW: { code: "DFW", city: "Dallas", country: "USA", lat: 32.8998, lon: -97.0403, domesticRegion: "US" },
  DEN: { code: "DEN", city: "Denver", country: "USA", lat: 39.8561, lon: -104.6737, domesticRegion: "US" },
  SEA: { code: "SEA", city: "Seattle", country: "USA", lat: 47.4502, lon: -122.3088, domesticRegion: "US" },
  LHR: { code: "LHR", city: "London", country: "UK", lat: 51.47, lon: -0.4543, domesticRegion: "INTL" },
  CDG: { code: "CDG", city: "Paris", country: "France", lat: 49.0097, lon: 2.5479, domesticRegion: "INTL" },
  FRA: { code: "FRA", city: "Frankfurt", country: "Germany", lat: 50.0379, lon: 8.5622, domesticRegion: "INTL" },
  AMS: { code: "AMS", city: "Amsterdam", country: "Netherlands", lat: 52.3105, lon: 4.7683, domesticRegion: "INTL" },
  IST: { code: "IST", city: "Istanbul", country: "Turkey", lat: 41.2753, lon: 28.7519, domesticRegion: "INTL" },
  DXB: { code: "DXB", city: "Dubai", country: "UAE", lat: 25.2532, lon: 55.3657, domesticRegion: "INTL" },
  DOH: { code: "DOH", city: "Doha", country: "Qatar", lat: 25.2731, lon: 51.6081, domesticRegion: "INTL" },
  HND: { code: "HND", city: "Tokyo", country: "Japan", lat: 35.5494, lon: 139.7798, domesticRegion: "INTL" },
  ICN: { code: "ICN", city: "Seoul", country: "South Korea", lat: 37.4602, lon: 126.4407, domesticRegion: "INTL" },
  SIN: { code: "SIN", city: "Singapore", country: "Singapore", lat: 1.3644, lon: 103.9915, domesticRegion: "INTL" },
};

/** Airports users can pick in the search form. */
export const SEARCHABLE = ["BOS", "JFK", "SFO", "LAX", "ORD", "SEA", "LHR", "CDG", "HND", "DXB", "SIN"];

/** Connection points considered for one-stop routings. */
export const HUBS = ["ORD", "ATL", "DFW", "DEN", "JFK", "LHR", "CDG", "FRA", "AMS", "IST", "DXB", "DOH", "ICN"];

export type Cabin = "economy" | "business";

export const ASSUMPTIONS = {
  // Cash fare model: base + per-mile rate, by market. Calibrated to typical
  // published one-way fares booked ~3-6 weeks out.
  fare: {
    domestic: { economy: { base: 79, perMile: 0.085 }, business: { base: 249, perMile: 0.31 } },
    international: { economy: { base: 180, perMile: 0.075 }, business: { base: 650, perMile: 0.42 } },
  },
  // Each extra connection usually lowers the cash fare (less convenient).
  connectionDiscount: 0.88,
  // Booking close to departure costs more; far ahead costs a little less.
  advancePurchase: [
    { maxDays: 6, factor: 1.45 },
    { maxDays: 20, factor: 1.15 },
    { maxDays: 60, factor: 1.0 },
    { maxDays: Infinity, factor: 0.95 },
  ],
  // Distance-based award chart (miles per segment, one way), in the style of
  // programs that price each flown segment by its length.
  awardChart: [
    { maxMiles: 650, economy: 7_500, business: 15_000 },
    { maxMiles: 1_150, economy: 11_000, business: 22_000 },
    { maxMiles: 2_000, economy: 13_000, business: 26_000 },
    { maxMiles: 3_000, economy: 17_500, business: 35_000 },
    { maxMiles: 4_000, economy: 22_500, business: 50_000 },
    { maxMiles: 5_500, economy: 30_000, business: 62_500 },
    { maxMiles: 7_000, economy: 37_500, business: 75_000 },
    { maxMiles: Infinity, economy: 50_000, business: 100_000 },
  ],
  // Government taxes + carrier fees charged on award tickets, USD.
  awardFees: { domesticPerSegment: 5.6, internationalBase: 45, internationalPerSegment: 22 },
  // A connection is only worth considering if it adds at most this much distance.
  maxDetour: 1.15,
  cruiseMph: 500,
  taxiAndClimbHours: 0.5,
  layoverHours: 1.75,
  // Value of the same miles spent on non-flight options, in cents per mile.
  alternatives: { giftCards: 0.7, statementCredit: 0.5 },
};

const EARTH_RADIUS_MILES = 3958.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance between two airports (haversine formula), in statute miles. */
export function distanceMiles(a: Airport, b: Airport): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

const isDomestic = (codes: string[]) => codes.every((c) => AIRPORTS[c].domesticRegion === "US");

export function awardMilesForSegment(miles: number, cabin: Cabin): number {
  const band = ASSUMPTIONS.awardChart.find((b) => miles <= b.maxMiles)!;
  return band[cabin];
}

export function advanceFactor(daysOut: number): number {
  return ASSUMPTIONS.advancePurchase.find((b) => daysOut <= b.maxDays)!.factor;
}

export function estimateCashFare(totalMiles: number, stops: number, domestic: boolean, cabin: Cabin, daysOut: number): number {
  const m = ASSUMPTIONS.fare[domestic ? "domestic" : "international"][cabin];
  const raw = (m.base + m.perMile * totalMiles) * ASSUMPTIONS.connectionDiscount ** stops * advanceFactor(daysOut);
  return Math.round(raw / 5) * 5; // fares are usually quoted to the nearest $5
}

export function awardFees(path: string[]): number {
  const segments = path.length - 1;
  const f = ASSUMPTIONS.awardFees;
  const fee = isDomestic(path) ? f.domesticPerSegment * segments : f.internationalBase + f.internationalPerSegment * segments;
  return Math.round(fee * 100) / 100;
}

export interface Redemption {
  id: string;
  type: "Nonstop" | "One-stop";
  cabin: Cabin;
  path: string[];
  route: string;
  distance: number;
  durationHours: number;
  cashPrice: number;
  milesRequired: number;
  fees: number;
  /** cents of cash fare covered per mile spent, after fees */
  centsPerMile: number;
  /** cash you avoid paying: fare minus award fees */
  savings: number;
  affordable: boolean;
  shortfall: number;
}

export interface SearchInput {
  origin: string;
  destination: string;
  departDate: string; // YYYY-MM-DD
  returnDate?: string;
  miles: number;
  today?: Date;
}

export interface SearchResult {
  options: Redemption[];
  directDistance: number;
  daysOut: number;
  roundTrip: boolean;
  alternatives: { giftCards: number; statementCredit: number };
}

function daysBetween(from: Date, to: Date): number {
  const ms = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()) -
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  return Math.max(0, Math.round(ms / 86_400_000));
}

export function formatDuration(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m === 60 ? `${h + 1}h 0m` : `${h}h ${m}m`;
}

/** Build and price every candidate itinerary for a search. */
export function findRedemptions(input: SearchInput): SearchResult {
  const { origin, destination, miles } = input;
  const o = AIRPORTS[origin];
  const d = AIRPORTS[destination];
  if (!o || !d) throw new Error(`Unknown airport: ${!o ? origin : destination}`);
  if (origin === destination) throw new Error("Origin and destination must be different");
  if (!Number.isFinite(miles) || miles < 0) throw new Error("Miles must be a non-negative number");

  const today = input.today ?? new Date();
  const daysOut = daysBetween(today, new Date(input.departDate + "T00:00:00Z"));
  const roundTrip = Boolean(input.returnDate);
  const trips = roundTrip ? 2 : 1;
  const direct = distanceMiles(o, d);

  // Candidate paths: nonstop plus one-stop via each hub that doesn't detour too far.
  const paths: string[][] = [[origin, destination]];
  for (const hub of HUBS) {
    if (hub === origin || hub === destination) continue;
    const h = AIRPORTS[hub];
    const viaDistance = distanceMiles(o, h) + distanceMiles(h, d);
    // Very short trips don't need a connection at all.
    if (direct > 400 && viaDistance <= direct * ASSUMPTIONS.maxDetour) paths.push([origin, hub, destination]);
  }

  const options: Redemption[] = [];
  for (const path of paths) {
    const legs = path.slice(1).map((code, i) => distanceMiles(AIRPORTS[path[i]], AIRPORTS[code]));
    const distance = legs.reduce((s, x) => s + x, 0);
    const stops = path.length - 2;
    const domestic = isDomestic(path);
    const flyingHours = legs.reduce((s, x) => s + x / ASSUMPTIONS.cruiseMph + ASSUMPTIONS.taxiAndClimbHours, 0);
    const durationHours = flyingHours + stops * ASSUMPTIONS.layoverHours;

    for (const cabin of ["economy", "business"] as Cabin[]) {
      const cashPrice = estimateCashFare(distance, stops, domestic, cabin, daysOut) * trips;
      const milesRequired = legs.reduce((s, leg) => s + awardMilesForSegment(leg, cabin), 0) * trips;
      const fees = Math.round(awardFees(path) * trips * 100) / 100;
      const savings = Math.round((cashPrice - fees) * 100) / 100;
      options.push({
        id: `${path.join("-")}-${cabin}`,
        type: stops ? "One-stop" : "Nonstop",
        cabin,
        path,
        route: path.join(" → "),
        distance: Math.round(distance),
        durationHours,
        cashPrice,
        milesRequired,
        fees,
        centsPerMile: Math.round((savings / milesRequired) * 100 * 100) / 100,
        savings,
        affordable: milesRequired <= miles,
        shortfall: Math.max(0, milesRequired - miles),
      });
    }
  }

  // Keep the 3 best one-stop routings per cabin so results stay readable.
  const nonstop = options.filter((x) => x.type === "Nonstop");
  const oneStop = (["economy", "business"] as Cabin[]).flatMap((cabin) =>
    options
      .filter((x) => x.type === "One-stop" && x.cabin === cabin)
      .sort((a, b) => b.centsPerMile - a.centsPerMile || a.durationHours - b.durationHours)
      .slice(0, 3)
  );

  return {
    options: rankRedemptions([...nonstop, ...oneStop], "value"),
    directDistance: Math.round(direct),
    daysOut,
    roundTrip,
    alternatives: {
      giftCards: Math.round(miles * ASSUMPTIONS.alternatives.giftCards) / 100,
      statementCredit: Math.round(miles * ASSUMPTIONS.alternatives.statementCredit) / 100,
    },
  };
}

export type SortKey = "value" | "fees" | "savings" | "miles";

/** Affordable options first, then by the chosen metric. Returns a new array. */
export function rankRedemptions(options: Redemption[], key: SortKey): Redemption[] {
  const metric: Record<SortKey, (r: Redemption) => number> = {
    value: (r) => -r.centsPerMile,
    fees: (r) => r.fees,
    savings: (r) => -r.savings,
    miles: (r) => r.milesRequired,
  };
  return [...options].sort((a, b) => Number(b.affordable) - Number(a.affordable) || metric[key](a) - metric[key](b));
}

/** Link to a real flight search for the itinerary, so users can check live award space. */
export function googleFlightsUrl(input: Pick<SearchInput, "origin" | "destination" | "departDate" | "returnDate">, cabin: Cabin): string {
  const q = `Flights from ${input.origin} to ${input.destination} on ${input.departDate}` +
    (input.returnDate ? ` returning ${input.returnDate}` : " one way") +
    (cabin === "business" ? " business class" : "");
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}
