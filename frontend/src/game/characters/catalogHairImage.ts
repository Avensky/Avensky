import type { PortraitJob } from "./characterPortraitJob";

const CACHE = "avensky-catalog-hair-images";
const REVISION = "X-Avensky-Preview";
const MAX_IMAGES = 48;
const FRAMING = "porcelain-chestnut-three-quarter-v1";
const fittedPortraits = new Set(["Jasmine_01", "Elara_01", "Mia_01", "Sophie_01"]);

/** Runtime fitting can change a cut without changing its private source GLB. */
export function hairPortraitFitRevision(hair: string) {
  if (hair === "RCut_01") return "rook-swept-v4";
  if (/^RCut_(04|10|17|19|20)$/.test(hair)) return "rook-contact-v3";
  if (hair === "natural") return "rook-natural-v3";
  if (/^[RV]Cut_\d{2}$/.test(hair)) return "shared-cut-dye-v1";
  if (/^Rook_(Bridget|Camille|Mia|Yuki)$/.test(hair)) return "scalp-contact-v3";
  return fittedPortraits.has(hair) ? "bow-and-loose-lengths-v1" : undefined;
}

/** Only the fixed catalog models use disk storage. A release or framing change
 * replaces the image for that cut in the same slot. */
export async function catalogHairImage(
  job: PortraitJob, portraitKey: string, releaseId: string | undefined, render: () => Promise<Blob>,
) {
  if (!releaseId || "kind" in job || !job.hairstylePreview) return render();

  const rig = encodeURIComponent(job.look.character.id);
  const style = encodeURIComponent(job.look.appearance.hair);
  const slot = `/__wardrobe-thumbnails/${rig}/${style}`;
  // Rebake the mane portrait when its fitted roots change on the same private asset release.
  const fitRevision = hairPortraitFitRevision(job.look.appearance.hair);
  const recipe = style === "Village_Braid_01" ? FRAMING + "-bonnet-profile-v1"
    : style === "Curly_01" ? FRAMING + "-mane-front-coils-v3"
    : fitRevision ? FRAMING + "-" + fitRevision : FRAMING;
  const revision = encodeURIComponent(JSON.stringify([recipe, releaseId, portraitKey]));
  let cache: Cache | undefined;
  try {
    cache = await globalThis.caches?.open(CACHE);
    const stored = await cache?.match(slot);
    if (stored?.headers.get(REVISION) === revision) {
      const image = await stored.blob();
      if (image.size && image.type.startsWith("image/")) return image;
    }
  } catch {
    // Storage may be unavailable for this origin or browser session.
  }
  const image = await render();
  if (cache) void saveImage(cache, slot, revision, image).catch(() => {});
  return image;
}

async function saveImage(cache: Cache, slot: string, revision: string, image: Blob) {
  await cache.put(slot, new Response(image, { headers: { [REVISION]: revision } }));
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_IMAGES)).map(key => cache.delete(key)));
}
