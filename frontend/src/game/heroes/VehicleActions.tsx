import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { vehicleActions, vehicleActionOrder, type VehicleAction } from "./vehicleMenuFlow";

type Action = ButtonHTMLAttributes<HTMLButtonElement> & {
  [attribute: `data-${string}`]: unknown;
  hint?: string;
};
type Props = {
  name: string;
  portrait: ReactNode;
  back: () => void;
  options: Record<VehicleAction, Action | false | undefined | null | "">;
};

/** Never put initial focus on a departure or account action. */
export function VehicleActions({name, portrait, back, options}: Props) {
  const opener = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { opener.current?.focus({preventScroll:true}); }, []);
  return <aside className="vehicle-browser vehicle-actions" aria-label="Vehicle actions"
    data-vehicle-zone="catalog" data-controller-row data-controller-columns="1">
    <button type="button" ref={opener} aria-label="Back to vehicle" data-actions-back onClick={back}>
      <span aria-hidden="true">‹</span><strong>{name}</strong>{portrait}
    </button>
    <div className="vehicle-action-list">
      {vehicleActionOrder.map(id => {
        const option = options[id];
        if (!option) return null;
        const {children = vehicleActions[id], hint, ...attributes} = option;
        return <button key={id} type="button" data-vehicle-action={id} {...attributes}
          onFocus={e=>e.currentTarget.scrollIntoView?.({block:"nearest"})}>
          <span>{children}</span>{hint && <small>{hint}</small>}
        </button>;
      })}
    </div>
  </aside>;
}
