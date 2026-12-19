import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { Piece } from "../document/layoutDocument";

const pageSize = 24;

/** Keep the DOM and thumbnail observers bounded even when every staging kit is available. */
export function PieceCatalogPage({ pieces, children }: {
  pieces: Piece[]; children: (piece: Piece) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const results = useRef<HTMLDivElement>(null), focusResults = useRef(false);
  const last = Math.max(0, Math.ceil(pieces.length / pageSize) - 1);
  const current = Math.min(page, last);
  const first = current * pageSize, end = Math.min(first + pageSize, pieces.length);
  useLayoutEffect(() => {
    if (!focusResults.current) return;
    focusResults.current = false;
    results.current?.querySelector<HTMLElement>(".ww-tile")?.focus({ preventScroll: true });
  }, [current]);
  const showPage = (next: number) => {
    focusResults.current = true;
    setPage(next);
  };
  return <>
    {last > 0 && <>
      <div className="ww-action-row" role="group" aria-label="Piece catalog pages">
        <WorldButton disabled={current === 0} onPress={() => showPage(current - 1)}>Previous pieces</WorldButton>
        <WorldButton disabled={current === last} onPress={() => showPage(current + 1)}>Next pieces</WorldButton>
      </div>
      <p className="ww-note" role="status">Showing {first + 1}–{end} of {pieces.length} pieces</p>
    </>}
    <div ref={results} className="ww-card-grid" role="group" aria-label="Piece search results">
      {pieces.slice(first, end).map(children)}
    </div>
  </>;
}
