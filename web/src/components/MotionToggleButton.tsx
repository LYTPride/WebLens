import { useTheme } from "../theme/ThemeContext";

export function MotionToggleButton() {
  const { reducedMotion, toggleMotion } = useTheme();
  const label = reducedMotion ? "增强动态效果" : "减少动态效果";
  return (
    <button
      type="button"
      className="wl-header-settings-action wl-motion-toggle"
      data-reduced={reducedMotion}
      title={label}
      aria-label={label}
      onClick={toggleMotion}
    >
      <svg className="wl-header-settings-action__icon" aria-hidden="true" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
        <path className="wl-motion-trails" d="M4 7h4M2 12h5M4 17h4" />
        <circle cx="16" cy="12" r="6" />
        <path className="wl-motion-slash" d="M4 4l16 16" />
      </svg>
    </button>
  );
}
