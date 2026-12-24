#!/usr/bin/env python3
"""Render the exact frozen JSON plan into a vector PDF and portable canvas inspector."""
from pathlib import Path
import argparse
import hashlib
import html
import json
import math
import textwrap

from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader

ROOT=Path(__file__).resolve().parents[2]
DATA=ROOT/'docs/world-builder/mall-main-plan'
COLORS={'floor':'#edf1f6','existing':'#d1dfed','retail':'#bce7d7','food':'#f2dcaa','activity':'#b6cff6',
        'service':'#dddce5','walk':'#d4efeb','fixture':'#879aae','line':'#45647e','route':'#158d7c','vehicle':'#61748b',
        'void':'#fbfcff','water':'#a5dce6','green':'#b3d6ba','new':'#82b7ff','gold':'#b28125','text':'#15263b'}


def read(n):return json.loads((DATA/n).read_text())


def rect(id,r,label='',kind='floor',**kw):
    return dict(id=id,type='rect',rect=r,label=label,fill=COLORS.get(kind,kind),stroke=COLORS['line'],**kw)


def line(id,pts,label='',width=1,role='route',**kw):
    return dict(id=id,type='line',points=pts,label=label,width=width,stroke=COLORS.get(role,role),**kw)


def pt2(p):return [p[0],p[2]] if len(p)==3 else p


def fitout_shapes(f,label=''):
    if not f.get('components'):
        return [rect(f['id'],f['rect'],label,'fixture',detail=f)]
    items=[rect(f['id'],f['rect'],label,'floor',dash=True,detail={k:v for k,v in f.items()if k not in['components','seatApproaches','interiorApproach']})]
    for p in f.get('seatApproaches',[])+([f['interiorApproach']]if f.get('interiorApproach')else[]):
        items.append(line(p['id'],[pt2(x)for x in p['points']],'',.08,'route',detail=p))
    for c in f['components']:items.append(rect(c['id'],c['rect'],'','fixture',detail=c))
    if f.get('opening'):
        d=f['opening'];x,y,z=d['point'];w=d['width'];pts=[[x,z-w/2],[x,z+w/2]]if d['wallNormalAxis']=='x'else[[x-w/2,z],[x+w/2,z]]
        items.append(line(d['id'],pts,'',.1,'route',detail=d))
    return items


def scene(id,title,bounds,items,notes,group='Site',subtitle='',dims=None):
    return dict(id=id,title=title,bounds=bounds,items=items,notes=notes,group=group,subtitle=subtitle,dimensions=dims or [])


