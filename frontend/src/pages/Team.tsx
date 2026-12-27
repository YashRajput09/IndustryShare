import { useState } from "react";
import { UserPlus, ShieldCheck, RefreshCw, Trash2 } from "lucide-react";
import { api, useApi, type Membership } from "../api";
import "./team.css";

const roles = {
  owner: "Owner",
  resource_manager: "Resource manager",
  procurement_manager: "Procurement manager",
};
type Member = {
  _id: string;
  fullName: string;
  email: string;
  role: keyof typeof roles;
  accountActive: boolean;
};
function Choices() {
  return (
    <>
      <option value="resource_manager">Resource manager</option>
      <option value="procurement_manager">Procurement manager</option>
    </>
  );
}
export function Team({
  organization,
}: {
  organization: Membership["organization"];
}) {
  const path = "/teams/" + organization._id + "/members";
  const [version, refresh] = useState(0);
  const { data, error } = useApi<{ members: Member[] }>(path, version);
  const [busy, lock] = useState(false);
  const [message, notify] = useState("");
  const [problem, fail] = useState("");
  const [query, search] = useState("");
  const [filter, select] = useState("");
  const [email, setEmail] = useState("");
  const [role, choose] = useState("resource_manager");
  const members =
    data?.members.filter(
      (m) =>
        (!filter || m.role === filter) &&
        (m.fullName + " " + m.email)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    ) ?? [];
  async function update(
    method: "POST" | "PATCH" | "DELETE",
    fields: object,
    member?: Member,
  ) {
    if (busy) return;
    lock(true);
    notify("");
    fail("");
    try {
      const result = await api<{ message: string }>(
        path + (member ? "/" + member._id : ""),
        fields,
        method,
      );
      if (!member) {
        setEmail("");
        search("");
        select("");
      }
      notify(result.message);
      refresh((n) => n + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="team">
      <div className="card team-add">
        <small>Owner controls</small>
        <h3>Add a member</h3>
        <p>
          Use the email of a registered IndustryShare account. Access starts
          immediately.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void update("POST", { email: email.trim(), role });
          }}
        >
          <label>
            Employee email
            <input
              type="email"
              required
              placeholder="name@company.com"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Assign role
            <select value={role} onChange={(e) => choose(e.target.value)}>
              <Choices />
            </select>
          </label>
          <button className="btn" disabled={busy || !data}>
            <UserPlus size={17} />
            Add member
          </button>
        </form>
        <div className="team-guide">
          <h4>Role permissions</h4>
          <b>Resource manager</b>
          <p>Manages equipment listings and incoming rental requests.</p>
          <b>Procurement manager</b>
          <p>
            Finds equipment, requests rentals and manages outgoing bookings.
          </p>
          <b>Owner</b>
          <p>
            Controls the team, company settings and analytics. Ownership is
            protected.
          </p>
        </div>
      </div>
      <div className="card team-list">
        <small>{organization.name}</small>
        <h3>
          Team members {data && "(" + data.members.length + ")"}
          <button
            type="button"
            aria-label="Refresh members"
            className="plain"
            disabled={busy}
            onClick={() => {
              refresh((v) => v + 1);
              fail("");
              notify("");
            }}
          >
            <RefreshCw size={17} />
          </button>
        </h3>
        <div className="team-filter">
          <input
            type="search"
            aria-label="Search members"
            placeholder="Search by name or email"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Filter members"
            value={filter}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All roles</option>
            <option value="owner">Owner</option>
            <Choices />
          </select>
        </div>
        {(problem || error) && <p role="alert">{problem || error}</p>}
        {message && <p role="status">{message}</p>}
        {!data && !error && <p>Loading team…</p>}
        {data && !members.length && <p>No members match these filters.</p>}
        {members.map((m) => (
          <article key={m._id}>
            <span className="team-avatar">
              {m.fullName.slice(0, 1).toUpperCase()}
            </span>
            <div className="team-person">
              <b>{m.fullName}</b>
              <div>{m.email}</div>
              {!m.accountActive && <em>Inactive account</em>}
            </div>
            {m.role === "owner" ? (
              <span className="team-owner">
                <ShieldCheck size={16} />
                Owner
              </span>
            ) : (
              <div className="team-actions">
                <select
                  aria-label={"Role for " + m.fullName}
                  value={m.role}
                  disabled={busy || !m.accountActive}
                  onChange={(e) => {
                    const next = e.target.value as Member["role"];
                    if (
                      next !== m.role &&
                      window.confirm(
                        "Change " +
                          m.fullName +
                          " to " +
                          roles[next] +
                          " at " +
                          organization.name +
                          "?",
                      )
                    )
                      void update("PATCH", { role: next }, m);
                  }}
                >
                  <Choices />
                </select>
                <button
                  aria-label={"Remove " + m.fullName}
                  title="Remove access"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Remove " +
                          m.fullName +
                          " from " +
                          organization.name +
                          "? They will lose access to this organization. Their account will stay active.",
                      )
                    )
                      void update("DELETE", {}, m);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
