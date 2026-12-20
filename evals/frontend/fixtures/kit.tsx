import type { ComponentProps } from "react";
export function Rail(props: ComponentProps<"div">) {
  return (
    <div
      {...props}
      style={{
        display: "inline-flex",
        padding: 4,
        gap: 4,
        background: "#edf1f7",
        borderRadius: 12,
      }}
    />
  );
}
export function Segment(props: ComponentProps<"button">) {
  const checked = props["aria-checked"] === true || props["aria-checked"] === "true";
  return (
    <button
      type="button"
      {...props}
      style={{
        border: 0,
        borderRadius: 8,
        height: 32,
        padding: "0 16px",
        font: "600 14px/20px Arial",
        color: props.disabled ? "#94a3b8" : checked ? "#ffffff" : "#26354c",
        background: checked ? "#284cc4" : "transparent",
      }}
    />
  );
}
