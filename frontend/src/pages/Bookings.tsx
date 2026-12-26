import { ReviewEditor, type Review } from "./Reviews";
import { Payment, type Receipt } from "./Payment";
import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CheckCircle2,
} from "lucide-react";
import { api, useApi, money, type Machine, type Membership } from "../api";
import "./bookings.css";

type Cost = {
  days: number;
  dailyRate: number;
  rent: number;
  operatorFee: number;
  deliveryFee: number;
  deposit: number;
  total: number;
};
export type Booking = {
  review?: Review;
  canReview?: boolean;
  demoPayment?: Receipt;
  _id: string;
  resource: { name: string; _id: string } | null;
  cost: Cost;
  startDate: string;
  endDate: string;
  phase: string;
  status: string;
};
type Calendar = {
  days: { date: string; status: string }[];
  today: string;
  isUnderMaintenance: boolean;
};
const base = (org: string) => "/bookings/organization/" + org;
const date = (s: string) => new Date(s + "T00:00:00Z");
const dayLabel = (s: string) =>
  date(s).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function CostLines({ cost: c }: { cost: Cost }) {
  return (
    <dl className="charges">
      {Object.entries({
        [c.days + " days × " + money(c.dailyRate)]: c.rent,
        Operator: c.operatorFee,
        Delivery: c.deliveryFee,
        "Refundable deposit": c.deposit,
        Total: c.total,
      }).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{money(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Rental({ machine: m }: { machine: Machine }) {
  const { data, error } = useApi<{ organizations: Membership[] }>(
    "/organizations/my",
  );
  const match = useLocation().state?.rental as
    | { org: string; startDate?: string; endDate?: string }
    | undefined;
  const [org, setOrg] = useState(match?.org ?? "");
  const [start, setStart] = useState(match?.startDate ?? ""),
    [end, setEnd] = useState(match?.endDate ?? "");
  const [operator, setOperator] = useState(false),
    [delivery, setDelivery] = useState(false);
  const [month, setMonth] = useState(() =>
    start.slice(0, 7) || new Date(Date.now() + 19800000).toISOString().slice(0, 7),
  );
  const calendar = useApi<Calendar>(
    "/bookings/resources/" + m._id + "/calendar?month=" + month,
  );
  const [busy, lock] = useState(false),
    [sent, success] = useState<Booking>(),
    [failure, warn] = useState("");
  const [quote, setQuote] = useState<{
    key: string;
    cost?: Cost;
    available?: boolean;
    error?: string;
  }>();
  const choices =
    data?.organizations.filter(
      (x) =>
        x.organization._id !== m.organization._id &&
        x.role !== "resource_manager",
    ) ?? [];
  const selected = choices.find((c) => c.organization._id === org)?.organization._id
    ?? choices[0]?.organization._id;
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  const valid =
    start &&
    end &&
    days >= m.minimumRentalDays &&
    days <= Math.min(m.maximumRentalDays, 365);
  const body = JSON.stringify({
    resourceId: m._id,
    startDate: start,
    endDate: end,
    operator,
    delivery,
  });
  const key = valid && selected ? selected + body : "";
  const current = key && quote?.key === key ? quote : undefined;
  useEffect(() => {
    let live = true;
    warn("");
    setQuote(undefined);
    if (!key || !selected) return;
    const timer = setTimeout(
      () =>
        api<{ cost: Cost; available: boolean }>(
          base(selected) + "/quote",
          JSON.parse(body),
        )
          .then((d) => {
            if (live) setQuote({ ...d, key });
          })
          .catch((e) => {
            if (live) setQuote({ key, error: e.message });
          }),
      200,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, selected, body]);
  const first = date(month + "-01");
  function move(step: number) {
    first.setUTCMonth(first.getUTCMonth() + step);
    setMonth(first.toISOString().slice(0, 7));
  }
  async function submit() {
    if (!selected || !current?.available || busy) return;
    lock(true);
    try {
      const result = await api<{ booking: Booking }>(
        base(selected),
        JSON.parse(body),
      );
      success(result.booking);
    } catch (e) {
      warn((e as Error).message);
      setQuote({ key, available: false });
    } finally {
      lock(false);
    }
  }
  if (sent)
    return (
      <section role="status" className="card pad rental">
        <CheckCircle2 />
        <h3>Booking requested</h3>
        <p>
          {dayLabel(sent.startDate)} – {dayLabel(sent.endDate)} ·{" "}
          {money(sent.cost.total)}. Dates are reserved after approval.
        </p>
        <Link className="btn" to={"/workspace?tab=bookings&org=" + selected}>
          View outgoing bookings
        </Link>
      </section>
    );
  if (error || calendar.error)
    return <p role="alert">{error || calendar.error}</p>;
  if (m.isUnderMaintenance || calendar.data?.isUnderMaintenance)
    return <p>Under maintenance. Booking is unavailable.</p>;
  return (
    <fieldset disabled={busy} className="rental split">
      <section className="card pad">
        <small>Availability · IST</small>
        <div className="heading">
          <h3>
            {first.toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
          </h3>
          <div className="line">
            <button
              aria-label="Previous month"
              disabled={
                !calendar.data || month <= calendar.data.today.slice(0, 7)
              }
              onClick={() => move(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button aria-label="Next month" onClick={() => move(1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
        <div className="dates">
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((s) => (
            <b key={s}>{s}</b>
          ))}
          {calendar.data?.days.map(({ date: d, status }, i) => {
            const returning = !!start && !end && d > start;
            const edge = d === start || d === end;
            return (
              <button
                key={d}
                aria-label={d + " " + status}
                aria-pressed={edge}
                style={
                  i === 0
                    ? { gridColumnStart: first.getUTCDay() + 1 }
                    : undefined
                }
                disabled={
                  status !== "available" && !(returning && status === "booked")
                }
                className={
                  status +
                  (edge
                    ? " edge"
                    : start && end && d > start && d < end
                      ? " interior"
                      : "")
                }
                onClick={() => {
                  if (returning) setEnd(d);
                  else {
                    setStart(d);
                    setEnd("");
                  }
                }}
              >
                {Number(d.slice(-2))}
              </button>
            );
          })}
        </div>
        {!calendar.data && <p>Loading calendar…</p>}
        <div className="legend">
          <span>Available</span>
          <span>Booked</span>
          <span>Selected</span>
        </div>
        <p>
          Select a start and return date. The return day is free of charge and
          may be another rental’s start.
        </p>
      </section>
      <section className="card pad">
        <h3>
          Request a rental <CalendarDays size={20} />
        </h3>
        {!data ? (
          <p>Loading organizations…</p>
        ) : !choices.length ? (
          <p>
            Use another organization where you are an owner or procurement
            manager. <Link to="/workspace">Open workspace</Link>
          </p>
        ) : (
          <>
            <label>
              Renting organization
              <select value={selected} onChange={(e) => setOrg(e.target.value)}>
                {choices.map(({ organization: o }) => (
                  <option key={o._id} value={o._id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="range">
              <label>
                Start
                <input
                  type="date"
                  value={start}
                  min={calendar.data?.today}
                  onChange={(e) => {
                    setStart(e.target.value);
                    setEnd("");
                    if (e.target.value) setMonth(e.target.value.slice(0, 7));
                  }}
                />
              </label>
              <label>
                Return
                <input
                  type="date"
                  value={end}
                  min={start}
                  disabled={!start}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
            {m.operatorAvailable && (
              <label>
                <input
                  type="checkbox"
                  checked={operator}
                  onChange={(e) => setOperator(e.target.checked)}
                />{" "}
                Operator · {money(m.operatorCharges)}/day
              </label>
            )}
            {m.deliveryAvailable && (
              <label>
                <input
                  type="checkbox"
                  checked={delivery}
                  onChange={(e) => setDelivery(e.target.checked)}
                />{" "}
                Delivery · {money(m.deliveryCharges)}
              </label>
            )}
            <div aria-live="polite">
              {failure || current?.error ? (
                <p role="alert">
                  {failure || current?.error} Change dates or refresh.
                </p>
              ) : !start || !end ? (
                <p>Choose dates to get your quote.</p>
              ) : !valid ? (
                <p role="alert">
                  Choose {m.minimumRentalDays}–
                  {Math.min(m.maximumRentalDays, 365)} days.
                </p>
              ) : !current ? (
                <p>Checking dates…</p>
              ) : !current.available ? (
                <p role="alert">
                  These dates overlap a confirmed booking. Choose another range.
                </p>
              ) : (
                current.cost && <CostLines cost={current.cost} />
              )}
            </div>
            <button
              className="btn"
              disabled={!current?.available || !calendar.data || busy}
              onClick={submit}
            >
              {busy ? "Submitting…" : "Request booking"}
            </button>
          </>
        )}
      </section>
    </fieldset>
  );
}
export function Bookings({ membership }: { membership: Membership }) {
  const org = membership.organization._id;
  const [side, setSide] = useState(
    membership.role === "resource_manager" ? "incoming" : "outgoing",
  );
  const [page, setPage] = useState(1),
    [status, setStatus] = useState("");
  const [version, refresh] = useState(0),
    [busy, lock] = useState(false),
    [message, notify] = useState("");
  const [history, showHistory] = useState(false);
  const incoming = side === "incoming";
  const path =
    base(org) +
    "/" +
    side +
    "?page=" +
    page +
    "&limit=8" +
    (history
      ? "&payments=" + (status || "all")
      : status
        ? "&status=" + status
        : "");
  const { data, error } = useApi<{
    bookings: Booking[];
    pagination: { totalPages: number; total: number };
  }>(path, version);
  async function action(b: Booking, verb: string) {
    if (
      !window.confirm(
        verb[0].toUpperCase() +
          verb.slice(1) +
          " booking for " +
          (b.resource?.name ?? "this machine") +
          " on " +
          dayLabel(b.startDate) +
          "?" +
          (verb === "cancel" && b.demoPayment?.status === "paid"
            ? " This will refund the full demo payment of " +
              money(b.demoPayment.amount) +
              "."
            : ""),
      )
    )
      return;
    lock(true);
    try {
      const d = await api<{ booking: Booking }>(
        base(org) + "/" + b._id + "/" + verb,
        {},
        "PATCH",
      );
      notify(
        "Booking " +
          d.booking.status +
          "." +
          (d.booking.demoPayment?.refundedAmount
            ? " Demo refund recorded for " +
              money(d.booking.demoPayment.refundedAmount) +
              "."
            : ""),
      );
      setPage(1);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      refresh((n) => n + 1);
      lock(false);
    }
  }
  return (
    <fieldset className="rental" disabled={busy}>
      <div className="payTabs">
        {["Bookings list", "Payment history"].map((name, i) => (
          <button
            key={name}
            aria-pressed={history === !!i}
            onClick={() => {
              showHistory(!!i);
              setPage(1);
              setStatus("");
              notify("");
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="heading">
        <div className="views">
          {["outgoing", "incoming"]
            .filter((s) => membership.role === "owner" || s === side)
            .map((s) => (
              <button
                key={s}
                className={s === side ? "selected" : ""}
                onClick={() => {
                  setSide(s);
                  setPage(1);
                  notify("");
                  setStatus("");
                }}
              >
                {s === "incoming" ? "Incoming" : "Outgoing"}
              </button>
            ))}
        </div>
        <select
          aria-label={history ? "Payment status" : "Booking status"}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {(history
            ? ["paid", "refunded", "deposit_returned"]
            : ["pending", "confirmed", "rejected", "cancelled", "completed"]
          ).map((s) => (
            <option key={s} value={s}>
              {s.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        <button onClick={() => refresh((n) => n + 1)}>Refresh</button>
      </div>
      {message && <p role="status">{message}</p>}
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading bookings…</p>
      ) : !data.bookings.length ? (
        <p>
          No {side} {history ? "payments" : "bookings"} here.
        </p>
      ) : (
        data.bookings.map((b) => (
          <article key={b._id} className="card pad request">
            <div className="heading">
              <small>{b.phase.replaceAll("_", " ")}</small>
              <strong>{money(b.cost.total)}</strong>
            </div>
            <h3>{b.resource?.name || "Equipment unavailable"}</h3>
            <span>
              {dayLabel(b.startDate)} – {dayLabel(b.endDate)} · {b.cost.days}{" "}
              days
            </span>
            <details>
              <summary>Cost breakdown</summary>
              <CostLines cost={b.cost} />
              Booking ID · {b._id}
            </details>
            {!history && !incoming && b.status === "completed" && b.canReview && (
              <ReviewEditor
                booking={b}
                org={org}
                saved={(message) => {
                  notify(message);
                  refresh((n) => n + 1);
                }}
              />
            )}
            <Payment
              booking={b}
              incoming={incoming}
              org={org}
              refresh={() => refresh((n) => n + 1)}
            />
            {!history && (
              <div className="views">
                {incoming && b.status === "pending" && (
                  <>
                    {b.phase !== "expired" && (
                      <button
                        className="btn"
                        onClick={() => action(b, "approve")}
                      >
                        Approve
                      </button>
                    )}
                    <button onClick={() => action(b, "reject")}>Reject</button>
                  </>
                )}
                {incoming && b.phase === "awaiting_completion" && (
                  <button onClick={() => action(b, "complete")}>
                    Complete rental
                  </button>
                )}
                {!incoming &&
                  (b.status === "pending" || b.phase === "upcoming") && (
                    <button
                      className="archive"
                      onClick={() => action(b, "cancel")}
                    >
                      Cancel booking
                    </button>
                  )}
              </div>
            )}
          </article>
        ))
      )}
      {data && data.pagination.totalPages > 1 && (
        <div className="pager">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          {page} / {data.pagination.totalPages}
          <button
            disabled={page >= data.pagination.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </fieldset>
  );
}
