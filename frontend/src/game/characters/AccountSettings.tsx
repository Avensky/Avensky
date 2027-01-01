import { forms, type AccountSettings, type FormKind } from "./useAccountSettings";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { useRef, type FormEvent, type ReactNode } from "react";
import { GameButton } from "../../components/GameButton";
import { alphaAction, openStagingAccount, type AlphaSession } from "../../net/stagingAccount";
import "./alphaAccountPanel.css";

export function AccountEditForm({ onSubmit, busy, children }: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; busy: boolean; children: ReactNode;
}) {
  return <form method="post" className="account-action-form" onSubmit={event => {
    if (busy) { event.preventDefault(); return; }
    onSubmit(event);
  }} aria-busy={busy} hidden={busy} style={busy ? { display: "none" } : undefined}
    onKeyDown={event => {
      if (event.key === "Enter" && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement) {
        event.preventDefault(); event.stopPropagation();
        if (!busy) event.currentTarget.requestSubmit();
      }
    }}>{children}</form>;
}

export function AccountSubmit({ label, busy }: { label: string; busy: boolean }) {
  const control = useRef<HTMLDivElement>(null);
  return <div data-controller-row>
    <GameButton ref={control} variant="menu" className="account-submit" disabled={busy}
      onPress={() => control.current?.closest("form")?.requestSubmit()}>{label}</GameButton>
  </div>;
}

export function AccountActionForm({ kind, settings }: { kind: FormKind; settings: AccountSettings }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings.session || (kind === "invite" && !settings.session.admin)) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    void settings.run(async () => {
      const result = await alphaAction(forms[kind].endpoint, fields, settings.owner);
      form.reset();
      return {
        message: result.message || (kind === "invite" && result.sent ? "Invitation sent." : forms[kind].fallback),
        inviteUrl: kind === "invite" ? result.url : undefined,
      };
    });
  }
  const label = kind === "invite" ? "Tester email" : kind === "email" ? "New email" : "Confirm your email";
  const emailField = kind === "invite" ? "email" : kind === "email" ? "newEmail" : "confirmEmail";
  return <AccountEditForm onSubmit={submit} busy={settings.busy}>
    {kind === "delete" && <small>An operator reviews your request before deleting your profile.</small>}
    <label data-controller-row>{label}
      <input type="email" name={emailField} autoComplete={kind === "email" ? "email" : "off"}
        autoCapitalize="none" spellCheck={false} maxLength={254} required disabled={settings.busy} />
    </label>
    {kind !== "invite" && <label data-controller-row>Current password
      <input type="password" name="password" autoComplete="current-password" maxLength={256} required disabled={settings.busy} />
    </label>}
    {kind === "email" && <small>Your current email stays active until the change is verified.</small>}
    <AccountSubmit label={forms[kind].submit} busy={settings.busy} />
  </AccountEditForm>;
}

export function AccountSecurity({ session }: { session: AlphaSession }) {
  const notify = useScreenNotice();
  return <div className="account-security">
    <p>Two-factor authentication is {session.hasMfa ? "enabled" : "off"}.</p>
    {!session.hasMfa && <div data-controller-row><GameButton variant="menu" className="account-submit" onPress={() =>
      void openStagingAccount("#two-factor").catch(() => notify("Could not open this account's security settings."))
    }>Set up authenticator</GameButton></div>}
  </div>;
}

function InvitationLink({ url }: { url: string }) {
  const field = useRef<HTMLInputElement>(null);
  const setMessage = useScreenNotice();
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Invite link copied.");
    } catch {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
      setMessage("Select Copy to copy the invitation link.");
    }
  }
  return <>
    <label className="account-invite-result" data-controller-row>Private invitation link
      <input ref={field} value={url} readOnly onFocus={event => event.currentTarget.select()} />
    </label>
    <div data-controller-row><GameButton variant="menu" className="account-submit" onPress={() => void copy()}>Copy invite link</GameButton></div>
  </>;
}

export function AccountFeedback({ settings }: { settings: AccountSettings }) {
  if (settings.busy) return <ScreenNotice message="Sending request…" />;
  const result = settings.feedback;
  if (!result) return null;
  return <>
    {result.error ? <p role="alert" className="alpha-account-response">{result.message}</p> : <ScreenNotice message={result.message} />}
    {settings.session?.admin && result.inviteUrl && <InvitationLink key={result.inviteUrl} url={result.inviteUrl} />}
  </>;
}
