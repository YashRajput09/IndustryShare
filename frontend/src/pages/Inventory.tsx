import { useState, useEffect, type FormEvent } from "react";
import {
  Archive,
  Plus,
  Boxes,
  Pencil,
  MapPin,
  Pause,
  Play,
} from "lucide-react";
import { type Machine, type Membership, money, useApi } from "../api";
import "./inventory.css";

type Listing = Machine & {
  status: "draft" | "published" | "paused";
  manufacturer?: string;
  modelNumber?: string;
  manufacturingYear?: number;
  specifications?: Record<string, string>;
  condition: string;
  rentalMode: string;
  pricing: {
    hourly?: number;
    weekly?: number;
    monthly?: number;
    negotiable: boolean;
  };
  address: { street: string; pincode: string; country: string };
  location: { coordinates: number[] };
  operatorAvailable: boolean;
  deliveryAvailable: boolean;
  operatorCharges: number;
  deliveryCharges: number;
  isUnderMaintenance: boolean;
};
const categories = [
  "manufacturing",
  "construction",
  "industrial_tools",
  "material_handling",
  "power_equipment",
  "testing_equipment",
  "agriculture",
  "other",
];
async function send(path: string, method: string, body?: FormData | object) {
  const data = body instanceof FormData;
  const res = await fetch("/api/v1" + path, {
    method,
    credentials: "include",
    headers: body && !data ? { "Content-Type": "application/json" } : {},
    body: data ? body : JSON.stringify(body),
  });
  const result = await res.json().catch(() => null);
  const first = result?.errors?.[0] ?? result?.issues?.[0];
  if (!res.ok || !result?.success)
    throw new Error(
      first?.message
        ? first.path.join(" ") + " — " + first.message
        : result?.message ||
            "Could not save equipment. Check your connection and try again.",
    );
  return result.message as string;
}

