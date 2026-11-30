import { useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Plane, DollarSign, Clock, ArrowRight, AlertTriangle, Gift, CreditCard } from "lucide-react";
import {
  AIRPORTS,
  ASSUMPTIONS,
  findRedemptions,
  formatDuration,
  googleFlightsUrl,
  rankRedemptions,
  type SortKey,
} from "@/lib/redemption";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 });

const Results = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [sortKey, setSortKey] = useState<SortKey>("value");

  const origin = searchParams.get("origin") ?? "";
  const destination = searchParams.get("destination") ?? "";
  const departDate = searchParams.get("departDate") ?? "";
  const returnDate = searchParams.get("returnDate") || undefined;
  const miles = Number(searchParams.get("miles"));

  const { result, error } = useMemo(() => {
    try {
      if (!departDate) throw new Error("Missing departure date");
      return { result: findRedemptions({ origin, destination, departDate, returnDate, miles }), error: null };
    } catch (e) {
      return { result: null, error: (e as Error).message };
    }
  }, [origin, destination, departDate, returnDate, miles]);

  const ranked = useMemo(() => (result ? rankRedemptions(result.options, sortKey) : []), [result, sortKey]);
  const best = result ? rankRedemptions(result.options, "value").find((o) => o.affordable) : undefined;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900">
      <nav className="bg-white/10 backdrop-blur-lg border-b border-white/20 sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <Button onClick={() => navigate("/")} variant="ghost" className="text-white hover:text-cyan-400 hover:bg-white/10">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Search
            </Button>
            <div className="flex items-center space-x-2">
              <Plane className="h-8 w-8 text-cyan-400" />
              <span className="text-xl font-bold text-white">Rove Rewards</span>
            </div>
          </div>
        </div>
      </nav>

      <div className="container mx-auto px-4 py-8">
        {error || !result ? (
          <div className="bg-white/10 rounded-lg p-8 border border-white/20 text-center">
            <AlertTriangle className="w-10 h-10 text-orange-400 mx-auto mb-3" />
            <p className="text-white text-lg mb-4">{error ?? "Invalid search"}</p>
            <Button onClick={() => navigate("/")}>New search</Button>
          </div>
        ) : (
          <>
            {/* Search summary */}
            <div className="bg-white/10 backdrop-blur-lg rounded-lg p-6 mb-8 border border-white/20">
              <h1 className="text-2xl font-bold text-white mb-1">
                {AIRPORTS[origin].city} ({origin}) → {AIRPORTS[destination].city} ({destination})
              </h1>
              <p className="text-slate-400 text-sm mb-4">
                {result.directDistance.toLocaleString()} miles nonstop · {result.roundTrip ? "round trip" : "one way"} ·
                departs in {result.daysOut} day{result.daysOut === 1 ? "" : "s"}
              </p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <span className="text-slate-400">Departure</span>
                  <p className="text-white font-medium">{departDate}{returnDate ? ` – ${returnDate}` : ""}</p>
                </div>
                <div>
                  <span className="text-slate-400">Miles available</span>
                  <p className="text-white font-medium">{miles.toLocaleString()}</p>
                </div>
                <div>
                  <span className="text-slate-400">Options you can afford</span>
                  <p className="text-white font-medium">
                    {result.options.filter((o) => o.affordable).length} of {result.options.length}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Best value you can book</span>
                  <p className="text-white font-medium">
                    {best ? `${best.centsPerMile.toFixed(2)}¢/mile (${best.cabin}, ${best.type.toLowerCase()})` : "Not enough miles"}
                  </p>
                </div>
              </div>
            </div>

            <Tabs value={sortKey} onValueChange={(v) => setSortKey(v as SortKey)} className="mb-8">
              <TabsList className="bg-white/10 backdrop-blur-lg border border-white/20 flex-wrap h-auto">
                <TabsTrigger value="value" className="data-[state=active]:bg-cyan-500">Maximize value</TabsTrigger>
                <TabsTrigger value="miles" className="data-[state=active]:bg-cyan-500">Fewest miles</TabsTrigger>
                <TabsTrigger value="fees" className="data-[state=active]:bg-cyan-500">Lowest fees</TabsTrigger>
                <TabsTrigger value="savings" className="data-[state=active]:bg-cyan-500">Most cash saved</TabsTrigger>
              </TabsList>

              <TabsContent value={sortKey} className="mt-6">
                <div className="grid gap-6">
                  {ranked.map((r, index) => (
                    <Card key={r.id} className={`bg-white/10 backdrop-blur-lg border-white/20 transition-all ${r.affordable ? "hover:bg-white/15" : "opacity-60"}`}>
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            {r.affordable && index === 0 && (
                              <Badge className="bg-gradient-to-r from-cyan-500 to-blue-500">Top pick</Badge>
                            )}
                            {!r.affordable && (
                              <Badge variant="secondary">Need {r.shortfall.toLocaleString()} more miles</Badge>
                            )}
                            <CardTitle className="text-white text-lg">
                              {r.type} · {r.cabin === "business" ? "Business" : "Economy"}
                            </CardTitle>
                          </div>
                          <div className="text-right">
                            <p className="text-2xl font-bold text-cyan-400">{r.centsPerMile.toFixed(2)}¢</p>
                            <p className="text-sm text-slate-400">per mile</p>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                          <div className="flex items-center space-x-2">
                            <Plane className="w-5 h-5 text-cyan-400 shrink-0" />
                            <div>
                              <p className="text-white font-medium">{r.route}</p>
                              <p className="text-sm text-slate-400 flex items-center">
                                <Clock className="w-3 h-3 mr-1" />~{formatDuration(r.durationHours)} · {r.distance.toLocaleString()} mi
                              </p>
                            </div>
                          </div>
                          <div className="text-center">
                            <p className="text-xl font-bold text-white">{r.milesRequired.toLocaleString()}</p>
                            <p className="text-sm text-slate-400">miles required</p>
                          </div>
                          <div className="text-center">
                            <div className="flex items-center justify-center space-x-1">
                              <DollarSign className="w-4 h-4 text-green-400" />
                              <span className="text-xl font-bold text-green-400">{usd(r.savings)}</span>
                            </div>
                            <p className="text-sm text-slate-400">saved vs. ~{usd(r.cashPrice)} cash fare</p>
                          </div>
                          <div className="text-center">
                            <p className="text-lg font-medium text-orange-400">+{usd(r.fees)}</p>
                            <p className="text-sm text-slate-400">taxes & fees</p>
                          </div>
                        </div>
                        <div className="mt-4 pt-4 border-t border-white/20">
                          <Button asChild className="w-full bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600">
                            <a href={googleFlightsUrl({ origin, destination, departDate, returnDate }, r.cabin)} target="_blank" rel="noreferrer">
                              Check live fares
                              <ArrowRight className="w-4 h-4 ml-2" />
                            </a>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </TabsContent>
            </Tabs>

            {/* Non-flight comparison */}
            <div className="grid md:grid-cols-2 gap-4 mb-8">
              <div className="bg-white/10 rounded-lg p-5 border border-white/20 flex items-center gap-4">
                <Gift className="w-8 h-8 text-purple-300" />
                <div>
                  <p className="text-white font-medium">Gift cards: {usd(result.alternatives.giftCards)}</p>
                  <p className="text-slate-400 text-sm">{ASSUMPTIONS.alternatives.giftCards}¢ per mile for all {miles.toLocaleString()} miles</p>
                </div>
              </div>
              <div className="bg-white/10 rounded-lg p-5 border border-white/20 flex items-center gap-4">
                <CreditCard className="w-8 h-8 text-purple-300" />
                <div>
                  <p className="text-white font-medium">Statement credit: {usd(result.alternatives.statementCredit)}</p>
                  <p className="text-slate-400 text-sm">{ASSUMPTIONS.alternatives.statementCredit}¢ per mile. Any flight above that is a better deal.</p>
                </div>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-lg rounded-lg p-6 border border-white/20 text-sm text-slate-300 space-y-3">
              <h3 className="text-lg font-semibold text-white">How these numbers are calculated</h3>
              <p>
                <span className="text-cyan-400 font-medium">Value per mile</span> = (cash fare − award taxes and fees) ÷ miles required.
                Above about 1.5¢ is a strong redemption; below the {ASSUMPTIONS.alternatives.giftCards}¢ gift-card rate, you are better off
                not flying on points.
              </p>
              <p>
                <span className="text-cyan-400 font-medium">Miles required</span> come from a distance-based award chart: each flight
                segment is priced by its great-circle length, so connections add a second segment charge.
              </p>
              <p>
                <span className="text-cyan-400 font-medium">Cash fares are estimates</span> from a distance-based fare model, adjusted for how
                far ahead you book. Use "Check live fares" to confirm real prices and award availability before transferring miles.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Results;
