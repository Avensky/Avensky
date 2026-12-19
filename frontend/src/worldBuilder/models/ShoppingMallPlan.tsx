import type { LayoutObject } from "../document/layoutDocument";
import type { MallAsset } from "./shoppingMallCatalog";

export function ShoppingMallPlan({asset, item, ghost, collisionOnly}: {
  asset: MallAsset; item: LayoutObject; ghost: boolean; collisionOnly: boolean;
}) {
  if (!Object.values(item.model!.visible).some(Boolean) || (collisionOnly && !item.solid)) return null;
  // A plan shows room extents, not hundreds of thousands of projected SVG
  // triangles. Measured collision remains available in the 3D collision view.
  return <g aria-label="Shopping mall room extents"
    transform={`translate(${item.position[0]} ${item.position[2]}) rotate(${-item.yaw}) scale(${item.size[0] / asset.size[0]} ${item.size[2] / asset.size[2]})`}
    opacity={ghost ? 0.5 : 1}>
    {collisionOnly ? <text x="0" y="0" textAnchor="middle" fill="#4ce2b0" fontSize="6">3D collision detail</text>
      : asset.chunks.filter(chunk => chunk.role === "shell" || item.model!.visible.details).map(chunk =>
        <rect key={chunk.id} x={chunk.bounds.min[0]} y={chunk.bounds.min[2]}
          width={chunk.bounds.max[0] - chunk.bounds.min[0]} height={chunk.bounds.max[2] - chunk.bounds.min[2]}
          fill={chunk.role === "shell" ? "#385674" : "#61899c"} fillOpacity={chunk.role === "shell" ? 0.13 : 0.4}
          stroke="#91a7b1" strokeWidth=".6" vectorEffect="non-scaling-stroke"/>)}
  </g>;
}
