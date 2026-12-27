import { LoadingCards } from "./Filters";
import { useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, Star } from "lucide-react";
import { useApi, money } from "../api";
import "./dashboard.css";

const statuses = [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "rejected",
] as const;
type Counts = Record<(typeof statuses)[number] | "total", number>;
type Flow = { month: string; earnings: number; expenses: number; net: number };
type Item = {
  resourceId: string;
  name: string;
  averageRating: number;
  totalReviews: number;
};
type Metrics = {
  month: string;
  inventory: Record<
    "total" | "published" | "paused" | "draft" | "archived" | "maintenance",
    number
  >;
  incoming: Counts;
  outgoing: Counts;
  demoCashFlow: { selected: Flow; monthly: Flow[] };
  rentalStarts: { month: string; incoming: number; outgoing: number }[];
  scheduledUtilization: {
    percent: number;
    bookedDays: number;
    capacityDays: number;
    machines: (Item & {
      bookings: number;
      bookedDays: number;
      capacityDays: number;
      utilizationPercent: number;
    })[];
  };
  topRated: Item[];
  recent: {
    bookingId: string;
    side: string;
    startDate: string;
    endDate: string;
    status: string;
  }[];
};
const label = (m: string) =>
  new Date(m + "-01T00:00:00Z").toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
