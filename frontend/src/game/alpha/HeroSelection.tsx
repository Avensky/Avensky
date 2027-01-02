import { LEAVE_WORLD } from "../../net/worldMembership";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { useConnectionView } from "../../store/session/networkViews";
import {useScoreboardStore} from '../../store/hud/scoreboardStore';
import { unavailableHeroes } from "./heroAvailability";
import { useCallback, useEffect, useRef, useState } from "react";
import { ControllerAction } from "../../components/controller";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import {
  useAlphaStore,
  HEROES,
  isMatchMode,
  isPlannedMode,
  canonicalGameMode,
  modeTeamSize,
} from "../../store/alpha/alphaStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useUIStore } from "../../store/menus/uiStore";
import { cancelSessionMode, requestSocial, selectSessionHero } from "../../net/socialClient";
import { useSelectionNavigation } from "./useSelectionNavigation";
import { navigateFormRows } from "../social/formRows";
import type { MenuAction } from "../../controls/inputRouting";
import { deploySelectedHero } from "./sessionActions";
import {SelectionFooter} from './SelectionChrome';
import {SceneTabHeader} from "../../components/menus/SceneTabHeader";
import { HeroRoster } from "./HeroRoster";
import type { VehicleFilter } from "./vehicleDirectory";
import { careerFilters, vehicleHeaderTabs, heroMatchesFilter } from "./heroRoleFilters";
import { PreMatchTeamPreview } from "../stats/PreMatchTeamPreview";
import { LobbyChat } from "./LobbyChat";
import { PreviewZoom } from "../preview/PreviewZoom";
import { PLAYER_ONBOARDING } from "../welcome/config";
import "./heroSelection.css";
export function HeroSelection({ overlay = false }: { overlay?: boolean } = {}) {
  const inspecting=useScoreboardStore(s=>s.held||s.pinned);
  const selectedMode = useAlphaStore((s) => s.mode),
    selectedTeamSize=useAlphaStore(s=>s.teamSize),
    heroId = useAlphaStore((s) => s.hero),
    previewId = useAlphaStore((s) => s.previewHero);
  const view = useSocialStore((s) => s.view),
    connected = useConnectionView(s => s.connected),
    world = useConnectionView(s => s.worldName);
  const active = view?.alpha?.active;
  const mode = overlay && active ? active.mode : selectedMode;
  const [role, setRole] = useState<VehicleFilter>("all");
  const setStatus = useScreenNotice();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false),
    root = useRef<HTMLElement>(null);
  const inMode = !!active&&canonicalGameMode(active.mode)===canonicalGameMode(mode)&&(!isMatchMode(mode)||modeTeamSize(active.mode,active.team_size)===selectedTeamSize||overlay);
  const planned = isPlannedMode(mode);
  const match = isMatchMode(mode);
  const matchHeader = match && !overlay;
  const pressOwner = useMenuPressOwner();
  const allowBoats=!match && !planned;
  useEffect(() => { if (!allowBoats && role === "sea") setRole("all"); }, [allowBoats, role]);
  const confirmedTeam = match && inMode && (active?.team === "red" || active?.team === "blue")
    ? active.team : undefined;
  const customWorld = Boolean(world && !active);
  // Hydrate an existing pick once per admission, including reconnect/refresh.
  // Replaceable lobby views can trail request acknowledgements; an old view
  // must not overwrite a newer local preview or restore a choice after Back.
  useEffect(() => {
    if (!inMode || !active || useAlphaStore.getState().selectionInitialized)
      return;
    if (active.hero) useAlphaStore.getState().chooseHero(active.hero);
    else useAlphaStore.setState({ selectionInitialized: true });
  }, [inMode, active]);
  const remembered = useRef(new WeakMap<HTMLElement, number>());
  const filter = useCallback((next: VehicleFilter) => {
    if (pending.current) return;
    setRole(next);

  }, []);
  const tab = useCallback(
    (step: number) => {
      const filters=careerFilters(allowBoats);
      filter(
        filters[
          (filters.findIndex(item=>item===role) + step + filters.length) %
            filters.length
        ],
      );
    },
    [filter, role, allowBoats],
  );
  const direction = useCallback((action: MenuAction) => {
    if (pending.current || !root.current) return;
    navigateFormRows(
      root.current,
      document.activeElement as HTMLElement,
      action,
      remembered.current,
    );
  }, []);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const id = useAlphaStore.getState().previewHero;
    if (id)
      root.current
        ?.querySelector<HTMLElement>(`[data-hero="${id}"]`)
        ?.focus({ preventScroll: true });
  }, [role]);
  const back = useCallback(async () => {
    if (pending.current) return;
    if (overlay) {
      useUIStore.getState().backToParentMenu();
      return;
    }
    const selection = useAlphaStore.getState();
    const current = useSocialStore.getState().view?.alpha?.active;
    if (selection.hero || selection.previewHero) {
      pending.current = true;
      setBusy(true);
      try {
        if (selection.hero && current)
          await selectSessionHero("");
        selection.clearHero();
        setStatus("");
        root.current?.focus({ preventScroll: true });
      } catch (error) {
        setStatus((error as Error).message);
      } finally {
        pending.current = false;
        setBusy(false);
      }
      return;
    }
    const parent = useUIStore.getState().heroSelectionParent;
    if (
      !useNetworkStore.getState().connected ||
      (parent !== "main" && !current && !useNetworkStore.getState().worldName)
    ) {
      useUIStore.getState().setScreen(parent);
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      if (parent === "main") await requestSocial(LEAVE_WORLD);
      else await cancelSessionMode();
      useUIStore.getState().setScreen(parent);
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [overlay, setStatus]);
  const choose = useCallback(
    async (id: string) => {
      if (pending.current || planned) return;
      if ((!connected || !view || (!inMode && !customWorld)))
        return;
      const hero = HEROES.find((h) => h.id === id);
      if (!hero) return;
      const unavailable = unavailableHeroes(useSocialStore.getState().view?.alpha, mode, useSocialStore.getState().view?.profile.id);
      if (unavailable[id]) { setStatus(unavailable[id]); return; }
      pending.current = true;
      setBusy(true);
      setStatus("");
      try {
        const state = useAlphaStore.getState();
        if (state.hero === id) {
          // The second A applies only to the exact confirmed preview. Changing
          // focus never deploys an older locked hero behind a different model.
          if (overlay) useUIStore.getState().closeOverlay();
          else if (inMode || customWorld) await deploySelectedHero();
          else throw Error("Return to mode selection to find a server first.");
        } else {
          if (inMode) await selectSessionHero(id);
          useAlphaStore.getState().chooseHero(id);
          setStatus("");
        }
      } catch (error) {
        setStatus((error as Error).message);
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [planned, customWorld, overlay, inMode, connected, view, mode, setStatus],
  );
  const confirm = useCallback(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active?.matches(".hero-preview-zoom button") && root.current?.contains(active)) {
      active.click();
      return;
    }
    const focused = active?.closest<HTMLElement>("[data-hero]");
    const id = focused?.dataset.hero ??
      HEROES.find(candidate => candidate.id === useAlphaStore.getState().previewHero && heroMatchesFilter(candidate, role, allowBoats))?.id ??
      HEROES.find((candidate) => heroMatchesFilter(candidate, role, allowBoats))?.id;
    if (!id) return;
    void choose(id);
  }, [choose, role, allowBoats]);
  useSelectionNavigation(root, { confirm, back, direction, tab });
  const selected = HEROES.find((h) => h.id === previewId);
  return (
    <section
      {...pressOwner}
      ref={root}
      inert={inspecting}
      className="game-ui menu-surface alpha-selection hero-selection"
      data-controller-form
      data-controller-rows
      tabIndex={-1}
      aria-label={overlay ? "Change hero" : "Hero selection"}
      style={overlay ? { zIndex: 50, background:"transparent", backdropFilter:"none" } : undefined}
    >
      <SceneTabHeader
        title="HEROES"
        compact
        titleTeam={confirmedTeam}
        character={{readOnly: PLAYER_ONBOARDING || matchHeader || overlay}}
        showProgress={matchHeader}
        tabs={vehicleHeaderTabs(careerFilters(allowBoats))}
        tablistClassName="hero-pick-tabs"
        activeTab={role}
        onTabChange={next => filter(next as VehicleFilter)}
        idPrefix="hero-selection-role"
        panelId="hero-role-panel"
        busy={busy}
        backAction={{ onClick: back, disabled: busy }}
      />
      <div className="hero-selection-stage hero-picker-stage" data-hero-filter={role} id="hero-role-panel" role="tabpanel" aria-labelledby={"hero-selection-role-tab-"+role}>
        {(!match || inMode || overlay) && (
          <HeroRoster
            showFilters={false}
            selected={heroId}
            filter={role}
            allowBoats={allowBoats}
            busy={busy}
            onFilter={filter}
            unavailable={unavailableHeroes(view?.alpha, mode, view?.profile.id)}
            onChoose={(id) => void choose(id)}
          />
        )}
        <div className="hero-picker-scene">
          <div className="hero-picker-preview">
            <section className="hero-summary" aria-label="Selected hero" data-role={selected?.role}>
              <small>{selected?.role.toUpperCase() ?? "CHOOSE YOUR HERO"}</small>
              <h2>{selected?.name ?? "AWAITING PICK"}</h2>
            </section>
            <div className="hero-chat-panel">
              <LobbyChat />
            </div>
            {!overlay && (heroId || mode === "sandbox") && <PreviewZoom />}
          </div>
        </div>
        {match && inMode && !overlay && <PreMatchTeamPreview key={`${active.world_id}:${mode}`} view={view} selectedHero={heroId}/>}
      </div>
      <SelectionFooter chat hasPrimaryAction backAction={{ onClick: back, disabled: busy }}>
        <ControllerAction button="A"
          type="button"
          className="menu-control  alpha-deploy"
          tabIndex={-1}
          disabled={
            busy ||
            planned ||
            ((!connected || !view || (!inMode && !customWorld)))
          }
          onClick={confirm}
        >

          {busy
            ? "PLEASE WAIT…"
            : planned
              ? "COMING LATER"
              : !heroId || heroId !== previewId
                ? "SELECT HERO"
                  : overlay
                    ? "RETURN TO GAME"
                    : inMode || customWorld
                      ? "DEPLOY"
                      : "CHOOSE A HERO"}
        </ControllerAction>
      </SelectionFooter>
    </section>
  );
}
