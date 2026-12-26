import { useRef, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Download,
  ReceiptText,
  X,
} from "lucide-react";
import { api, money } from "../api";
import type { Booking } from "./Bookings";
import "./payment.css";

export type Receipt = {
  reference: string;
  currency: "INR";
  status: "paid" | "refunded" | "deposit_returned";
  amount: number;
  paidAt: string;
  refundedAmount: number;
  refundedAt?: string;
};
const titles = {
  paid: "Paid",
  refunded: "Fully refunded",
  deposit_returned: "Deposit returned",
};
const stamp = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }) + " IST";
const balance = (r: Receipt) =>
  money(Math.round((r.amount - r.refundedAmount) * 100) / 100);

function download(b: Booking, r: Receipt) {
  const lines = [
    "IndustryShare | DEMO RECEIPT | No real money transferred",
    r.reference,
    "Booking " + b._id,
    b.resource?.name ?? "Equipment",
    b.startDate + " to " + b.endDate,
    "Status " + titles[r.status],
    "Paid " + stamp(r.paidAt),
    "Rental " + money(b.cost.rent),
    "Operator " + money(b.cost.operatorFee),
    "Delivery " + money(b.cost.deliveryFee),
    "Deposit " + money(b.cost.deposit),
    "Paid amount " + money(r.amount),
    "Refund " + money(r.refundedAmount),
    r.refundedAt ? "Returned " + stamp(r.refundedAt) : "",
    "Net paid " + balance(r),
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" }),
  );
  link.download = r.reference + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Payment({
  booking: b,
  org,
  incoming,
  refresh,
}: {
  booking: Booking;
  org: string;
  incoming: boolean;
  refresh: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [result, setResult] = useState<{
    created: boolean;
    payment: Receipt;
  }>();
  const [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  const receipt = result?.payment ?? b.demoPayment;
  const canPay =
    !incoming &&
    !receipt &&
    b.status === "confirmed" &&
    ["upcoming", "in_progress"].includes(b.phase);
  if (!receipt && !canPay)
    return b.status === "confirmed" ? (
      <div className="payBar">No demo payment recorded</div>
    ) : null;

  async function pay() {
    if (pending.current || !canPay) return;
    pending.current = true;
    setBusy(true);
    warn("");
    try {
      const response = await api<{
        demo: boolean;
        created: boolean;
        payment: Receipt;
      }>("/bookings/organization/" + org + "/" + b._id + "/demo-payment", {});
      if (!response.demo || !response.payment?.reference)
        throw Error(
          "Payment could not be verified. Close and refresh your bookings.",
        );
      setResult(response);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const c = b.cost;
  return (
    <div className="payBar">
      <span className={receipt ? "paidTag" : ""}>
        {receipt ? titles[receipt.status] + " · Demo" : "Demo payment due"}
      </span>
      <button
        type="button"
        className={receipt ? "" : "btn"}
        onClick={() => {
          warn("");
          dialog.current?.showModal();
        }}
      >
        {receipt ? (
          <>
            <ReceiptText size={17} />
            View receipt
          </>
        ) : (
          <>
            <CreditCard size={18} />
            Pay now · {money(c.total)}
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        className="payDialog"
        aria-label="Demo payment"
        onCancel={(e) => {
          if (pending.current) e.preventDefault();
        }}
        onClose={() => {
          if (result || error) refresh();
        }}
      >
        <div className="payHead">
          <small>IndustryShare · Demo only</small>
          <button
            className="plain"
            aria-label="Close payment"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="payBody">
          {receipt && (
            <div className="paidTag">
              <CheckCircle2 size={17} />
              {titles[receipt.status]}
            </div>
          )}
          <h3>{receipt ? "Payment receipt" : "Confirm demo payment"}</h3>
          <b>{b.resource?.name ?? "Equipment"}</b>
          <div>
            {b.startDate} – {b.endDate}
          </div>
          <dl className="charges">
            <div>
              <dt>Rental · {c.days} days</dt>
              <dd>{money(c.rent)}</dd>
            </div>
            <div>
              <dt>Operator and delivery</dt>
              <dd>{money(c.operatorFee + c.deliveryFee)}</dd>
            </div>
            <div>
              <dt>Security deposit</dt>
              <dd>{money(c.deposit)}</dd>
            </div>
            {receipt && (
              <>
                <div>
                  <dt>Paid</dt>
                  <dd>{money(receipt.amount)}</dd>
                </div>
                <div>
                  <dt>Refunded</dt>
                  <dd>{money(receipt.refundedAmount)}</dd>
                </div>
              </>
            )}
            <div>
              <dt>{receipt ? "Net paid" : "Total"}</dt>
              <dd>{receipt ? balance(receipt) : money(c.total)}</dd>
            </div>
          </dl>
          {receipt && (
            <div className="payMeta">
              Paid · {stamp(receipt.paidAt)}
              <br />
              {receipt.refundedAt && (
                <>
                  Refund · {stamp(receipt.refundedAt)}
                  <br />
                </>
              )}
              Reference · {receipt.reference}
              <br />
              Booking · {b._id}
            </div>
          )}
          {result && (
            <p role="status">
              {result.created
                ? "Demo payment recorded."
                : "Existing receipt retrieved. No duplicate payment."}
            </p>
          )}
          <p>No real money moves in this demo.</p>
          {error && <p role="alert">{error}</p>}
          {receipt ? (
            <button className="btn dark" onClick={() => download(b, receipt)}>
              <Download size={17} />
              Download receipt
            </button>
          ) : (
            <button className="btn" disabled={busy} onClick={pay}>
              {busy ? "Processing…" : "Confirm demo payment"}
            </button>
          )}
        </div>
      </dialog>
    </div>
  );
}
