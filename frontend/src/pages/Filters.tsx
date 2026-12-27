import { useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
const fields = [
  "minPrice",
  "maxPrice",
  "condition",
  "rentalMode",
  "minRating",
  "deliveryAvailable",
  "operatorAvailable",
];
export function Filters({
  params,
  update,
}: {
  params: URLSearchParams;
  update: (v: Record<string, string>) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, warn] = useState("");
  const count = fields.filter((k) => params.has(k)).length;
  return (
    <>
      <button
        className="filter-trigger"
        onClick={() => {
          warn("");
          ref.current?.querySelector("form")?.reset();
          ref.current?.showModal();
        }}
      >
        <SlidersHorizontal size={16} />
        Filters{count > 0 ? " (" + count + ")" : ""}
      </button>
      <dialog className="filter-box" ref={ref} aria-labelledby="filter-title">
        <div className="heading">
          <h3 id="filter-title">Equipment filters</h3>
          <button
            className="plain"
            aria-label="Close filters"
            onClick={() => ref.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        <form
          key={params.toString()}
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const values = Object.fromEntries(
              fields.map((k) => [k, String(form.get(k) || "")]),
            );
            if (
              values.minPrice &&
              values.maxPrice &&
              Number(values.minPrice) > Number(values.maxPrice)
            ) {
              warn("Minimum rent must be less than or equal to maximum rent.");
              return;
            }
            update(values);
            ref.current?.close();
          }}
        >
          <div className="filter-pair">
            {["minPrice", "maxPrice"].map((k) => (
              <label key={k}>
                {k === "minPrice" ? "Min" : "Max"} ₹ / day
                <input
                  type="number"
                  min="0"
                  max="1000000000"
                  step="0.01"
                  placeholder="Any"
                  name={k}
                  defaultValue={params.get(k) ?? ""}
                />
              </label>
            ))}
          </div>
          <label>
            Condition
            <select
              name="condition"
              defaultValue={params.get("condition") ?? ""}
            >
              <option value="">Any condition</option>
              {["new", "excellent", "good", "fair"].map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Rental mode
            <select
              name="rentalMode"
              defaultValue={params.get("rentalMode") ?? ""}
            >
              <option value="">Any location</option>
              <option value="on_site">On-site</option>
              <option value="off_site">Off-site</option>
              <option value="both">Supports both</option>
            </select>
          </label>
          <label>
            Minimum rating
            <select
              name="minRating"
              defaultValue={params.get("minRating") ?? ""}
            >
              <option value="">Any rating</option>
              {[3, 4, 4.5, 5].map((v) => (
                <option key={v} value={v}>
                  {v} stars and up
                </option>
              ))}
            </select>
          </label>
          {["operatorAvailable", "deliveryAvailable"].map((k) => (
            <label className="filter-check" key={k}>
              <input
                name={k}
                type="checkbox"
                value="true"
                defaultChecked={params.get(k) === "true"}
              />
              {k === "operatorAvailable" ? "Operator" : "Delivery"} available
            </label>
          ))}
          {error && <p role="alert">{error}</p>}
          <div className="heading">
            <button
              type="button"
              className="plain"
              onClick={() => {
                update(Object.fromEntries(fields.map((k) => [k, ""])));
                ref.current?.close();
              }}
            >
              Reset filters
            </button>
            <button className="btn">Apply filters</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
export function LoadingCards({ label }: { label: string }) {
  return (
    <div className="loading-cards" role="status" aria-label={label}>
      {[1, 2, 3].map((i) => (
        <div key={i} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}
