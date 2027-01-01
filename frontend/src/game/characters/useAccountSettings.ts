import { useEffect, useRef, useState } from "react";
import { alphaSession, type AlphaSession, type RosterAccountSession } from "../../net/stagingAccount";
import { useSocialStore } from "../../store/social/socialStore";


type Feedback = { message: string; inviteUrl?: string; error?: boolean };
export type FormKind = keyof typeof forms;
export const forms = {
  email: { endpoint: "account/email-request", submit: "Request email change", fallback: "Email change requested." },
  invite: { endpoint: "testers/invite", submit: "Create invite", fallback: "Invitation created." },
  delete: { endpoint: "account/delete-request", submit: "Request profile deletion", fallback: "Deletion request submitted for review." },
} as const;

export function useAccountSettings(accountSession?: RosterAccountSession) {
  const staging = useSocialStore(s => s.stagingSignIn);
  const owner = useSocialStore(s => s.view?.profile.id);
  const reader = staging && accountSession?.owner === owner ? accountSession : undefined;
  const [session, setSession] = useState<AlphaSession | undefined>(() => reader?.peek());
  const retryRead = useRef<() => void>(undefined);
  const [reading, setReading] = useState(Boolean(staging && owner && !reader?.peek()));
  const [unavailable, setUnavailable] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const generation = useRef(0);
  const pending = useRef(false);

  useEffect(() => {
    const token = ++generation.current;
    pending.current = false;
    setSession(reader?.peek());
    setUnavailable("");
    setReading(false);
    setBusy(false);
    setFeedback(undefined);
    if (staging && owner) {
      let latestRead = 0;
      const load = () => {
        const read = ++latestRead;
        setReading(!reader?.peek());
        setUnavailable("");
        void (reader ? reader.read() : alphaSession(owner)).then(value => {
          if (generation.current === token && latestRead === read) { setSession(value); setReading(false); }
        }).catch(error => {
          if (generation.current === token && latestRead === read) {
            setSession(undefined);
            setReading(false);
            setUnavailable(error instanceof Error ? error.message : "Account service unavailable.");
          }
        });
      };
      load();
      // The authenticator setup lives in the existing secure account portal.
      // Read the confirmed factor and permissions when the player returns.
      const refresh = () => { reader?.expire(); load(); };
      retryRead.current = refresh;
      window.addEventListener("focus", refresh);
      return () => { generation.current = token + 1; retryRead.current = undefined; window.removeEventListener("focus", refresh); };
    }
    return () => { generation.current = token + 1; };
  }, [staging, owner, reader]);

  async function run(task: () => Promise<Feedback | void>) {
    if (pending.current) return;
    const token = generation.current;
    pending.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const result = await task();
      if (result && generation.current === token) setFeedback(result);
    } catch (error) {
      if (generation.current === token) setFeedback({ error: true, message: error instanceof Error ? error.message : "Request failed." });
    } finally {
      if (generation.current === token) { pending.current = false; setBusy(false); }
    }
  }
  return { staging, owner, session: staging ? session : undefined, reading, unavailable, busy, feedback, run, retry: () => retryRead.current?.(), clearFeedback: () => setFeedback(undefined) };
}
export type AccountSettings = ReturnType<typeof useAccountSettings>;

export function maskAccountEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at > 0 ? Array.from(email)[0] + "•••" + email.slice(at) : "•••";
}
