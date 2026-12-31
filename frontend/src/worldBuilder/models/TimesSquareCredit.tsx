import { timesSquareModel } from "../props/timesSquareSource";

export function TimesSquareCredit() {
  const { credit } = timesSquareModel;
  return <p className="ww-note">City artwork by <a href={credit.source} target="_blank" rel="noreferrer">{credit.author}</a>
    {" · "}<a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a>
    {" · Scaled and fitted for driving."}</p>;
}
