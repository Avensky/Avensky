// Half-open triangle ranges on the full exports. Match the original material,
// index count, first vertex and its position before separating any faces.
export const mirrorParts = {
  sierra: [
    {material: "chrome", count: 2607, vertex: 0,
      point: [0.1061987,0.5789695,1.0437994], ranges: [[0,18]]},
    {material: "chrome", count: 29934, vertex: 8045,
      point: [0.9600797,0.2676843,1.2274128], ranges: [[8285,8338],[9935,9978]]},
  ],
  timecar: [
    {material: "Time:BTTF_TimeMachine1_1985Coloured_Material1", count: 28500, vertex: 543,
      point: [-0.8215748,0.2183063,0.4419889], ranges: [[461,462],[4957,4959],[5071,5073],[9490,9491]]},
  ],
  supra: [
    {material: "t:Toyota_GRSupraTNR6_2020InteriorA_Material1", count: 191241, vertex: 45957,
      point: [0.038825,0.090552,-1.070753], ranges: [[52413,52443]]},
    {material: "t:Toyota_GRSupraTNR6_2020Coloured_Material1", count: 83676, vertex: 3006,
      point: [-0.974101,0.062533,-0.987029], ranges: [[2594,2630],[21750,21786]]},
  ],
  charger70: [
    {material: "Coloured", count: 154593, vertex: 15439,
      point: [0.8613482,0.269867,0.3315158], ranges: [[5748,5750],[5830,5837],[5933,5935],[5943,5956],[6045,6050],[38591,38609]]},
  ],
  skyline34: [
    {material: "rNissan_SkylineGTRR34F2_1999Coloured_Material1", count: 31164, vertex: 3269,
      point: [-0.9077714,0.3608068,0.3405437], ranges: [[3130,3136],[3138,3140],[3170,3172],[3349,3357],[3384,3386],[6563,6569],[10352,10354]]},
  ],
  ae86: [
    {material: "Interior.002", count: 214224, vertex: 1230,
      point: [0.0394832,1.1657391,0.1472156], ranges: [[1968,2064]]},
  ],
} as const;
