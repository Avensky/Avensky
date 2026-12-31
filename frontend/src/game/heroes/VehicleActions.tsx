import type { ButtonHTMLAttributes } from "react";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { vehicleActions, vehicleActionOrder, type VehicleAction } from "./vehicleMenuFlow";

type Action = ButtonHTMLAttributes<HTMLButtonElement> & {
  [attribute: `data-${string}`]: unknown;
  hint?: string;
};
type Props = { options: Record<VehicleAction, Action | false | undefined | null | ""> };

const icons = {
  bay:"parking", garage:"vehicles", drive:"play", bottle:"add",
  posture:"profile", retry:"resume", reset:"back",
} as const;

/** Only explicit, context-specific commands live in the shared scene header. */
export function VehicleActions({options}: Props) {
  if (!vehicleActionOrder.some(id => options[id])) return null;
  return <div className="vehicle-world-controls" role="group" aria-label="Garage controls" data-vehicle-zone="world">
    {vehicleActionOrder.map(id => {
      const option = options[id];
      if (!option) return null;
      const {children = vehicleActions[id], hint, ...attributes} = option;
      const label = String(children);
      return <button type="button" key={id} data-selection-action data-vehicle-action={id}
        title={hint ? label + " · " + hint : label} aria-label={label} {...attributes}>
        <MenuIcon name={icons[id]}/><span>{children}</span>
      </button>;
    })}
  </div>;
}