type TrendProps = {
  data: Metrics;
  cash: boolean;
  choose: (value: boolean) => void;
};
function Trend({ data, cash, choose }: TrendProps) {
  const rows = cash
    ? data.demoCashFlow.monthly.map((r) => ({
        month: r.month,
        a: r.earnings,
        b: r.expenses,
      }))
    : data.rentalStarts.map((r) => ({
        month: r.month,
        a: r.incoming,
        b: r.outgoing,
      }));
  const values = rows.flatMap((r) => [r.a, r.b]);
  const low = Math.min(0, ...values),
    span = Math.max(0, ...values) - low || 1;
  const fmt = cash ? money : String;
  return (
    <section className="card da-block">
      <div className="da-line">
        <h3>Monthly trends</h3>
        <div className="da-switch">
          <button aria-pressed={cash} onClick={() => choose(true)}>
            Cash flow
          </button>
          <button aria-pressed={!cash} onClick={() => choose(false)}>
            Rental starts
          </button>
        </div>
      </div>
      <div className="da-key">
        <span>{cash ? "Earnings" : "Incoming"}</span>
        <span>{cash ? "Expenses" : "Outgoing"}</span>
      </div>
      {rows.map((r) => (
        <div className="da-month" key={r.month}>
          <b>{label(r.month)}</b>
          {[r.a, r.b].map((v, i) => (
            <div className="da-series" key={i}>
              <div aria-hidden="true">
                <i style={{ left: (-low / span) * 100 + "%" }} />
                <span
                  style={{
                    left: ((Math.min(0, v) - low) / span) * 100 + "%",
                    width: (Math.abs(v) / span) * 100 + "%",
                  }}
                />
              </div>
              <span
                aria-label={
                  (cash
                    ? i
                      ? "Expenses"
                      : "Earnings"
                    : i
                      ? "Outgoing"
                      : "Incoming") +
                  " " +
                  fmt(v)
                }
              >
                {fmt(v)}
              </span>
            </div>
          ))}
        </div>
      ))}
      <p>
        {cash
          ? "Demo payments and full refunds use their transaction dates. Deposits are excluded."
          : "Confirmed and completed rentals count once, in the month they start."}
      </p>
    </section>
  );
}
function Report({ data: d, cash, choose }: TrendProps) {
  const u = d.scheduledUtilization,
    f = d.demoCashFlow.selected;
  return (
    <>
      <div className="da-metrics">
        {[
          ["Demo earnings", money(f.earnings)],
          ["Demo expenses", money(f.expenses)],
          ["Net demo cash flow", money(f.net)],
          [
            "Scheduled utilization",
            u.capacityDays ? u.percent + "%" : "No capacity",
          ],
        ].map(([k, v]) => (
          <div key={k} className="card">
            <span>{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="da-grid">
        <Trend data={d} cash={cash} choose={choose} />
        <section className="card da-block">
          <small>All time</small>
          <h3>Booking status</h3>
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Incoming</th>
                <th>Outgoing</th>
              </tr>
            </thead>
            <tbody>
              {[...statuses, "total" as const].map((k) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{d.incoming[k]}</td>
                  <td>{d.outgoing[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Incoming requests are for your equipment. Outgoing requests are
            rentals from others.
          </p>
        </section>
        <section className="card da-block">
          <small>{label(d.month)}</small>
          <h3>Equipment utilization</h3>
          <p>
            {u.bookedDays} of {u.capacityDays} machine-days booked across
            currently published listings. Includes confirmed and completed
            rentals.
          </p>
          {!u.machines.length && (
            <p>No published equipment had capacity this month.</p>
          )}
          <div className="da-scroll">
            {u.machines.map((m) => (
              <div className="da-machine" key={m.resourceId}>
                <div className="da-line">
                  <Link to={"/equipment/" + m.resourceId}>{m.name}</Link>
                  <b>{m.utilizationPercent}%</b>
                </div>
                <div className="da-track">
                  <div
                    style={{ width: Math.min(100, m.utilizationPercent) + "%" }}
                  />
                </div>
                <span>
                  {m.bookings} {m.bookings === 1 ? "rental" : "rentals"} ·{" "}
                  {m.bookedDays} of {m.capacityDays} days
                </span>
              </div>
            ))}
          </div>
        </section>
        <section className="card da-block">
          <small>Current inventory</small>
          <h3>{d.inventory.total} equipment listings</h3>
          {(
            ["published", "draft", "paused", "archived", "maintenance"] as const
          ).map((k) => (
            <div className="da-line da-stat" key={k}>
              <span>{k === "maintenance" ? "Under maintenance" : k}</span>
              <b>{d.inventory[k]}</b>
            </div>
          ))}
          <p>Maintenance can overlap with listing status.</p>
        </section>
        <section className="card da-block">
          <small>Latest updates · All time</small>
          <h3>Recent bookings</h3>
          {!d.recent.length && <p>No bookings yet.</p>}
          {d.recent.map((r) => (
            <div className="da-line da-stat" key={r.bookingId}>
              <div>
                <b>
                  {r.side === "provider" ? "Incoming" : "Outgoing"} · #
                  {r.bookingId.slice(-6)}
                </b>
                <div>
                  {r.startDate} – {r.endDate}
                </div>
              </div>
              <span>{r.status}</span>
            </div>
          ))}
        </section>
        <section className="card da-block">
          <small>All time</small>
          <h3>Top rated equipment</h3>
          {!d.topRated.length && (
            <p>No published equipment has been reviewed yet.</p>
          )}
          {d.topRated.map((m) => (
            <div key={m.resourceId} className="da-line da-stat">
              <Link to={"/equipment/" + m.resourceId}>{m.name}</Link>
              <span>
                <Star size={14} fill="#ffad30" stroke="none" />{" "}
                {m.averageRating} · {m.totalReviews}{" "}
                {m.totalReviews === 1 ? "review" : "reviews"}
              </span>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
export function Dashboard({ id }: { id: string }) {
  const [cash, choose] = useState(true);
  const [month, set] = useState(() =>
    new Date(Date.now() + 19800000).toISOString().slice(0, 7),
  );
  const [months, range] = useState("6");
  const [version, reload] = useState(0);
  const { data, error } = useApi<Metrics>(
    "/bookings/organization/" +
      id +
      "/dashboard?months=" +
      months +
      "&month=" +
      encodeURIComponent(month),
    version,
  );
  return (
    <div className="da">
      <div className="da-line da-toolbar">
        <div>
          <small>Owner analytics · IST</small>
          <h3>{label(month)}</h3>
        </div>
        <div className="da-controls">
          <input
            type="month"
            aria-label="Report month"
            min="1000-01"
            max="9999-12"
            value={month}
            onChange={(e) => {
              if (e.target.validity.valid && e.target.value)
                set(e.target.value);
            }}
          />
          <select
            aria-label="Trend period"
            value={months}
            onChange={(e) => range(e.target.value)}
          >
            {[3, 6, 12].map((n) => (
              <option key={n} value={n}>
                {n} months
              </option>
            ))}
          </select>
          <button
            aria-label="Refresh analytics"
            onClick={() => reload((v) => v + 1)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <LoadingCards label="Loading analytics"/>
      ) : !data.rentalStarts ? (
        <p role="alert">
          Restart the updated Step 26.8 backend to load rental trends.
        </p>
      ) : (
        <Report data={data} cash={cash} choose={choose} />
      )}
    </div>
  );
}
