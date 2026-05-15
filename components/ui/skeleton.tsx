"use client"

import * as React from "react"

/**
 * Single shimmer block. Use for ad-hoc loading placeholders.
 *
 * Convention: use width/height utility classes via `className` rather than
 * inline style — keeps everything inside Tailwind's design tokens.
 */
export function Skeleton({
  className = "",
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={`rounded bg-muted/60 animate-pulse ${className}`}
      {...rest}
    />
  )
}

/**
 * Card-style list skeleton — mirrors the divide-y rows pattern used by every
 * "rounded-xl border bg-card divide-y" list in the app, so layout doesn't
 * jump when real data arrives.
 *
 * Pass `title` to render a small section header skeleton above the card; omit
 * it for inline use (e.g., inside a modal that already has its own header).
 */
export function ListSkeleton({
  title,
  rows = 3,
  className = "",
}: {
  title?: string
  rows?: number
  className?: string
}) {
  return (
    <section className={className}>
      {title !== undefined && (
        <div className="flex items-center gap-2 mb-3">
          <Skeleton className="h-4 w-4 rounded-full" />
          <Skeleton className="h-4 w-40" />
          <span className="sr-only">{title}</span>
        </div>
      )}
      <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3 flex items-center gap-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 flex-1 opacity-70" />
          </div>
        ))}
      </div>
    </section>
  )
}