function Photos({ files }: { files: File[] }) {
  const [urls, set] = useState<string[]>([]);
  useEffect(() => {
    const list = files.map((f) => URL.createObjectURL(f));
    set(list);
    return () => list.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  return (
    <div className="thumbs">
      {urls.map((url) => (
        <img key={url} src={url} alt="Selected equipment" />
      ))}
    </div>
  );
}
function Editor({
  item: m,
  path,
  close,
}: {
  item?: Listing;
  path: string;
  close: (message?: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, warn] = useState(""),
    [files, select] = useState<File[]>([]);
  const [specs, setSpecs] = useState(Object.entries(m?.specifications ?? {}));
  const [operator, setOperator] = useState(m?.operatorAvailable ?? false),
    [delivery, setDelivery] = useState(m?.deliveryAvailable ?? false);
  const [fileError, badFile] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || fileError) return;
    const f = new FormData(e.currentTarget);
    const val = (k: string) => String(f.get(k) ?? "").trim();
    const num = (k: string) => Number(val(k));
    const optional = (k: string) => (val(k) ? num(k) : undefined);
    try {
      warn("");
      if (num("max") < num("min"))
        throw Error("Maximum rental days must be at least the minimum.");
      const pairs = specs.map(([key, value]) => [key.trim(), value.trim()]);
      if (
        pairs.some(
          ([k]) => !k || ["__proto__", "constructor", "prototype"].includes(k),
        ) ||
        new Set(pairs.map(([k]) => k)).size !== pairs.length
      )
        throw Error("Give each specification a unique, valid name.");
      const data = {
        name: val("name"),
        description: val("description"),
        category: val("category"),
        condition: val("condition"),
        manufacturer: val("manufacturer"),
        modelNumber: val("modelNumber"),
        manufacturingYear: optional("year"),
        specifications: Object.fromEntries(pairs),
        pricing: {
          daily: num("daily"),
          hourly: optional("hourly"),
          weekly: optional("weekly"),
          monthly: optional("monthly"),
          securityDeposit: num("deposit"),
          negotiable: f.has("negotiable"),
        },
        rentalMode: val("mode"),
        minimumRentalDays: num("min"),
        maximumRentalDays: num("max"),
        operatorAvailable: operator,
        operatorCharges: num("operatorCharges"),
        deliveryAvailable: delivery,
        deliveryCharges: num("deliveryCharges"),
        address: {
          street: val("street"),
          city: val("city"),
          state: val("state"),
          pincode: val("pincode"),
          country: val("country"),
        },
        location: {
          type: "Point",
          coordinates: [num("longitude"), num("latitude")],
        },
      };
      if (data.name.length < 3 || data.description.length < 20)
        throw Error(
          "Enter a name of at least 3 characters and a description of at least 20 characters.",
        );
      setBusy(true);
      if (m) close(await send(path + "/" + m._id, "PATCH", data));
      else {
        const upload = new FormData();
        upload.append("data", JSON.stringify(data));
        files.forEach((file) => upload.append("images", file));
        await send(path, "POST", upload);
        close("Draft saved. Publish it when you are ready.");
      }
    } catch (err) {
      warn((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const field = (
    name: string,
    title: string,
    value?: string | number,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label>
      {title}
      <input
        name={name}
        defaultValue={value}
        required
        maxLength={100}
        minLength={2}
        {...props}
      />
    </label>
  );
  const number = (
    name: string,
    title: string,
    value?: number,
    min = 0,
    required = true,
    max = 100000000,
    step: string = "1",
  ) => field(name, title, value, { type: "number", min, max, required, step });
  const menu = (
    name: string,
    title: string,
    options: string[],
    value?: string,
  ) => (
    <label>
      {title}
      <select name={name} defaultValue={value}>
        {options.map((o) => (
          <option key={o} value={o}>
            {o.replaceAll("_", " ")}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form className="editor" onSubmit={save}>
      <div className="heading">
        <h3>{m ? "Edit equipment" : "Add equipment"}</h3>
        <button type="button" disabled={busy} onClick={() => close()}>
          Cancel
        </button>
      </div>
      <fieldset disabled={busy}>
        <section className="card pad fields">
          <h3>Equipment details</h3>
          {field("name", "Equipment name", m?.name, {
            minLength: 3,
            maxLength: 150,
          })}
          {menu("category", "Category", categories, m?.category)}
          <label className="wide">
            Description
            <textarea
              name="description"
              placeholder="Describe the machine and its uses in at least 20 characters."
              minLength={20}
              maxLength={3000}
              defaultValue={m?.description}
              required
            />
          </label>
          {menu(
            "condition",
            "Condition",
            ["new", "excellent", "good", "fair"],
            m?.condition,
          )}
          {field("manufacturer", "Manufacturer (optional)", m?.manufacturer, {
            required: false,
            minLength: 0,
          })}
          {field("modelNumber", "Model (optional)", m?.modelNumber, {
            required: false,
            minLength: 0,
          })}
          {number(
            "year",
            m?.manufacturingYear
              ? "Manufacturing year"
              : "Manufacturing year (optional)",
            m?.manufacturingYear,
            1900,
            !!m?.manufacturingYear,
            new Date().getFullYear(),
          )}
          <div className="wide">
            {specs.map((pair, i) => (
              <div className="spec" key={i}>
                {pair.map((v, j) => (
                  <input
                    key={j}
                    aria-label={
                      j ? "Specification value" : "Specification name"
                    }
                    placeholder={j ? "15 kW" : "Power"}
                    required
                    pattern={j ? undefined : "[a-zA-Z0-9 _\\-]+"}
                    maxLength={j ? 200 : 50}
                    value={v}
                    onChange={(e) =>
                      setSpecs(
                        specs.map((p, k) =>
                          k === i
                            ? (p.map((x, n) =>
                                n === j ? e.target.value : x,
                              ) as [string, string])
                            : p,
                        ),
                      )
                    }
                  />
                ))}
                <button
                  aria-label="Remove specification"
                  type="button"
                  onClick={() => setSpecs(specs.filter((_, k) => k !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setSpecs([...specs, ["", ""]])}
            >
              <Plus size={16} /> Add specification
            </button>
          </div>
          {m ? (
            <div className="wide">
              Current photos
              <div className="thumbs">
                {m.images.map((x) => (
                  <img key={x.url} src={x.url} alt={m.name} />
                ))}
              </div>
            </div>
          ) : (
            <div className="wide">
              <label>
                Photos · 1–5 JPG, PNG or WebP images, up to 5 MB each
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  required
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    const invalid =
                      list.length > 5 ||
                      list.some(
                        (x) =>
                          x.size > 5242880 ||
                          !["image/jpeg", "image/png", "image/webp"].includes(
                            x.type,
                          ),
                      );
                    badFile(
                      invalid
                        ? "Select up to five JPG, PNG or WebP files of 5 MB or less."
                        : "",
                    );
                    select(invalid ? [] : list);
                  }}
                />
              </label>
              {fileError && <p role="alert">{fileError}</p>}
              <Photos files={files} />
            </div>
          )}
        </section>
        <section className="card pad fields">
          <h3>Rental terms · INR</h3>
          {number("daily", "Daily rate", m?.pricing.daily, 1)}
          {number(
            "deposit",
            "Refundable deposit",
            m?.pricing.securityDeposit ?? 0,
          )}
          {number("hourly", "Hourly (optional)", m?.pricing.hourly, 0, false)}
          {number("weekly", "Weekly (optional)", m?.pricing.weekly, 0, false)}
          {number(
            "monthly",
            "Monthly (optional)",
            m?.pricing.monthly,
            0,
            false,
          )}
          {menu(
            "mode",
            "Rental mode",
            ["on_site", "off_site", "both"],
            m?.rentalMode,
          )}
          {number("min", "Minimum days", m?.minimumRentalDays ?? 1, 1)}
          {number("max", "Maximum days", m?.maximumRentalDays ?? 30, 1)}
          <label className="wide">
            <input
              type="checkbox"
              name="negotiable"
              defaultChecked={m?.pricing.negotiable}
            />{" "}
            Negotiable pricing
          </label>
          <label>
            <input
              type="checkbox"
              checked={operator}
              onChange={(e) => setOperator(e.target.checked)}
            />{" "}
            Operator available
          </label>
          <div hidden={!operator}>
            {number(
              "operatorCharges",
              "Operator fee per day",
              m?.operatorCharges ?? 0,
              0,
              operator,
            )}
          </div>
          <label>
            <input
              type="checkbox"
              checked={delivery}
              onChange={(e) => setDelivery(e.target.checked)}
            />{" "}
            Delivery available
          </label>
          <div hidden={!delivery}>
            {number(
              "deliveryCharges",
              "One-time delivery fee",
              m?.deliveryCharges ?? 0,
              0,
              delivery,
            )}
          </div>
        </section>
        <section className="card pad fields">
          <h3>Machine location</h3>
          {field("street", "Street", m?.address.street, { maxLength: 250 })}
          {field("city", "City", m?.address.city)}
          {field("state", "State", m?.address.state)}
          {field("pincode", "PIN code", m?.address.pincode, {
            pattern: "[0-9]{6}",
            inputMode: "numeric",
            maxLength: 6,
          })}
          {field("country", "Country", m?.address.country ?? "India")}
          <div className="wide spec">
            {number(
              "longitude",
              "Longitude",
              m?.location.coordinates[0],
              -180,
              true,
              180,
              "any",
            )}
            {number(
              "latitude",
              "Latitude",
              m?.location.coordinates[1],
              -90,
              true,
              90,
              "any",
            )}
          </div>
        </section>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button className="btn" disabled={!!fileError}>
            {busy ? "Saving…" : m ? "Save changes" : "Save draft"}
          </button>
          <button type="button" onClick={() => close()}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function Inventory({ membership }: { membership: Membership }) {
  const [rev, refresh] = useState(0),
    [message, notify] = useState("");
  const path = "/resources/organization/" + membership.organization._id;
  const write = ["resource_manager", "owner"].includes(membership.role);
  return (
    <section className="inventory">
      {message && <div role="status">{message}</div>}
      <List
        key={rev}
        path={path}
        write={write}
        done={(msg) => {
          notify(msg);
          refresh((n) => n + 1);
        }}
        clear={() => notify("")}
      />
    </section>
  );
}
function List({
  path,
  write,
  done,
  clear,
}: {
  path: string;
  write: boolean;
  done: (s: string) => void;
  clear: () => void;
}) {
  const { data, error } = useApi<{ resources: Listing[] }>(path);
  const [edit, open] = useState<Listing | "new" | null>(null);
  const [filter, choose] = useState("all"),
    [q, search] = useState("");
  const [busy, lock] = useState(false),
    [failure, warn] = useState("");
  function editor(m: Listing | "new" | null) {
    clear();
    warn("");
    open(m);
    window.scrollTo(0, 0);
  }
  async function change(
    m: Listing,
    status: "archive" | "published" | "paused",
  ) {
    if (
      status === "archive" &&
      !window.confirm(
        "Archive " +
          m.name +
          "? This removes it from your inventory and the marketplace. You cannot restore it here.",
      )
    )
      return;
    lock(true);
    clear();
    warn("");
    const url = path + "/" + m._id;
    try {
      done(
        status === "archive"
          ? await send(url, "DELETE")
          : await send(url + "/status", "PATCH", { status }),
      );
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (edit)
    return (
      <Editor
        path={path}
        item={edit === "new" ? undefined : edit}
        close={(msg) => {
          editor(null);
          if (msg) done(msg);
        }}
      />
    );
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>Loading equipment…</p>;
  const rows = data.resources.filter(
    (m) =>
      (filter === "all" || m.status === filter) &&
      [m.name, m.address.city, m.modelNumber]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  return (
    <>
      <div className="heading">
        <h3>Equipment inventory · {data.resources.length}</h3>
        {write ? (
          <button className="btn" onClick={() => editor("new")} disabled={busy}>
            <Plus size={18} /> Add equipment
          </button>
        ) : (
          <small>View only</small>
        )}
      </div>
      <div className="actions">
        <input
          type="search"
          aria-label="Search inventory"
          placeholder="Search name, city or model"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Listing status"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="paused">Paused</option>
        </select>
      </div>
      {failure && <p role="alert">{failure}</p>}
      {!rows.length && (
        <p>
          {data.resources.length
            ? "No equipment matches your filters."
            : "No equipment listed for this organization yet."}
        </p>
      )}
      {rows.map((m) => (
        <article className="card pad equipment" key={m._id}>
          {m.images?.length ? (
            <img src={m.images[0].url} alt={m.name} />
          ) : (
            <Boxes />
          )}
          <div>
            <small className={m.status}>
              {m.status}
              {m.isUnderMaintenance ? " · Maintenance" : ""}
            </small>
            <h3>{m.name}</h3>
            <span className="line">
              <MapPin size={15} />
              {m.address.city} · {money(m.pricing.daily)} / day
            </span>
          </div>
          {write && (
            <div className="actions">
              <button disabled={busy} onClick={() => editor(m)}>
                <Pencil size={15} />
                Edit
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  change(m, m.status === "published" ? "paused" : "published")
                }
              >
                {m.status === "published" ? (
                  <>
                    <Pause size={15} />
                    Pause
                  </>
                ) : (
                  <>
                    <Play size={15} />
                    Publish
                  </>
                )}
              </button>
              <button
                disabled={busy}
                className="archive"
                onClick={() => change(m, "archive")}
              >
                <Archive size={15} />
                Archive
              </button>
            </div>
          )}
        </article>
      ))}
    </>
  );
}
