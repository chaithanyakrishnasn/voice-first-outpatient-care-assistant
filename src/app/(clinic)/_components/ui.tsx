import Link, { type LinkProps } from "next/link";
import type { ReactNode } from "react";

// Presentational building blocks shared by server and client pages. They hold
// no state, so both component types can render them.

export function PageHeader({ eyebrow, title, lede, actions, eyebrowLang }: {
  eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; actions?: ReactNode; eyebrowLang?: string;
}) {
  return <div className="page-header">
    <div>
      {eyebrow && <p className="eyebrow" lang={eyebrowLang}>{eyebrow}</p>}
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>;
}

export function BackLink({ href, children }: { href: LinkProps["href"]; children: ReactNode }) {
  return <Link className="back-link" href={href}><span aria-hidden="true">←</span>{children}</Link>;
}

export type ChipTone = "success" | "warn" | "info" | "accent" | "danger" | "neutral";

export function Chip({ tone = "neutral", plain, children }: { tone?: ChipTone; plain?: boolean; children: ReactNode }) {
  return <span className={`chip${tone === "neutral" ? "" : ` chip--${tone}`}${plain ? " chip--plain" : ""}`}>{children}</span>;
}

export function initials(name: string) {
  return name.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/u, "").split(/\s+/u).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

export function ContextBar({ name, meta, chips, children }: {
  name: ReactNode; meta?: ReactNode; chips?: ReactNode; children?: ReactNode;
}) {
  return <div className="context-bar">
    {typeof name === "string" && <span className="avatar" aria-hidden="true">{initials(name)}</span>}
    <div className="context-bar-main">
      <strong>{name}</strong>
      {meta && <p>{meta}</p>}
    </div>
    {chips && <div className="chips">{chips}</div>}
    {children}
  </div>;
}

export function RecordRow({ href, title, meta }: { href: LinkProps["href"]; title: ReactNode; meta?: ReactNode }) {
  return <Link className="record-row" href={href}>
    <span className="record-icon" aria-hidden="true" />
    <span>
      <strong>{title}</strong>
      {meta && <span className="meta">{meta}</span>}
    </span>
    <span className="row-arrow" aria-hidden="true">→</span>
  </Link>;
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><p>{children}</p>{action}</div>;
}
