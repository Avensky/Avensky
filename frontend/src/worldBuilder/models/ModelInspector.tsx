import type { LayoutObject } from "../document/layoutDocument";
import { layoutAction, useLayoutStore } from "../state/layoutStore";
import { fittedCityModels } from "./timesSquareFit.mjs";
export function ModelInspector({ item }: { item: LayoutObject }) {
  const m = item.model!,
    update = useLayoutStore((s) => s.update);
  const fitted = fittedCityModels.get(m.asset);
  if (fitted) {
    let bottom = Infinity, top = -Infinity;
    for (const mesh of fitted.colliders) for (const vertex of mesh.vertices) {
      const height = item.position[1] + vertex[1] * item.size[1] / fitted.size[1];
      bottom = Math.min(bottom, height);
      top = Math.max(top, height);
    }
    return <section className="le-model-settings" aria-label="Measured city surfaces">
      <h3>{fitted.label}</h3>
      <p>{item.size[0].toFixed(1)} m wide × {item.size[2].toFixed(1)} m deep</p>
      <p>World elevation {bottom.toFixed(2)} to {top.toFixed(2)} m</p>
      <p>Use the collision view to inspect these surfaces against the city model.</p>
    </section>;
  }
  return (
    <section className="le-model-settings" aria-label="Prefab surfaces">
      <h3>Visible structure</h3>
      {(["floor", "walls", "roof", "details"] as const).map((key) => (
        <label className="le-check" key={key}>
          <input
            type="checkbox"
            aria-label={`Show garage ${key}`}
            disabled={item.locked}
            checked={m.visible[key]}
            onChange={(e) =>
              layoutAction(() =>
                update({
                  model: {
                    ...m,
                    visible: { ...m.visible, [key]: e.target.checked },
                  },
                }),
              )
            }
          />
          <span>
            {key === "details"
              ? "Decorative fixtures"
              : key === "roof"
                ? "Roof and ceiling"
                : key[0].toUpperCase() + key.slice(1)}
          </span>
        </label>
      ))}
      <h3>Physical surfaces</h3>
      {(["floor", "walls", "roof"] as const).map((key) => (
        <label className="le-check" key={key}>
          <input
            type="checkbox"
            aria-label={`Garage ${key} collision`}
            disabled={item.locked || !item.solid}
            checked={m.collision[key]}
            onChange={(e) =>
              layoutAction(() =>
                update({
                  model: {
                    ...m,
                    collision: { ...m.collision, [key]: e.target.checked },
                  },
                }),
              )
            }
          />
          <span>
            {key === "walls"
              ? "Walls and pillars"
              : key[0].toUpperCase() + key.slice(1)}
          </span>
        </label>
      ))}
      <p className="le-tip">
        The selection garage keeps its open interior. Lights, signs, tubes and
        tile dressing stay decorative. The pivot sits on the display pad;
        foundations extend below it.
      </p>
    </section>
  );
}