def scenes():
    site=read('site.json');retail=read('retail-layouts.json');base=read('retail-baseline.json');pk=read('parking.json');b=read('buildings.json');src=read('source-audit.json')
    result=[];items=[]
    items.append(rect('source-site',site['siteBounds'],'','floor'))
    for l in site['landscape']:
        items.append(rect(l['id'],l['rect'],l['label'],'green' if l['kind']=='park' else 'walk',detail=l))
        if 'fountain'in l:items.append(dict(id='fountain',type='circle',point=l['fountain']['center'],radius=5,fill=COLORS['water'],stroke=COLORS['line'],label='Fountain'))
    if (DATA/'site-drive.json').exists():
        for surf in read('site-drive.json')['surfaces']:
            items.append(dict(id=surf['id'],type='poly',points=surf['outline'],fill='#aab7c5',stroke='#61748b',label='',detail={k:v for k,v in surf.items()if k!='outline'}))
    for p in site['paths']:
        if p['role']=='vehicle':items.append(line(p['id'],[pt2(x) for x in p['points']],p['label'],.18 if(DATA/'site-drive.json').exists()else p['width'],'vehicle',detail=p))
    for p in site['roadTieIns']:items.append(line(p['id'],[pt2(x) for x in p['points']],p['id'].split('/')[-1],p['width'],'vehicle',detail=p))
    for x in site['buildings']:
        items.append(rect(x['id'],x['rect'],x['label'] if x['id']not in['GARDEN','PARK']else'','existing' if x['kind']=='existing' else 'activity',detail=x))
        if x['id']in['GARDEN','PARK']:items.append({'id':x['id']+'-label','type':'annotation','point':[-27,(x['rect'][1]+x['rect'][3])/2],'label':x['label']})
    for r in site['optionalReserved']:
        if 'rect'in r:items.append(rect(r['id'],r['rect'],'Optional reserve','void',dash=True,detail=r))
    for p in site['paths']:
        if p['role']!='vehicle':items.append(line(p['id'],[pt2(x) for x in p['points']],p['label'],p['width'],'gold' if p['role']=='upper-pedestrian' else 'route',detail=p))
    for x in site['surfaceStalls']:items.append(rect(x['id'],x['rect'],x['id'].split('/')[-1],'existing',detail=x))
    for x in site['dropoffBays']:items.append(rect(x['id'],x['rect'],x['id'].split('/')[-1],'food',detail=x))
    for i,p in enumerate(site['planting']['targetTreePositions']):items.append(dict(id=f'tree-{i}',type='circle',point=p,radius=2.5,fill=COLORS['green'],stroke='#558966',label=''))
    result.append(scene('site','01 / One connected mall district',[-185,-174,195,194],items,[
      'One existing world: binational_practice. Main mall identity and position remain unchanged.',
      'Five buildings; nine required public floors. Solid fills are authoring footprints, not installed engine meshes.',
      'The upper bridge uses the +Z end gallery. The east central block remains toilets on both floors.',
      'Garage capacity 234; eight separate surface spaces for oversize vehicles; two drop-off bays.',
      'Regional road connection elevations come from current surface samples. Integrate their graded splices with the shared road pipeline.'],
      subtitle='Existing mall + parking + entertainment + Garden Row + Park Row',dims=[[-140,-166,140,-166,'280 m source width'],[-136,-170,-136,190,'360 m source length']]))
    for fid,y in [('G',0),('U',5.5)]:
        its=[rect('retail-shell',[-24,-64.2,24,64.2],'','floor')]
        if fid=='U':
            its.append(rect('atrium',[-4.165,-48,4.165,64],'ATRIUM VOID','void'))
            for z in [-20,20]:its.append(rect(f'cross-{z}',[-8,z-1.75,8,z+1.75],'Cross-bridge','walk'))
        for u in retail['units']:
            if u['floorId']!=fid:continue
            its.append(rect(u['id'],u['outline'],u['unit']+'\n'+u['label'],'existing' if u['preserveExisting'] else 'retail',detail={k:v for k,v in u.items()if k not in['fixtures','reservedCustomerRoutes']}))
            for f in u['fixtures']:its.extend(fitout_shapes(f))
            p=u['entry']['localPosition'];its.append(dict(id=u['entry']['id'],type='circle',point=pt2(p),radius=.35,fill=COLORS['route'],stroke=COLORS['route'],label='',detail=u['entry']))
        its.append(rect('source-WC-'+fid,[7.955,-7.9,20.172,7.9],'RETAIN\nWC BLOCK','service'))
        for c in src['verticalCirculation']:
            r=c.get('sourceBoundsMetres')
            if r:its.append(rect(c['id'],[r['min'][0],r['min'][2],r['max'][0],r['max'][2]],'Lift' if c['kind']=='lift' else 'Esc.','service',detail=c))
        if (DATA/'gallery-routes.json').exists():
            gallery=read('gallery-routes.json')
            for p in gallery.get('paths',gallery.get('routes',[])):
                points=p.get('sourceLocalWaypoints',p.get('points',[]))
                if points and abs(points[0][1]-y)<.02:
                    its.append(line(p['id'],[pt2(x) for x in points],p.get('label',''),min(.18,p.get('clearWidthMetres',1.8)),
                        'route'if p.get('sourceSat',{}).get('clear',True)else'#bd4e53',detail=p))
        for p in src['commonPorts']:
            pp=p['localThresholdDesignPoint']
            if abs(pp[1]-y)<.02:its.append(dict(id=p['id'],type='circle',point=pt2(pp),radius=.25,fill='#b28125',stroke='#b28125',label='',detail=p))
        result.append(scene('retail-'+fid,'02 / Main mall · '+('ground'if fid=='G'else'upper'),[-27,-68,27,68],its,[
          f'Walking datum +{y:.1f} m source / {6.81596+y:.5f} m world Y.',
          '20 equipped source units are retained across both floors; 26 shells receive the scheduled fit-outs.',
          'Green = proposed fit-out. Blue = retained furnished shop or equipped food unit.',
          'Entry dots distinguish the exact source/pilot points from proposed openings in the inspector.',
          'Upper cross-bridges are at source Z -20 and +20; Z +52 is an atrium void.',
          'All common entrance/WC/lift/stair doors remain required in the source door register.'],'Retail',
          '46 stable tenant IDs; no storefront is accepted as occupied by its sign alone',dims=[[-24,-66,24,-66,'48 m shell envelope'],[-26,-64,-26,64,'128 m retail length']]))
    for floor in pk['floors']:
        fid=floor['id'];y=floor['y'];its=[rect(fid,pk['footprint'],'','floor')]
        for x in pk['spaces']:
            if x['floorId']==fid:its.append(rect(x['id'],x['rect'],x.get('label',''),'walk'if'walk'in x['role'] or'lobby'in x['role'] else 'floor',detail=x))
        for x in floor['openings']:its.append(rect(x['id'],x['rect'],'Ramp void'if'ramp'in x['role'] else 'Lift','void',detail=x))
        for x in pk['stalls']:
            if x['floorId']==fid:its.append(rect(x['id'],x['rect'],x['id'].split(fid+'-')[-1],'food'if x['kind']=='accessible'else'existing',detail=x))
        for x in pk['columns']:
            if x['floorId']==fid:its.append(rect(x['id'],x['rect'],'','#c47575',detail=x))
        for core in pk['cores']:
            if core.get('mainStair'):its.append(rect(core['mainStair']['id'],core['mainStair']['rect'],'Stair','service',detail=core['mainStair']))
            elif 'rect'in core:its.append(rect(core['id'],core['rect'],core.get('kind','Core'),'service',detail=core))
        for x in pk['paths']:
            if x['floorId']==fid:its.append(line(x['id'],[pt2(p)for p in x['points']],x.get('label',''),x['width'],'route',detail=x))
        for x in pk['vehicleRoutes']:
            if x['floorId']==fid:its.append(line(x['id'],[[p[0],p[2]]for p in x['samples']],'',.18,'gold',detail={'id':x['id'],'minimumRadius':x.get('minimumRadius'),'evidence':'offline rear-axle swept plan; native maneuver open'}))
        for x in pk['connections']:
            if x['floorId']==fid:its.append(dict(id=x['id'],type='circle',point=pt2(x['point']),radius=.35,fill=COLORS['route'],stroke=COLORS['route'],label='',detail=x))
        result.append(scene('parking-'+fid,'03 / '+floor['label'],[60,-53,132,64],its,[
          f'78 spaces at datum {y:+.1f} m: 74 standard + 4 wider accessible spaces.',
          'Standard bay 2.7 x 5.4 m; wider bay 3.6 x 5.4 m plus side aisle. Main vehicle aisles 7.2 m.',
          'Two stairs and two lifts connect all three parking levels. Ground and upper west lobbies connect to the mall.',
          'Ramps occupy an open strip 12 x 64 m; flat floor must not cover the ramp void.',
          'Design admission target: vehicle body <=2.2 m wide, 5.1 m long, 2.2 m high. Check actual variants natively.',
          'Orange curves are evaluated sample routes, not proof that every bay maneuver passes in the engine.'], 'Parking',
          '234 garage spaces total · B2 excluded',dims=[[64,-51,128,-51,'64 m'],[130,-48,130,48,'96 m']]))
    for floor in b['floors']:
        fid=floor['id'];bb=next(x for x in b['buildings']if x['id']==floor['buildingId']);outline=floor['outline'];xs=[p[0]for p in outline];zs=[p[1]for p in outline];r=[min(xs),min(zs),max(xs),max(zs)]
        its=[rect(fid,r,'','floor')]
        for x in b['spaces']:
            if x['floorId']==fid:
                role=x.get('role','');kind='walk'if'circulation'in role or'lobby'in role or'veranda'in role else 'service'if x.get('occupancy')!='public' else 'activity'if'activity'in role or'cinema'in role else 'retail'
                label=x['label']
                if x['id'].endswith('/stock'):label=x['id'].split('/')[-2]+' stock'
                its.append(rect(x['id'],x['rect'],label,kind,detail=x))
        for x in b['fixtures']:
            if x['floorId']==fid:
                its.append(rect(x['id'],x['rect'],'','fixture',detail=x))
                for i,p in enumerate(x.get('instanceCenters',[])):
                    if isinstance(p,list):its.append(dict(id=x['id']+f'/seat-{i}',type='circle',point=pt2(p),radius=.19,fill='#425c73',stroke='#425c73',label=''))
        for p in b['paths']:
            if p['floorId']==fid:its.append(line(p['id'],[pt2(x)for x in p['points']],'',min(p['width'],.22),'route',detail=p))
        for d in b['doors']:
            if d['floorId']!=fid:continue
            px,py,pz=d['point'];w=d['width'];pts=[[px,pz-w/2],[px,pz+w/2]]if d['wallNormalAxis']=='x'else[[px-w/2,pz],[px+w/2,pz]]
            its.append(line(d['id'],pts,'',.22,'route',detail=d))
        result.append(scene(fid.split('/')[-1],'04 / '+floor['label'],[r[0]-3,r[1]-3,r[2]+3,r[3]+3],its,[
          bb['program'],f'Walking datum {floor["y"]:+.1f} m. Footprint {bb["footprintM"][0]} x {bb["footprintM"][1]} m.',
          'Each room, door, activity and reserved route has a stable authored ID in the inspector and JSON schedule.',
          'Gray groups show fixture envelopes; repeated seats/stations reuse shared resources.',
          'Cinema perimeter routes stay flat at +5.5 m; stepped seating is internal to each auditorium.',
          'Activity acceptance requires operating controls, shared state and reconnect; names and props alone do not pass.'],
          'Entertainment'if'/ENT'in fid else'Rows', 'Dimensioned rooms, furniture and required door openings',
          dims=[[r[0],r[1]-1.5,r[2],r[1]-1.5,f'{r[2]-r[0]:g} m'],[r[2]+1.5,r[1],r[2]+1.5,r[3],f'{r[3]-r[1]:g} m']]))
    for u in retail['units']:
        if u['preserveExisting']:continue
        r=u['outline'];its=[rect(u['id'],r,'','floor')]
        for i,rr in enumerate(u['reservedCustomerRoutes']):its.append(rect(u['id']+f'/route-{i}',rr,'','walk'))
        for i,f in enumerate(u['fixtures']):its.extend(fitout_shapes(f,str(i+1)))
        p=u['entry']['localPosition'];its.append(dict(id=u['entry']['id'],type='circle',point=pt2(p),radius=.2,fill=COLORS['route'],stroke=COLORS['route'],label='Entry',detail=u['entry']))
        notes=[f'{u["unit"]} / {u["label"]}',f'Floor {u["floorId"]}; datum {u["y"]:+.1f} m. 1.8 m interior aisle and clear front/rear circulation strips.',
               'Measured registered fixtures retain original size. Original fixture envelopes require production and matched collision.']
        for i,f in enumerate(u['fixtures']):
            rr=f['rect'];notes.append(f'{i+1}. {f["label"]}: {rr[2]-rr[0]:.2f} x {rr[3]-rr[1]:.2f} m; height {f["height"]:.2f} m.')
            if f.get('seatCount'):notes.append(f'   Includes {f["seatCount"]} measured chairs with separate clear approaches; no solid group collider.')
            if f.get('opening'):notes.append('   Hollow partitions, bench/mirror and 1 m privacy opening; interior approach remains clear.')
        notes.append(u.get('pilotRule','Fixed tenant; original stock/finish brief remains required.'))
        result.append(scene('fitout-'+u['unit'],'05 / '+u['unit']+' · '+u['label'],[r[0]-1,r[1]-1,r[2]+1,r[3]+1],its,notes,'Fit-outs',
          'Dimensioned proposed fit-out · not a native capture',dims=[[r[0],r[1]-.5,r[2],r[1]-.5,f'{r[2]-r[0]:g} m depth'],[r[2]+.5,r[1],r[2]+.5,r[3],f'{r[3]-r[1]:g} m bay']]))
    bridge=[x for x in site['paths']if x['role']=='upper-pedestrian'][0]
    its=[rect('WC',[7.955,-7.9,20.172,7.9],'Retain WC','service'),rect('source-end-shell',[-24,56,24,64.2],'Existing end','existing'),
         rect('upper-gallery',[4.165,56,8,64],'Gallery','walk'),rect('atrium-void',[-4.165,56,4.165,64],'Void','void'),
         line(bridge['id'],[pt2(x)for x in bridge['points']],'Supported bridge',3,'gold',detail=bridge)]
    result.append(scene('bridge','06 / Upper gallery connection',[-8,-10,68,78],its,[
       'Garage west lobby (64, +5.5, 0) -> outer X42 leg -> Z70 cross leg -> X6 end gallery.',
       '3.0 m clear deck; 2.4 m doorway centered X6. Independent supports; 0.35 m deck thickness target.',
       'Existing source end glazing node326: opening X4.8..7.2, Y5.5..7.9.',
       'Trim only the source node499 decorative threshold lip within the approach through Z64.65.',
       'New supported deck begins Z64.0 and joins the retained floor. Relocate declared source lamp/tree conflicts.',
       'The center at X0/Z64 is void. No direct bridge is routed through the two-floor WC block.'],
       'Connections','Source-aware addition with local facade interventions'))
    return result


