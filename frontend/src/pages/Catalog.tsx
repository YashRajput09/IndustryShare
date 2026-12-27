import { Filters, LoadingCards } from "./Filters";
import { useState } from "react";
import { Reviews } from "./Reviews";
import { Rental } from "./Bookings";
import { Link, useSearchParams, useParams } from "react-router-dom";
import {
  Search,
  MapPin,
  ArrowUpRight,
  ArrowLeft,
  Factory,
  Truck,
  Boxes,
  LayoutGrid,
  Wrench,
  Tractor,
  Zap,
  Microscope,
  HardHat,
  Star,
} from "lucide-react";
import { type Machine, useApi, money } from "../api";
const categories = [
  ["", LayoutGrid],
  ["manufacturing", Factory],
  ["construction", HardHat],
  ["industrial_tools", Wrench],
  ["material_handling", Truck],
  ["power_equipment", Zap],
  ["testing_equipment", Microscope],
  ["agriculture", Tractor],
  ["other", Boxes],
] as const;
const label = (k: string) => k.replaceAll("_", " ") || "All equipment";
function Photo({ item }: { item: Machine }) {
  const Icon = categories.find(([k]) => k === item.category)?.[1] || Factory;
  return (
    <div className="photo">
      <Icon size={66} strokeWidth={1.3} />
      {item.images?.[0]?.url && (
        <img
          alt={item.name}
          src={item.images[0].url}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </div>
  );
}
export function Catalog() {
  const [params, change] = useSearchParams();
  const page = Number(params.get("page")) || 1;
  const query = new URLSearchParams(params);
  query.set("limit", "9");
  const [version, retry] = useState(0);
  const { data, error } = useApi<{
    resources: Machine[];
    pagination: { total: number; totalPages: number };
  }>("/resources?" + query, version);
  function update(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k, v] of Object.entries(values))
      v ? next.set(k, v) : next.delete(k);
    change(next);
  }
  return (
    <main className="market">
      <section className="hero">
        <div className="wrap scene">
          <div className="copy">
            <div className="eyebrow">
              <span />
              Industrial equipment rentals
            </div>
            <h1>
              Find the right
              <br />
              <em>machine.</em>
            </h1>
            <p>
              Compare daily rates, check availability and rent equipment from
              businesses near you.
            </p>
            <form
              className="search"
              key={params.toString()}
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                update({
                  search: String(form.get("search")).trim(),
                  city: String(form.get("city")).trim(),
                });
                document.getElementById("results")?.scrollIntoView();
              }}
            >
              <label>
                <Search />
                <input
                  aria-label="Search equipment"
                  name="search"
                  maxLength={100}
                  defaultValue={params.get("search") || ""}
                  placeholder="Machine, tool or brand"
                />
              </label>
              <label>
                <MapPin />
                <input
                  aria-label="City"
                  name="city"
                  defaultValue={params.get("city") || ""}
                  placeholder="City"
                  maxLength={100}
                />
              </label>
              <button className="btn">Search</button>
            </form>
          </div>
          <div className="drawing" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <img
            className="lift"
            src="/lift.svg"
            alt="Illustration of a forklift lifting a wooden crate"
          />
        </div>
      </section>
      <section id="results" className="wrap results">
        <div className="heading">
          <div>
            <small>Marketplace</small>
            <h2>Explore equipment</h2>
          </div>
          <div className="catalog-actions">
            <Filters params={params} update={update} />
            <select
              aria-label="Sort equipment"
              value={params.get("sort") || "latest"}
              onChange={(e) => update({ sort: e.target.value })}
            >
              <option value="latest">Newest first</option>
              <option value="price_asc">Lowest price</option>
              <option value="price_desc">Highest price</option>
              <option value="rating">Top rated</option>
              <option value="most_rented">Most rented</option>
              <option value="popular">Most viewed</option>
            </select>
          </div>
        </div>
        <div className="tabs">
          {categories.map(([key, Icon]) => (
            <button
              key={key}
              aria-pressed={(params.get("category") || "") === key}
              className={
                (params.get("category") || "") === key ? "selected" : ""
              }
              onClick={() => update({ category: key })}
            >
              <Icon size={17} />
              {label(key).replace(/\b\w/g, (letter) => letter.toUpperCase())}
            </button>
          ))}
        </div>
        <div className="result-summary">
          <span aria-live="polite">
            {data
              ? data.pagination.total +
                (data.pagination.total === 1 ? " listing" : " listings")
              : error
                ? "Search unavailable"
                : "Finding equipment…"}
          </span>
          {Array.from(params.entries())
            .filter(([k]) => !["page", "sort", "category"].includes(k))
            .map(([k, v]) => (
              <button
                className="chip"
                key={k}
                onClick={() => update({ [k]: "" })}
              >
                {(
                  {
                    minPrice: "From ₹",
                    maxPrice: "Up to ₹",
                    minRating: "Minimum stars ",
                    operatorAvailable: "Operator",
                    deliveryAvailable: "Delivery",
                  } as Record<string, string>
                )[k] || ""}
                {v === "true" && k.endsWith("Available")
                  ? ""
                  : v.replaceAll("_", " ")}{" "}
                ×
              </button>
            ))}
          {params.size > 0 && (
            <button className="plain" onClick={() => change({})}>
              Clear all
            </button>
          )}
        </div>
        {error ? (
          <div role="alert">
            {error}
            <button onClick={() => retry((v) => v + 1)}>Try again</button>
          </div>
        ) : !data ? (
          <LoadingCards label="Loading equipment" />
        ) : !data.resources.length ? (
          <div className="no-results">
            <Search size={28} />
            <h3>No equipment found</h3>
            <p>Try another city or a broader search.</p>
            {params.size > 0 && (
              <button className="btn" onClick={() => change({})}>
                Show all equipment
              </button>
            )}
          </div>
        ) : (
          <div className="cards">
            {data.resources.map((m) => (
              <Link key={m._id} to={"/equipment/" + m._id} className="card">
                <div className="catalog-image">
                  <Photo item={m} />
                  <small>{label(m.category)}</small>
                </div>
                <div className="pad">
                  <h3>
                    {m.name} <ArrowUpRight size={20} />
                  </h3>
                  <div className="line">
                    <MapPin size={15} />
                    {[m.address.city, m.address.state]
                      .filter(Boolean)
                      .join(", ")}
                  </div>
                  {m.organization?.name && (
                    <div className="supplier">
                      {m.organization.name}
                      {m.organization.verificationStatus === "verified" && (
                        <span>✓ Verified</span>
                      )}
                    </div>
                  )}
                  <hr />
                  <div className="heading">
                    <div>
                      <strong>{money(m.pricing.daily)}</strong> / day
                    </div>
                    <span className="line">
                      <Star size={16} fill="#f7af2a" stroke="#bc7100" />
                      {m.totalReviews ? m.averageRating : "New"}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
        {data && data.pagination.totalPages > 1 && (
          <div className="pager">
            <button
              disabled={page <= 1}
              onClick={() => update({ page: String(page - 1) })}
            >
              Previous
            </button>
            {page} / {data.pagination.totalPages}
            <button
              disabled={page >= data.pagination.totalPages}
              onClick={() => update({ page: String(page + 1) })}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
export function Details({ signedIn }: { signedIn: boolean }) {
  const { id } = useParams();
  const { data, error } = useApi<{ resource: Machine }>("/resources/" + id);
  const m = data?.resource;
  return (
    <main className="wrap results machine-page">
      <Link className="line" to="/">
        <ArrowLeft size={17} /> Marketplace
      </Link>
      {m ? (
        <>
          <div className="detail card pad">
            <Photo item={m} />
            <div>
              <small>{label(m.category)}</small>
              <h2>{m.name}</h2>
              <p>
                {m.organization?.name} · {m.address.city}
                {m.organization?.verificationStatus === "verified" && (
                  <span className="verified-org">✓ Verified organization</span>
                )}
              </p>
              <p>{m.description}</p>
              <div className="service-tags">
                {m.operatorAvailable && <span>Operator available</span>}
                {m.deliveryAvailable && <span>Delivery available</span>}
              </div>
              <p className="rating-summary">
                {m.totalReviews
                  ? `★ ${m.averageRating} / 5 · ${m.totalReviews} verified review${m.totalReviews === 1 ? "" : "s"}`
                  : "No reviews yet"}
              </p>
              <hr />
              <strong>{money(m.pricing.daily)} / day</strong>
              <p>
                Deposit {money(m.pricing.securityDeposit ?? 0)} ·{" "}
                {m.minimumRentalDays}–{m.maximumRentalDays} days
              </p>
            </div>
          </div>
          {signedIn ? (
            <Rental key={m._id} machine={m} />
          ) : (
            <Link className="btn" to={"/login?equipment=" + m._id}>
              Log in to check availability
            </Link>
          )}
          {signedIn ? (
            <Reviews key={m._id} id={m._id} />
          ) : (
            <p>Sign in to read verified rental reviews.</p>
          )}
        </>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <LoadingCards label="Loading equipment details" />
      )}
    </main>
  );
}
