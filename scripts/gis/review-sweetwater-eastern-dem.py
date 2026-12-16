#!/usr/bin/env python3
"""Inactive same-lattice eastward DEM evidence; no mosaic or mesh emission."""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
import shapely as S
from shapely.geometry import box

spec=importlib.util.spec_from_file_location(
    "extension_fetch",Path(__file__).with_name("fetch-sweetwater-eastern-dem.py"))
F=importlib.util.module_from_spec(spec)
spec.loader.exec_module(F)
R,C,W,P,ROOT=F.R,F.C,F.W,F.P,F.ROOT
SOURCE_HASHES={
    "catalog-query.json": "e7780d9858f49ed24dadf84b07328964dd5633ef1079d76c08d0e4b2e1698191",
    "export-request.json": "5922f0c62655f5f401eed81fe344208a8396f0c10e1ec1bf6f33f92c50b6e0fd",
    "export.json": "6a1f52b941d96e27b9efa96f67a5806d2be30eddd9ae9aeb68191b5888e9b18b",
    "grid-plan.json": "402e221f100e1cbb7143ccedbf9e118af68de13731b28e76611550c50290f9df",
    "service.json": "b1b5357a4c4251a0a58df7f0f3b14619cef9d1f5f6464bd1c396816de17ea1b9",
    "source-catalog.json": "a24b41c007f658ee51d8e7cd98e5af85ec016d1c2ead08a2076e9f6ca5d1f20c",
    "terrain.tif": "854263aba05a39c063ebaa7d6ea0d3b42111ac4a843a9856f132d86e62b7a651",
}
ALIGN_TOL_PIXELS=1e-6


class Raster:
    """Read the actual single-band WGS84 Float32 source, not a cached sidecar."""
    def __init__(self,path):
        import pyproj
        info=json.loads(subprocess.check_output(["gdalinfo","-json",str(path)]))
        self.geometry=info["geoTransform"]
        self.size=info["size"]
        w,h=self.size
        if (info["driverShortName"]!="GTiff" or len(info["bands"])!=1 or
            info["bands"][0]["type"]!="Float32" or
            pyproj.CRS.from_wkt(info["coordinateSystem"]["wkt"]).to_epsg()!=4326 or
            self.geometry[1]<=0 or self.geometry[5]>=0 or self.geometry[2]!=0 or self.geometry[4]!=0):
            raise ValueError("Unexpected extension raster format/CRS/grid")
        with tempfile.TemporaryDirectory() as temp:
            raw=Path(temp)/"raster.bin"
            subprocess.run(["gdal_translate","-q","-of","ENVI","-ot","Float32",str(path),str(raw)],check=True)
            header=dict(line.split("=",1) for line in raw.with_suffix(".hdr").read_text().splitlines() if "=" in line)
            header={k.strip():v.strip() for k,v in header.items()}
            if header["byte order"] not in ("0","1") or raw.stat().st_size!=4*w*h:
                raise ValueError("Unexpected extension readback layout")
            dtype=("<" if header["byte order"]=="0" else ">")+"f4"
            self.values=np.fromfile(raw,dtype=dtype).reshape(h,w)
        self.nodata=info["bands"][0].get("noDataValue")
        # Same numeric sanity as #658. Unsupported is not zero.
        self.valid=np.isfinite(self.values)&(self.values>=-500)&(self.values<=1500)
        if self.nodata is not None:
            self.valid&=self.values!=self.nodata
        if not self.valid.any():
            raise ValueError("No valid extension raster data")

    def sample(self,ll):
        west,dx,_,north,_,dy=self.geometry
        u,v=(ll[0]-west)/dx-.5,(ll[1]-north)/dy-.5
        c,r=int(np.floor(u)),int(np.floor(v))
        if not(0<=c<self.values.shape[1]-1 and 0<=r<self.values.shape[0]-1):
            return None,None
        if not self.valid[r:r+2,c:c+2].all():
            return None,[c,r]
        a,b=u-c,v-r
        tile=self.values[r:r+2,c:c+2]
        value=(1-b)*((1-a)*tile[0,0]+a*tile[0,1])+b*((1-a)*tile[1,0]+a*tile[1,1])
        return float(value),[c,r]