def pdf_text(c,txt,x,y,width,size=10,color='#15263b',leading=None):
    c.setFillColor(HexColor(color));c.setFont('Helvetica',size);lead=leading or size*1.35
    # ReportLab fonts remain portable; replace decorative glyphs that Helvetica does not support.
    txt=txt.replace('≤','<=').replace('→','->').replace('−','-').replace('·',' / ').replace('×',' x ')
    for para in txt.split('\n'):
        line0=''
        for word in para.split():
            if c.stringWidth(line0+' '+word,'Helvetica',size)>width and line0:
                c.drawString(x,y,line0);y-=lead;line0=word
            else:line0=(line0+' '+word).strip()
        if line0:c.drawString(x,y,line0);y-=lead
    return y


def pdf_scene(c,s,box):
    bx,by,bw,bh=box;x0,z0,x1,z1=s['bounds'];scale=min((bw-26)/(z1-z0),(bh-26)/(x1-x0));ox=bx+(bw-(z1-z0)*scale)/2;oy=by+(bh-(x1-x0)*scale)/2
    def point(p):return ox+(p[1]-z0)*scale,oy+(p[0]-x0)*scale
    for it in s['items']:
        c.setStrokeColor(HexColor(it.get('stroke','#45647e')));c.setLineWidth(.5)
        if it.get('dash'):c.setDash(3,2)
        else:c.setDash()
        if it['type']=='rect':
            a,b0,d,e=it['rect'];px,py=point([a,b0]);ww=(e-b0)*scale;hh=(d-a)*scale;c.setFillColor(HexColor(it['fill']));c.rect(px,py,ww,hh,fill=1,stroke=1)
        elif it['type']=='line':
            if len(it['points'])<2:continue
            pp=c.beginPath();p=point(it['points'][0]);pp.moveTo(*p)
            for p0 in it['points'][1:]:pp.lineTo(*point(p0))
            c.setLineWidth(max(.45,it['width']*scale));c.setLineJoin(1);c.drawPath(pp)
        elif it['type']=='circle':
            px,py=point(it['point']);c.setFillColor(HexColor(it['fill']));c.circle(px,py,it['radius']*scale,fill=1,stroke=1)
        elif it['type']=='poly':
            pp=c.beginPath();pp.moveTo(*point(it['points'][0]))
            for p0 in it['points'][1:]:pp.lineTo(*point(p0))
            pp.close();c.setFillColor(HexColor(it['fill']));c.drawPath(pp,fill=1,stroke=1)
        elif it['type']=='annotation':
            px,py=point(it['point']);c.setFillColor(HexColor(COLORS['text']));c.setFont('Helvetica',8);c.drawCentredString(px,py,it['label'])
    # Labels are drawn last to keep routes below room names.
    for it in s['items']:
        label=it.get('label','')
        if not label or it['type']!='rect':continue
        a,b0,d,e=it['rect'];px,py=point([(a+d)/2,(b0+e)/2]);ww=(e-b0)*scale-5;hh=(d-a)*scale-5
        fs=min(9,max(5.2,min(ww/6,hh/3)))
        if ww<18 or hh<8:continue
        words=label.split();ls=[];ll=''
        for word in words:
            if c.stringWidth((ll+' '+word).strip(),'Helvetica',fs)>ww and ll:ls.append(ll);ll=word
            else:ll=(ll+' '+word).strip()
        if ll:ls.append(ll)
        maxlines=max(1,int(hh/(fs*1.15)));ls=ls[:maxlines]
        c.setFillColor(HexColor(COLORS['text']));c.setFont('Helvetica',fs)
        for k,ss in enumerate(ls):c.drawCentredString(px,py+(len(ls)-1)*fs*.6-k*fs*1.2,ss)
    for a,z,b,z2,label in s.get('dimensions',[]):
        p=point([a,z]);q=point([b,z2]);c.setStrokeColor(HexColor('#15263b'));c.setLineWidth(.5);c.line(*p,*q)
        for xx,yy in[p,q]:c.line(xx-3,yy-3,xx+3,yy+3)
        mid=((p[0]+q[0])/2,(p[1]+q[1])/2)
        c.setFillColor(HexColor('#15263b'));c.setFont('Helvetica',8);c.drawString(mid[0]+4,mid[1]+4,label)
    # Scale bar and orientation reflect actual source axes, not historic north aliases.
    length=10 if scale<15 else 2
    c.setStrokeColor(HexColor('#15263b'));c.setLineWidth(2);c.line(bx+15,by+10,bx+15+length*scale,by+10)
    c.setFont('Helvetica',8);c.drawString(bx+15,by+20,f'{length} m / source +Z right, +X up; regional N left')


