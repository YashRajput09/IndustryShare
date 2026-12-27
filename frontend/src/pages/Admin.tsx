import { useState } from "react";
import { NavLink } from "react-router-dom";
import { ShieldCheck, RefreshCw } from "lucide-react";
import { api, useApi } from "../api";
import "./admin.css";

const tabs = {
  organizations: ["pending", "verified", "rejected", "unverified"],
  users: ["active", "suspended"],
  resources: ["published", "hidden"],
};
type Section = keyof typeof tabs;
type Stats = {
  users: number;
  suspended: number;
  organizations: number;
  pending: number;
  verified: number;
  resources: number;
  hidden: number;
  bookings: number;
};
type Row = {
  _id: string;
  name?: string;
  fullName?: string;
  email?: string;
  role?: string;
  isActive?: boolean;
  businessEmail?: string;
  industryType?: string;
  website?: string;
  phoneNumber?: string;
  description?: string;
  verificationStatus?: string;
  verificationNote?: string;
  updatedAt?: string;
  address?: { street: string; city: string; state: string; pincode: string };
  category?: string;
  organization?: { name: string };
  status?: string;
  adminHidden?: boolean;
};
export function AdminLink() {
  const { data } = useApi<{ allowed: boolean }>("/admin/access");
  return data?.allowed ? <NavLink to="/admin">Admin</NavLink> : null;
}
export function Admin() {
  const [section, tab] = useState<Section>("organizations"),
    [filter, select] = useState("pending");
  const [q, setQ] = useState(""),
    [search, submit] = useState(""),
    [page, go] = useState(1);
  const [version, refresh] = useState(0),
    [busy, lock] = useState(false);
  const [message, tell] = useState(""),
    [problem, warn] = useState("");
  const stats = useApi<Stats>("/admin/stats", version);
  const { data, error } = useApi<{ items: Row[]; total: number }>(
    "/admin/list/" +
      section +
      "?" +
      new URLSearchParams({ q: search, filter, page: String(page) }),
    version,
  );
  function clear() {
    tell("");
    warn("");
  }
  function switchTab(next: Section) {
    clear();
    tab(next);
    select("");
    go(1);
    setQ("");
    submit("");
  }
  async function action(item: Row, title: string, body: object) {
    if (busy) return;
    if (!window.confirm(title + " · " + (item.name || item.fullName) + "?"))
      return;
    clear();
    lock(true);
    try {
      await api("/admin/" + section + "/" + item._id, body, "PATCH");
      tell("Saved · " + (item.name || item.fullName));
      if (data?.items.length === 1 && page > 1) go(page - 1);
      refresh((n) => n + 1);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function actions(item: Row) {
    if (section === "users")
      return item.role === "super_admin" ? (
        <b>Protected</b>
      ) : (
        <button
          disabled={busy}
          onClick={() =>
            action(
              item,
              item.isActive
                ? "Suspend account and end active sessions"
                : "Restore account",
              { active: !item.isActive },
            )
          }
        >
          {item.isActive ? "Suspend" : "Reactivate"}
        </button>
      );
    if (section === "resources")
      return item.adminHidden || item.status === "published" ? (
        <button
          disabled={busy}
          onClick={() =>
            action(
              item,
              item.adminHidden ? "Restore as paused" : "Hide from marketplace",
              { hide: !item.adminHidden },
            )
          }
        >
          {item.adminHidden ? "Restore as paused" : "Hide listing"}
        </button>
      ) : null;
    if (item.verificationStatus !== "pending") return null;
    return (
      <>
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            action(item, "Approve verification", {
              status: "verified",
              updatedAt: item.updatedAt,
            })
          }
        >
          Approve
        </button>
        <button
          disabled={busy}
          onClick={() => {
            const note = window
              .prompt(
                "Explain what the owner needs to correct (3–400 characters).",
              )
              ?.trim();
            if (note === undefined) return;
            if (note.length < 3 || note.length > 400) {
              warn("Provide 3–400 characters of feedback.");
              return;
            }
            void action(item, "Reject verification", {
              status: "rejected",
              note,
              updatedAt: item.updatedAt,
            });
          }}
        >
          Reject
        </button>
      </>
    );
  }
  const d = stats.data;
  return (
    <main className="wrap results admin">
      <small>Super admin · IndustryShare</small>
      <div className="admin-row">
        <h2>Platform overview</h2>
        <button
          disabled={busy}
          onClick={() => {
            clear();
            refresh((v) => v + 1);
          }}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>
      {stats.error ? (
        <p role="alert">{stats.error}</p>
      ) : !d ? (
        <p>Loading platform…</p>
      ) : (
        <>
          <div className="admin-stats">
            {[
              [d.users, "Users", d.suspended + " suspended"],
              [d.organizations, "Organizations", d.verified + " verified"],
              [
                d.resources,
                "Equipment listings",
                d.hidden + " hidden by admins",
              ],
              [d.bookings, "Bookings", "All time"],
            ].map(([value, label, note]) => (
              <section className="card" key={label}>
                {label}
                <strong>{value}</strong>
                <span>{note}</span>
              </section>
            ))}
          </div>
          <button
            className="admin-queue"
            disabled={busy}
            onClick={() => {
              switchTab("organizations");
              select("pending");
            }}
          >
            <ShieldCheck size={20} />
            {d.pending} pending verification{" "}
            {d.pending === 1 ? "request" : "requests"} · Review queue
          </button>
          <div className="views">
            {(Object.keys(tabs) as Section[]).map((t) => (
              <button
                key={t}
                disabled={busy}
                className={t === section ? "selected" : ""}
                onClick={() => switchTab(t)}
              >
                {t === "resources"
                  ? "Equipment"
                  : t === "organizations"
                    ? "Organizations"
                    : "Users"}
              </button>
            ))}
          </div>
          <section className="card admin-list">
            <form
              className="admin-row"
              onSubmit={(e) => {
                e.preventDefault();
                clear();
                submit(q.trim());
                go(1);
              }}
            >
              <input
                type="search"
                maxLength={80}
                aria-label="Search records"
                placeholder={
                  section === "resources" ? "Equipment name" : "Name or email"
                }
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <button disabled={busy}>Search</button>
              <select
                aria-label="Status"
                disabled={busy}
                value={filter}
                onChange={(e) => {
                  clear();
                  select(e.target.value);
                  go(1);
                }}
              >
                <option value="">All statuses</option>
                {tabs[section].map((s) => (
                  <option key={s} value={s}>
                    {s[0].toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </form>
            {section === "organizations" && (
              <p>
                Review the saved company details before approving. This list
                covers active organizations.
              </p>
            )}
            {section === "resources" && (
              <p>
                Hiding a listing stops new rentals. Existing confirmed bookings
                remain in place.
              </p>
            )}
            {message && <p role="status">{message}</p>}
            {(problem || error) && <p role="alert">{problem || error}</p>}
            {!data && !error && <p>Loading records…</p>}
            {data?.items.map((item) => (
              <article className="admin-row" key={item._id}>
                <div className="admin-item">
                  <b>{item.name || item.fullName}</b>
                  {section === "organizations" ? (
                    <>
                      <div>
                        {item.industryType} · {item.address?.city},{" "}
                        {item.address?.state}
                      </div>
                      <div>
                        {item.businessEmail} · {item.phoneNumber}
                      </div>
                      <details>
                        <summary>Company details</summary>
                        <p>
                          {item.address?.street} · {item.address?.pincode}
                        </p>
                        <p>{item.website}</p>
                        <p>{item.description}</p>
                        {item.verificationNote && (
                          <p>{item.verificationNote}</p>
                        )}
                      </details>
                    </>
                  ) : section === "users" ? (
                    <div>
                      {item.email} · {item.role?.replaceAll("_", " ")}
                    </div>
                  ) : (
                    <>
                      <div>
                        {item.organization?.name} ·{" "}
                        {item.category?.replaceAll("_", " ")}
                      </div>
                      <details>
                        <summary>Listing description</summary>
                        <p>{item.description}</p>
                      </details>
                    </>
                  )}
                </div>
                <span className="admin-status">
                  {section === "users"
                    ? item.isActive
                      ? "active"
                      : "suspended"
                    : section === "resources"
                      ? item.adminHidden
                        ? "hidden"
                        : item.status
                      : item.verificationStatus}
                </span>
                <div className="admin-row">{actions(item)}</div>
              </article>
            ))}
            {data && !data.items.length && <p>No matching records.</p>}
            {data && (page > 1 || data.total > 10) && (
              <div className="admin-row">
                <button
                  disabled={busy || page === 1}
                  onClick={() => go(page - 1)}
                >
                  Previous
                </button>
                Page {page} · {data.total} records
                <button
                  disabled={busy || page * 10 >= data.total}
                  onClick={() => go(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