def alignment(old,new,plan):
    c0,r0,c1,r1=plan["originalGridCellBounds"]
    w,h=old.values.shape[1],old.values.shape[0]
    gt,ng=old.geometry,new.geometry
    if (new.values.shape!=(r1-r0,c1-c0) or not(0<=c0<w<c1 and 0<=r0<r1<=h)
            or ng[2]!=0 or ng[4]!=0 or gt[2]!=0 or gt[4]!=0):
        raise ValueError("Extension source no longer matches bounded overlap plan")
    # Express both near and far corners in original global pixel coordinates:
    # catches fractional offset, wrong scale, extent drift and orientation.
    corners=np.array([(ng[0]-gt[0])/gt[1],(ng[3]-gt[3])/gt[5],
        (ng[0]+new.values.shape[1]*ng[1]-gt[0])/gt[1],
        (ng[3]+new.values.shape[0]*ng[5]-gt[3])/gt[5]])
    delta=corners-np.array([c0,r0,c1,r1])
    if np.abs(delta).max()>ALIGN_TOL_PIXELS:
        raise ValueError("New raster is not aligned to existing source lattice")
    return {"actualCornerDriftPixels":delta.tolist(),
            "maxAbsoluteCornerDriftPixels":float(np.abs(delta).max()),
            "overlapColumns":w-c0,"overlapRows":r1-r0,"sameOriginalLattice":True}


def delta_metrics(a,b,va,vb):
    if a.shape!=b.shape or a.shape!=va.shape or a.shape!=vb.shape:
        raise ValueError("Overlap shapes disagree")
    if not np.isfinite(a[va]).all() or not np.isfinite(b[vb]).all():
        raise ValueError("Nonfinite value marked as valid overlap")
    both=va&vb
    diff=b[both].astype(np.float64)-a[both].astype(np.float64)
    return {"total":a.size,"validBoth":int(both.sum()),
            "oldOnlyValid":int((va&~vb).sum()),"newOnlyValid":int((vb&~va).sum()),
            "neitherValid":int((~(va|vb)).sum()),
            "exactNumericEqual":int((diff==0).sum()),
            "newMinusOldNAVD88RealM":C.quantiles(diff),
            "absoluteDifferenceRealM":C.quantiles(np.abs(diff)),
            "absoluteDifferenceNaturalGameM":C.quantiles(np.abs(diff)*C.SCALE),
            "strictAllValidExactSourceParity":bool(a.size>0 and both.all() and np.all(diff==0))}


def weighted_stencils(values,valid,u,v):
    """At identical fractional locations within every complete 2x2 stencil."""
    if not(0<u<1 and 0<v<1):
        raise ValueError("Require an interior interpolation location")
    a=values.astype(np.float64)
    z=((1-v)*((1-u)*a[:-1,:-1]+u*a[:-1,1:])+
        v*((1-u)*a[1:,:-1]+u*a[1:,1:]))
    good=valid[:-1,:-1]&valid[:-1,1:]&valid[1:,:-1]&valid[1:,1:]
    return z,good


