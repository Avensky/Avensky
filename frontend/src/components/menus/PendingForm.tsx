import { useRef, useState, type ComponentPropsWithoutRef, type FormEvent } from "react";
import { MenuLoadingStatus } from "./MenuLoadingStatus";

type Props = Omit<ComponentPropsWithoutRef<"form">, "onSubmit"> & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<unknown>;
  pendingLabel?: string;
};

/** Preserve submitted controls for retry, but do not show or activate them while
 * the request is pending. The ref closes the same-frame duplicate-submit gap. */
export function PendingForm({ onSubmit, pendingLabel = "Sending request…", children, hidden, style, ...props }: Props) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await onSubmit(event);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not submit the request. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <>
    <form {...props} onSubmit={submit} aria-busy={busy} hidden={busy || hidden}
      style={busy ? { ...style, display: "none" } : style}>{children}</form>
    {busy && <MenuLoadingStatus>{pendingLabel}</MenuLoadingStatus>}
    {!busy && error && <p role="alert">{error}</p>}
  </>;
}
