import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Camera, ShieldCheck } from "lucide-react";
import { api, useApi, type User } from "../api";
import "./settings.css";

type Person = User & { phoneNumber?: string; profileImage?: string };
type Company = {
  name: string;
  industryType: string;
  businessEmail: string;
  phoneNumber: string;
  website?: string;
  description?: string;
  logo?: string;
  verificationStatus: string;
  verificationNote?: string;
  address: { street: string; city: string; state: string; pincode: string };
};
type Props = { saved: (u: User) => void; signedOut: () => void };
function useSave() {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [message, say] = useState("");
  async function run(work: () => Promise<string>) {
    if (busy) return;
    lock(true);
    fail("");
    say("");
    try {
      say(await work());
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return {
    busy,
    run,
    feedback: (
      <>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </>
    ),
  };
}
function ImagePicker({
  src,
  name,
  path,
  logo = false,
}: {
  src?: string;
  name: string;
  path: string;
  logo?: boolean;
}) {
  const [url, show] = useState(src);
  const { busy, run, feedback } = useSave();
  return (
    <div className="st-image">
      {url ? (
        <img src={url} alt={logo ? "Company logo" : "Profile photo"} />
      ) : (
        <div className="st-initial">{name.slice(0, 1).toUpperCase()}</div>
      )}
      <div>
        <label className="st-upload">
          <Camera size={16} />
          {busy ? "Uploading…" : logo ? "Upload logo" : "Upload photo"}
          <input
            type="file"
            disabled={busy}
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void run(async () => {
                if (file.size > 2 * 1024 * 1024)
                  throw Error("Choose an image up to 2 MB.");
                const body = new FormData();
                body.append("image", file);
                const response = await fetch("/api/v1" + path, {
                  method: "POST",
                  body,
                  credentials: "include",
                });
                const result = await response.json().catch(() => null);
                if (!response.ok || !result?.url)
                  throw Error(result?.message || "Image upload failed");
                show(result.url);
                return logo ? "Logo updated." : "Photo updated.";
              });
            }}
          />
        </label>
        <div>JPG, PNG or WebP · 2 MB max</div>
        {feedback}
      </div>
    </div>
  );
}
function Password({ signedOut }: Pick<Props, "signedOut">) {
  const { run, busy, feedback } = useSave();
  function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      const currentPassword = form.get("currentPassword"),
        newPassword = form.get("newPassword");
      if (newPassword !== form.get("confirm"))
        throw Error("The new passwords do not match.");
      await api(
        "/settings/password",
        { currentPassword, newPassword },
        "PATCH",
      );
      window.alert("Password changed. Sign in again with your new password.");
      signedOut();
      return "";
    });
  }
  return (
    <form className="card st-panel" onSubmit={change}>
      <h3>
        <ShieldCheck size={21} /> Change password
      </h3>
      <p>Changing your password signs you out on all devices.</p>
      <label>
        Current password
        <input
          type="password"
          autoComplete="current-password"
          name="currentPassword"
          required
        />
      </label>
      <label>
        New password
        <input
          type="password"
          autoComplete="new-password"
          name="newPassword"
          minLength={12}
          required
          placeholder="At least 12 characters"
        />
      </label>
      <label>
        Confirm new password
        <input
          type="password"
          autoComplete="new-password"
          name="confirm"
          minLength={12}
          required
        />
      </label>
      {feedback}
      <button className="btn dark" disabled={busy}>
        {busy ? "Updating…" : "Change password"}
      </button>
    </form>
  );
}
function Profile({ saved, signedOut }: Props) {
  const { data, error } = useApi<{ user: Person }>("/settings/profile");
  const { run, busy, feedback } = useSave();
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>Loading profile…</p>;
  const u = data.user;
  return (
    <div className="st-columns">
      <section className="card st-panel">
        <h3>Personal information</h3>
        <ImagePicker
          src={u.profileImage}
          name={u.fullName}
          path="/settings/profile/image"
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            void run(async () => {
              const result = await api<{ user: Person }>(
                "/settings/profile",
                body,
                "PATCH",
              );
              saved(result.user);
              return "Profile saved.";
            });
          }}
        >
          <label>
            Full name
            <input
              name="fullName"
              required
              minLength={2}
              maxLength={100}
              defaultValue={u.fullName}
            />
          </label>
          <label>
            Sign-in email
            <input readOnly value={u.email} />
          </label>
          <label>
            Phone number (optional)
            <input type="tel" name="phoneNumber" defaultValue={u.phoneNumber} />
          </label>
          {feedback}
          <button className="btn" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        </form>
      </section>
      <Password signedOut={signedOut} />
    </div>
  );
}
function Organization({ id }: { id: string }) {
  const path = "/settings/organizations/" + id;
  const [version, refresh] = useState(0);
  const { data, error } = useApi<{ organization: Company }>(path, version);
  const { run, busy, feedback } = useSave();
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>Loading organization…</p>;
  const c = data.organization;
  const locked = ["verified", "pending"].includes(c.verificationStatus);
  return (
    <section className="card st-panel">
      <h3>
        Company information <small>{c.verificationStatus}</small>
      </h3>
      {c.verificationNote && <p>Review feedback · {c.verificationNote}</p>}
      {!locked && (
        <div className="verify-request">
          <p>Save any changes before submitting your company details for review.</p>
          <button disabled={busy} onClick={() => {
            if (!window.confirm("Submit the last saved company details for review? Unsaved changes will be lost.")) return;
            void run(async () => {
              await api("/admin/organizations/" + id + "/request", {});
              refresh(n => n + 1);
              return "Request sent for review.";
            });
          }}>Request verification</button>
        </div>
      )}
      <ImagePicker src={c.logo} name={c.name} path={path + "/logo"} logo />
      {locked && <p>Company name changes require a verification review.</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const { street, city, state, pincode, ...fields } =
            Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => {
            await api(
              path,
              { ...fields, address: { street, city, state, pincode } },
              "PATCH",
            );
            return "Organization saved.";
          });
        }}
      >
        <div className="st-columns">
          <label>
            Company name
            <input
              required
              name="name"
              readOnly={locked}
              defaultValue={c.name}
            />
          </label>
          <label>
            Industry
            <input required name="industryType" defaultValue={c.industryType} />
          </label>
          <label>
            Business email
            <input
              type="email"
              required
              name="businessEmail"
              defaultValue={c.businessEmail}
            />
          </label>
          <label>
            Phone number
            <input
              type="tel"
              required
              name="phoneNumber"
              defaultValue={c.phoneNumber}
            />
          </label>
          <label>
            Website
            <input
              type="url"
              name="website"
              placeholder="https://"
              defaultValue={c.website}
            />
          </label>
          <label>
            Street
            <input required name="street" defaultValue={c.address.street} />
          </label>
          <label>
            City
            <input required name="city" defaultValue={c.address.city} />
          </label>
          <label>
            State
            <input required name="state" defaultValue={c.address.state} />
          </label>
          <label>
            PIN code
            <input
              required
              name="pincode"
              pattern="[0-9]{6}"
              inputMode="numeric"
              defaultValue={c.address.pincode}
            />
          </label>
        </div>
        <label>
          Description
          <textarea
            rows={3}
            name="description"
            maxLength={1000}
            defaultValue={c.description}
          />
        </label>
        {feedback}
        <button className="btn" disabled={busy}>
          {busy ? "Saving…" : "Save organization"}
        </button>
      </form>
    </section>
  );
}
export function Settings(props: Props) {
  const [params] = useSearchParams();
  const id = params.get("org");
  return (
    <main className="wrap results st">
      <Link
        className="line"
        to={id ? "/workspace?org=" + encodeURIComponent(id) : "/workspace"}
      >
        <ArrowLeft size={16} />
        Workspace
      </Link>
      <h2>{id ? "Organization settings" : "Account settings"}</h2>
      {id ? (
        /^[a-f0-9]{24}$/i.test(id) ? (
          <Organization key={id} id={id} />
        ) : (
          <p role="alert">Invalid organization.</p>
        )
      ) : (
        <Profile {...props} />
      )}
    </main>
  );
}
