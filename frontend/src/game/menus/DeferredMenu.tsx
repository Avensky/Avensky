import { lazy, memo, Suspense } from "react";
import { MenuLoadingStatus } from "../../components/menus/MenuLoadingStatus";

const Settings = lazy(() => import("./SettingsMenu").then(m => ({ default: m.SettingsMenu })));
const Career = lazy(() => import("./CareerMenu").then(m => ({ default: m.CareerMenu })));
const Missions = lazy(() => import("./MissionsMenu").then(m => ({ default: m.MissionsMenu })));

const pages = {
  settings: { Page: Settings, label: "Settings" },
  career: { Page: Career, label: "Career" },
  missions: { Page: Missions, label: "Missions" },
};

export const DeferredMenu = memo(function DeferredMenu({ route }: { route: string }) {
  if (route !== "settings" && route !== "career" && route !== "missions") return null;
  const { Page, label } = pages[route];
  return (
    <Suspense key={route} fallback={
      <div className="menu-loading"><MenuLoadingStatus>Opening {label}…</MenuLoadingStatus></div>
    }>
      <Page />
    </Suspense>
  );
});
