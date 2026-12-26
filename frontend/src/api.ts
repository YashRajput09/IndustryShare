import { useEffect, useState } from "react";
export type User = { fullName: string; email: string };
export type Membership = {
  role: string;
  organization: { _id: string; name: string };
};
export type Machine = {
  _id: string;
  name: string;
  category: string;
  description: string;
  images: { url: string }[];
  address: { city: string; state: string };
  pricing: { daily: number; securityDeposit: number };
  averageRating: number;
  totalReviews: number;
  organization: { name: string };
  minimumRentalDays: number;
  maximumRentalDays: number;
};
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export async function api<T>(path: string, body?: object): Promise<T> {
  const r = await fetch("/api/v1" + path, {
    credentials: "include",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || data.success === false)
    throw new Error(
      data?.message ||
        "Cannot reach IndustryShare. Check your backend on port 5000.",
    );
  return data;
}
export function useApi<T>(path: string) {
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({
    path: "",
  });
  useEffect(() => {
    let live = true;
    set({ path });
    api<T>(path)
      .then((data) => live && set({ path, data }))
      .catch((e) => live && set({ path, error: e.message }));
    return () => {
      live = false;
    };
  }, [path]);
  return state.path === path ? state : { path };
}
