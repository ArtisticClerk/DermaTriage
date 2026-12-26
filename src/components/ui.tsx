import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useT } from "./i18n";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
export { cx };

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "warn";
}) {
  const styles = {
    primary: "bg-sage text-white hover:bg-sage-deep disabled:bg-line disabled:text-ink-soft",
    secondary: "bg-surface text-ink border border-line hover:border-sage disabled:opacity-50",
    ghost: "text-sage hover:bg-sage-soft disabled:opacity-50",
    warn: "bg-warn text-white hover:brightness-95",
  }[variant];
  return (
    <button
      type="button"
      {...props}
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed",
        styles,
        className,
      )}
    />
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-surface p-4", className)}>{children}</section>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[19px] font-medium text-ink">{children}</h2>
      {hint && <span className="text-xs text-ink-soft">{hint}</span>}
    </div>
  );
}

/** Amber is reserved for medical triage and clash warnings. */
export function WarnNote({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div role="note" className="flex gap-3 rounded-xl border border-warn/30 bg-warn-soft p-3 text-sm text-ink">
      <AlertIcon className="mt-0.5 size-5 shrink-0 text-warn" />
      <div>
        {title && <p className="font-semibold text-warn">{title}</p>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

export function Chip({
  selected,
  onClick,
  children,
  tone = "sage",
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  tone?: "sage" | "warn";
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        "min-h-10 rounded-full border px-3.5 text-sm transition-colors",
        selected
          ? tone === "warn"
            ? "border-warn bg-warn-soft font-semibold text-warn"
            : "border-sage bg-sage-soft font-semibold text-sage-deep"
          : "border-line bg-surface text-ink hover:border-sage",
      )}
    >
      {children}
    </button>
  );
}

export function Option({
  selected,
  onClick,
  title,
  detail,
  multi,
  tone = "sage",
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  detail?: string;
  multi?: boolean;
  tone?: "sage" | "warn";
}) {
  const t = useT();
  const on = tone === "warn" ? "border-warn bg-warn-soft" : "border-sage bg-sage-soft";
  const dot = tone === "warn" ? "border-warn bg-warn" : "border-sage bg-sage";
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={selected}
      onClick={onClick}
      className={cx(
        "flex w-full items-center gap-3 rounded-xl border p-3.5 text-start transition-colors",
        selected ? on : "border-line bg-surface hover:border-sage",
      )}
    >
      <span
        className={cx(
          "grid size-5 shrink-0 place-items-center border",
          multi ? "rounded-md" : "rounded-full",
          selected ? dot : "border-ink-soft/50 bg-surface",
        )}
      >
        {selected && <CheckIcon className="size-3.5 text-white" />}
      </span>
      <span>
        <span className="block text-[15px] font-medium text-ink">{t(title)}</span>
        {detail && <span className="block text-[13px] text-ink-soft">{t(detail)}</span>}
      </span>
    </button>
  );
}

type IconProps = { className?: string };
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const HomeIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v9h12v-9" /></svg>
);
export const ScanIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><circle cx="12" cy="12" r="3.5" /></svg>
);
export const LeafIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14" /><path d="M5 19c2-4 5-7 9-9" /></svg>
);
export const ChartIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M4 19h16" /><path d="m5 15 4-4 3 3 6-7" /></svg>
);
export const AlertIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M12 4 3 19h18L12 4Z" /><path d="M12 10v4M12 16.5v.5" /></svg>
);
export const CheckIcon = (p: IconProps) => (
  <svg {...base} strokeWidth={2.6} {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const CameraIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M4 8h3l1.5-2h7L17 8h3v11H4V8Z" /><circle cx="12" cy="13" r="3.2" /></svg>
);
export const TrashIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg>
);
export const SunIcon = (p: IconProps) => (
  <svg {...base} {...p}><circle cx="12" cy="12" r="3.5" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></svg>
);
export const MoonIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" /></svg>
);
export const ArrowIcon = (p: IconProps) => (
  <svg {...base} {...p} className={cx("rtl:-scale-x-100", p.className)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const LockIcon = (p: IconProps) => (
  <svg {...base} {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
export const CloseIcon = (p: IconProps) => (
  <svg {...base} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
