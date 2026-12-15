// Practice-world E Street braid. Apply after base road corrections and before native fitting.
// Pavement levels are game design elevations. The local approaches fit the retained blocks.
function simplifyAuthoredRoad(road) {
  // Choose the design stations of this practice-world overlay before the native
  // fitter runs. Retain the original cross sections, cap poses and merge guides.
  // Keep the surveyed Hermite bows on both E Street ramps until the
  // physical fitter has evaluated their heading and clearance.
  if(road.id.startsWith('e-street-to-'))return road;
  const rows=road.rows;
  const kept = new Set([0,1,2,rows.length-3,rows.length-2,rows.length-1]);
  
  function section(a,b) {
    if(b<=a+1) return;
    let largest=1, index=-1;
    const start=rows[a],end=rows[b];
    for(let i=a+1;i<b;i++) {
      const row=rows[i], t=(row[5]-start[5])/(end[5]-start[5]);
      const merge=road.id==="e-street-to-sr54-east" && row[2]<1014 ||
        road.id==="e-street-to-i5-north" && row[2]<949;
      const plan=merge ? 0.22 : 1.30, height=merge ? 0.007 : 0.14;
      const width=road.width/2;
      for(const offset of [-width,width]) {
        const at=(r,axis,normal)=>r[axis]+offset*r[normal];
        const error=(k,n)=>at(row,k,n)-(at(start,k,n)*(1-t)+at(end,k,n)*t);
        const vertical=row[1]-(start[1]*(1-t)+end[1]*t);
        const score=Math.max(Math.hypot(error(0,3),error(2,4))/plan,Math.abs(vertical)/height);
        if (score>largest) {largest=score;index=i;}
      }
    }
    if(index<0)return;
    kept.add(index);
    section(a,index);
    section(index,b);
  }
  // Keep the ends of short level junction pads even where their curvature is tiny.
  for(let i=2; i<rows.length-2; i++) {
    const a=Math.abs(rows[i][1]-rows[i-1][1]) < 1e-8;
    const b=Math.abs(rows[i+1][1]-rows[i][1]) < 1e-8;
    if(a !== b) kept.add(i);
  }
  const anchor=[...kept].sort((a,b)=>a-b);
  for(let i=1; i<anchor.length; i++) section(anchor[i-1],anchor[i]);
  const retained=[...kept].sort((a,b)=>a-b).map(i=>rows[i]);
  return {...road,rows:retained,points:retained.slice(1,-1).map(row=>row.slice(0,3))};
}

