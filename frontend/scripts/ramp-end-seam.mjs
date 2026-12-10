// A point sampler can step over a gap even when the GPS joins both ends.
// Compare the actual straight terminal edges of an equal-width two-arm apron.
function endRow(item, index) {
  const grid = item.terrain;
  if (!item.solid || grid?.columns !== 2 || grid.surface !== "firm" || grid.points.length < 4 || grid.points.length % 2)
    throw Error("Expected solid two-column pavement");
  const a = item.yaw*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  return [0,1].map(side => {
    const [u,v,w] = grid.points.at(index*2 + side);
    const x = u*item.size[0], z = w*item.size[2];
    return [item.position[0]+x*c+z*s, item.position[1]+v*item.size[1], item.position[2]+z*c-x*s];
  });
}

export function rampEndSeam(apron, arms, movement) {
  if (!["merge","diverge"].includes(movement) || arms.length !== 2 ||
      new Set([apron,...arms].map(item => item.id)).size !== 3)
    throw Error("Expected a directed mouth with two distinct arms");
  if (apron.terrain?.traffic !== "apron" ||
      arms.some(arm => !["one-way","yield"].includes(arm.terrain?.traffic)))
    throw Error("Expected an apron and directed ribbons");
  const [a,b] = endRow(apron,-1);
  const dx = b[0]-a[0], dz = b[2]-a[2], span = Math.hypot(dx,dz);
  if (!(span > 0)) throw Error("Collapsed apron edge");
  const station = p => ((p[0]-a[0])*dx + (p[2]-a[2])*dz)/span;
  const normal = p => ((p[2]-a[2])*dx - (p[0]-a[0])*dz)/span;
  if (endRow(apron,-2).some(p => !(normal(p) < 0))) throw Error("Reversed apron");
  const merge = movement === "merge";
  const rows = arms.map(arm => {
    const row = endRow(arm,merge ? -1 : 0);
    if (merge) row.reverse();
    if (!(station(row[0]) < station(row[1])) ||
        endRow(arm,merge ? -2 : 1).some(p => !(normal(p) > 0)))
      throw Error("Reversed or folded arm " + arm.id);
    return row;
  }).sort((u,v) => station(u[0])-station(v[0]));

  // For straight edges the maximum separation occurs at an endpoint.
  const middle = a.map((v,i) => (v+b[i])/2);
  const residuals = rows.flat().map((p,i) => {
    const q = [a,middle,middle,b][i];
    return {plan:Math.hypot(p[0]-q[0],p[2]-q[2]), height:Math.abs(p[1]-q[1])};
  });
  const maxPlanM = Math.max(...residuals.map(r => r.plan));
  const maxStepM = Math.max(...residuals.map(r => r.height));
  if (!Number.isFinite(maxPlanM+maxStepM)) throw Error("Invalid pavement seam");
  return {maxPlanM, maxStepM};
}
