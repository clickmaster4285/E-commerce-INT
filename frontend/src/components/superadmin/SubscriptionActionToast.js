"use client";

import { useState } from "react";
import { toast } from "sonner";

export const showSubscriptionActionToast = (props) =>
  toast.custom((toastId) => <SubscriptionActionToast toastId={toastId} {...props} />, { duration: Infinity });

function SubscriptionActionToast({ toastId, title, description, inputLabel, inputType = "text", initialValue = "", confirmLabel = "Confirm", danger = false, onConfirm }) {
  const [value, setValue] = useState(initialValue);
  const submit = (event) => {
    event.preventDefault();
    toast.dismiss(toastId);
    onConfirm(value);
  };

  return (
    <form onSubmit={submit} className="w-[min(420px,calc(100vw-32px))] rounded-xl border border-line bg-card p-4 text-fg shadow-xl">
      <div className="text-sm font-semibold">{title}</div>
      <p className="mt-1 text-xs leading-5 text-fg-muted">{description}</p>
      {inputLabel && <label className="mt-3 block text-xs font-medium text-fg">{inputLabel}<input autoFocus type={inputType} min={inputType === "number" ? "1" : undefined} max={inputType === "number" ? "3650" : undefined} step={inputType === "number" ? "1" : undefined} value={value} onChange={(event) => setValue(event.target.value)} className="sa-input mt-1.5" /></label>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={() => toast.dismiss(toastId)} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-fg hover:bg-subtle">Cancel</button>
        <button type="submit" className={`rounded-lg px-3 py-2 text-xs font-semibold text-white ${danger ? "bg-danger hover:brightness-95" : "bg-accent hover:brightness-95"}`}>{confirmLabel}</button>
      </div>
    </form>
  );
}