export function buildEStreetBraid(sourceRoads) {
  // Coordinates are metres in the authored South Bay practice-world frame.
  // Merge targets are sampled from the supplied road mesh, including its lane offset.
  const lookup = new Map(sourceRoads.map(road => [road.id, road]));
  const sampleStep = 2;
  const fork = "e-street:north-fork";
  const signal = "e-street:east-signal";
  const roadIds = {
    west: "e-street-west", east: "e-street-east", entry: "e-street-north-approach",
    freeway: "e-street-to-i5-north", connector: "e-street-to-sr54-east"
  };

  function receive(roadId, z, laneOffset) {
    const road = lookup.get(roadId);
    if (!road) throw new Error(`E Street requires ${roadId}`);
    const rows = road.rows;
    let index = 1;
    for (let i = 2; i < rows.length - 2; i++) {
      if (Math.abs(rows[i][2] - z) < Math.abs(rows[index][2] - z)) index = i;
    }
    function point(row) {
      return [row[0] + row[3] * laneOffset, row[1], row[2] + row[4] * laneOffset];
    }
    const previous = point(rows[index - 1]);
    const next = point(rows[index + 1]);
    const target = point(rows[index]);
    const dz = next[2] - previous[2];
    if (!(dz < 0)) throw new Error(`Unexpected receiving road direction for ${roadId}`);
    return {roadId, row: index, station: rows[index][5], laneOffset, point: target,
      knot: [target[2], target[0], target[1], (next[0]-previous[0])/dz, (next[1]-previous[1])/dz]};
  }
  // Each knot gives z, x, pavement elevation, dx/dz and dy/dz.
  function northbound(knots) {
    const points = [];
    for (let i = 1; i < knots.length; i++) {
      const a = knots[i-1], b = knots[i];
      const dz = b[0] - a[0];
      const count = Math.ceil(Math.abs(dz) / sampleStep);
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const t = j / count, u = 1 - t;
        function axis(k, slope) {
          return (1 + 2*t)*u*u*a[k] + t*u*u*dz*a[slope]
            + t*t*(3 - 2*t)*b[k] - t*t*u*dz*b[slope];
        }
        points.push([axis(1, 3), axis(2, 4), a[0] + t*dz]);
      }
    }
    return points;
  }
  function eastbound(x0, x1) {
    const points = [];
    const count = Math.ceil((x1-x0) / sampleStep);
    for (let i=0; i<=count; i++) points.push([x0+(x1-x0)*i/count, 16.5, 1240]);
    return points;
  }
  function makeRoad(id, name, points, from, to, kind) {
    const isRamp = kind === "ramp";
    const halfWidth = isRamp ? 3.2 : 5.5;
    const rows = [];
    let distance = 0;
    let previous = points[0];
    for (let i=0; i<points.length; i++) {
      const point = points[i];
      distance += Math.hypot(point[0]-previous[0], point[2]-previous[2]);
      previous = point;
      const a = points[Math.max(0, i-1)], b = points[Math.min(points.length-1, i+1)];
      const dx = b[0]-a[0], dz = b[2]-a[2], span = Math.hypot(dx, dz);
      rows.push([...point, -dz/span, dx/span, distance, halfWidth, halfWidth]);
    }
    // The source row convention reserves each end row for pavement overlap.
    function cap(row, extension) {
      const copy = row.slice();
      copy[0] += row[4] * extension;
      copy[2] -= row[3] * extension;
      copy[5] += extension;
      return copy;
    }
    return {id, name, from, to, kind, oneWay: isRamp, width: halfWidth*2,
      speed: isRamp ? 45 : 40, lanes: {forward: 1, backward: isRamp ? 0 : 1}, length: distance,
      points, rows: [cap(rows[0], -1.25), ...rows, cap(rows[rows.length-1], 1.25)]};
  }

  const freeway = receive("i5-north-4", 916, 5.475);
  const connector = receive("ramp-i5-sr54-1", 974, 0);
  const commonFork = [1175, 455, 15.5, 0.50, 0];
  const entry = northbound([[1240, 496, 16.5, 0.1, 0], [1233,494.0,16.5,0.45,0], [1215, 482, 16.1, 0.76, 0.025], commonFork]);
  const left = northbound([commonFork, [1155, 440.5, 15.5, 0.97, 0], [1145, 430, 15.26, 1.06, 0.045], [1110, 395, 13.1, 0.76, 0.07],
    [1085, 382.9, 11.36, 0.20, 0.073], [1050, 378, 8.68, 0.27, 0.078],
    [1005, 367.6, 5.15, 0.18, 0.078], [980, 365.05, 3.23, 0.21, 0.076],
    [958, 356.95, 1.61, 0.54, 0.068], [948.5, 351.3, 1.228, 0.64, 0.006], [939, 345.5, 1.209, 0.48, 0.001], freeway.knot]);
  // Approach beside the existing Exit 9 lane before the two pavements coincide.
  // A shallow taper follows its camber-free mesh and keeps the merge coplanar.
  const targetRows = lookup.get(connector.roadId).rows;
  const taperStart = receive(connector.roadId, 1052, 0).row;
  const taperLength = targetRows[connector.row][5] - targetRows[taperStart][5];
  const taper = targetRows.slice(taperStart, connector.row + 1).map(row => {
    const u = (targetRows[connector.row][5] - row[5]) / taperLength;
    const offset = 25 * u * u;
    // Both shoulders are coplanar with the receiving ribbon throughout their overlap.
    const elevation = row[1] + 1.45 * Math.max(0, (u - 0.54)/0.46) ** 2;
    return [row[0] + row[3] * offset, elevation, row[2] + row[4] * offset];
  });
  const [first, next] = taper, dz = next[2] - first[2];
  const join = [first[2], first[0], first[1], (next[0]-first[0])/dz, (next[1]-first[1])/dz];
  const right = [...northbound([commonFork, [1145,447,15.5,0.20,0], [1090,436,13.7,0.22,0.045], join]), ...taper.slice(1)];
  const ramps = [
    makeRoad(roadIds.entry, "E Street northbound entrance", entry, signal, fork, "ramp"),
    makeRoad(roadIds.freeway, "E Street to I-5 north", left, fork, "e-street:i5-north-merge", "ramp"),
    makeRoad(roadIds.connector, "E Street to SR-54 east", right, fork, "e-street:54-east-merge", "ramp")
  ];
  // These two local approaches are fitted to the practice-world block. The west
  // connection meets the existing H Street surface signal outside the freeway.
  function approachGeometry(segments, startY, endY, levelStart, levelEnd) {
    const points = [], distances = [];
    let length = 0;
    for (const [a,b,c,d] of segments) {
      const controlLength = Math.hypot(b[0]-a[0], b[1]-a[1]) +
        Math.hypot(c[0]-b[0], c[1]-b[1]) + Math.hypot(d[0]-c[0], d[1]-c[1]);
      const count = Math.ceil(controlLength/sampleStep);
      for(let j=points.length ? 1 : 0; j<=count; j++) {
        const t = j/count, u = 1-t;
        const point = [0,0,0];
        for(const [k,index] of [[0,0],[1,2]]) {
          point[index] = u**3*a[k] + 3*u*u*t*b[k] + 3*u*t*t*c[k] + t**3*d[k];
        }
        const previous = points.at(-1);
        if(previous) length += Math.hypot(point[0]-previous[0],point[2]-previous[2]);
        points.push(point);
        distances.push(length);
      }
    }
    for(let i=0;i<points.length;i++){
      const t = Math.max(0,Math.min(1,(distances[i]-levelStart)/(length-levelEnd-levelStart)));
      // Parabolic grade transitions bracket a constant centre grade.
      const ease=0.15;
      const y = t<ease ? t*t/(2*ease*(1-ease)) : t>1-ease
        ? 1-(1-t)**2/(2*ease*(1-ease)) : (t-ease/2)/(1-ease);
      points[i][1] = startY+(endY-startY)*y;
    }
    return points;
  }
  const westHost = lookup.get("street-0"), eastHost = lookup.get("street-17");
  if (!westHost || !eastHost) throw new Error("Missing E Street surface approach");
  const w = westHost.points.at(-1), e = eastHost.points[0];
  const west = approachGeometry([
    [[w[0],w[2]],[405,1381],[363,1382],[351,1351]],
    [[351,1351],[343,1330],[328,1292],[332,1265]],
    [[332,1265],[336,1239],[368,1240],[400,1240]]
  ],w[1],16.5,9,12);
  const east = approachGeometry([
    [[496,1240],[526,1240],[563,1240],[565,1204]],
    [[565,1204],[567,1168],[553,1139],[530,1102]],
    [[530,1102],[516,1080],[507,1069],[e[0],e[2]]]
  ],16.5,e[1],32,12);
  const roads = [makeRoad(roadIds.west,"West local approach to E Street",west,westHost.to,"e-street:west-signal","street"),
    makeRoad("e-street-bridge","E Street",eastbound(400,496),"e-street:west-signal",signal,"street"),
    makeRoad(roadIds.east, "East local approach to E Street", east,signal,eastHost.from,"street"), ...ramps];
  function port(id, target) {
    return {fromRoad: id, toRoad: target.roadId, toRow: target.row, toStation: target.station,
      laneOffset: target.laneOffset, point: target.point};
  }
  return {roads: roads.map(simplifyAuthoredRoad), mergePorts: [port(roadIds.freeway, freeway), port(roadIds.connector, connector)],
    crossings: [{upperRoad: roadIds.freeway, lowerRoad: connector.roadId},
      {upperRoad: "sr54-east-1", lowerRoad: roadIds.freeway}]};
}

