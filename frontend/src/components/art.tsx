import type { ReactNode, SVGProps } from "react";
import { EmptyState } from "../ui";

/** FlowPilot's mark: a rising path through three waypoints. */
export function Mark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M8 34 19 23l8 7 13-15" />
      <circle cx="8" cy="34" r="3.5" fill="var(--paper)" />
      <circle cx="27" cy="30" r="3.5" fill="var(--paper)" />
      <path d="M33 14h7v7" />
    </svg>
  );
}

/** Three mini columns with cards, for empty states and sign-in. */
export function Columns({ className = "" }: { className?: string }) {
  const col = (x: number, cards: number[], tint: string) => (
    <g>
      <rect x={x} y="20" width="58" height="120" rx="8" fill="var(--paper-2)" />
      {cards.map((h, i) => (
        <rect key={i} x={x + 6} y={30 + cards.slice(0, i).reduce((s, v) => s + v + 6, 0)} width="46" height={h} rx="5" fill={i === 0 ? tint : "var(--white)"} stroke="var(--line-strong)" />
      ))}
    </g>
  );
  return (
    <svg className={className} viewBox="0 0 210 160" aria-hidden="true">
      {col(6, [26, 18, 22], "var(--warm-wash)")}
      {col(76, [30, 20], "var(--accent-wash)")}
      {col(146, [18], "var(--accent)")}
    </svg>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <EmptyState title={title} action={action} art={<Columns className="empty__art" />}>
      {children}
    </EmptyState>
  );
}
