import { describe, expect, it } from "vitest";
import {
  AIRPORTS,
  awardMilesForSegment,
  distanceMiles,
  estimateCashFare,
  findRedemptions,
  rankRedemptions,
} from "./redemption";

const today = new Date("2026-01-01T12:00:00Z");

describe("distanceMiles", () => {
  it("matches published great-circle distances within 1%", () => {
    // Published airport-pair distances (statute miles)
    const cases: [string, string, number][] = [
      ["BOS", "SFO", 2704],
      ["JFK", "LHR", 3451],
      ["LAX", "HND", 5451],
    ];
    for (const [a, b, expected] of cases) {
      const d = distanceMiles(AIRPORTS[a], AIRPORTS[b]);
      expect(Math.abs(d - expected) / expected).toBeLessThan(0.01);
    }
  });

  it("is symmetric", () => {
    expect(distanceMiles(AIRPORTS.SFO, AIRPORTS.SIN)).toBeCloseTo(distanceMiles(AIRPORTS.SIN, AIRPORTS.SFO), 6);
  });
});

describe("pricing model", () => {
  it("uses the right award chart band", () => {
    expect(awardMilesForSegment(600, "economy")).toBe(7_500);
    expect(awardMilesForSegment(2_704, "economy")).toBe(17_500);
    expect(awardMilesForSegment(2_704, "business")).toBe(35_000);
  });

  it("charges more for last-minute and longer trips", () => {
    expect(estimateCashFare(2000, 0, true, "economy", 3)).toBeGreaterThan(estimateCashFare(2000, 0, true, "economy", 45));
    expect(estimateCashFare(3000, 0, true, "economy", 45)).toBeGreaterThan(estimateCashFare(1000, 0, true, "economy", 45));
  });
});

describe("findRedemptions", () => {
  const search = { origin: "BOS", destination: "SFO", departDate: "2026-02-10", miles: 40_000, today };

  it("is deterministic (no random values)", () => {
    expect(findRedemptions(search)).toEqual(findRedemptions(search));
  });

  it("miles required do not depend on the user's balance", () => {
    const a = findRedemptions({ ...search, miles: 10_000 }).options.map((o) => [o.id, o.milesRequired] as const);
    const b = findRedemptions({ ...search, miles: 500_000 }).options.map((o) => [o.id, o.milesRequired] as const);
    expect(new Map(a)).toEqual(new Map(b));
  });

  it("computes value per mile consistently", () => {
    for (const o of findRedemptions(search).options) {
      expect(o.centsPerMile).toBeCloseTo(((o.cashPrice - o.fees) / o.milesRequired) * 100, 1);
    }
  });

  it("includes a nonstop option and one-stop routings that don't detour too far", () => {
    const { options, directDistance } = findRedemptions(search);
    expect(options.some((o) => o.type === "Nonstop")).toBe(true);
    for (const o of options.filter((x) => x.type === "One-stop")) {
      expect(o.distance).toBeLessThanOrEqual(directDistance * 1.15 + 1);
    }
  });

  it("puts affordable options first and flags shortfalls", () => {
    const { options } = findRedemptions({ ...search, miles: 20_000 });
    const firstUnaffordable = options.findIndex((o) => !o.affordable);
    expect(options.slice(firstUnaffordable).every((o) => !o.affordable)).toBe(true);
    for (const o of options) expect(o.shortfall).toBe(Math.max(0, o.milesRequired - 20_000));
  });

  it("doubles prices for round trips", () => {
    const one = findRedemptions(search).options.find((o) => o.type === "Nonstop" && o.cabin === "economy")!;
    const rt = findRedemptions({ ...search, returnDate: "2026-02-17" }).options.find((o) => o.id === one.id)!;
    expect(rt.milesRequired).toBe(one.milesRequired * 2);
    expect(rt.cashPrice).toBe(one.cashPrice * 2);
  });

  it("rejects bad input", () => {
    expect(() => findRedemptions({ ...search, destination: "BOS" })).toThrow();
    expect(() => findRedemptions({ ...search, origin: "XXX" })).toThrow();
    expect(() => findRedemptions({ ...search, miles: -5 })).toThrow();
  });

  it("ranking does not mutate its input", () => {
    const { options } = findRedemptions(search);
    const copy = [...options];
    rankRedemptions(options, "fees");
    expect(options).toEqual(copy);
  });
});
