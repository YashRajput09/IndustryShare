import { useEffect, useRef, useState } from "react";
import { Bell, CalendarDays, Wallet, Star, X, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { api, type Membership } from "../api";
import "./notifications.css";

type Notice = {
  _id: string;
  bookingId: string;
  resourceId: string;
  kind: string;
  message: string;
  createdAt: string;
  read: boolean;
  audience: "provider" | "renter";
};
type Inbox = {
  notifications: Notice[];
  unreadCount: number;
  pagination: { totalPages: number; total: number };
};
function badge(kind: string) {
  if (["paid", "refunded", "deposit_returned"].includes(kind))
    return <Wallet size={19} />;
  if (kind?.startsWith("review")) return <Star size={19} />;
  return <CalendarDays size={19} />;
}
export function Notifications({
  organization,
}: {
  organization: Membership["organization"];
}) {
  const path = "/bookings/organization/" + organization._id + "/notifications";
  const modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [unread, filter] = useState(false);
  const [page, go] = useState(1);
  const [version, refresh] = useState(0);
  const [count, setCount] = useState<number>();
  const [result, setResult] = useState<{ key: string; data: Inbox }>();
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [failure, report] = useState("");
  const query =
    path + (open ? "?page=" + page + "&limit=6&unread=" + unread : "?limit=1");
  const data = result?.key === query ? result.data : undefined;
  function reload() {
    refresh((n) => n + 1);
  }
  useEffect(() => {
    if (busy) return;
    let live = true;
    let timer: number | undefined;
    async function load() {
      try {
        const inbox = await api<Inbox>(query);
        if (!live) return;
        setCount(inbox.unreadCount);
        warn("");
        if (open && page > 1 && !inbox.notifications.length) go(1);
        else setResult({ key: query, data: inbox });
      } catch (e) {
        if (live) warn((e as Error).message);
      } finally {
        if (live)
          timer = window.setTimeout(() => {
            if (!document.hidden) reload();
          }, 30000);
      }
    }
    function wake() {
      if (!document.hidden) reload();
    }
    document.addEventListener("visibilitychange", wake);
    void load();
    return () => {
      live = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [query, version, busy, open, page]);
  async function mark(id?: string) {
    if (busy) return;
    report("");
    setBusy(true);
    try {
      await api(path + (id ? "/" + id + "/read" : "/read-all"), {}, "PATCH");
      if (!id || unread) go(1);
      setResult(undefined);
      reload();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="inbox-bell"
        aria-haspopup="dialog"
        onClick={() => {
          go(1);
          filter(false);
          report("");
          setOpen(true);
          modal.current?.showModal();
        }}
      >
        <Bell size={17} /> Notifications
        {count !== undefined && count > 0 && <span>{count}</span>}
        {error && <span aria-label="Refresh needed">!</span>}
      </button>
      <dialog
        ref={modal}
        aria-labelledby="inbox-title"
        className="inbox"
        onClose={() => setOpen(false)}
      >
        <div className="inbox-top">
          <div>
            <small>{organization.name}</small>
            <h2 id="inbox-title">Notifications</h2>
          </div>
          <button
            className="plain"
            aria-label="Close notifications"
            onClick={() => modal.current?.close()}
          >
            <X size={21} />
          </button>
        </div>
        <div className="inbox-actions">
          {[false, true].map((flag) => (
            <button
              key={String(flag)}
              aria-pressed={flag === unread}
              onClick={() => {
                filter(flag);
                go(1);
              }}
            >
              {flag
                ? "Unread" + (count === undefined ? "" : " (" + count + ")")
                : "All"}
            </button>
          ))}
          <button
            className="plain"
            disabled={!count || busy}
            onClick={() => void mark()}
          >
            Mark all as read
          </button>
          <button
            className="plain"
            aria-label="Refresh notifications"
            disabled={busy}
            onClick={reload}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        <div className="inbox-body">
          {(failure || error) && <p role="alert">{failure || error}</p>}
          {!data && !error && <p role="status">Loading notifications…</p>}
          {data && !data.notifications.length && (
            <p>{unread ? "You're all caught up." : "No notifications yet."}</p>
          )}
          {data?.notifications.map((n) => (
            <article key={n._id} className={n.read ? "" : "fresh"}>
              <div className="inbox-icon">{badge(n.kind)}</div>
              <div>
                <strong>{n.message || "Booking update"}</strong>
                <div className="inbox-meta">
                  {n.audience === "provider" ? "Incoming" : "Outgoing"} ·
                  Booking #{n.bookingId.slice(-6).toUpperCase()}
                </div>
                <time dateTime={n.createdAt}>
                  {n.createdAt && new Date(n.createdAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
                <div className="inbox-links">
                  <Link
                    to={"/equipment/" + n.resourceId}
                    onClick={() => modal.current?.close()}
                  >
                    View equipment
                  </Link>
                  {!n.read && (
                    <button
                      className="plain"
                      disabled={busy}
                      onClick={() => void mark(n._id)}
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        {data && data.pagination.totalPages > 1 && (
          <div className="inbox-pages">
            <button disabled={page <= 1 || busy} onClick={() => go(page - 1)}>
              Previous
            </button>
            <span>
              {page} of {data.pagination.totalPages}
            </span>
            <button
              disabled={page >= data.pagination.totalPages || busy}
              onClick={() => go(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
