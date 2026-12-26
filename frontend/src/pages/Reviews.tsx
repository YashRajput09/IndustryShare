import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, useApi } from "../api";
import type { Booking } from "./Bookings";
import "./reviews.css";

export type Review = {
  rating: number;
  comment?: string;
  createdAt: string;
  updatedAt: string;
};
type Summary = { averageRating: number; totalReviews: number };

function Stars({ rating }: { rating: number }) {
  return (
    <span
      className="rv-stars"
      role="img"
      aria-label={rating + " out of 5 stars"}
    >
      {"★".repeat(rating)}
      <span>{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export function ReviewEditor({
  booking,
  org,
  saved,
}: {
  booking: Booking;
  org: string;
  saved: (message: string) => void;
}) {
  const review = booking.review;
  const [editing, edit] = useState(false);
  const [rating, rate] = useState(review?.rating ?? 0);
  const [comment, write] = useState(review?.comment ?? "");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function submit(remove = false) {
    if (lock.current) return;
    if (
      remove &&
      !window.confirm(
        "Delete your review? This will update the equipment rating.",
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    fail("");
    try {
      const result = await api<Summary>(
        "/bookings/organization/" + org + "/" + booking._id + "/review",
        remove ? {} : { rating, comment: comment.trim() },
        remove ? "DELETE" : review ? "PATCH" : "POST",
      );
      edit(false);
      saved(
        (remove
          ? "Review deleted."
          : review
            ? "Review updated."
            : "Review published.") +
          " " +
          (result.totalReviews
            ? "Equipment rating · " + result.averageRating + " / 5"
            : "No reviews remaining."),
      );
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Could not save review. Please retry.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="rv-box">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <fieldset disabled={busy}>
            <legend>How was the equipment?</legend>
            <div className="rv-picker">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n}>
                  <input
                    type="radio"
                    name={"stars-" + booking._id}
                    checked={rating === n}
                    onChange={() => rate(n)}
                    aria-label={n + (n === 1 ? " star" : " stars")}
                    required
                  />
                  <span className={rating >= n ? "rv-on" : ""}>★</span>
                </label>
              ))}
              <strong>{rating || "–"} / 5</strong>
            </div>
            <label>
              Rental experience (optional)
              <textarea
                rows={3}
                maxLength={1000}
                placeholder="How did the machine perform during your rental?"
                value={comment}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <div className="rv-count">{comment.length} / 1000</div>
            <div className="views">
              <button className="btn" disabled={!rating}>
                {busy ? "Saving…" : review ? "Save changes" : "Publish review"}
              </button>
              <button
                type="button"
                onClick={() => {
                  edit(false);
                  fail("");
                }}
              >
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      ) : (
        <>
          {review && (
            <>
              <strong>Your review </strong>
              <Stars rating={review.rating} />
              <p>{review.comment}</p>
            </>
          )}
          <div className="views">
            <button
              disabled={busy}
              onClick={() => {
                rate(review?.rating ?? 0);
                write(review?.comment ?? "");
                fail("");
                edit(true);
              }}
            >
              {review ? "Edit review" : "Write a review"}
            </button>
            {review && (
              <button
                disabled={busy}
                className="rv-delete"
                onClick={() => void submit(true)}
              >
                Delete review
              </button>
            )}
            {booking.resource && (
              <Link to={"/equipment/" + booking.resource._id}>
                View equipment
              </Link>
            )}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function Reviews({ id }: { id: string }) {
  const [page, go] = useState(1);
  const [version, retry] = useState(0);
  const { data, error } = useApi<
    Summary & { reviews: Review[]; pagination: { totalPages: number } }
  >(
    "/bookings/resources/" + id + "/reviews?page=" + page + "&limit=5",
    version,
  );
  return (
    <section className="card pad rv-list" aria-label="Rental reviews">
      <h3>Verified rental reviews</h3>
      {error ? (
        <p role="alert">
          {error} <button onClick={() => retry((v) => v + 1)}>Retry</button>
        </p>
      ) : !data ? (
        <p>Loading reviews…</p>
      ) : (
        <>
          {!data.totalReviews && (
            <p>Renters can leave a review after a completed rental.</p>
          )}
          {data.reviews.map((r, i) => (
            <article key={i}>
              <Stars rating={r.rating} /> <span>Verified rental</span>
              <time dateTime={r.createdAt}>
                {new Date(r.createdAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
                {r.createdAt !== r.updatedAt ? " · Edited" : ""}
              </time>
              {r.comment && <p>{r.comment}</p>}
            </article>
          ))}
          {(page > 1 || data.pagination.totalPages > 1) && (
            <div className="views">
              <button disabled={page === 1} onClick={() => go(page - 1)}>
                Previous
              </button>
              Page {page}
              <button
                disabled={page >= data.pagination.totalPages}
                onClick={() => go(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
