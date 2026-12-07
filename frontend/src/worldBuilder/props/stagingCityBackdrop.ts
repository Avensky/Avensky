import type { LayoutPart, V3 } from "../document/layoutDocument.ts";

export const timesSquareModel = {
  url: "/models/world/city_time_square.glb",
  label: "Times Square city backdrop",
  family: "City backdrops",
  credit: {
    author: "abhayexe",
    source: "https://sketchfab.com/3d-models/city-time-square-a684cd575bf1495ebb4175ba564a655f",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    changes: "City [time square ] · centered and scaled for placement",
  },
};

const tower = (position: V3, size: V3, color: string): LayoutPart => ({
  shape: "box", position, size, color, solid: false,
});

export const timesSquareScenery = {
  id: "stage-times-square",
  label: timesSquareModel.label,
  kind: "backdrop" as const,
  urls: [timesSquareModel.url],
  // XZ center and lowest Y of all transformed vertices in the source scene.
  origin: [9.377078, -0.034961, -0.007783] as V3,
  rawSize: [37.881033, 11.651741, 56.275064] as V3,
  // Original editor scale of 8.5, applied uniformly.
  size: [321.98878, 99.0398, 478.33804] as V3,
  // The two streets have eight individual tower meshes each. Other building
  // shells span multiple blocks and would cover the street if boxed together.
  parts: [
    tower([-0.12939, 0.50099, 0.41447], [0.14449, 0.99802, 0.17106], "#675c57"),
    tower([-0.43794, 0.4857, 0.42177], [0.11395, 0.96491, 0.15637], "#69717b"),
    tower([-0.44316, 0.48623, 0.0043], [0.10352, 0.96597, 0.13513], "#736c6a"),
    tower([-0.0727, 0.48623, 0.00008], [0.14549, 0.96597, 0.15756], "#64636c"),
    tower([-0.07717, 0.48623, -0.18761], [0.15443, 0.96597, 0.13533], "#74717a"),
    tower([-0.45123, 0.48624, -0.18932], [0.08809, 0.96598, 0.10952], "#6c7475"),
    tower([-0.10699, 0.48586, -0.41273], [0.21372, 0.96672, 0.17434], "#716464"),
    tower([-0.4776, 0.48739, -0.35807], [0.03469, 0.96829, 0.07185], "#757b84"),
    tower([0.12939, 0.50099, 0.41447], [0.14449, 0.99802, 0.17106], "#675c57"),
    tower([0.43794, 0.4857, 0.42177], [0.11395, 0.96491, 0.15637], "#69717b"),
    tower([0.44316, 0.48623, 0.0043], [0.10352, 0.96597, 0.13513], "#736c6a"),
    tower([0.0727, 0.48623, 0.00008], [0.14549, 0.96597, 0.15756], "#64636c"),
    tower([0.07717, 0.48623, -0.18761], [0.15443, 0.96597, 0.13533], "#74717a"),
    tower([0.45123, 0.48624, -0.18932], [0.08809, 0.96598, 0.10952], "#6c7475"),
    tower([0.10699, 0.48586, -0.41273], [0.21372, 0.96672, 0.17434], "#716464"),
    tower([0.4776, 0.48739, -0.35807], [0.03469, 0.96829, 0.07185], "#757b84"),
  ],
};
