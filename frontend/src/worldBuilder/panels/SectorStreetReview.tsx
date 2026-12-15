import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import isEqual from "lodash-es/isEqual.js";
import type { MapDocument } from "../document/mapDocument";
import {
  applyReviewedSectorEdit,
  beginSectorEdit,
  previewSectorEdit,
  refreshSectorReview,
  sectorAuthoringManifest,
  type SectorAuthoringManifest,
  type SectorEditTransaction,
} from "../document/sectorEditTransaction";
import type { WorldLayout } from "../document/layoutDocument";
import { selectedStreetAccess } from "../generation/streetAccess";
import { useLayoutStore } from "../state/layoutStore";
import { activeWorldProjectId, useWorldProjectStore } from "../state/worldProjectStore";
import { WorldButton } from "../components/WorldEditorChrome";

type Review = {
  base: WorldLayout;
  projectId: string;
  selectionRevision: number;
  manifest: SectorAuthoringManifest;
  streetId: string;
  access: NonNullable<ReturnType<typeof selectedStreetAccess>>;
  transaction: SectorEditTransaction;
};

/** A bounded visible adapter around the pure sector transaction. It changes
 * one saved street label; road geometry, stable IDs and the manifest stay put. */
export function SectorStreetReview({ doc, source, streetId }: {
  doc: WorldLayout;
  source: MapDocument;
  streetId: string;
}) {
  const projectId = useWorldProjectStore(state => state.activeProjectId);
  const selectionRevision = useWorldProjectStore(state => state.selectionRevision);
  const street = doc.objects.find(object => object.id === streetId);
  const access = useMemo(() => {
    try { return selectedStreetAccess(doc, streetId); }
    catch { return undefined; }
  }, [doc, streetId]);
  const manifest = useMemo(() => sectorAuthoringManifest(source.regional_manifest, doc.map_id),
    [source, doc.map_id]);
  const owner = manifest?.sectors.find(sector => sector.object_ids.includes(streetId));
  const [name, setName] = useState(street?.name ?? "");
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const returnToEntrance = useCallback(() => requestAnimationFrame(() =>
    nameInput.current?.focus({ preventScroll: true })), []);

  useEffect(() => { setName(street?.name ?? ""); }, [street?.id, street?.name]);
  useEffect(() => {
    if (!review) return;
    if (review.projectId === projectId && review.selectionRevision === selectionRevision &&
        review.streetId === streetId && manifest && isEqual(access, review.access)) {
      if (review.base === doc && review.manifest === manifest) return;
      if (review.base === doc || !isEqual(review.manifest, manifest)) {
        try {
          const transaction = refreshSectorReview(doc, review.transaction, review.manifest, manifest);
          setReview({ ...review, base: doc, manifest, transaction });
          return;
        } catch { /* An affected or untraceable revision requires a fresh review. */ }
      }
    }
    setReview(null);
    setError("Project or sector revision changed. Review this entrance again.");
    if (document.activeElement === document.body || nameInput.current?.closest("section")?.contains(document.activeElement))
      returnToEntrance();
  }, [access, doc, manifest, projectId, review, returnToEntrance, selectionRevision, streetId]);

  if (!street || !access || !manifest || !owner || !projectId) return null;

  const preview = () => {
    const layout = useLayoutStore.getState();
    if (layout.doc !== doc || layout.projectId !== projectId ||
        activeWorldProjectId(doc.map_id) !== projectId ||
        useWorldProjectStore.getState().selectionRevision !== selectionRevision) {
      setError("Project changed. Wait for the saved copy to open and review again.");
      return;
    }
    try {
      const transaction = beginSectorEdit(doc, manifest, owner.id);
      const selected = transaction.preview_objects.find(object => object.id === streetId);
      if (!selected) throw Error("The selected street is not owned by this sector");
      setReview({ base: doc, projectId, selectionRevision, manifest, streetId, access,
        transaction: previewSectorEdit(transaction, [{ ...selected, name }], manifest) });
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not review this saved entrance.");
    }
  };

  const apply = () => {
    const layout = useLayoutStore.getState();
    if (!review || layout.doc !== review.base || layout.projectId !== review.projectId ||
        projectId !== review.projectId || selectionRevision !== review.selectionRevision ||
        activeWorldProjectId(doc.map_id) !== review.projectId ||
        manifest !== review.manifest || review.streetId !== streetId) {
      setReview(null);
      setError("Project or sector revision changed. Review this entrance again.");
      returnToEntrance();
      return;
    }
    try {
      layout.commit(applyReviewedSectorEdit(layout.doc, review.transaction, manifest),
        "Reviewed saved driveway entrance. Undo restores its previous label.");
      setReview(null);
      setError("");
    } catch (reason) {
      setReview(null);
      setError(reason instanceof Error ? reason.message : "Could not apply this saved entrance review.");
    }
  };

  return <section aria-label="Saved sector review" data-sector-id={owner.id}
    data-manifest-revision={manifest.source_hash}>
    <h3>Saved entrance review</h3>
    <p className="ww-note">{owner.id} · {review
      ? `${review.transaction.connections.length} boundary connection(s)`
      : "source-bound manifest"}</p>
    <label className="ww-field"><span>Street label</span><input ref={nameInput} aria-label="Reviewed street name" value={name}
      disabled={!!review} onChange={event => setName(event.target.value)}/></label>
    {review ? <div className="ww-card-grid">
      <WorldButton onPress={() => { setReview(null); setError(""); returnToEntrance(); }}>Cancel review</WorldButton>
      <WorldButton className="ww-primary" onPress={apply}>Apply reviewed entrance</WorldButton>
    </div> : <WorldButton onPress={preview}>Preview saved entrance</WorldButton>}
    {error && <p role="alert" className="ww-note">{error}</p>}
  </section>;
}
