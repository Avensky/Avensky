import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import isEqual from "lodash-es/isEqual.js";
import type { MapDocument } from "../document/mapDocument";
import {
  applySectorEditAcceptance,
  applyReviewedSectorEdit,
  beginSectorEdit,
  previewSectorEdit,
  refreshSectorReview,
  saveSectorEdit,
  sectorAuthoringManifest,
  type SectorEditAcceptance,
  type SectorAuthoringManifest,
  type SectorEditTransaction,
} from "../document/sectorEditTransaction";
import type { WorldLayout } from "../document/layoutDocument";
import { selectedRoadAccess } from "../generation/selectedRoadAccess";
import { saveActiveSectorAcceptance } from "../state/builderActions";
import { useLayoutStore } from "../state/layoutStore";
import { activeWorldProjectId, useWorldProjectStore } from "../state/worldProjectStore";
import { WorldButton } from "../components/WorldEditorChrome";

type Review = {
  base: WorldLayout;
  requiresReceipt: boolean;
  projectId: string;
  selectionRevision: number;
  manifest: SectorAuthoringManifest;
  streetId: string;
  access: NonNullable<ReturnType<typeof selectedRoadAccess>>;
  transaction: SectorEditTransaction;
};

export type StreetReviewHandoff = {
  projectId: string;
  selectionRevision: number;
  receipt: SectorEditAcceptance;
};

/** A bounded visible adapter around the pure sector transaction. It changes
 * one saved street label; road geometry, stable IDs and the manifest stay put. */
export function SectorStreetReview({ doc, source, streetId, acceptance }: {
  doc: WorldLayout;
  source: MapDocument;
  streetId: string;
  /** Supplied only after the authoring publisher validates this exact preview.
   * The editor never manufactures source or sector revision hashes. */
  acceptance?: StreetReviewHandoff;
}) {
  const projectId = useWorldProjectStore(state => state.activeProjectId);
  const selectionRevision = useWorldProjectStore(state => state.selectionRevision);
  const street = doc.objects.find(object => object.id === streetId);
  const access = useMemo(() => {
    try { return selectedRoadAccess(doc, streetId); }
    catch { return undefined; }
  }, [doc, streetId]);
  const label = access && "approaches" in access ? "approach" : "entrance";
  const manifest = useMemo(() => sectorAuthoringManifest(source.regional_manifest, doc.map_id),
    [source, doc.map_id]);
  const owners = manifest?.sectors.filter(sector => sector.object_ids.includes(streetId));
  const owner = owners?.length === 1 ? owners[0] : undefined;
  const [name, setName] = useState(street?.name ?? "");
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const returnToLabel = useCallback(() => requestAnimationFrame(() =>
    nameInput.current?.focus({ preventScroll: true })), []);

  useEffect(() => { setName(street?.name ?? ""); }, [street?.id, street?.name]);
  useEffect(() => {
    if (!review || saving) return;
    if (owner?.id === review.transaction.sector_id && review.projectId === projectId && review.selectionRevision === selectionRevision &&
        review.streetId === streetId && !street?.locked && manifest && isEqual(access, review.access)) {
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
    setError(`Project or sector revision changed. Review this ${label} again.`);
    if (document.activeElement === document.body || nameInput.current?.closest("section")?.contains(document.activeElement))
      returnToLabel();
  }, [access, doc, label, manifest, owner?.id, projectId, review, returnToLabel, saving, selectionRevision, street?.locked, streetId]);

  const cancelReview = useCallback(() => {
    if (savingRef.current) return;
    setReview(null);
    setError("");
    returnToLabel();
  }, [returnToLabel]);
  useEffect(() => {
    if (!review) return;
    const cancel = (event: Event) => {
      event.preventDefault();
      cancelReview();
    };
    window.addEventListener("avenlab:cancel-authoring", cancel);
    return () => window.removeEventListener("avenlab:cancel-authoring", cancel);
  }, [cancelReview, review]);

  if (!street || street.locked || !access || !manifest || !owner || !projectId) return null;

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
      setReview({ base: doc, requiresReceipt: !!acceptance, projectId, selectionRevision, manifest, streetId, access,
        transaction: previewSectorEdit(transaction, [{ ...selected, name }], manifest) });
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Could not review this saved ${label}.`);
    }
  };

  const apply = () => {
    const layout = useLayoutStore.getState();
    if (!review || layout.doc !== review.base || layout.projectId !== review.projectId ||
        projectId !== review.projectId || useWorldProjectStore.getState().selectionRevision !== review.selectionRevision ||
        activeWorldProjectId(doc.map_id) !== review.projectId ||
        manifest !== review.manifest || review.streetId !== streetId) {
      setReview(null);
      setError(`Project or sector revision changed. Review this ${label} again.`);
      returnToLabel();
      return;
    }
    try {
      if (review.requiresReceipt && !acceptance)
        throw Error("The publisher receipt was withdrawn. Preview the street again.");
      if (acceptance) {
        if (acceptance.projectId !== review.projectId ||
            acceptance.selectionRevision !== review.selectionRevision)
          throw Error("This receipt belongs to a different project selection. Request a fresh review.");
        const accepted = applySectorEditAcceptance(layout.doc, manifest,
          saveSectorEdit(review.transaction, manifest), acceptance.receipt);
        savingRef.current = true;
        setSaving(true);
        void saveActiveSectorAcceptance(accepted).then(saved => {
          if (!saved) throw Error("The accepted review could not be saved in this project.");
          setReview(null);
          setError("");
          returnToLabel();
        }).catch(reason => {
          setError(reason instanceof Error ? reason.message : `Could not save this accepted ${label}.`);
        }).finally(() => {
          savingRef.current = false;
          setSaving(false);
        });
        return;
      }
      layout.commit(applyReviewedSectorEdit(layout.doc, review.transaction, manifest),
        `Reviewed saved ${label}. Undo restores its previous label.`);
      setReview(null);
      setError("");
      returnToLabel();
    } catch (reason) {
      setReview(null);
      setError(reason instanceof Error ? reason.message : `Could not apply this saved ${label} review.`);
    }
  };

  return <section aria-label="Saved sector review" data-sector-id={owner.id}
    data-manifest-revision={manifest.source_hash}>
    <h3>Saved {label} review</h3>
    <p className="ww-note">{owner.id} · {review
      ? `${review.transaction.connections.length} boundary connection(s)`
      : "source-bound manifest"}</p>
    <label className="ww-field"><span>Street label</span><input ref={nameInput} aria-label="Reviewed street name" value={name}
      disabled={!!review} onChange={event => setName(event.target.value)}/></label>
    {review ? <div className="ww-card-grid">
      <WorldButton disabled={saving} onPress={cancelReview}>Cancel review</WorldButton>
      <WorldButton disabled={saving} className="ww-primary" onPress={apply}>{acceptance || review.requiresReceipt
          ? `Save accepted ${label}` : `Apply reviewed ${label}`}</WorldButton>
    </div> : <WorldButton onPress={preview}>Preview saved {label}</WorldButton>}
    {error && <p role="alert" className="ww-note">{error}</p>}
  </section>;
}
