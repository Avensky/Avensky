import test from "node:test";
import assert from "node:assert/strict";
import { installedWorldCatalog } from "./fixtures/installedWorldCatalog.mjs";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment, useState, Profiler } from "react";
import { createRoot } from "react-dom/client";

test("social requests, world transitions and assisted text have independent owners", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: "http://localhost",
    pretendToBeVisual: true,
  });
  const old = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLSelectElement: dom.window.HTMLSelectElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};
  const server = await createServer({
    define: { "import.meta.env.VITE_OPEN_WORLD_ID": JSON.stringify("7") },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  const load = (path) => server.ssrLoadModule("/src/" + path);
  const root = createRoot(document.getElementById("root"));
  try {
    const { useTextKeyboardStore: keyboard, keyboardNeeded } = await load(
      "store/text/keyboardStore.ts",
    );
    const { AssistedInput } = await load("components/text/AssistedInput.tsx");
    const { OnScreenKeyboard } = await load(
      "components/text/OnScreenKeyboard.tsx",
    );
    const { routeMenuAction, canDrive } = await load(
      "controls/inputRouting.ts",
    );
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useNetworkStore: network } = await load(
      "store/session/networkStore.ts",
    );
    const { useSocialStore: social } = await load(
      "store/social/socialStore.ts",
    );
    const client = await load("net/socialClient.ts");
    await t.test("an explicit sign-out survives a concurrent check for an expired cookie", async () => {
      const { returnToStagingSignIn } = await load("net/stagingAccount.ts");
      const passive = Promise.withResolvers();
      const explicit = Promise.withResolvers();
      const calls = [];
      window.avenskyPortalNavigation = { showSignIn(revoke) {
        calls.push(revoke);
        return revoke ? explicit.promise : passive.promise;
      } };
      try {
        const checking = returnToStagingSignIn();
        const loggingOut = returnToStagingSignIn(true);
        passive.reject(new Error("The session is still active."));
        await assert.rejects(checking);
        explicit.resolve();
        await loggingOut;
        assert.deepEqual(calls, [false, true]);
        calls.length = 0;
        await Promise.all([returnToStagingSignIn(true), returnToStagingSignIn(), returnToStagingSignIn(true)]);
        assert.deepEqual(calls, [true]);
      } finally {
        delete window.avenskyPortalNavigation;
      }
    });
    const by = (label) => {
      const node = document.querySelector(`[aria-label="${label}"]`);
      assert.ok(node, label);
      return node;
    };
    const click = (label) => act(async () => by(label).click());
    const render = async (node) => {
      await act(async () => root.render(null));
      await act(async () => root.render(node));
    };
    const view = {
      profile: { id: "a".repeat(32), name: "Driver" },
      players: [],
      teammates: [],
      requests: [],
      groups: [],
      worlds: [],
      world_invites: [],
      current_world_id: null,
      limits: {
        active_worlds: 0,
        max_active_worlds: 1,
        active_players: 0,
        max_players: 10,
      },
      maps: ["road_precision"],
    };
    t.beforeEach(async () =>
      act(async () => {
        root.render(null);
        keyboard.setState({
          session: null,
          mode: "auto",
          hardwareObserved: false,
        });
        ui.setState({ screen: "social", overlay: null, isModeLoading: false });
      }),
    );

    await t.test(
      "auto uses observed physical typing and a manual override; text edits never persist passwords",
      async () => {
        assert.equal(keyboardNeeded("auto", false), true);
        assert.equal(keyboardNeeded("auto", true), false);
        assert.equal(keyboardNeeded("on", true), true);
        assert.equal(keyboardNeeded("off", false), false);
        function Field() {
          const [value, setValue] = useState("AB");
          return h(
            Fragment,
            null,
            h(AssistedInput, {
              label: "PRIVATE PASSWORD",
              type: "password",
              value,
              onChange: setValue,
              maxLength: 12,
            }),
            h(OnScreenKeyboard),
          );
        }
        await render(h(Field));
        const beforeStorage = localStorage.length;
        await click("PRIVATE PASSWORD");
        assert.ok(by("Keyboard: PRIVATE PASSWORD"));
        assert.equal(canDrive(), false);
        await click("Type Q");
        await click("Type A");
        assert.equal(by("PRIVATE PASSWORD").value, "ABQA");
        assert.equal(by("Masked password").textContent, "••••");
        assert.equal(localStorage.length, beforeStorage);
        await act(async () => routeMenuAction("back"));
        assert.equal(by("PRIVATE PASSWORD").value, "AB");
        assert.equal(keyboard.getState().session, null);
        await act(async () => keyboard.setState({ hardwareObserved: true }));
        await click("PRIVATE PASSWORD");
        assert.equal(keyboard.getState().session, null);
        await click("Open keyboard for PRIVATE PASSWORD");
        assert.ok(keyboard.getState().session);
        await act(async () => routeMenuAction("next_tab"));
        await act(async () => routeMenuAction("activate"));
        assert.equal(by("PRIVATE PASSWORD").value, "AB1");
        await click("DONE");
        assert.equal(keyboard.getState().session, null);
        assert.equal(by("PRIVATE PASSWORD").value, "AB1");
      },
    );
    await t.test(
      "keyboard page switches reset selection before activating a shorter row",
      async () => {
        function Field() {
          const [value, setValue] = useState("");
          return h(
            Fragment,
            null,
            h(AssistedInput, {
              label: "PLAYER NAME",
              value,
              onChange: setValue,
            }),
            h(OnScreenKeyboard),
          );
        }
        await render(h(Field));
        await click("PLAYER NAME");
        await act(async () => routeMenuAction("next_tab"));
        await click("Type ;");
        await act(async () => routeMenuAction("previous_tab"));
        await act(async () => routeMenuAction("activate"));
        assert.equal(by("PLAYER NAME").value, ";Q");
      },
    );
    await t.test("regional reads share a pending receipt only within the current connection and career", async () => {
      const { regionalInstallation } = await load("net/regionalInstallation.ts");
      const original = social.getState().view;
      const sent = [];
      const connect = () => client.setSocialConnection({
        readyState: WebSocket.OPEN, send: raw => sent.push(JSON.parse(raw)),
      });
      const reply = packet => client.receiveSocialResult({ request_id: packet.request_id, ok: true, data: { world_id: 7 } });
      connect();
      try {
        social.setState({ view });
        const surface = regionalInstallation(7, "v1");
        assert.equal(surface, regionalInstallation(7, "v1"));
        const chart = regionalInstallation(7, "v1", true);
        const next = regionalInstallation(7, "v2");
        const otherWorld = regionalInstallation(8, "v1");
        social.setState({ view: { ...view, profile: { ...view.profile, active_character_id: "two" } } });
        const career = regionalInstallation(7, "v1");
        assert.deepEqual(sent.map(p => [p.world_id, p.road_overview]), [
          [7, undefined], [7, true], [7, undefined], [8, undefined], [7, undefined],
        ]);
        sent.forEach(reply);
        await Promise.all([surface, chart, next, otherWorld, career]);
        const old = regionalInstallation(7, "v1");
        const rejected = assert.rejects(old, /connection closed/);
        connect();
        const fresh = regionalInstallation(7, "v1");
        await rejected;
        assert.equal(fresh, regionalInstallation(7, "v1"));
        assert.equal(sent.length, 7);
        reply(sent.at(-1));
        assert.deepEqual(await fresh, { world_id: 7 });
      } finally {
        client.setSocialConnection(null);
        social.setState({ view: original });
      }
    });
    await t.test("roadside status, righting and return preserve distinct server checks", async () => {
      const { requestRoadside } = await load("net/roadside.ts");
      const sent = [];
      client.setSocialConnection({ readyState: WebSocket.OPEN, send: text => sent.push(JSON.parse(text)) });
      try {
        assert.throws(() => requestRoadside(null, { command: "rejoin" }), /Reconnect/);
        assert.throws(() => requestRoadside(7, { command: "right", id: "" }), /offer/);
        const actions = [{ command: "status" }, { command: "right_status", target: "car" },
          { command: "right", id: "ticket" }, { command: "rejoin" }];
        for (const action of actions) {
          const result = requestRoadside(7, action);
          const { request_id, ...body } = sent.at(-1);
          assert.deepEqual(body, { type: "social_request", action: "roadside", world: 7, ...action });
          client.receiveSocialResult({ request_id, ok: true, data: {} });
          await result;
        }
        assert.equal(sent.length, actions.length);
        await assert.rejects(client.renamePlayer(" "), /1–24/);
        await assert.rejects(client.renamePlayer("a".repeat(25)), /1–24/);
        assert.equal(sent.length, actions.length, "invalid names never leave the client");
      } finally { client.setSocialConnection(null); }
    });
    await t.test(
      "request IDs resolve their own response and disconnect rejects pending work",
      async () => {
        const sent = [];
        const connection = {
          readyState: WebSocket.OPEN,
          send: (text) => sent.push(JSON.parse(text)),
        };
        client.setSocialConnection(connection);
        const one = client.requestSocial("world_create", {
          name: "Private",
          password: "secret",
        });
        const two = client.requestSocial("group_create", { name: "Crew" });
        client.receiveSocialResult({
          request_id: sent[1].request_id,
          ok: true,
          data: { group_id: "group" },
        });
        client.receiveSocialResult({
          request_id: sent[0].request_id,
          ok: false,
          message: "Full",
        });
        assert.deepEqual(await two, { group_id: "group" });
        await assert.rejects(one, /Full/);
        const pending = client.requestSocial("refresh");
        const rejected = assert.rejects(pending, /connection closed/);
        client.setSocialConnection(null);
        await rejected;
        assert.equal(
          Object.values(localStorage).some((value) =>
            String(value).includes("secret"),
          ),
          false,
        );
      },
    );
    await t.test(
      "device credentials are keyed by server and the social view contains no credential",
      async () => {
        const sent = [];
        client.setSocialConnection({
          readyState: WebSocket.OPEN,
          send: (text) => sent.push(JSON.parse(text)),
        });
        client.beginSocialSession("server-one");
        assert.equal(sent.length, 0, "fresh connections wait for a profile choice");
        const signingIn = client.signInDeviceProfile();
        client.receiveSocialResult({
          request_id: sent[0].request_id,
          ok: true,
          data: { profile_id: view.profile.id, token: "f".repeat(64) },
        });
        await act(async () => signingIn);
        assert.equal(
          JSON.parse(
            localStorage.getItem("avenlab-social-profile-v1:server-one"),
          ).token,
          "f".repeat(64),
        );
        client.receiveSocialState(view);
        assert.equal(social.getState().view.profile.name, "Driver");
        assert.equal("token" in social.getState().view.profile, false);
        client.setSocialConnection(null);
      },
    );
    await t.test("character deletion requires the owned slot and exact name, then adopts the confirmed roster", async () => {
      const sent = [];
      const connect = () => client.setSocialConnection({
        readyState: WebSocket.OPEN, send: text => sent.push(JSON.parse(text)),
      });
      const active = { id: "one", name: "Mara Vega", style: "neutral", level: 3 };
      const target = { id: "two", name: "D'Arcy West", style: "neutral", level: 1 };
      const owner = view.profile.id;
      const before = { ...view.profile, characters: [active, target], active_character_id: active.id,
        progression: { cosmetics_revision: 4 } };
      const after = { ...before, characters: [active], progression: { cosmetics_revision: 5 } };
      const remove = () => client.deleteRosterCharacter(owner, target.id, target.name);
      const reply = (profile) => client.receiveSocialResult({
        request_id: sent.at(-1).request_id, ok: true, data: { profile },
      });
      connect();
      try {
        social.getState().receive({ ...view, profile: before });
        for (const name of [target.name.toLowerCase(), target.name + " "]) {
          await assert.rejects(client.deleteRosterCharacter(owner, target.id, name), /exact/);
        }
        await assert.rejects(client.deleteRosterCharacter("somebody-else", target.id, target.name), /roster/);
        assert.equal(sent.length, 0);
        const denied = remove();
        const { action, character_id, confirmation_name, request_id } = sent.at(-1);
        assert.deepEqual([action, character_id, confirmation_name], ["character_delete", target.id, target.name]);
        client.receiveSocialResult({ request_id, ok: false, message: "Leave the queue." });
        await assert.rejects(denied, /Leave the queue/);
        assert.equal(social.getState().view.profile, before);
        const unconfirmed = remove();
        reply(before);
        await assert.rejects(unconfirmed, /did not confirm/);
        assert.equal(social.getState().view.profile, before);
        const staleReply = remove();
        reply({ ...after, progression: { cosmetics_revision: 3 } });
        await assert.rejects(staleReply, /current roster still contains/);
        assert.equal(social.getState().view.profile, before);
        const retried = remove();
        const newerSnapshot = { ...after, progression: { cosmetics_revision: 6 } };
        social.getState().receive({ ...view, profile: newerSnapshot });
        reply(after);
        assert.equal(await retried, newerSnapshot, "the newer roster already confirms deletion");
        social.getState().receive({ ...view, profile: before });
        assert.deepEqual(social.getState().view.profile.characters, [active], "a delayed snapshot cannot restore the deleted inactive slot");

        const stale = client.deleteRosterCharacter(owner, active.id, active.name);
        const empty = { ...after, active_character_id: null, characters: [], progression: { cosmetics_revision: 6 } };
        reply(empty);
        connect(); // A new session starts before the acknowledgement runs.
        social.getState().receive({ ...view, profile: { ...after, id: "new-account" } });
        await assert.rejects(stale, /profile changed/);
        assert.equal(social.getState().view.profile.id, "new-account");
        social.getState().receive({ ...view, profile: after });
        const last = client.deleteRosterCharacter(owner, active.id, active.name);
        reply(empty);
        await last;
        social.getState().receive({ ...view, profile: after });
        assert.deepEqual(social.getState().view.profile.characters, [], "a delayed snapshot cannot reactivate the last career");
      } finally {
        client.setSocialConnection(null);
      }
    });
    await t.test(
      "world reset accepts the destination's lower tick without disconnecting the player",
      () => {
        network.getState().setConnected(true);
        network.getState().setPlayerId("me");
        network.getState().setSnapshot({ tick: 900, entities: [] });
        network.getState().resetWorld();
        network.getState().setSnapshot({ tick: 2, entities: [] });
        assert.equal(network.getState().tick, 2);
        assert.equal(network.getState().connected, true);
        assert.equal(network.getState().playerId, "me");
      },
    );
    await t.test(
      "world transitions clear old ignition, selector and parking requests while preserving radio preferences",
      async () => {
        const { useInputStore: input, inputRef } = await load(
          "store/input/inputStore.ts",
        );
        const { PlayerFlags } = await load(
          "store/input/protocol/inputMasks.ts",
        );
        input
          .getState()
          .setInput({
            throttle: 1,
            steer: 1,
            brake: 1,
            handbrake: 1,
            cockpit_mask: 123,
            cabin_mask: 456,
            parking_brake: 1,
            vehicleMask: 255,
            playerMask: PlayerFlags.RADIO | PlayerFlags.DYNO | PlayerFlags.HONK,
          });
        input.getState().resetWorldControls();
        const value = inputRef.current;
        assert.equal(value.throttle, 0);
        assert.equal(value.steer, 0);
        assert.equal(value.brake, 0);
        assert.equal(value.handbrake, 0);
        assert.equal(value.cockpit_mask, undefined);
        assert.equal(value.cabin_mask, undefined);
        assert.equal(value.parking_brake, undefined);
        assert.equal(value.vehicleMask, 97);
        assert.equal(value.playerMask, PlayerFlags.RADIO | PlayerFlags.DYNO);
      },
    );
    await t.test(
      "live physics snapshots cause no social-panel React commits",
      async () => {
        const { SocialPanel } = await load("game/social/SocialPanel.tsx");
        social.getState().receive(view);
        let commits = 0;
        await render(
          h(
            Profiler,
            { id: "social", onRender: () => commits++ },
            h(SocialPanel),
          ),
        );
        const mounted = commits;
        for (let tick = 1; tick <= 20; tick++)
          await act(async () =>
            network.getState().setSnapshot({ tick, entities: [] }),
          );
        assert.equal(commits, mounted);
      },
    );
    await t.test(
      "invite URLs retain only a valid world code and discard unrelated secrets",
      async () => {
        const { worldInviteUrl, inviteCodeFromUrl } = await load(
          "game/social/invitationLinks.ts",
        );
        const url = worldInviteUrl(
          "https://game.example/?password=secret&token=private#debug",
          "b".repeat(32),
        );
        assert.equal(
          url,
          "https://game.example/?world_invite=" + "b".repeat(32),
        );
        assert.equal(inviteCodeFromUrl(url), "b".repeat(32));
        assert.equal(
          inviteCodeFromUrl("https://game.example/?world_invite=wrong"),
          null,
        );
      },
    );
    await t.test(
      "malformed social lists cannot replace the last valid server view",
      () => {
        social.getState().receive(view);
        const previous = social.getState().view;
        social.getState().receive({ ...view, players: [null] });
        assert.equal(social.getState().view, previous);
        social
          .getState()
          .receive({ ...view, groups: [{ id: "bad", members: null }] });
        assert.equal(social.getState().view, previous);
        social.getState().receive({
          ...view,
          worlds: [{ id: 1, name: "Bad", members: [null] }],
        });
        assert.equal(social.getState().view, previous);
      },
    );
    await t.test("game master can curate a world and edit the shared roster", async () => {
      const { WorldsPage } = await load("game/social/WorldsPage.tsx");
      const { mapCatalog, useWorldCatalog } = await load("store/selection/worldCatalog.ts");
      const { CharacterRosterEditor } = await load("game/social/CharacterRosterEditor.tsx");
      const { driversForVehicle } = await load("game/characters/driverRoster.ts");
      const calls = [];
      const command = async (action, fields) => { calls.push([action, fields]); return {driver_id:fields.driver?.id}; };
      const world = {id:77, name:"Approved harbor", map:"road_precision", listed:true, locked:false,
        owner_id:"other", players:0, max_players:6, members:[]};
      const props = {view:{...view, worlds:[world]}, command, onStatus(){}};
      const named = label => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === label);
      await render(h(WorldsPage, props));
      await act(async()=>useWorldCatalog.setState({maps:mapCatalog}));
      assert.equal(named("Approve for game modes"), undefined);
      await render(h(WorldsPage, {...props,view:{...props.view,permissions:{game_master:true}}}));
      await act(async()=>useWorldCatalog.setState({maps:mapCatalog}));
      await act(async()=>named("Approve for game modes").click());
      assert.deepEqual(calls.pop(), ["world_approve",{world_id:77,enabled:true}]);

      const driver = driversForVehicle("brz")[0];
      await render(h(CharacterRosterEditor, {overrides:[],command}));
      const select = document.querySelector("select");
      await act(async()=>{select.value=driver.id;select.dispatchEvent(new window.Event("change",{bubbles:true}));});
      await act(async()=>named("Save character").click());
      assert.deepEqual(calls.pop(), ["roster_save",{driver}]);
    });

    await t.test("Social keeps match and practice selection accessible from the garage and exposes profile controls", async () => {
      const { SocialPanel } = await load("game/social/SocialPanel.tsx");
      const { useAlphaStore: alpha } = await load("store/alpha/alphaStore.ts");
      alpha.getState().chooseMode("competitive");
      alpha.getState().chooseTeamSize(3);
      const named = name => [...document.querySelectorAll('[role="button"]')].find(button => button.textContent === name);
      for (const [label, mode] of [["Practice", "sandbox"], ["Find a match", "competitive"]]) {
        await act(async () => ui.getState().setScreen("social"));
        await render(h(SocialPanel));
        await act(async () => named(label).click());
        assert.equal(ui.getState().screen, "mode_select");
        assert.equal(alpha.getState().mode, mode);
        assert.equal(alpha.getState().teamSize, 3);
      }
      await act(async () => ui.getState().setScreen("social"));
      await render(h(SocialPanel));
      const profile = [...document.querySelectorAll('[role="tab"]')].find(tab => tab.textContent.toLowerCase() === "profile");
      await act(async () => profile.click());
      assert.ok(document.querySelector("[data-main-profile-toggle]"));
      await act(async () => ui.setState({screen:"sandbox",overlay:"social"}));
      await render(h(SocialPanel));
      assert.equal(named("Find a match"), undefined);
      assert.equal(named("Practice"), undefined);
    });
    await t.test("the Enter World station admits a player once and preserves the garage while waiting", {timeout: 15000}, async () => {
      const { findOpenWorld, OPEN_WORLD_ID, parseOpenWorldId } = await load("game/social/openWorld.ts");
      const { MainMenu } = await load("game/menus/MainMenu.tsx");
      const { mapCatalog, useWorldCatalog } = await load("store/selection/worldCatalog.ts");
      const { useGarageParking: parking } = await load("game/preview/garageParkingStore.ts");
      assert.equal(OPEN_WORLD_ID, 7);
      assert.equal(parseOpenWorldId("1e2"), undefined);
      const world = {
        id: 7, name: "Avensky Hub", map: "road_precision", owner_id: "other",
        listed: true, locked: false, max_players: 6, players: 0, members: [],
      };
      assert.equal(findOpenWorld([{ ...world, locked: true }]), undefined);
      assert.equal(findOpenWorld([{ ...world, listed: false }]), undefined);
      assert.equal(findOpenWorld([{ ...world, mode: "quickplay" }]), undefined);
      const calls = [];
      let requestSent = Promise.withResolvers();
      await act(async () => useWorldCatalog.setState({ maps: mapCatalog }));
      await act(async()=>{
        client.setSocialConnection({
          readyState: WebSocket.OPEN,
          send: body => {
            const request = JSON.parse(body);
            calls.push(request);
            requestSent.resolve(request);
          },
        });
        ui.setState({screen:"main",overlay:null,isModeLoading:false});
        ui.getState().setActiveMenuIndex(0);
        const profile = {
          ...view.profile,
          active_character_id: "saved-driver",
          characters: [{ id: "saved-driver", name: "QA Violet" }],
        };
        social.setState({view:{...view,profile,worlds:[world]},profileStatus:"ready"});
        network.setState({connected:true});
      });
      await render(h(MainMenu));
      assert.deepEqual(calls, [], "previewing a garage station cannot join a server");
      const catalog = await installedWorldCatalog();
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async () => new Response(catalog);
      try {
        await act(async () => {
          routeMenuAction("activate");
          await requestSent.promise;
        });
        assert.equal(ui.getState().screen, "main", "the menu waits for admission");
        await act(async () => routeMenuAction("activate"));
        assert.deepEqual(calls.map(request => [request.action, request.world_id]), [["world_join", world.id]]);
        await act(async () => client.receiveSocialResult({
          request_id: calls[0].request_id, ok: false, message: "The Harbor garage is full.",
        }));
        assert.equal(ui.getState().screen, "main");
        assert.match(document.querySelector('[role="alert"]').textContent, /garage is full/);
        assert.equal(ui.getState().mainWorldJoining, false);
        requestSent = Promise.withResolvers();
        await act(async () => {
          routeMenuAction("activate");
          const retry = await requestSent.promise;
          client.receiveSocialResult({request_id: retry.request_id, ok: true, data: {world_id: world.id, map: world.map}});
        });
        assert.deepEqual(calls.map(request => request.action), ["world_join", "world_join"]);
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(ui.getState().screen, "main", "admission alone cannot reveal an unconfirmed world");
      assert.equal(parking.getState().departurePhase, "arriving");
      await act(async () => parking.getState().cancelDeparture());
      assert.equal(ui.getState().mainWorldJoining, false);
    });
    await t.test("invites, room codes and saved worlds share the lobby command without a garage ticket", async () => {
      const { joinLobby } = await load("game/social/navigation.ts");
      const calls = [];
      const command = async (...args) => { calls.push(args); return { world_id: 77 }; };
      assert.deepEqual(await joinLobby(command, 77, "guest"), { world_id: 77 });
      await joinLobby(command, "  blue  ", "locked");
      await joinLobby(command, 77);
      assert.deepEqual(calls, [
        ["world_join", { world_id: 77, password: "guest" }, "World joined"],
        ["world_join", { code: "blue", password: "locked" }, "World joined"],
        ["world_join", { world_id: 77 }, "World joined"],
      ]);
    });
    await t.test("new saved worlds use curated templates while existing blue canal lobbies remain joinable", async () => {
      const { WorldsPage } = await load("game/social/WorldsPage.tsx");
      const { mapCatalog, useWorldCatalog } = await load("store/selection/worldCatalog.ts");
      const calls = [];
      const blue = {id:81, name:"Kept blue canal", map:"harbor_canal_blue", owner_id:"other",
        listed:true, max_players:10, players:1, active:true, locked:false, invite_code:null, members:[]};
      const maps = ["binational_practice","mini_san_diego","harbor_canal_fleet","harbor_canal_blue","harbor_canal_red","road_precision"];
      await render(h(WorldsPage,{
        view:{...view,maps,worlds:[blue]}, command:async (...args) => {calls.push(args); return null;}, onStatus:() => {},
      }));
      await act(async () => useWorldCatalog.setState({maps:mapCatalog}));
      const select = by("MAP");
      const options = () => [...select.options].map(option => option.value);
      assert.deepEqual(options(), ["binational_practice"]);
      assert.equal(select.form.querySelector('[aria-pressed]'), null);
      // Older installations without the regional map still expose the native
      // templates and their explicit test switch. Preserve that recovery path.
      await act(async () => useWorldCatalog.setState({maps: mapCatalog.filter(map => map.id !== "binational_practice")}));
      const regular = ["mini_san_diego","harbor_canal_fleet"];
      assert.deepEqual(options(),regular);
      const toggle = () => select.form.querySelector('[aria-pressed]');
      await act(async () => toggle().click());
      assert.deepEqual(options(),[...regular,"road_precision"]);
      await act(async () => {select.value="road_precision"; select.dispatchEvent(new Event("change",{bubbles:true}));});
      assert.equal(select.value,"road_precision");
      await act(async () => toggle().click());
      assert.deepEqual(options(),regular);
      assert.equal(select.value,"mini_san_diego");
      await act(async () => useWorldCatalog.setState({maps:mapCatalog}));
      assert.deepEqual(options(), ["binational_practice"]);
      await act(async () => select.form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      assert.equal(calls[0][0],"world_create");
      assert.equal(calls[0][1].map,"binational_practice");
      const row = document.querySelector(".social-world-list article");
      assert.match(row.textContent,/Kept blue canal/);
      await act(async () => row.querySelector("button.controller-action").click());
      assert.equal(calls[1][0],"world_join");
      assert.equal(calls[1][1].world_id,blue.id);
    });
    await t.test(
      "switching locked world targets clears the previous password before sending a join",
      async () => {
        const { WorldsPage } = await load("game/social/WorldsPage.tsx");
        const { mapCatalog, useWorldCatalog } = await load("store/selection/worldCatalog.ts");
        const calls = [];
        const worlds = [1, 2].map((id) => ({
          id,
          name: `World ${id}`,
          map: "road_precision",
          owner_id: "other",
          listed: true,
          max_players: 10,
          players: 0,
          active: false,
          locked: true,
          invite_code: null,
          members: [],
        }));
        await render(
          h(
            Fragment,
            null,
            h(WorldsPage, {
              view: { ...view, worlds },
              command: async (...args) => {
                calls.push(args);
                return null;
              },
              onStatus: () => {},
            }),
            h(OnScreenKeyboard),
          ),
        );
        await act(async () => useWorldCatalog.setState({ maps: mapCatalog }));
        // The Join action stays in the same control when the input hint changes.
        const joinButtons = () =>
          [...document.querySelectorAll(".social-world-list article button.controller-action")];
        await act(async () => joinButtons()[0].click());
        await click("WORLD PASSWORD");
        await click("Type A");
        await click("DONE");
        assert.equal(by("WORLD PASSWORD").value, "A");
        await act(async () => joinButtons()[1].click());
        assert.equal(by("WORLD PASSWORD").value, "");
        assert.equal(calls.length, 0);
        await act(async () =>
          document
            .querySelector("form")
            .dispatchEvent(
              new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        assert.equal(calls[0][1].world_id, 2);
        assert.equal(calls[0][1].password, "");
      },
    );
    await t.test("logout clears the account's cached UI and closes pending game requests", async () => {
      const { endPlayerSession } = await load("net/endPlayerSession.ts");
      const { useHeroLoadouts: loadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
      const { useChatStore: chat } = await load("store/chat/chatStore.ts");
      await act(async () => {
        social.setState({ profileOwner: "previous", entryCode: "private-invite" });
        loadouts.getState().adopt("previous");
        chat.getState().notify("Previous player's private world");
        endPlayerSession();
      });
      assert.equal(social.getState().profileOwner, null);
      assert.equal(social.getState().entryCode, "");
      assert.equal(loadouts.getState().ownerId, null);
      assert.deepEqual(chat.getState().notices, []);
      await assert.rejects(client.requestSocial("identify"), /Connect to the game server/);
    });
  } finally {
    await act(async () => root.unmount());
    await server.close();
    dom.window.close();
    for (const [key, value] of old)
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
  }
});