function eStreetSupports(roads, terrain) {
  const byId = new Map(roads.map(road => [road.id, road]));
  function terrainHeight(x, z) {
    const {bounds, columns, rows, heights} = terrain;
    const u = Math.max(0,Math.min(columns-1-1e-7,(x-bounds.west)/(bounds.east-bounds.west)*(columns-1)));
    const v = Math.max(0,Math.min(rows-1-1e-7,(z-bounds.north)/(bounds.south-bounds.north)*(rows-1)));
    const i = Math.floor(u), j = Math.floor(v), k = j*columns+i, dx=u-i, dz=v-j;
    return dx+dz <= 1 ? heights[k]*(1-dx-dz)+heights[k+1]*dx+heights[k+columns]*dz
      : heights[k+columns+1]*(dx+dz-1)+heights[k+1]*(1-dz)+heights[k+columns]*(1-dx);
  }
  function pier(id, roadId, station, width, depth) {
    const road=byId.get(roadId), rows=road.rows;
    const i=rows.findIndex(row => row[5]>=station);
    const a=rows[i-1], b=rows[i], dz=b[2]-a[2], dx=b[0]-a[0], span=Math.hypot(dx,dz);
    const t=(station-a[5])/(b[5]-a[5]), lerp=k=>a[k]+(b[k]-a[k])*t;
    const x=lerp(0), z=lerp(2), top=lerp(1)-.09-Math.abs((b[1]-a[1])/span)*depth/2;
    const tx=dx/span, tz=dz/span;
    let bottom=Infinity;
    for(const u of [-width/2,width/2]) for(const v of [-depth/2,depth/2]) {
      bottom=Math.min(bottom,terrainHeight(x-u*tz+v*tx,z+u*tx+v*tz)-.08);
    }
    return {id,roadId,position:[x,bottom,z],size:[width,top-bottom,depth],
      yaw:Math.atan2(dx,dz)*180/Math.PI,foundationInset:.08};
  }
  return [
    pier("pier-e-street-west-bank","e-street-west",byId.get("e-street-west").length-20,5.2,1.5),
    pier("pier-e-street-east-bank","e-street-bridge",58,5.2,1.5),
    pier("pier-e-street-braid-south","e-street-to-i5-north",48,2.8,1.5),
    pier("pier-e-street-braid-north","e-street-to-i5-north",155,2.8,1.5)
  ];
}

