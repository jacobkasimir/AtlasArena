// Accessible progress bar (role="progressbar") with an animated fill in the brand gradient or the game tone.
import { useId } from "react";
import { percentOf } from "./game-meta";

export type ProgressBarProps = {
  value: number;
  max: number;
  /** Accessible name, e.g. "Round progress". Also shown above the bar unless `hideLabel`. */
  label: string;
  /** Text equivalent, e.g. "4 of 10 questions". Defaults to "value of max". */
  valueText?: string;
  /** Shows `valueText` next to the label. Default true. */
  showValue?: boolean;
  hideLabel?: boolean;
  /** "brand" = mint → violet (default), "tone" = the surrounding game tone, "success" / "warning" / "danger". */
  variant?: "brand" | "tone" | "success" | "warning" | "danger";
  size?: "sm" | "md" | "lg";
  className?: string;
};

export function ProgressBar({
  value,
  max,
  label,
  valueText,
  showValue = true,
  hideLabel = false,
  variant = "brand",
  size = "md",
  className = "",
}: ProgressBarProps) {
  const id = useId();
  const safeMax = Math.max(0, max);
  const safeValue = Math.min(Math.max(0, value), safeMax);
  const text = valueText ?? `${safeValue} of ${safeMax}`;
  return (
    <div className={`ui-progress ui-progress-${size} ${className}`.trim()} data-variant={variant}>
      {!hideLabel && (
        <div className="ui-progress-head">
          <span id={id} className="ui-progress-label">
            {label}
          </span>
          {showValue && (
            <span className="ui-progress-value num" aria-hidden="true">
              {text}
            </span>
          )}
        </div>
      )}
      <div
        className="ui-progress-track"
        role="progressbar"
        aria-labelledby={hideLabel ? undefined : id}
        aria-label={hideLabel ? label : undefined}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={safeValue}
        aria-valuetext={text}
      >
        <span className="ui-progress-fill" style={{ width: `${percentOf(safeValue, safeMax)}%` }} />
      </div>
    </div>
  );
}
