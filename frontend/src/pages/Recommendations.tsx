import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { MapPin, ArrowUpRight, Check, Search } from "lucide-react";
import { money, useApi } from "../api";
import "./recommendations.css";

type Item = {
  resourceId: string;
  name: string;
  category?: string;
  city?: string;
  dailyRate: number;
  score: number;
  reasons: string[];
};
type Response = {
  mode: "search" | "similar" | "personalized" | "discovery";
  preferredCity?: string;
  availabilityChecked: boolean;
  historyUsed: boolean;
  totalMatches: number;
  recommendations: Item[];
};
const empty = { q: "", maxDaily: "", city: "", startDate: "", endDate: "" };
type Request = { filters: typeof empty; seed?: Item; limit: number };
const initial: Request = { filters: empty, limit: 5 };
export function Recommendations({ org }: { org: string }) {
  const [draft, set] = useState(empty);
  const [{ filters, seed, limit }, apply] = useState(initial);
  const [invalid, alert] = useState("");
  const [version, reload] = useState(0);
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const params = new URLSearchParams({ limit: String(limit) });
  for (const [key, value] of Object.entries(filters))
    if (value) params.set(key, value);
  if (seed) params.set("similarTo", seed.resourceId);
  const { data, error } = useApi<Response>(
    "/bookings/organization/" + org + "/recommendations?" + params,
    version,
  );
  const days =
    (Date.parse(filters.endDate) - Date.parse(filters.startDate)) / 86400000;
  function submit(e: FormEvent) {
    e.preventDefault();
    const { startDate: a, endDate: b } = draft;
    if (
      (a || b) &&
      (!a ||
        !b ||
        b <= a ||
        a < today ||
        Date.parse(b) - Date.parse(a) > 365 * 86400000)
    ) {
      alert(
        "Choose both dates, starting today or later, with a return 1–365 days after pickup.",
      );
      return;
    }
    alert("");
    apply({
      filters: { ...draft, q: draft.q.trim(), city: draft.city.trim() },
      limit: 5,
    });
    reload((v) => v + 1);
  }
  function reset() {
    alert("");
    set(empty);
    apply(initial);
  }
  function similar(item: Item) {
    const next = { ...filters, q: "" };
    set(next);
    alert("");
    apply({ filters: next, seed: item, limit: 5 });
    document
      .getElementById("match-results")
      ?.scrollIntoView({ block: "start" });
  }
  return (
    <section className="matches">
      <form className="card match-form" onSubmit={submit}>
        <h3>Rental requirements</h3>
        <label>
          Equipment or task
          <input
            maxLength={160}
            placeholder="e.g. CNC milling"
            value={draft.q}
            onChange={(e) => set({ ...draft, q: e.target.value })}
          />
        </label>
        <label>
          Maximum daily rent (₹)
          <input
            type="number"
            min="0.01"
            max="1000000000"
            step="0.01"
            placeholder="Any budget"
            value={draft.maxDaily}
            onChange={(e) => set({ ...draft, maxDaily: e.target.value })}
          />
        </label>
        <label>
          Preferred city
          <input
            maxLength={100}
            placeholder="e.g. Pithampur"
            value={draft.city}
            onChange={(e) => set({ ...draft, city: e.target.value })}
          />
        </label>
        <label>
          Start date
          <input
            type="date"
            min={today}
            value={draft.startDate}
            onChange={(e) => set({ ...draft, startDate: e.target.value })}
          />
        </label>
        <label>
          Return date
          <input
            type="date"
            min={draft.startDate || today}
            value={draft.endDate}
            onChange={(e) => set({ ...draft, endDate: e.target.value })}
          />
        </label>
        {invalid && <p role="alert">{invalid}</p>}
        <button className="btn">
          <Search size={17} />
          Find matches
        </button>
        <button type="button" className="plain" onClick={reset}>
          Reset
        </button>
      </form>
      <div id="match-results" aria-live="polite">
        <div className="match-summary">
          <small>Equipment recommendations</small>
          <h3>
            {seed
              ? "Similar to " + seed.name
              : filters.q
                ? "Matches for “" + filters.q + "”"
                : data?.historyUsed
                  ? "Based on past rentals"
                  : "Explore equipment"}
          </h3>
          {data && (
            <p>
              Showing {data.recommendations.length} of {data.totalMatches} ·{" "}
              {data.availabilityChecked
                ? filters.startDate + " to " + filters.endDate
                : "Dates not checked"}
              {data.preferredCity
                ? " · Preference for " + data.preferredCity
                : ""}
            </p>
          )}
          {seed && (
            <button onClick={() => apply({ filters, limit: 5 })}>
              Clear similar search
            </button>
          )}
          <details>
            <summary>How are matches ranked?</summary>
            <p>
              Scores out of 100 combine listing text similarity, recent
              completed rentals, city preference, price and ratings when
              available. Your daily limit excludes higher rates. Other cities
              can still appear. Scores do not predict booking approval.
            </p>
            <p>
              {data?.historyUsed
                ? "This ranking uses your organization’s rental history."
                : "No rental history was used."}{" "}
              Rent estimates exclude deposits, delivery and operator fees.
            </p>
          </details>
        </div>
        {error ? (
          <p role="alert">
            {error} <button onClick={() => reload((v) => v + 1)}>Retry</button>
          </p>
        ) : !data ? (
          <p>Finding equipment…</p>
        ) : !data.recommendations.length ? (
          <p className="card pad">
            No matches. Try fewer keywords, a higher budget or different dates.
            Your own listings are excluded.
          </p>
        ) : (
          data.recommendations.map((item) => (
            <article key={item.resourceId} className="card match-item">
              <div className="match-head">
                <div>
                  <small>
                    {item.category?.replaceAll("_", " ") || "Equipment"}
                  </small>
                  <h3>{item.name}</h3>
                  <div className="line">
                    <MapPin size={15} />
                    {item.city || "City unspecified"}
                  </div>
                </div>
                <div className="match-score">
                  <strong>{item.score}</strong> / 100<div>Match score</div>
                </div>
              </div>
              <div className="match-reasons">
                {item.reasons.map((reason) => (
                  <span key={reason}>
                    <Check size={14} />
                    {reason}
                  </span>
                ))}
              </div>
              <div className="match-foot">
                <div>
                  <strong>{money(item.dailyRate)}</strong> / day
                  {data.availabilityChecked && (
                    <div>
                      {money(days * item.dailyRate)} base rent · {days}{" "}
                      {days === 1 ? "day" : "days"}
                    </div>
                  )}
                </div>
                <button onClick={() => similar(item)}>Find similar</button>
                <Link
                  className="btn"
                  to={"/equipment/" + item.resourceId}
                  state={{
                    rental: {
                      org,
                      startDate: filters.startDate,
                      endDate: filters.endDate,
                    },
                  }}
                >
                  View equipment <ArrowUpRight size={16} />
                </Link>
              </div>
            </article>
          ))
        )}
        {data && limit < Math.min(20, data.totalMatches) && (
          <button onClick={() => apply({ filters, seed, limit: limit + 5 })}>
            Show more
          </button>
        )}
        {data && limit === 20 && data.totalMatches > 20 && (
          <p>
            Showing the top 20. Narrow your search for more specific matches.
          </p>
        )}
      </div>
    </section>
  );
}
