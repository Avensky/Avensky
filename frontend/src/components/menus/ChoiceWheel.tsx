import type { ComponentProps, CSSProperties, HTMLAttributes, ReactNode, SyntheticEvent } from "react";
import { GameButton } from "../GameButton";
import "./choiceWheel.css";

export type ChoiceWheelOption = { id: string; label: string; icon?: ReactNode; disabled?: boolean; title?: string };
type ChoiceWheelItemProps = Omit<ComponentProps<typeof GameButton>, "children" | "onPress"> & {
  [attribute: `data-${string}`]: string | number | boolean | undefined;
};

/** Reusable presentation only: callers retain commands, authorization and navigation. */
export function ChoiceWheel({ choices, center, onChoose, itemProps, ...props }: {
  choices: ChoiceWheelOption[];
  center: ChoiceWheelOption;
  onChoose: (id: string, event: SyntheticEvent<HTMLDivElement>) => void;
  itemProps?: (id: string) => ChoiceWheelItemProps;
} & HTMLAttributes<HTMLDivElement>) {
  const option = (choice: ChoiceWheelOption, index?: number) => {
    const radians = index === undefined ? 0 : index / choices.length * Math.PI * 2;
    const x = index === undefined ? 50 : 50 + Math.max(-1, Math.min(1, Math.sin(radians) * Math.SQRT2)) * 33;
    const y = index === undefined ? 50 : 50 - Math.cos(radians) * 37;
    return <GameButton key={choice.id} {...itemProps?.(choice.id)} variant="custom" pressFeedback
      className={`choice-wheel-option${index === undefined ? " choice-wheel-center" : ""}`} data-choice-id={choice.id}
      style={{ "--choice-x": `${x}%`, "--choice-y": `${y}%` } as CSSProperties}
      disabled={choice.disabled} title={choice.title} aria-label={choice.label} onPress={event => onChoose(choice.id, event)}>
      {choice.icon}<span>{choice.label}</span>
    </GameButton>;
  };
  return <div {...props} className={`choice-wheel ${props.className ?? ""}`} role="group" data-choice-count={choices.length}>
    {choices.map((choice, index) => option(choice, index))}{option(center)}
  </div>;
}
