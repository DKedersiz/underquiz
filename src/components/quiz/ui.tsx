import type { ButtonHTMLAttributes, ReactNode } from "react";

type Tone = "neutral" | "accent" | "good" | "warn" | "bad";

const badgeTone: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent text-accent-ink",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`rounded-full px-2.5 py-0.5 font-sans text-xs font-medium ${badgeTone[tone]}`}>{children}</span>;
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  const styles =
    variant === "primary"
      ? "bg-ink text-bg hover:opacity-90 disabled:opacity-40"
      : "text-muted hover:text-ink hover:bg-surface-2";
  return (
    <button
      type="button"
      className={`rounded-lg px-4 py-2 font-sans text-sm font-medium transition disabled:cursor-not-allowed ${styles} ${className}`}
      {...props}
    />
  );
}

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl border border-line bg-surface p-5 ${className}`}>{children}</div>;
}

export function Bar({ value, max, tone }: { value: number; max: number; tone: "good" | "warn" | "accent" }) {
  const color = tone === "good" ? "bg-good" : tone === "warn" ? "bg-warn" : "bg-accent";
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}
