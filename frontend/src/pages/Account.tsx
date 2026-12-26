import { Recommendations } from "./Recommendations";
import { Notifications } from "./Notifications";
import { Bookings } from "./Bookings";
import { useSearchParams } from "react-router-dom";
import { Inventory } from "./Inventory";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { api, useApi, money, type User, type Membership } from "../api";
function useAction() {
  const [error, warn] = useState(""),
    [busy, set] = useState(false);
  return {
    error,
    busy,
    submit:
      (action: (values: Record<string, string>) => Promise<void>) =>
      async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        warn("");
        set(true);
        try {
          await action(
            Object.fromEntries(new FormData(e.currentTarget)) as Record<
              string,
              string
            >,
          );
        } catch (e) {
          warn((e as Error).message);
        } finally {
          set(false);
        }
      },
  };
}
export function Auth({
  register,
  done,
}: {
  register: boolean;
  done: (u: User) => void;
}) {
  const { submit, busy, error } = useAction();
  return (
    <main className="auth">
      <form
        className="panel"
        onSubmit={submit(async (values) => {
          const d = await api<{ user: User }>(
            register ? "/auth/register" : "/auth/login",
            values,
          );
          done(d.user);
        })}
      >
        <small>IndustryShare account</small>
        <h2>{register ? "Create account" : "Welcome back"}</h2>
        {register && (
          <label>
            Full name
            <input
              name="fullName"
              autoComplete="name"
              minLength={2}
              maxLength={100}
              required
            />
          </label>
        )}
        <label>
          Email address
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            placeholder="At least 12 characters"
            minLength={12}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="btn" disabled={busy}>
          {busy ? "Please wait…" : register ? "Create account" : "Log in"}
          <ArrowRight size={18} />
        </button>
        <Link to={register ? "/login" : "/register"}>
          {register ? "Already registered? Log in" : "New here? Create account"}
        </Link>
      </form>
    </main>
  );
}
function CreateOrg() {
  const { submit, error, busy } = useAction();
  return (
    <form
      className="panel"
      onSubmit={submit(async ({ street, city, state, pincode, ...fields }) => {
        await api("/organizations", {
          ...fields,
          address: { street, city, state, pincode, country: "India" },
        });
        window.location.reload();
      })}
    >
      <h2>Add organization</h2>
      {Object.entries({
        name: "Company name",
        industryType: "Industry",
        businessEmail: "Business email",
        phoneNumber: "Phone number",
        street: "Street",
        city: "City",
        state: "State",
        pincode: "Indian PIN code",
      }).map(([key, title]) => (
        <label key={key}>
          {title}
          <input
            name={key}
            required
            minLength={2}
            type={key === "businessEmail" ? "email" : "text"}
            pattern={
              key === "phoneNumber"
                ? "[0-9]{10}"
                : key === "pincode"
                  ? "[0-9]{6}"
                  : undefined
            }
          />
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={busy}>
        Save organization
      </button>
    </form>
  );
}
type Metrics = {
  month: string;
  inventory: { published: number };
  unreadCount: number;
  scheduledUtilization: { percent: number };
  incoming: { total: number };
  outgoing: { total: number };
  demoCashFlow: {
    selected: { net: number };
    monthly: { month: string; earnings: number; expenses: number }[];
  };
};
function Dashboard({ id }: { id: string }) {
  const [month, set] = useState("");
  const { data, error } = useApi<Metrics>(
    "/bookings/organization/" +
      id +
      "/dashboard" +
      (month ? "?month=" + month : ""),
  );
  const max = Math.max(
    1,
    ...(data?.demoCashFlow.monthly.flatMap((r) => [
      Math.abs(r.earnings),
      Math.abs(r.expenses),
    ]) || []),
  );
  return (
    <>
      <div className="heading">
        <h3>Owner overview</h3>
        <input
          aria-label="Report month"
          type="month"
          value={month || data?.month || ""}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading analytics…</p>
      ) : (
        <>
          <div className="cards">
            {Object.entries({
              "Published machines": data.inventory.published,
              "Booked capacity": data.scheduledUtilization.percent + "%",
              "Net demo cash flow": money(data.demoCashFlow.selected.net),
              "All incoming bookings": data.incoming.total,
              "All outgoing bookings": data.outgoing.total,
              "Unread notifications": data.unreadCount,
            }).map(([title, value]) => (
              <div className="card pad" key={title}>
                {title}
                <h2>{value}</h2>
              </div>
            ))}
          </div>
          <section className="card pad report">
            <h3>Demo rental cash flow</h3>
            <p>Receipts in teal · Expenses in orange · Deposits excluded</p>
            {data.demoCashFlow.monthly.map((r) => (
              <div className="row" key={r.month}>
                <b>{r.month}</b>
                <div>
                  <div
                    style={{ width: (Math.abs(r.earnings) / max) * 100 + "%" }}
                  />
                  <div
                    style={{ width: (Math.abs(r.expenses) / max) * 100 + "%" }}
                  />
                </div>
                <span>
                  {money(r.earnings)} / {money(r.expenses)}
                </span>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}
export function Workspace({ user }: { user: User }) {
  const { data, error } = useApi<{ organizations: Membership[] }>(
    "/organizations/my",
  );
  const [params] = useSearchParams();
  const [view, show] = useState(
    params.get("tab") === "bookings" ? "bookings" : "overview",
  );
  const [choice, set] = useState(params.get("org") ?? "");
  const selected =
    data?.organizations.find((m) => m.organization._id === choice) ??
    data?.organizations[0];
  const canRent = selected?.role === "owner" || selected?.role === "procurement_manager";
  const active = view === "matches" && !canRent ? "overview" : view;
  return (
    <main className="wrap results">
      <small>Workspace · {user.fullName}</small>
      <div className="heading">
        <h2>My organizations</h2>
        {selected && (
          <select
            aria-label="Organization"
            value={selected.organization._id}
            onChange={(e) => set(e.target.value)}
          >
            {data?.organizations.map(({ organization: o }) => (
              <option key={o._id} value={o._id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : selected ? (
        <>
          <div className="views">
            <button
              className={active === "overview" ? "selected" : ""}
              onClick={() => show("overview")}
            >
              Overview
            </button>
            <button
              className={view === "inventory" ? "selected" : ""}
              onClick={() => show("inventory")}
            >
              My equipment
            </button>
            <button
              className={view === "bookings" ? "selected" : ""}
              onClick={() => show("bookings")}
            >
              Bookings
            </button>
            {canRent && (
              <button
                className={active === "matches" ? "selected" : ""}
                onClick={() => show("matches")}
              >
                Recommendations
              </button>
            )}
            <Notifications key={selected.organization._id} organization={selected.organization} />
          </div>
          {active === "matches" ? (
            <Recommendations key={selected.organization._id} org={selected.organization._id} />
          ) : view === "bookings" ? (
            <Bookings key={selected.organization._id} membership={selected} />
          ) : view === "inventory" ? (
            <Inventory key={selected.organization._id} membership={selected} />
          ) : selected.role === "owner" ? (
            <Dashboard
              key={selected.organization._id}
              id={selected.organization._id}
            />
          ) : (
            <p>
              Your role is {selected.role.replaceAll("_", " ")}. Analytics are
              available to organization owners.
            </p>
          )}
          <details>
            <summary>Add another organization</summary>
            <CreateOrg />
          </details>
        </>
      ) : (
        <CreateOrg />
      )}
    </main>
  );
}
