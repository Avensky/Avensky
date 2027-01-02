import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { formatCharacterName } from "../characters/characterName";
import {MenuTabButton} from "../../components/menus/MenuTabButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { useAlphaStore } from "../../store/alpha/alphaStore";
import { selectActiveCharacterName, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { useUIStore } from "../../store/menus/uiStore";
import {
  useTextKeyboardStore,
  type KeyboardAssist,
} from "../../store/text/keyboardStore";
import { DISPLAY_NAME_LIMIT, identifySocial, refreshSocial, renamePlayer, requestSocial } from "../../net/socialClient";
import { AssistedInput } from "../../components/text/AssistedInput";
import {MenuFrame,MenuFrameHeader,MenuFrameFooter} from "../../components/menus/MenuFrame";
import {useAngledMenuHeader} from "../../components/menus/useAngledMenuHeader";
import {ControllerAction} from "../../components/controller";
import {isTypingTarget} from "../../controls/inputRouting";
import { trapMenuFocus } from "../../components/menus/menuFocus";
import { ContactsPage } from "./ContactsPage";
import { PairReview } from "./PairReview";
import { CharacterRosterEditor } from "./CharacterRosterEditor";
import { MainMenuProfile } from "../menus/MainMenuProfile";
import { WorldsPage } from "./WorldsPage";
import { TeammatesPage, GroupsPage } from "./PeoplePages";
import { InvitationsPage } from "./InvitationsPage";
import { useFormNavigation } from "./useFormNavigation";
import { PendingForm } from "../../components/menus/PendingForm";
import "./social.css";

const TABS = ["WORLDS", "TEAMMATES", "GROUPS", "INVITES", "CONTACTS", "PROFILE"] as const;

function ProfilePage({
  name,
  namedCharacter,
  code,
  available,
  onSave,
  onRetry,
  onNew,
}: {
  name: string;
  namedCharacter: boolean;
  code?: string;
  available: boolean;
  onSave: (name: string) => Promise<unknown>;
  onRetry: () => void;
  onNew: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name),
    [confirmNew, setConfirmNew] = useState(false);
  const mode = useTextKeyboardStore((s) => s.mode);
  return (
    <div className="social-grid">
      <section className="social-card">
        <h2>YOUR PLAYER PROFILE</h2>
        {namedCharacter ? <p>{formatCharacterName(name)}</p> : <PendingForm
          pendingLabel="Saving player name…" onSubmit={() => onSave(draft)}>
          <AssistedInput
            label="PLAYER NAME"
            value={draft}
            onChange={setDraft}
            maxLength={DISPLAY_NAME_LIMIT * 2}
          />
          <button type="submit" className="menu-control" disabled={!available}>
            SAVE PLAYER NAME
          </button>
        </PendingForm>}
        {code && (
          <>
            <p>YOUR PLAYER CODE</p>
            <p className="social-code">{code}</p>
            <p className="social-hint">
              Give this code to a teammate so they can send you a request.
            </p>
          </>
        )}
        {!code && (
          <button
            type="button"
            className="menu-control"
            disabled={!available}
            onClick={onRetry}
          >
            RETRY SAVED PROFILE
          </button>
        )}
        {!code &&
          (confirmNew ? (
            <>
              <p className="social-hint">
                Create a fresh profile on this server? This replaces the
                unavailable profile key saved on this device.
              </p>
              <button
                type="button"
                className="menu-control"
                onClick={() => {
                  onNew(draft);
                  setConfirmNew(false);
                }}
              >
                CONFIRM NEW PROFILE
              </button>
              <button
                type="button"
                className="menu-control"
                onClick={() => setConfirmNew(false)}
              >
                CANCEL
              </button>
            </>
          ) : (
            <button
              type="button"
              className="menu-control"
              disabled={!available}
              onClick={() => setConfirmNew(true)}
            >
              NEW DEVICE PROFILE
            </button>
          ))}
      </section>
      <section className="social-card">
        <h2>TEXT ENTRY</h2>
        <label>
          KEYBOARD ASSIST
          <select
            aria-label="KEYBOARD ASSIST"
            value={mode}
            onChange={(event) =>
              useTextKeyboardStore
                .getState()
                .setMode(event.currentTarget.value as KeyboardAssist)
            }
          >
            <option value="auto">AUTO</option>
            <option value="on">ON</option>
            <option value="off">OFF</option>
          </select>
        </label>
        <p className="social-hint">
          Auto offers an on-screen keyboard until you type with a physical
          keyboard. The KEYBOARD button is always available for controller
          entry.
        </p>
        <p className="social-hint">
          Your profile and groups are saved on this server. Your device keeps
          its private sign-in key. Passwords you enter here are not saved in
          your browser.
        </p>
      </section>
    </div>
  );
}

export function SocialPanel() {
  const angled = useAngledMenuHeader();
  const loading = useUIStore((s) => s.isModeLoading);
  const menuWorlds = useUIStore(s => s.screen === "social" && !s.overlay);
  const openModes = (practice: boolean) => {
    const alpha = useAlphaStore.getState();
    alpha.chooseMode(practice ? "sandbox" : alpha.lastMatchMode);
    useUIStore.getState().setScreen("mode_select");
  };
  const speaker = useSocialStore(selectActiveCharacterName);
  const personality = useSocialStore(s => selectEquippedCharacter(s)?.appearance?.personality);
  const view = useSocialStore((s) => s.view),
    available = useSocialStore((s) => s.available),
    connectionMessage = useSocialStore((s) => s.message);
  const [tab, setTab] = useState<(typeof TABS)[number]>("WORLDS"),
    [busy, setBusy] = useState(false);
  const root = useRef<HTMLElement>(null);
  const inFlight = useRef(false);
  const setStatus = useScreenNotice();
  const back = useCallback(() => useUIStore.getState().backToParentMenu(), []);
  const cycle = useCallback(
    (direction: number) =>
      setTab(
        (current) =>
          TABS[(TABS.indexOf(current) + direction + TABS.length) % TABS.length],
      ),
    [],
  );
  useFormNavigation(root, back, cycle);
  useEffect(() => {
    const button=root.current?.querySelector<HTMLElement>(`[data-social-tab="${tab}"]`);
    button?.focus({preventScroll:true});
    button?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }, [angled, tab]);
  const run = async (
    task: () => Promise<Record<string, unknown> | void>,
    success: string,
  ) => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    setStatus("WORKING…");
    try {
      const result = await task();
      setStatus(
        typeof result?.invited === "number"
          ? `${result.invited} WORLD INVITATION(S) SENT`
          : success,
      );
      return result ?? {};
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The request failed.");
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const command = (
    action: string,
    fields: Record<string, unknown> = {},
    success = "Saved",
  ) => run(() => requestSocial(action, fields), success);
  const incoming = view
    ? view.requests.filter((request) => request.incoming).length +
      view.groups.filter((group) => !group.joined).length +
      view.world_invites.length
    : 0;
  const navigation = (
    <nav className={angled ? "angled-header-tabs" : "social-tabs menu-frame-tabs"} role="tablist" aria-label="Worlds and social sections">
      {TABS.map((value) => (
        <MenuTabButton
          selected={tab === value}
          angled={angled}
          data-social-tab={value}
          key={value}
          onClick={() => setTab(value)}
        >
          {value}
          {value === "INVITES" && incoming > 0 ? ` (${incoming})` : ""}
        </MenuTabButton>
      ))}
    </nav>
  );
  return (
    <div className="game-ui menu-surface social-overlay">
      <MenuFrame
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-labelledby="social-title"
        data-controller-form
        className="social-panel"
        onKeyDown={event=>{
          trapMenuFocus(event);
          // The keyboard counterpart to the footer's Xbox X action never
          // intercepts text entry, assisted keyboards or modified shortcuts.
          if(event.defaultPrevented||event.repeat||event.code!=="KeyX"||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||isTypingTarget(event.target)||useTextKeyboardStore.getState().session||useUIStore.getState().isModeLoading)return;
          event.preventDefault();event.stopPropagation();
          root.current?.querySelector<HTMLButtonElement>('[data-social-refresh]:not(:disabled)')?.click();
        }}
      >
        <MenuFrameHeader title="SOCIAL" titleId="social-title" eyebrow="" compact={angled} backAction={{ onClick: back }}
          showProgress className={angled ? "angled-tab-header" : undefined}>
          {angled && navigation}
        </MenuFrameHeader>
        {view && (
          <p className="social-server-budget">
            {view.limits.active_worlds}/{view.limits.max_active_worlds} ACTIVE
            WORLDS · {view.limits.active_players}/{view.limits.max_players}{" "}
            ACTIVE PLAYERS
          </p>
        )}
        {!angled && navigation}
        <div className="social-scroll menu-frame-content">
          <fieldset disabled={busy} className="social-body" aria-busy={busy}>
            {menuWorlds && tab === "WORLDS" && <div className="social-actions" data-controller-row>
              <GameButton variant="menu" disabled={busy} onPress={() => openModes(false)}>Find a match</GameButton>
              <GameButton variant="menu" disabled={busy} onPress={() => openModes(true)}>Practice</GameButton>
            </div>}
            {view && tab === "WORLDS" && (
              <WorldsPage view={view} command={command} onStatus={setStatus} />
            )}
            {view && tab === "TEAMMATES" && (
              <TeammatesPage view={view} command={command} />
            )}
            {view && tab === "GROUPS" && (
              <GroupsPage view={view} command={command} />
            )}
            {view && tab === "INVITES" && (
              <InvitationsPage view={view} command={command} />
            )}
            {tab === "CONTACTS" && (view?.profile.active_character_id ?
              <ContactsPage key={JSON.stringify([view.profile.id, view.profile.active_character_id])}
                command={command} busy={busy} owner={view.profile.id} slot={view.profile.active_character_id} speaker={speaker ?? "You"} personality={personality} />
              : <p className="social-hint">Select a character to talk to harbor contacts.</p>)}
            {menuWorlds && tab === "PROFILE" && <MainMenuProfile />}
            {available && view?.permissions?.game_master && tab === "PROFILE" && (
              <PairReview key={view.profile.id} command={command} busy={busy} />
            )}
            {view?.permissions?.edit_characters && tab === "PROFILE" && (
              <CharacterRosterEditor key={view.profile.id} overrides={view.roster ?? []} command={command} />
            )}
            {((!view && tab !== "CONTACTS") || tab === "PROFILE") && (
              <ProfilePage
                key={view?.profile.active_character_id ?? view?.profile.id ?? "unavailable"}
                name={view?.profile.name ?? "DRIVER"}
                namedCharacter={Boolean(view?.profile.active_character_id)}
                code={view?.profile.id}
                available={available}
                onSave={(name) =>
                  view
                    ? run(() => renamePlayer(name), "Player name saved")
                    : run(() => identifySocial(name), "Player profile ready")
                }
                onRetry={() =>
                  void run(() => identifySocial(), "Player profile restored")
                }
                onNew={(name) =>
                  void run(
                    () => identifySocial(name, true),
                    "New player profile created",
                  )
                }
              />
            )}
          </fieldset>
        </div>
        <MenuFrameFooter className="social-footer" status={!available ? connectionMessage : undefined} backAction={{ onClick: back }}>
          <ControllerAction
            button="X"
            keyboard="X"
            className="menu-control"
            data-social-refresh
            aria-label="Refresh worlds and social"
            disabled={busy || !available || loading}
            onClick={() => void run(refreshSocial, "Refreshed")}
          >
            REFRESH
          </ControllerAction>
        </MenuFrameFooter>
      </MenuFrame>
    </div>
  );
}
