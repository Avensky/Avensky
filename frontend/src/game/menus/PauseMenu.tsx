import { CharacterHeaderProfile } from "../characters/CharacterHeaderProfile";
import { ControlGlyph, MenuShortcuts } from "../../components/controller";
import { MenuInputDeviceContext, useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { trapMenuFocus } from "../../components/menus/menuFocus";
import { MenuFooter, MenuHeaderBack } from "../../components/menus/MenuFrame";
import { useEffect, useId, useRef } from "react";
import { useUIStore } from "../../store/menus/uiStore";
import { useVehicleSelectionAvailable } from "../../store/alpha/matchHeroChange";
import { isMatchMode } from "../../store/alpha/alphaStore";
import { useSocialStore } from "../../store/social/socialStore";
import { GameButton } from "../../components/GameButton";
import { PAUSE_CHANGE_VEHICLE_INDEX, PAUSE_MENU_ITEMS, PAUSE_PARKING_INDEX, PAUSE_RESUME_INDEX, pauseMenuRails } from "./menuItems";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { useParkingMap } from "../../store/world/parkingMap";
import { currentFleetWorld } from "../social/stagingFleet";
import "./pauseMenu.css";

export function PauseMenu() {
  const selectedIndex = useUIStore((s) => s.selectedMenuIndexById.pause);
  const setIndex = useUIStore((s) => s.setActiveMenuIndex);
  const activate = useUIStore((s) => s.activateActiveMenuSelection);
  const resume = useUIStore((s) => s.closeOverlay);
  const parkingAvailable = Boolean(useParkingMap());
  const fleet = useSocialStore(s => Boolean(currentFleetWorld(s.view)));
  const heroSelectionAvailable = useVehicleSelectionAvailable();
  const vehicleSelectionAvailable = fleet || heroSelectionAvailable;
  const match = useSocialStore(s => isMatchMode(s.view?.alpha?.active?.mode ?? ""));
  const inputDevice = useMenuInputDevice();
  const showResumeGlyph = inputDevice === "controller" && selectedIndex === PAUSE_RESUME_INDEX;
  const headingId = useId();
  const buttons = useRef<Array<HTMLDivElement | null>>([]);
  useEffect(() => {
    if ((selectedIndex === PAUSE_CHANGE_VEHICLE_INDEX && !vehicleSelectionAvailable) ||
        (selectedIndex === PAUSE_PARKING_INDEX && !parkingAvailable)) {
      setIndex(PAUSE_RESUME_INDEX);
      return;
    }
    const element = buttons.current[selectedIndex];
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, setIndex, vehicleSelectionAvailable, parkingAvailable]);

  const renderAction = (index: number) => {
    const item = PAUSE_MENU_ITEMS[index];
    const label = item.id === "vehicle_select" ? (fleet ? "Fleet" : match ? "Change hero" : item.label) : item.label;
    const resume = index === PAUSE_RESUME_INDEX;
    return (
      <GameButton
        key={item.id}
        ref={(element) => {
          buttons.current[index] = element;
        }}
        selected={selectedIndex === index}
        disabled={index === PAUSE_CHANGE_VEHICLE_INDEX && !vehicleSelectionAvailable}
        variant="menu"
        onFocus={() => setIndex(index)}
        onPress={() => {
          setIndex(index);
          activate();
        }}
        aria-label={label}
        data-pause-action={item.id}
        className={`menu-panel-frame ${resume ? "pause-menu-resume" : "menu-row menu-action"}`}
      >
        {resume ? (
          <>
            <span className="pause-menu-resume-mark" aria-hidden="true">
              {showResumeGlyph
                ? <ControlGlyph controller="A" />
                : <MenuIcon name="resume" />}
            </span>
            Resume
          </>
        ) : (
          <>
            <MenuIcon name={item.id} />
            {label}
          </>
        )}
      </GameButton>
    );
  };

  return (
    <MenuInputDeviceContext.Provider value={inputDevice}>
    <div className="game-ui menu-surface menu-home pause-menu fixed inset-0 z-50">
      <section
        onKeyDown={trapMenuFocus}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="pause-menu-content"
        data-input-device={inputDevice}
      >
        <header className="pause-menu-heading pause-menu-glass menu-panel-frame menu-title-with-logo">
          <MenuHeaderBack onClick={resume} label="Resume game" />
          <h2 id={headingId}>Game menu</h2>
          <CharacterHeaderProfile compact />
        </header>
        <div className="pause-menu-rails">
          {pauseMenuRails(true, parkingAvailable).map(({ label, indices, controller, keyboard }) => (
            <section key={label} className="pause-menu-rail pause-menu-glass menu-panel-frame" aria-label={label}>
              <h3>{label}<ControlGlyph controller={controller} keyboard={keyboard} /></h3>
              <div className="menu-row-list">{indices.map(renderAction)}</div>
            </section>
          ))}
        </div>
        <MenuFooter className="pause-menu-footer pause-menu-glass menu-panel-frame">
          {inputDevice !== "touch" && <MenuShortcuts menuToggle directions="both" selectAction={false} back={false} tabs={false} />}
          {renderAction(PAUSE_RESUME_INDEX)}
          {inputDevice !== "touch" && <MenuShortcuts navigate={false} tabs={false} selectAction={!showResumeGlyph} />}
        </MenuFooter>
      </section>
    </div>
    </MenuInputDeviceContext.Provider>
  );
}
