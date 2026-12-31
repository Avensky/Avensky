import { useEffect, useState } from "react";
import { WorldButton, WorldTile } from "../components/WorldEditorChrome";
import { PrefabPortrait } from "../components/PrefabPortrait";
import type { Piece } from "../document/layoutDocument";
import { useTransportKit } from "../models/transportArt";
import { PieceCatalogPage } from "../panels/PieceCatalogPage";
import { TransportInstaller } from "../panels/TransportTools";
import { installTransit, useTransit, type Family } from "../scene/transitPack";
import { useEditorPreferences } from "../state/editorPreferences";
import { filterTunnels, tunnelDetail, tunnelFamilies, type TunnelFamily } from "./tunnelFamilies";

export function TunnelCatalog({ pieces, search, onSearch, family, onFamily, drivable, onDrivable, choose }: {
  pieces: Piece[];
  search: string;
  onSearch: (value: string) => void;
  family: TunnelFamily;
  onFamily: (value: TunnelFamily) => void;
  drivable: boolean;
  onDrivable: (value: boolean) => void;
  choose: (piece: Piece) => void;
}) {
  const [installers, setInstallers] = useState(false);
  const low = useEditorPreferences(s => s.detail === "low");
  const { kit } = useTransportKit();
  const files = useTransit(s => s.files);
  useEffect(() => { void installTransit(); }, []);
  const list = filterTunnels(pieces, family, drivable);
  const file = (p: Piece) => p.model && (kit?.[p.model.asset] ?? files?.[p.model.asset as Family]);
  const detailed = list.filter(file).length;
  const guide = tunnelFamilies.find(f => f.id === family)?.guide;
  return <>
    <div className="ww-card-grid" role="group" aria-label="Tunnel kits">
      {tunnelFamilies.map(f => <WorldButton key={f.id} selected={family === f.id}
        onPress={() => onFamily(f.id)}>{f.label}</WorldButton>)}
      <WorldButton selected={family === "all"} onPress={() => onFamily("all")}>All families</WorldButton>
      <WorldButton selected={drivable} onPress={() => onDrivable(!drivable)}>Drivable only</WorldButton>
    </div>
    {guide && <p className="ww-note">{guide}</p>}
    <WorldButton expanded={installers} controls="tunnel-installers"
      onPress={() => setInstallers(!installers)}>{installers ? "Hide model packs" : "Tunnel model packs"}</WorldButton>
    <div id="tunnel-installers" hidden={!installers}>
      {installers && <TransportInstaller/>}
    </div>
    {low && detailed > 0 && <WorldButton onPress={() => useEditorPreferences.getState().setDetail("auto")}>
      Enable detailed tunnels
    </WorldButton>}
    <label className="ww-field"><span>Find a piece</span>
      <input value={search} onChange={e => onSearch(e.target.value)} placeholder="Search…" aria-label="Search world pieces"/>
    </label>
    <p className="ww-note" role="status">{!list.length ? "No pieces match." :
      list.length + (list.length === 1 ? " piece · " : " pieces · ") + detailed +
      (detailed === 1 ? " detailed model installed" : " detailed models installed")}
      {!!list.length && !kit && " · Avensky-Structures.zip includes all four kits."}</p>
    <PieceCatalogPage key={JSON.stringify([family, drivable, search])} pieces={list}>
      {piece => <WorldTile key={piece.id} title={piece.label} detail={tunnelDetail(piece)}
        label={family === "all" && piece.model ? piece.collection + " · " + piece.label : piece.label}
        onPress={() => choose(piece)}>
        <PrefabPortrait piece={piece} transportFile={file(piece)}/>
      </WorldTile>}
    </PieceCatalogPage>
  </>;
}
