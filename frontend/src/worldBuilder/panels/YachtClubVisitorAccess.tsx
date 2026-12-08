import { useEffect, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { previewYachtClubVisitorAccess } from "../generation/yachtClubVisitorAccess";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";

type Review=ReturnType<typeof previewYachtClubVisitorAccess>;

/** A separately undoable land-side improvement. The draft is never modified
 * until a reviewed, graph-connected road and visitor lot are applied. */
export function YachtClubVisitorAccess({base,siteId}:{base:WorldLayout;siteId:string}) {
  const [review,setReview]=useState<Review|null>(null);
  const [error,setError]=useState("");
  const current=review?.base===base && review.siteId===siteId ? review : null;
  if(review && !current) {
    setReview(null);
    setError("The world changed. Preview visitor access again.");
  }
  const club="geo-yacht-"+siteId;
  const installed=base.groups?.some(g=>g.id===club+"-access");
  const exists=base.groups?.some(g=>g.id===club);
  useEffect(()=>{
    if(!review)return;
    useValleyPreview.setState({preview:review});
    const cancel=(event:Event)=>{event.preventDefault();setReview(null);};
    window.addEventListener("avenlab:cancel-authoring",cancel);
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if(useValleyPreview.getState().preview===review)
        useValleyPreview.setState({preview:null});
    };
  },[review]);
  if(!exists)return null;
  if(installed)return <section className="ww-route" aria-label="Yacht club visitor access">
    <h3>Club road and visitor parking</h3>
    <p role="status" className="ww-note">Visitor access is installed. Select the club's visitor-parking group in World to edit bays, access road and passenger pickup curb.</p>
  </section>;

  function preview() {
    try {
      const result=previewYachtClubVisitorAccess(base,siteId);
      setError("");setReview(result);
    }catch(e) {
      setReview(null);
      setError(e instanceof Error?e.message:"Could not fit a connected club entrance.");
    }
  }
  function apply() {
    const state=useLayoutStore.getState();
    if(!current || state.doc!==current.base || useValleyPreview.getState().preview!==current) {
      setReview(null);setError("The preview or map changed. Preview again before placing.");return;
    }
    state.commit(current.doc,"Added connected yacht club visitor access. Undo removes the parking and pickup area.");
    setReview(null);setError("");
  }
  return <section className="ww-route" aria-label="Yacht club visitor access">
    <h3>Club road and visitor parking</h3>
    <p className="ww-note">Add a paved, two-way entrance from an existing open ground-level road end, eight marked visitor spaces, a drop-off curb, and a pedestrian route to the clubhouse. The preview checks terrain, road connectivity, nearby objects and live-map capacity.</p>
    {current ? <>
      <p role="status">{current.parkingSpaces} visitor spaces · connects to {current.roadName} · undoable</p>
      <div className="ww-card-grid">
        <WorldButton label="Cancel yacht club visitor access" onPress={()=>setReview(null)}>Cancel access preview</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>Add visitor access</WorldButton>
      </div>
    </> :
      <WorldButton className="ww-primary" onPress={preview}>Preview visitor access</WorldButton>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
