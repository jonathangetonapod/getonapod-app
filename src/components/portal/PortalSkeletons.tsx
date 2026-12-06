import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

/*
 * Placeholders shaped like what is coming, so the page does not jump when the
 * data lands. Each announces itself once to screen readers ("Loading your
 * shows") and hides its grey boxes from them.
 */
const Loading = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <div role="status" aria-busy="true" className={className}>
    <span className="sr-only">{label}</span>
    <div aria-hidden="true">{children}</div>
  </div>
)

/** Rows of shows: artwork, a name, a line of detail. */
export const ShowListSkeleton = ({ rows = 4, label = 'Loading your shows' }: { rows?: number; label?: string }) => (
  <Loading label={label}>
    <ul className="divide-y">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="flex gap-3 py-4 first:pt-0 last:pb-0">
          <Skeleton className="h-12 w-12 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </li>
      ))}
    </ul>
  </Loading>
)

/** The top of the dashboard: next step, where things stand, the numbers. */
export const DashboardSkeleton = () => (
  <Loading label="Loading your dashboard" className="space-y-6">
    <div className="rounded-2xl border bg-card p-5">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-3 h-5 w-3/4" />
      <Skeleton className="mt-2 h-4 w-1/2" />
    </div>
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <div className="rounded-2xl border bg-card p-5">
          <Skeleton className="h-6 w-2/3" />
          <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-6">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-2 w-full" />)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="rounded-xl border bg-card p-4">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-3 h-7 w-12" />
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border bg-card p-5">
        <Skeleton className="h-3 w-28" />
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="mt-4 h-4 w-full" />)}
      </div>
    </div>
  </Loading>
)

/** Outreach: tiles, the stage chart, then the list. */
export const OutreachSkeleton = () => (
  <Loading label="Loading your outreach" className="space-y-6">
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="rounded-xl border bg-card p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-7 w-14" />
        </div>
      ))}
    </div>
    <div className="space-y-3 rounded-2xl border bg-card p-5">
      <Skeleton className="h-6 w-48" />
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2 flex-1" />
        </div>
      ))}
    </div>
    <div className="rounded-2xl border bg-card p-5">
      <ShowListSkeleton rows={5} label="Loading your outreach activity" />
    </div>
  </Loading>
)

/** A grid of guide cards. */
export const ResourcesSkeleton = () => (
  <Loading label="Loading your guides" className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: 6 }, (_, index) => (
      <div key={index} className="rounded-xl border bg-card p-6">
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="mt-4 h-5 w-4/5" />
        <Skeleton className="mt-4 h-4 w-full" />
        <Skeleton className="mt-6 h-3 w-16" />
      </div>
    ))}
  </Loading>
)

/** The calendar: the next date, then a month grid. */
export const CalendarSkeleton = () => (
  <Loading label="Loading your calendar" className="space-y-6">
    <div className="rounded-2xl border bg-card p-5">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-3 h-5 w-1/2" />
    </div>
    <div className="rounded-2xl border bg-card p-5">
      <Skeleton className="h-6 w-40" />
      <div className="mt-4 grid grid-cols-7 gap-2">
        {Array.from({ length: 35 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}
      </div>
    </div>
  </Loading>
)