def make_pdf(path,ss):
    W,H=1190.55,841.89;c=canvas.Canvas(str(path),pagesize=(W,H));c.setTitle('Avensky Main Mall / Coordinated Plans v1');c.setAuthor('Avensky')
    n=0
    def header(title,subtitle='Authored game plan / offline geometry / native and staging acceptance open'):
        nonlocal n;n+=1;c.setFillColor(HexColor('#f8fafc'));c.rect(0,0,W,H,fill=1,stroke=0)
        p=c.beginPath();p.moveTo(0,H);p.lineTo(W,H);p.lineTo(W-44,H-76);p.lineTo(0,H-76);p.close();c.setFillColor(HexColor('#0b1729'));c.drawPath(p,fill=1,stroke=0)
        c.setFillColor(HexColor('#82b7ff'));c.setFont('Helvetica-Bold',15);c.drawString(28,H-26,'AVENSKY / WORLD AUTHORING')
        c.setFillColor(HexColor('#e6efff'));c.setFont('Helvetica-Bold',19);c.drawString(28,H-52,title)
        pdf_text(c,subtitle,28,H-96,W-60,9,'#4b607a')
        c.setFont('Helvetica',8);c.setFillColor(HexColor('#4b607a'));c.drawString(28,18,'Main mall coordinated program v1 | source-local metres | 13 Dec 2026 Pacific | '+str(n).zfill(2))
        c.drawRightString(W-28,18,'Plan ≠ native gameplay acceptance'.replace('≠','is not'))
    header('The complete required plan set')
    y=H-145
    for text,size in [('ONE WORLD. FIVE BUILDINGS. NINE PUBLIC FLOORS.',25),('52 required retail units / 234 planned garage spaces / 8 surface spaces',18),('8 bowling lanes / 20 arcade stations / 6 karaoke rooms / 4 cinemas',18)]:
        y=pdf_text(c,text,35,y,W-70,size);y-=15
    y=pdf_text(c,'This issue freezes the main mall authoring program, resolves the parking ramps and B1 cut, plans all 26 remaining shells, preserves the 20 equipped source units, and connects the entertainment hall and two fixed retail rows. Every drawing is generated from the same source-bound JSON schedules.',35,y,780,13);y-=25
    for title,txt in [('Required','Original G and U; garage B1 / G / U; entertainment G / U; Garden Row G; Park Row G. All listed public rooms, doors and activities remain required.'),
      ('Optional','B2 and the main-site tower are outside this frozen program. They contribute no completion or parking capacity.'),
      ('Source truth','The mall uses its original saved object origin. Source +Z is regional south. The source WC block, upper atrium void, floor datums and private resource hashes are preserved.'),
      ('Release gates','Static plan checks do not prove native doors, driving, collisions, lifts, multiplayer, save/reconnect, mobile performance, engine captures or staging delivery. These remain implementation gates.'),
      ('Navigation','Open the companion HTML inspector; choose Site, Retail, Parking, Entertainment, Rows or Fit-outs. Tap any room/fixture for its exact ID, dimensions and source record. Pan/pinch/wheel to inspect.')]:
        y=pdf_text(c,title.upper(),35,y,155,11);y=pdf_text(c,txt,200,y+15,W-240,11)-18
    c.showPage()
    for s in ss:
        header(s['title'],s['subtitle']+' / source-bound authored plan; no engine capture')
        pdf_scene(c,s,(24,58,865,650));c.setStrokeColor(HexColor('#c9d3e0'));c.line(910,60,910,H-120)
        yy=H-135
        for i,note in enumerate(s['notes']):
            yy=pdf_text(c,f'{i+1:02}  '+note,930,yy,230,10);yy-=16
        c.showPage()
    # Dedicated section from the same canonical ramp profile.
    pk=read('parking.json');header('07 / Parking section and excavation')
    sx,sy=90,270;scx=12;scy=40
    for fid,yy in pk['section']['floorLevels'].items():
        c.setStrokeColor(HexColor('#c9d3e0'));c.setLineWidth(.8);c.line(sx,sy+yy*scy,sx+64*scx,sy+yy*scy);pdf_text(c,f'{fid} {yy:+.1f}m',35,sy+yy*scy,70,10)
    for i,r in enumerate(pk['ramps']):
        g=r['rise']/52
        def height(s):return r['fromPoint'][1]+(g*s*s/24 if s<=12 else g*(s-6)if s<=52 else r['rise']-g*(64-s)**2/24)
        for offset,color in [(0,'#158d7c'),(-.35,'#61748b')]:
            p=c.beginPath();p.moveTo(sx,sy+(height(0)+offset)*scy)
            for k in range(1,257):p.lineTo(sx+k/4*scx,sy+(height(k/4)+offset)*scy)
            c.setStrokeColor(HexColor(color));c.setLineWidth(2);c.drawPath(p)
        pdf_text(c,r['label']+f' / max {100*r["maximumGrade"]:.4f}%',sx+260,sy+(height(32)+.6)*scy,410,12)
    for s in[0,12,52,64]:
        c.setStrokeColor(HexColor('#c9d3e0'));c.line(sx+s*scx,120,sx+s*scx,640);pdf_text(c,f'Z {s-32:+g}',sx+s*scx-12,105,75,9)
    y=690
    for t in ['64m ramp run = 12m eased entry + 40m constant grade + 12m eased exit.',
      'B1 rise3.2m / max6.1538%; upper rise5.5m / max10.5769%. Slab thickness0.35m.',
      'Minimum stacked clear gap2.60m includes0.25m service reserve. Roof limit2.2m remains a vehicle-admission target.',
      'Remove the original Plaza_South slab and conflicting terrain inside B1 excavation; do not leave an invisible surface through the basement.',
      'B1 excavation footprint X63..129,Z-49..49 toY-3.75; required floorY-3.2. Native suspension, grade seams and all-bay maneuvers remain open.']:
        y=pdf_text(c,t,930,y,230,10)-15
    c.showPage()
    # Complete retail schedule, split to keep every row legible.
    retail=read('retail-layouts.json')['units'];b=read('buildings.json');rows=[]
    for u in retail:rows.append([u['unit'],u['floorId'],u['label'],'retain equipped'if u['preserveExisting']else'fit-out designed','rotating'if u['rotating']else'fixed'])
    for u in b['retailUnits']:rows.append([u['unitId'],u['floorId'].split('/')[-1],u['label']+' / '+u['program'],'added fixed plan','fixed'])
    for start in range(0,len(rows),22):
        header('08 / Complete tenant schedule',f'Rows {start+1}-{min(start+22,len(rows))} of52 / stable IDs and fixed operating programs')
        y=H-135;cols=[35,110,185,770,1000]
        for x,tx in zip(cols,['UNIT','FLOOR','TENANT / USE','PLAN ACTION','MODE']):pdf_text(c,tx,x,y,550 if x==185 else 180,10)
        y-=30
        for row in rows[start:start+22]:
            c.setStrokeColor(HexColor('#d9e2ec'));c.line(30,y-15,W-30,y-15)
            for k,(x,tx)in enumerate(zip(cols,row)):pdf_text(c,tx,x,y,565 if k==2 else 180 if k==3 else 95,10)
            y-=26
        c.showPage()
    src=read('source-audit.json');program=read('program.json');header('09 / Build handoff and acceptance gates')
    y=H-140
    texts=[('Source binding',json.dumps(src['binding'],indent=2)),('Required registers',f'{len(program["requiredPublicDoorOrOpeningIds"])} door/opening IDs; {len(program["requiredConnectionIds"])} connection IDs; {len(program["requiredEntertainmentIds"])} activity/service IDs. Exact records are in program.json and the component schedules.'),
      ('Residency and budgets','Current authored source: 2468 objects and20468/20480 complexity units. Only12 legacy units remain. These are authoring complexity units, not live collider counts. Do not append the expansion to a monolithic payload or raise caps. Use shared resources, owner sectors and floor/interior residency; native admission remains pending.'),
      ('Implementation sequence','Native GE02 pilot -> GW03/UW03 and all entrances -> shared fixture/modules -> connected roads and plazas -> source excavation + G/U/B1 -> functional entertainment -> exact-revision native multiplayer/performance and staging.'),
      ('Evidence labels','This book and viewer are authored plan renders. Source audits are offline measurements. Native runtime captures and native route/state tests must be collected separately against exact deployed revisions.'),
      ('Regional scope','Main mall authoring freeze completes one program. All23 centers remain subject to their own frozen program and gameplay gates, followed by a fresh integrated same-world audit. No center is accepted by this plan deliverable.')]
    for title,txt in texts:
        y=pdf_text(c,title.upper(),35,y,200,12);y=pdf_text(c,txt,250,y+16,880,10)-20
    c.showPage();c.save();return n


