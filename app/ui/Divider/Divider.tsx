import { joinClassNames } from "../shared/joinClassNames";
import type { StyleWithVariables } from "../shared/styleWithVariables.types";
import styles from "./Divider.module.css";
import type { DividerProps } from "./Divider.types";

// === PUBLIC API ===

/** 1px hairline rule, horizontal between rows or vertical between top-bar items. Decorative. */
export function Divider({
  orientation = "horizontal",
  tone = "divider",
  lengthPx = 14,
  className,
  style,
  ...spanAttributes
}: DividerProps) {
  const dividerStyle: StyleWithVariables = { ...style, "--divider-length": `${lengthPx}px` };
  return (
    <span
      aria-hidden="true"
      className={joinClassNames(styles.divider, className)}
      data-orientation={orientation}
      data-tone={tone}
      style={dividerStyle}
      {...spanAttributes}
    />
  );
}
