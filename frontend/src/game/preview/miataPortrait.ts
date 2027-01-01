import { miataBaseId, miataModifiedId } from "../../vehicles/miataBase.ts";
import { roadMetadata } from "../../vehicles/stagingTestVehicles.ts";
import portraits from "../../vehicles/roadPortraitIds.json" with { type:"json" };

// Only the factory Base references another edition's cold-start image.
// A future dedicated cell takes precedence. Never borrow model metadata,
// registration, dimensions, paint or the saved copy's captured image.
export function miataFamilyTile(id:string) {
  if (id !== miataBaseId || roadMetadata.get(id)?.index !== -1) return;
  const index = roadMetadata.get(miataModifiedId)?.index;
  if (index !== undefined && Number.isInteger(index) && index >= 0 && index < 42 &&
      portraits[index] === miataModifiedId) return index;
}