export function applyEStreetBraid(source) {
  const delta = buildEStreetBraid(source.roads);
  if (source.roads.some(road => road.id === delta.roads[0].id)) {
    throw new Error("E Street is already present in this source");
  }
  const newRoads = new Map(delta.roads.map(road => [road.id, road]));
  const ports = new Map(delta.mergePorts.map(port => [port.toRoad, port]));
  const downstream = id => `${id}-after-e-merge`;
  const mergeNode = port => newRoads.get(port.fromRoad).to;
  const roads = [], edges = [], nodes = source.nodes.slice();
  const connections = source.connections.map(connection => ports.has(connection.from)
    ? {...connection, from: downstream(connection.from), fromEdge: downstream(connection.fromEdge)}
    : connection);
  function link(from, to, via, kind, fromEdge = from, toEdge = to) {
    connections.push({from, to, fromEdge, toEdge, via, kind});
  }
  // Interpolate along the existing ribbon for the 1.25 m end caps. At a splice
  // the two surfaces thus share the source segment on each side of their seam.
  function capAt(cut, neighbor, side) {
    const distance = Math.min(1.25, Math.abs(neighbor[5] - cut[5]) / 2);
    const t = side * distance / (neighbor[5] - cut[5]);
    return cut.map((value, axis) => value + (neighbor[axis] - value) * t);
  }
  function edge(id, roadId, from, to, points) {
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      length += Math.hypot(points[i][0] - points[i-1][0], points[i][2] - points[i-1][2]);
    }
    return {id, roadId, from, to, points, length};
  }
  for (const road of source.roads) {
    const port = ports.get(road.id);
    if (!port) { roads.push(road); continue; }
    const k = port.toRow, cut = road.rows[k], tailId = downstream(road.id);
    const first = [...road.rows.slice(0, k+1), capAt(cut, road.rows[k+1], 1)];
    const last = [capAt(cut, road.rows[k-1], -1), ...road.rows.slice(k)].map(row => {
      const copy = row.slice();
      copy[5] -= cut[5];
      return copy;
    });
    roads.push({...road, to: mergeNode(port), points: road.points.slice(0,k), rows: first, length: cut[5]},
      {...road, id: tailId, from: mergeNode(port), points: road.points.slice(k-1), rows: last,
        length: road.length - cut[5]});
    link(road.id, tailId, mergeNode(port), "continuation");
    link(port.fromRoad, tailId, mergeNode(port), "declared-ramp-join");
  }
  for (const previous of source.edges) {
    const port = ports.get(previous.id);
    if (!port) { edges.push(previous); continue; }
    const i = port.toRow - 1;
    const first = [...previous.points.slice(0,i), port.point];
    const last = [port.point, ...previous.points.slice(i+1)];
    edges.push(edge(previous.id, previous.roadId, previous.from, mergeNode(port), first));
    const id = downstream(previous.id);
    edges.push(edge(id, id, mergeNode(port), previous.to, last));
  }
  for (const road of delta.roads) {
    roads.push(road);
    if (road.oneWay) edges.push(edge(road.id,road.id,road.from,road.to,road.points));
    else {
      edges.push(edge(road.id+":forward",road.id,road.from,road.to,road.points));
      edges.push(edge(road.id+":reverse",road.id,road.to,road.from,[...road.points].reverse()));
    }
    for (const [id,position] of [[road.from,road.points[0]],[road.to,road.points.at(-1)]]) {
      if (nodes.some(node => node.id === id)) continue;
      nodes.push({id,position,kind: id.includes("merge") ? "freeway-socket" : "surface-junction"});
    }
  }
  const [west, bridge, east, approach, freeway, connector] = delta.roads;
  // Each end lands on an existing local road. Only add turns at that endpoint.
  for (const [road,node,inbound,outbound] of [
    [west,west.from,west.id+":reverse",west.id+":forward"],
    [east,east.to,east.id+":forward",east.id+":reverse"]
  ]) {
    for (const existing of source.edges) {
      if (existing.from === node) link(road.id,existing.roadId,node,"surface-turn",inbound,existing.id);
      if (existing.to === node) link(existing.roadId,road.id,node,"surface-turn",existing.id,outbound);
    }
  }
  link(west.id,bridge.id,west.to,"surface-turn",west.id+":forward",bridge.id+":forward");
  link(bridge.id,west.id,west.to,"surface-turn",bridge.id+":reverse",west.id+":reverse");
  link(bridge.id,east.id,bridge.to,"surface-turn",bridge.id+":forward",east.id+":forward");
  link(east.id,bridge.id,bridge.to,"surface-turn",east.id+":reverse",bridge.id+":reverse");
  link(bridge.id,approach.id,bridge.to,"surface-turn",bridge.id+":forward");
  link(east.id,approach.id,bridge.to,"surface-turn",east.id+":reverse");
  link(approach.id,freeway.id,approach.to,"declared-ramp-join");
  link(approach.id,connector.id,approach.to,"declared-ramp-join");
  const signal = bridge.points.at(-1), half = 5.5;
  const apron = {id:"surface-e-street-east-signal", node: bridge.to, kind:"surface-intersection",
    rows:[-half, half].map(dz => [-half, half].map(dx => [signal[0]+dx, signal[1], signal[2]+dz]))};
  const byEdge = new Map(edges.map(item => [item.id, item]));
  const byRoad = new Map(roads.map(item => [item.id, item]));
  function route(id, label, ids) {
    const roadIds=[], steps=[];
    let length = 0;
    for (const edgeId of ids) {
      const item = byEdge.get(edgeId);
      roadIds.push(item.roadId);
      steps.push({s:length,roadId:item.roadId,text:byRoad.get(item.roadId).name});
      length += item.length;
    }
    return {id,label,from:byEdge.get(ids[0]).from,to:byEdge.get(ids.at(-1)).to,
      roadIds,edgeIds:ids,steps,length};
  }
  const routes = source.routes.map(old => old.edgeIds.some(id => ports.has(id))
    ? route(old.id, old.label, old.edgeIds.flatMap(id => ports.has(id) ? [id, downstream(id)] : [id]))
    : old);
  for (const port of delta.mergePorts) {
    const branch = newRoads.get(port.fromRoad);
    const path = [west.id+":forward",bridge.id+":forward",approach.id,branch.id,downstream(port.toRoad)];
    routes.push(route(port.fromRoad, branch.name, path));
  }
  // Split ownership only where the original support sits on a downstream span.
  const supports = source.supports.map(support => {
    const port = ports.get(support.roadId);
    if (!port) return support;
    const road = source.roads.find(item => item.id === support.roadId);
    const distance = row => Math.hypot(row[0]-support.position[0],row[2]-support.position[2]);
    const owner = road.rows.reduce((a,b) => distance(a)<distance(b) ? a : b);
    return owner[5] > port.toStation ? {...support,roadId:downstream(support.roadId)} : support;
  });
  return {...source, roads, edges, nodes, connections, routes,
    supports: [...supports, ...eStreetSupports(delta.roads,source.terrain)],
    aprons:[...source.aprons, apron]};
}