def overlap_evidence(old,new,plan):
    c0,r0,c1,r1=plan["originalGridCellBounds"]
    oldcols=old.values.shape[1]-c0
    a,va=old.values[r0:r1,c0:],old.valid[r0:r1,c0:]
    b,vb=new.values[:,:oldcols],new.valid[:,:oldcols]
    raw=delta_metrics(a,b,va,vb)
    edge=delta_metrics(a[:,-1:],b[:,-1:],va[:,-1:],vb[:,-1:])
    edge2=delta_metrics(a[:,-2:],b[:,-2:],va[:,-2:],vb[:,-2:])
    changed=va&vb&(a!=b)
    _,cols=np.nonzero(changed)
    # Report observed adjacent Float32 values without assuming the cause or
    # silently choosing a tolerance for source admission.
    adjacent=np.nextafter(a[changed].astype(np.float32),b[changed].astype(np.float32))==b[changed]
    mismatch={"differentValidPixels":int(changed.sum()),
              "oneFloat32RepresentableStep":int(adjacent.sum()),
              "minDistanceToPriorEastColumnPixels":int((a.shape[1]-1-cols).min()) if len(cols) else None,
              "maxDistanceToPriorEastColumnPixels":int((a.shape[1]-1-cols).max()) if len(cols) else None}
    stencils={}
    edge_stencils={}
    for u,v in ((.5,.5),(.25,.75),(.75,.25)):
        az,av=weighted_stencils(a,va,u,v)
        bz,bv=weighted_stencils(b,vb,u,v)
        stencils[f"{u}/{v}"]=delta_metrics(az,bz,av,bv)
        edge_stencils[f"{u}/{v}"]=delta_metrics(az[:,-1:],bz[:,-1:],av[:,-1:],bv[:,-1:])
    # Actual source step across prior extent, not equivalent-site error
    # and never a flat join: sample adjacent distinct source centers.
    good=new.valid[:,oldcols-1]&new.valid[:,oldcols]
    step=new.values[good,oldcols].astype(np.float64)-new.values[good,oldcols-1].astype(np.float64)
    strict=raw["strictAllValidExactSourceParity"] and all(
        r["strictAllValidExactSourceParity"] for r in stencils.values())
    return {"overlapPixels":raw,"priorEasternmostColumn":edge,
            "priorEasternmostTwoColumns":edge2,
            "changedOverlapPixelEvidence":mismatch,
            "commonBilinearStencils":stencils,
            "priorEasternmostCommonBilinearStencils":edge_stencils,
            "newRasterAdjacentPixelCenterStepsAcrossOldExtentNAVD88RealM":C.quantiles(step),
            "adjacentValidStepPairs":len(step),"adjacentStepsAreNotSamePointSeamErrors":True,
            "strictSourceOverlapGatePassed":strict,
            "terrainMeshSeamVerified":False}


def matching_pixels(raster,frame,xz):
    """Use only actual pixel centers on the aligned raster; never interpolate missing."""
    ll=frame.unproject(xz)
    west,dx,_,north,_,dy=raster.geometry
    cf=(ll[:,0]-west)/dx-.5
    rf=(ll[:,1]-north)/dy-.5
    c=np.rint(cf).astype(int);r=np.rint(rf).astype(int)
    if max(np.max(np.abs(c-cf),initial=0),np.max(np.abs(r-rf),initial=0))>ALIGN_TOL_PIXELS:
        raise ValueError("Requested actual source centers not on new lattice")
    inside=(0<=c)&(c<raster.values.shape[1])&(0<=r)&(r<raster.values.shape[0])
    good=np.zeros(len(c),dtype=bool)
    good[inside]=raster.valid[r[inside],c[inside]]
    h=np.full(len(c),np.nan)
    h[good]=raster.values[r[good],c[good]]
    return h


def support_counts(old,new):
    if old.shape!=new.shape:
        raise ValueError("Source probe count differs")
    a,b=np.isfinite(old),np.isfinite(new)
    return {"probes":len(old),"oldValid":int(a.sum()),"newValid":int(b.sum()),
            "bothValid":int((a&b).sum()),"previouslyMissingNowObserved":int((~a&b).sum()),
            "unsupportedByEither":int((~(a|b)).sum()),
            "bothValidAbsoluteDifferenceRealM":C.quantiles(np.abs(old[a&b]-new[a&b])),
            "noCompositeRasterOrSurfaceEmitted":True}


