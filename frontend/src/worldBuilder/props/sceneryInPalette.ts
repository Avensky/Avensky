import { isTorreyPine } from "./torreyPines.ts";

export function sceneryInPalette(
  stage: { id: string; urls: readonly string[] } | undefined,
  staging: boolean,
  available: (url: string) => boolean,
) {
  if (!stage || isTorreyPine(stage.id)) return true;
  const url = stage.urls[0];
  return staging && !!url && available(url);
}
