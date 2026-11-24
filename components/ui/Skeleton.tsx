import { cx } from "@/components/resume/ui";

/** Placeholder block shown while content loads. Pulses unless the user prefers reduced motion. */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div aria-hidden style={style} className={cx("rounded-md bg-zinc-200 motion-safe:animate-pulse dark:bg-zinc-800", className)} />
  );
}

const CARD = "rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900";

/** Screen-reader announcement paired with visual skeletons. */
function Busy({ label }: { label: string }) {
  return (
    <span role="status" className="sr-only">
      {label}
    </span>
  );
}

/** Recent-runs rows. */
export function RunListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-1">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-start gap-2 px-2">
          <Skeleton className="mt-1 size-2 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Column 2: run header and step timeline. */
export function WorkflowSkeleton() {
  return (
    <div className={cx(CARD, "space-y-5 p-4 sm:p-5 xl:min-h-full")}>
      <Busy label="Loading processing run" />
      <div className="space-y-2">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2.5 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-24 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Column 3: job results panel. */
export function JobResultsSkeleton() {
  return (
    <div className={cx(CARD, "space-y-5 p-5")}>
      <div className="space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-3/4" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[16, 20, 14, 24, 18, 12, 22, 16].map((w, i) => (
          <Skeleton key={i} className="h-5 rounded-full" style={{ width: `${w * 0.25}rem` }} />
        ))}
      </div>
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 w-full rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

/** Full Processing screen before the browser takes over (three-column layout). */
export function ProcessingWorkspaceSkeleton() {
  return (
    <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-4 2xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <Busy label="Loading" />
      <div className="flex min-w-0 flex-col gap-4 lg:min-h-0 lg:gap-3">
        <div className={cx(CARD, "flex flex-col gap-3 p-4 lg:flex-[1_0_auto]")}>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-9 w-full rounded-xl" />
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-28 w-full rounded-xl lg:flex-1" />
          <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        </div>
        <div className={cx(CARD, "p-4 lg:py-3")}>
          <Skeleton className="mb-3 h-4 w-24" />
          <RunListSkeleton />
        </div>
      </div>
      <div className="min-w-0 lg:min-h-0 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] xl:grid-rows-[minmax(0,1fr)] xl:gap-4">
        <WorkflowSkeleton />
        <div className="mt-4 xl:mt-0">
          <JobResultsSkeleton />
        </div>
      </div>
    </div>
  );
}

/** Prompts screen: step sections with prompt rows. */
export function PromptListSkeleton() {
  return (
    <div className="space-y-5">
      <Busy label="Loading prompts" />
      {[0, 1].map((section) => (
        <div key={section} className={CARD}>
          <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-64 max-w-full" />
              <Skeleton className="h-3 w-96 max-w-full" />
            </div>
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
          <div className="flex items-center gap-4 px-5 py-3.5">
            <Skeleton className="h-5 w-9 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-48 max-w-full" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
            <Skeleton className="hidden h-7 w-40 sm:block" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Base Resumes screen: grid of resume cards. */
export function ResumeCardsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Busy label="Loading resumes" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className={cx(CARD, "space-y-3 p-5")}>
          <div className="flex items-start justify-between">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-5 w-9 rounded-full" />
          </div>
          <div className="flex gap-1.5">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
          <Skeleton className="h-3 w-3/4" />
          <div className="flex gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            <Skeleton className="h-6 w-12" />
            <Skeleton className="h-6 w-10" />
            <Skeleton className="h-6 w-14" />
          </div>
        </div>
      ))}
    </div>
  );
}
