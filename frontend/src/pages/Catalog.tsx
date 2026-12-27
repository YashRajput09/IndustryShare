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
  const { data, error } = useApi<{
    resources: Machine[];
    pagination: { total: number; totalPages: number };
  }>("/resources?" + query);
  function update(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k, v] of Object.entries(values))
      v ? next.set(k, v) : next.delete(k);
    change(next);
  }
  return (
    <main>
      <section className="hero">
        <div className="wrap scene">
          <div className="copy">
            <div className="eyebrow">
              <span />
              Industrial equipment rentals
            </div>
            <h1>
              Rent the right
              <br />
              <em>machinery.</em>
            </h1>
            <p>
              Find equipment from nearby businesses and compare daily rental
              rates.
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
          <img
            className="lift"
            src="/lift.svg"
            alt="Illustration of a forklift lifting a wooden crate"
          />
        </div>
      </section>
      <section id="results" className="wrap results">
        <div className="heading">
          <h2>Explore equipment</h2>
          <select
            aria-label="Sort equipment"
            value={params.get("sort") || "latest"}
            onChange={(e) => update({ sort: e.target.value })}
          >
            <option value="latest">Newest first</option>
            <option value="price_asc">Lowest price</option>
            <option value="price_desc">Highest price</option>
            <option value="rating">Top rated</option>
          </select>
        </div>
        <div className="tabs">
          {categories.map(([key, Icon]) => (
            <button
              key={key}
              className={
                (params.get("category") || "") === key ? "selected" : ""
              }
              onClick={() => update({ category: key })}
            >
              <Icon size={17} />
              {label(key)}
            </button>
          ))}
        </div>
        {params.size > 0 && (
          <button className="plain" onClick={() => change({})}>
            Clear filters ×
          </button>
        )}
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p>Loading equipment…</p>
        ) : !data.resources.length ? (
          <p>No equipment found. Try another category or city.</p>
        ) : (
          <div className="cards">
            {data.resources.map((m) => (
              <Link key={m._id} to={"/equipment/" + m._id} className="card">
                <Photo item={m} />
                <div className="pad">
                  <small>{label(m.category)}</small>
                  <h3>
                    {m.name} <ArrowUpRight size={20} />
                  </h3>
                  <div className="line">
                    <MapPin size={15} />
                    {m.address.city}, {m.address.state}
                  </div>
                  <hr />
                  <div className="heading">
                    <div>
                      <strong>{money(m.pricing.daily)}</strong> / day
                    </div>
                    <span className="line">
                      <Star size={16} />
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
    <main className="wrap results">
      <Link className="line" to="/">
        <ArrowLeft size={17} /> Marketplace
      </Link>
      {m ? (
        <>
          <div className="detail">
            <Photo item={m} />
            <div>
              <small>{label(m.category)}</small>
              <h2>{m.name}</h2>
              <p>
                {m.organization?.name} · {m.address.city}
                {m.organization?.verificationStatus === "verified" && <span className="verified-org">✓ Verified organization</span>}
              </p>
              <p>{m.description}</p>
              <p className="rating-summary">
                {m.totalReviews ? `★ ${m.averageRating} / 5 · ${m.totalReviews} verified review${m.totalReviews === 1 ? "" : "s"}` : "No reviews yet"}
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
      ) : (
        <p>{error || "Loading machine…"}</p>
      )}
    </main>
  );
}
