import { GameButton } from "../../components/GameButton";
import { useSocialStore } from "../../store/social/socialStore";
import { buildLabel } from "../fleetFamilies";
import { useHeroLoadouts } from "./heroLoadouts";
import type { TrialStyle } from "./trialFinish";
import { useChoice } from "./useTrialPaint";

export type PaintBuild = { id: string; access: string; hero?: {vehicle: string} };
type Apply = (style: TrialStyle) => void;

// Only custom colors and the common finish options transfer. Skin ownership,
// stickers, glass and account saves stay with the original build.
function PaintChoice({build, apply}: {build: PaintBuild; apply: Apply}) {
  const owner = useSocialStore(s=>s.view?.profile.id ?? s.profileOwner);
  const look = useHeroLoadouts(s=>owner && s.ownerId === owner && build.hero ? s.loadouts[build.hero.vehicle] : undefined);
  const { choice } = useChoice(build.id);
  const style: TrialStyle = look ? {
    color: look.skin === "factory" ? look.body : "",
    finish: look.finish === "matte" ? "Matte" : look.finish === "satin" ? "Satin" :
      look.finish === "metallic" ? "Metallic" : "Gloss",
  } : choice;
  if (!/^#[0-9a-f]{6}$/i.test(style.color)) return null;
  return <GameButton variant="menu" data-controller-row data-family-paint={build.id} style={{minHeight:44}}
    onPress={()=>apply({color:style.color, finish:style.finish})}>
    <i aria-hidden="true" style={{display:"inline-block",width:14,height:14,background:style.color,
      border:"1px solid #ffffff80",borderRadius:"50%",marginRight:6}}/>
    Use {buildLabel(build.id)} paint
  </GameButton>;
}

export function FamilyPaintChoices({vehicle, builds, apply}: {
  vehicle:string; builds:readonly PaintBuild[]; apply:Apply;
}) {
  return builds.filter(b=>b.access!=="preview" && (b.hero?.vehicle ?? b.id)!==vehicle && buildLabel(b.id))
    .map(build=><PaintChoice key={build.id} build={build} apply={apply}/>);
}