def make_html(path,ss):
    template=(ROOT/'scripts/planning/mall_plan_viewer.html').read_text()
    ss=json.loads(json.dumps(ss))
    # Coordinate buffers are already present on the rendered item; avoid duplicating long
    # sampled paths in its inspector prose. Full authoritative coordinates stay in JSON.
    for s in ss:
        for it in s['items']:
            d=it.get('detail',{})
            for key in['points','samples','sourceLocalWaypoints']:
                if isinstance(d.get(key),list)and len(d[key])>40:d[key]=f'{len(d[key])} coordinate samples; see the canonical source schedule.'
    payload={'title':'Avensky / Main Mall','scenes':ss,'program':read('program.json')}
    text=template.replace('__PLAN_DATA__',json.dumps(payload,ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
    path.write_text(text)


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--output-dir',required=True);args=ap.parse_args();out=Path(args.output_dir);out.mkdir(parents=True,exist_ok=True)
    ss=scenes();pdf=out/'Avensky-Main-Mall-Coordinated-Plans.pdf';htmlfile=out/'Avensky-Mall-Plan-Inspector.html'
    pages=make_pdf(pdf,ss);make_html(htmlfile,ss)
    receipt={'evidence':'authored-plan-render','nativeCapture':False,'pages':pages,'scenes':len(ss),'files':{p.name:{'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size}for p in[pdf,htmlfile]}}
    (out/'render-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt))


if __name__=='__main__':main()
