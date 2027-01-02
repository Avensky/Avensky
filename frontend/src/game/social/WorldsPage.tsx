import { fleetSelection } from "../../net/fleetSelection";
import { ControllerAction } from "../../components/controller";
import { useAlphaStore } from "../../store/alpha/alphaStore";
import { enterStagingFleet } from "./launchGarageFleet";
import { useUIStore } from "../../store/menus/uiStore";
import { useEffect, useState } from "react";
import { AssistedInput } from "../../components/text/AssistedInput";
import { PendingForm } from "../../components/menus/PendingForm";
import { refreshInstalledWorlds, useWorldCatalog } from "../../store/selection/worldCatalog";
import { worldTemplateGroups } from "../../store/selection/worldTemplates";
import { enterWorld } from "./navigation";
import { inviteCodeFromUrl, worldInviteUrl } from "./invitationLinks";
import {
  useSocialStore,
  type SocialView,
  type SocialWorld,
} from "../../store/social/socialStore";
import type { SocialCommand } from "./types";
import { availableFleet, currentStagingMarina } from "./stagingFleet";
import { useNetworkStore } from "../../store/session/networkStore";

/** Joining reserves a slot and selects the saved world's authoritative map. */
export function WorldsPage({
  view,
  command,
  onStatus,
}: {
  view: SocialView;
  command: SocialCommand;
  onStatus: (message: string) => void;
}) {
  const [name, setName] = useState("MY WORLD"),
    [selectedMap, setMap] = useState("");
  const installed = useWorldCatalog(s=>s.maps);
  const [archive,setArchive] = useState(false);
  const regional = view.regional_world_id;
  const availableMaps = view.maps.filter(id=>installed.some(item=>item.id===id));
  useEffect(()=>{void refreshInstalledWorlds();},[]);
  const templateGroups = worldTemplateGroups(installed.filter(entry => view.maps.includes(entry.id)));
  const [showTestMaps, setShowTestMaps] = useState(false);
  const visibleGroups = templateGroups.filter(group => group.label !== "Archive" && (showTestMaps || group.label !== "Test maps"));
  const templates = visibleGroups.flatMap(group => group.maps);
  const map = templates.find(entry => entry.id === selectedMap)?.id ?? templates[0]?.id ?? "";
  const [password, setPassword] = useState(""),
    [listed, setListed] = useState(false),
    [capacity, setCapacity] = useState(10);
  const [tireThermals,setTireThermals] = useState(false);
  const [code, setCode] = useState(
      () =>
        useSocialStore.getState().entryCode ||
        inviteCodeFromUrl(window.location.href) ||
        "",
    ),
    [joinPassword, setJoinPassword] = useState("");
  const [selected, setSelected] = useState<SocialWorld | null>(null),
    [deleting, setDeleting] = useState<number | null>(null);
  const current = view.worlds.find(
    (world) => world.id === view.current_world_id,
  );
  const join = async (world?: SocialWorld) => {
    const target = world ?? selected;
    if (
      target?.locked &&
      target.owner_id !== view.profile.id &&
      selected?.id !== target.id
    ) {
      setSelected(target);
      setJoinPassword("");
      return;
    }
    const result = await command(
      "world_join",
      {
        ...(target ? { world_id: target.id } : { code: code.trim() }),
        password: joinPassword,
      },
      "World joined",
    );
    if (result) {
      setJoinPassword("");
      useSocialStore.setState({ entryCode: "" });
      if (!result.staging_marina) { enterWorld(result); return; }
      const fleet = availableFleet();
      const currentCraft = currentStagingMarina(view)?.id === result.world_id
        ? useNetworkStore.getState().getMe()?.vehicle_id : undefined;
      const first = fleet.find(craft => craft.id === currentCraft) ?? fleet.find(craft => craft.id === "stage-iolla") ?? fleet[0];
      if (!first) { onStatus("The fleet models are unavailable in this release."); return; }
      if (typeof result.world_id !== "number") { onStatus("The server did not confirm your marina."); return; }
      const [action, fields] = fleetSelection(result.world_id, first.id, { route: "marina" });
      const launched = await command(action, fields, "Fleet ready");
      if (launched && typeof result.map === "string") enterStagingFleet(result.map);
    }
  };
  const create = async () => {
    if(!map){onStatus("Select an installed world before creating a lobby.");return;}
    const created = await command(
      "world_create",
      { name, map, password, listed, max_players: capacity, tire_thermals:tireThermals },
      "World saved",
    );
    if (!created) return;
    setPassword("");
    const joined = await command(
      "world_join",
      { world_id: created.world_id },
      "World joined",
    );
    if (joined) enterWorld(joined);
  };
  const share = async (world: SocialWorld) => {
    if (!world.invite_code) return;
    const url = worldInviteUrl(window.location.href, world.invite_code);
    const canShare = typeof navigator.share === "function";
    try {
      if (canShare)
        await navigator.share({
          title: world.name,
          text: world.locked
            ? "Join my Avensky world. Ask me for the password."
            : "Join my Avensky world.",
          url,
        });
      else if (navigator.clipboard) await navigator.clipboard.writeText(url);
      else throw new Error("Clipboard unavailable");
      onStatus(canShare ? "Invite ready" : "Invite link copied");
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        onStatus(`Invite code: ${world.invite_code}`);
    }
  };
  return (
    <div className="social-grid">
      <section className="social-card">
        <h2>{current ? `CURRENT WORLD · ${current.name}` : "JOIN A WORLD"}</h2>
        {current && (
          <>
            <p>
              {current.players}/{current.max_players} PLAYERS ·{" "}
              {current.map.replaceAll("_", " ")}
            </p>
            {current.owner_id === view.profile.id && current.listed && <p>World ID · {current.id}</p>}
            <div className="social-actions">
              <ControllerAction button="A"
                type="button"
                className="menu-control"
                onClick={() => enterWorld({ map: current.map })}
              >
                CONTINUE TO GARAGE
              </ControllerAction>
              <button
                type="button"
                className="menu-control"
                onClick={() => void command("world_leave", {}, "World left")}
              >
                LEAVE WORLD
              </button>
            </div>
          </>
        )}
        <PendingForm pendingLabel="Joining world…" onSubmit={() => join()}>
          <AssistedInput
            label="WORLD INVITE CODE"
            value={code}
            onChange={(value) => {
              setCode(value);
              setSelected(null);
            }}
            maxLength={32}
            autoComplete="off"
            spellCheck={false}
          />
          <AssistedInput
            label="WORLD PASSWORD"
            type="password"
            value={joinPassword}
            onChange={setJoinPassword}
            maxLength={64}
            autoComplete="off"
          />
          {selected && (
            <p role="status">JOINING {selected.name} · ENTER ITS PASSWORD</p>
          )}
          <button type="submit" className="menu-control">
            {selected ? `JOIN ${selected.name}` : "JOIN BY CODE"}
          </button>
        </PendingForm>
        {current?.invite_code && (
          <>
            <p className="social-code">{current.invite_code}</p>
            <button
              type="button"
              className="menu-control"
              onClick={() => void share(current)}
            >
              COPY / SHARE WORLD INVITE
            </button>
            <p className="social-hint">
              Password-protected worlds still require their password.
            </p>
          </>
        )}
      </section>
      {regional == null && <section className="social-card">
        <h2>CREATE A WORLD</h2>
        <PendingForm pendingLabel="Creating and joining world…" onSubmit={() => create()}>
          <AssistedInput
            label="WORLD NAME"
            value={name}
            onChange={setName}
            maxLength={40}
          />
          <label>
            MAP
            <select
              aria-label="MAP"
              value={map}
              onChange={(event) => setMap(event.currentTarget.value)}
            >
              {visibleGroups.map(group => <optgroup key={group.label} label={group.label}>
                {group.maps.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </optgroup>)}
            </select>
          </label>
          {templateGroups.some(group => group.label === "Test maps") &&
            <button type="button" className="menu-control" aria-pressed={showTestMaps} onClick={() => setShowTestMaps(!showTestMaps)}>
              {showTestMaps ? "Hide test maps" : "Show test maps"}
            </button>}
          <div className="social-form-row">
            <label>
              PLAYER LIMIT
              <select
                aria-label="PLAYER LIMIT"
                value={capacity}
                onChange={(event) =>
                  setCapacity(Number(event.currentTarget.value))
                }
              >
                {[2, 4, 6, 8, 10].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>
            <label className="social-check">
              <input
                type="checkbox"
                checked={listed}
                onChange={(event) => setListed(event.currentTarget.checked)}
              />
              SHOW IN WORLD BROWSER
            </label>
          </div>
          <label className="social-check"><input type="checkbox" checked={tireThermals}
            onChange={event=>setTireThermals(event.currentTarget.checked)} /> TIRE HEAT, PRESSURE &amp; WEAR AFFECT GRIP</label>
          <AssistedInput
            label="PASSWORD · OPTIONAL"
            value={password}
            onChange={setPassword}
            type="password"
            maxLength={64}
            autoComplete="new-password"
          />
          <p className="social-hint">
            Unlisted worlds need an invite or code. Add a password for another
            access check.
          </p>
          <button type="submit" className="menu-control" disabled={!map}>
            CREATE & JOIN
          </button>
        </PendingForm>
      </section>}
      <section className="social-card social-wide">
        <h2>{regional == null ? "AVAILABLE & SAVED WORLDS" : "SAN DIEGO–BAJA"}</h2>
        {regional != null && view.worlds.some(w=>w.id!==regional && !w.mode) &&
          <button type="button" className="menu-control" aria-expanded={archive} onClick={()=>setArchive(!archive)}>
            {archive ? "Hide archived rooms" : "Show archived rooms"}
          </button>}
        <div className="social-world-list">
          {view.worlds.filter(world=>availableMaps.includes(world.map) && (regional == null || world.id === regional || (archive && !world.mode))).map((world) => (
            <article key={world.id}>
              <div>
                <strong>{world.name}</strong>
                <small>
                  {installed.find((entry) => entry.id === world.map)?.name ??
                    world.map}{" "}
                  · {world.players}/{world.max_players} ·{" "}
                  {world.active ? "ACTIVE" : "SLEEPING"} ·{" "}
                  {world.locked ? "PASSWORD" : "NO PASSWORD"} ·{" "}
                  {world.listed ? "LISTED" : "UNLISTED"}
                </small>
              </div>
              <div className="social-actions">
                <ControllerAction button="A"
                  type="button"
                  className="menu-control"
                  disabled={
                    world.id !== current?.id &&
                    world.players >= world.max_players
                  }
                  onClick={() =>
                    world.staging_marina ? void join(world) : world.id === current?.id
                      ? enterWorld({ map: world.map })
                      : world.mode
                        ? (useAlphaStore.getState().chooseMode(world.mode),
                          useUIStore.getState().setScreen("hero_select"))
                        : void join(world)
                  }
                >
                  {world.staging_marina ? "ENTER MARINA" : world.id === current?.id
                    ? "CONTINUE"
                    : world.mode
                      ? "OPEN LOBBY"
                      : "JOIN"}
                </ControllerAction>
                {world.invite_code && (
                  <button
                    type="button"
                    className="menu-control"
                    onClick={() => void share(world)}
                  >
                    INVITE LINK
                  </button>
                )}
                {view.permissions?.game_master && !world.staging_marina && !world.mode && world.listed && !world.locked && <>
                  <button type="button" className="menu-control" aria-pressed={!!world.mode_approved}
                    onClick={() => void command("world_approve", {world_id: world.id, enabled: !world.mode_approved},
                      world.mode_approved ? "Removed from game modes" : "Approved for game modes")}>
                    {world.mode_approved ? "Remove from game modes" : "Approve for game modes"}
                  </button>
                  <button type="button" className="menu-control" aria-pressed={view.main_world_id === world.id}
                    onClick={() => void command("world_set_main", {world_id:world.id, enabled:view.main_world_id !== world.id}, "Main world updated")}>
                    {view.main_world_id === world.id ? "Deselect main world" : "Set as main world"}
                  </button>
                </>}
                {(world.can_edit ?? (world.owner_id === view.profile.id)) && (
                  <>
                    <button type="button" className="menu-control" aria-pressed={!!world.tire_thermals}
                      onClick={()=>void command("world_tire_thermals",{world_id:world.id,enabled:!world.tire_thermals},"World handling updated")}>
                      TIRE HEAT, PRESSURE &amp; WEAR · {world.tire_thermals ? "ON" : "OFF"}
                    </button>
                    {world.id !== view.main_world_id && <>
                    <button
                      type="button"
                      className="menu-control"
                      onClick={() =>
                        void command(
                          "world_rotate_code",
                          { world_id: world.id },
                          "Old invite code replaced",
                        )
                      }
                    >
                      NEW CODE
                    </button>
                    {deleting === world.id ? (
                      <>
                        <button
                          type="button"
                          className="menu-control"
                          onClick={() =>
                            void command(
                              "world_delete",
                              { world_id: world.id },
                              "World deleted",
                            ).then(() => setDeleting(null))
                          }
                        >
                          CONFIRM DELETE
                        </button>
                        <button
                          type="button"
                          className="menu-control"
                          onClick={() => setDeleting(null)}
                        >
                          CANCEL
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="menu-control"
                        disabled={world.players > 0}
                        onClick={() => setDeleting(world.id)}
                      >
                        DELETE
                      </button>
                    )}</>}
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
        {!view.worlds.length && (
          <p>No saved worlds yet. Create one or enter an invite code.</p>
        )}
      </section>
    </div>
  );
}
