// These two south arms touch only eastbound Palm. Keep the raised
// divider in place when placing road openings, paint and turn guides.
export function keepsPalmMedian(name:string):boolean {
  return name==="Thermal" || name==="18th";
}
