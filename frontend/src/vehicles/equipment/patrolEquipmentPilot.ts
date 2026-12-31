import type { EquipmentSurvey } from "./emergencyEquipment.ts";

// The legacy surveyed patrol roof/foot/z positions, pinned to the normalized
// donor catalog digest. Envelope is deliberately limited to the existing bar
// footprint, not a claim that other hardware or the cabin has clearance.
// These are preview candidates until the new geometry is inspected on both
// private donors. No automatic attachment to active world vehicles.
export const patrolEquipmentPilots: readonly EquipmentSurvey[] = [
  {vehicleId:"review-camry-xv70-hybrid",assetSha256:"f23c0c171ba7cee95b49efec9ed2a274195c0d2fabedaa9d8d1180aa76868690",role:"law",
    sockets:[{id:"roof-main",kind:"roof-bar",origin:[0,1.405,-.15],clear:[1.137,.14,.205],feet:.515}]},
  {vehicleId:"review-fortuner-sigma4",assetSha256:"0091825e35c28b9b1254774ae5475f7048821fa10c8abcbf66557e65460b460d",role:"law",
    sockets:[{id:"roof-main",kind:"roof-bar",origin:[0,1.747,-.15],clear:[1.137,.14,.205],feet:.415}]},
];
