import { MOTION_THUMBNAIL_REVISIONS } from "./animations/motionThumbnailManifest";

const directory = "/previews/animations/";
const fallback = directory + "generic." + MOTION_THUMBNAIL_REVISIONS.generic + ".svg";

/** Static, code-drawn identifiers. The surrounding card owns its accessible label. */
export function MotionThumbnail({ id, className }: { id: string; className?: string }) {
  const known = Object.hasOwn(MOTION_THUMBNAIL_REVISIONS, id);
  const src = known ? directory + id + "." + MOTION_THUMBNAIL_REVISIONS[id] + ".svg" : fallback;
  return <img className={className ?? "motion-thumbnail"} src={src} alt="" aria-hidden="true"
    width="120" height="160" loading="lazy" decoding="async" draggable={false}
    onError={event => {
      const image = event.currentTarget;
      if (image.getAttribute("src") !== fallback) image.src = fallback;
    }} />;
}
