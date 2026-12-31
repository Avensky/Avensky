import { clearGarageValue, readGarageValue } from "../../net/garageCopyContext.ts";
export const WRX_STI = "review-wrx-sti-sti";
export const rallyParts = ["lamps", "flaps", "wheels", "spoiler", "livery"] as const;
export type WrxRallyChoice = Readonly<Record<typeof rallyParts[number], boolean>>;
export const factoryRally: WrxRallyChoice = {
  lamps: false, flaps: false, wheels: false, spoiler: false, livery: false,
};
export const fullRally: WrxRallyChoice = {
  lamps: true, flaps: true, wheels: true, spoiler: true, livery: true,
};

// The drive transfer expands to this same normalized STI. A replacement
// export needs another fit check before it can use these mounts.
export function rallyDonor(id: string, digest?: string) {
  return id === WRX_STI && digest === "f5900d22dc56231bb71c2efce29f768e157f70bceaaf7cb5d2e4f181beef9111";
}

export function rallyKey(id: string, owner: string | null) {
  return id === WRX_STI && owner ? "avensky.wrxRally.1." + JSON.stringify([owner, id]) : "";
}

export function readRally(key: string): WrxRallyChoice {
  if (key) {
    try {
      const value = JSON.parse(readGarageValue(key,true) ?? "null");
      if (rallyParts.every(part => typeof value?.[part] === "boolean")) {
        const { lamps, flaps, wheels, spoiler, livery } = value;
        return { lamps, flaps, wheels, spoiler, livery };
      }
    } catch { /* A corrupt or unavailable preference leaves the original car intact. */ }
  }
  return factoryRally;
}

export function saveRally(key: string, choice: WrxRallyChoice) {
  if (!key) return;
  try {
    if (rallyParts.some(part => choice[part])) localStorage.setItem(key, JSON.stringify(choice));
    else clearGarageValue(key);
  } catch { /* Keep the session choice in the workshop and on the road. */ }
}