def plot(out,old,new,plan,frame,current,legacy,study):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    c0,r0,c1,r1=plan["originalGridCellBounds"]
    oldcols=old.values.shape[1]-c0
    w,dx,_,n,_,dy=new.geometry
    def extent(width):
        bounds=frame.project(np.array([[w,n],[w+width*dx,n+new.values.shape[0]*dy]]))
        a,b=bounds.min(axis=0),bounds.max(axis=0)
        return (a[0],b[0],b[1],a[1])
    fig,axs=plt.subplots(1,2,figsize=(14,6),layout="constrained")
    im=axs[0].imshow(np.where(new.valid,new.values,np.nan),extent=extent(new.values.shape[1]),cmap="terrain")
    fig.colorbar(im,ax=axs[0],shrink=.7,label="New source only NAVD88 real m")
    a=old.values[r0:r1,c0:]
    diff=np.where(old.valid[r0:r1,c0:]&new.valid[:,:oldcols],
                  new.values[:,:oldcols].astype(np.float64)-a.astype(np.float64),np.nan)
    mag=max(float(np.nanmax(np.abs(diff))) if np.isfinite(diff).any() else 0.,1e-8)
    im=axs[1].imshow(diff,extent=extent(oldcols),cmap="coolwarm",vmin=-mag,vmax=mag)
    fig.colorbar(im,ax=axs[1],shrink=.7,label="New − old overlap pixel real m")
    rr,cc=np.nonzero(np.isfinite(diff)&(diff!=0))
    if len(rr):
        locations=frame.project(np.column_stack((w+(cc+.5)*dx,n+(rr+.5)*dy)))
        axs[1].scatter(locations[:,0],locations[:,1],s=25,facecolors="none",
                       edgecolors="#111111",lw=.8,label=f"{len(rr)} unequal pixels (circled)")
        axs[1].legend(loc="upper left",fontsize=8)
    eastern=R.interpolation_extent(old,frame)
    for ax in axs:
        C.draw_lines(ax,current.boundary,study,color="#1b91dd",lw=1.1)
        C.draw_lines(ax,legacy.boundary,study,color="#1144a0",lw=.9,ls="--")
        C.draw_lines(ax,eastern.boundary,study,color="#cf315a",lw=1.4,ls="--")
        ax.set(xlim=(study.bounds[0],study.bounds[2]),ylim=(study.bounds[3],study.bounds[1]),
               aspect="equal",xlabel="Game X",ylabel="Game Z")
    axs[0].set_title("Independent eastward export, not a combined terrain")
    axs[1].set_title("Exact corresponding overlap pixels only")
    fig.suptitle("Sweetwater Reservoir — private same-lattice source evidence")
    fig.supxlabel("Named source shoreline blue · prior interpolation footprint red · no land, water or structure mesh",fontsize=9)
    fig.savefig(out,dpi=160)
    plt.close(fig)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","elevation-tool","old-dem","reservoir-source","m12-summary","source","output"):
        ap.add_argument("--"+k,type=Path,required=True)
    a=ap.parse_args();out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(
        getattr(a,k).resolve().is_relative_to(ROOT) for k in ("old_dem","reservoir_source","m12_summary","source")):
        ap.error("New private output and private data only")
    for path,digest in (
            (a.frame,C.FRAME_SHA),(a.old_dem/"terrain.tif",W.M.DEM_SHA),
            (a.old_dem/"source-catalog.json",W.M.DEM_CATALOG_SHA),
            (a.old_dem/"noaa-datum.json",W.M.NOAA_DATUM_SHA),
            (a.old_dem/"service.json",F.OLD_SERVICE_SHA),(a.old_dem/"export.json",F.OLD_EXPORT_SHA),
            (a.m12_summary,F.M12_SHA)):
        C.checked(path,digest)
    for name in ("scope.json","named-current-layer.json","named-current-features.json","named-current-query.json",
                 "named-legacy-layer.json","named-legacy-features.json","named-legacy-query.json","water.geojson","legacy-water.geojson"):
        C.checked(a.reservoir_source/name,R.SOURCE_HASHES[name])
    files={p.relative_to(a.source).as_posix() for p in a.source.rglob("*") if p.is_file()}
    if files!=set(SOURCE_HASHES):
        raise ValueError("Incomplete extension source inventory")
    for name,digest in SOURCE_HASHES.items():
        C.checked(a.source/name,digest)
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    f=P.load(a.frame);frame=et.Frame(f);old=et.Terrain(a.old_dem)
    if old.noaa["mslM"]!=.765 or frame.horizontal!=C.SCALE or frame.vertical!=C.SCALE:
        raise ValueError("Changed frame/datum")
    cfg=P.load(a.reservoir_source/"scope.json");study=box(*cfg["studyXZ"])
    current,_=R.verified_named(a.reservoir_source,"current",frame)
    legacy,_=R.verified_named(a.reservoir_source,"legacy",frame)
    named=current.union(legacy)
    plan=P.load(a.source/"grid-plan.json")
    if plan!=F.grid_plan(old.geometry,[old.values.shape[1],old.values.shape[0]],cfg,frame):
        raise ValueError("Changed same-lattice scope")
    service=P.load(a.source/"service.json")
    old_service=P.load(a.old_dem/"service.json")
    F.validate_service(service,old_service)
    cat=P.load(a.source/"source-catalog.json")
    receipt=P.load(a.source/"catalog-query.json")
    # Reapply exact query identities and datum schema to the stored bytes.
    def replay(url,params):
        if params.get("returnCountOnly"):return {"count":receipt["count"]}
        if params.get("returnIdsOnly"):return {"objectIds":receipt["beforeIds"]}
        return cat
    if receipt["beforeIds"]!=receipt["afterIds"] or F.query_catalog(plan,replay)!=(cat,receipt):
        raise ValueError("Changed extension query receipt")
    request=P.load(a.source/"export-request.json");export=P.load(a.source/"export.json")
    if F.fetch_image(plan,lambda u,p:export)!=(request,export):
        raise ValueError("Changed export schema")
    new=Raster(a.source/"terrain.tif")
    align=alignment(old,new,plan)
    overlap=overlap_evidence(old,new,plan)
    xz,oh,_,_=R.pixel_lattice(old,frame,study)
    nh=matching_pixels(new,frame,xz)
    inside=S.covers(named,S.points(xz[:,0],xz[:,1]))
    pix={"study":support_counts(oh,nh),"namedPolygon":support_counts(oh[inside],nh[inside])}
    xy,_=R.ring_points(current)
    boundary=support_counts(R.sample_heights(xy,old,frame),R.sample_heights(xy,new,frame))
    od,nd=R.interpolation_extent(old,frame),R.interpolation_extent(new,frame)
    combined=od.union(nd)
    summary={
        "activation":"inactive","installed":False,"compositeDEMEmitted":False,
        "terrainGeometryEmitted":False,"waterGeometryEmitted":False,"roadGeometryEmitted":False,
        "sourceHashes":SOURCE_HASHES,"priorM12SummarySha256":F.M12_SHA,
        "sourceServiceDescription":service["serviceDescription"],
        "sourceServiceMetadataSameObject":service==old_service,
        "sourceCatalogCount":receipt["count"],"sourceCatalogAllUSGS_NAVD88_BareEarth":True,
        "newRasterSize":new.size,"newRasterValidPixels":int(new.valid.sum()),"newRasterTotalPixels":new.valid.size,
        "newRasterNAVD88RealM":C.quantiles(new.values[new.valid]),
        "horizontalScale":C.SCALE,"naturalVerticalScale":C.SCALE,"numericalLandDatum":old.noaa,
        "alignment":align,"overlap":overlap,"actualPixelSupport":pix,"actualBoundarySupport":boundary,
        "studyOutsideCombinedInterpolationFootprintsGameM2":study.difference(combined).area,
        "namedOutsideCombinedInterpolationFootprintsGameM2":named.difference(combined).area,
        "coastalMaskDomainStillDoesNotCoverNamedReservoir":True,
        "allStructureTransportLandHabitatStageAndBathymetryHoldsRemain":True
    }
    out.mkdir(mode=0o700,parents=True)
    plot(out/"private-eastern-dem.png",old,new,plan,frame,current,legacy,study)
    summary["plotSha256"]=P.sha(out/"private-eastern-dem.png")
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()
