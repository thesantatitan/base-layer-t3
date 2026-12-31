/**
 * The live feed of one to-do's box: what the working agent said, thought, sent to the person and
 * heard back, newest last. A quiet vertical thread with per-entry ticks mirrors original
 * base-layer while staying on T3 Code's theme tokens.
 */

import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { FeedEntry } from "@t3tools/society/protocol";
import { T, useGT, useMessages } from "gt-react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { cn, Spinner } from "./ui";

const KIND_CLASS: Record<FeedEntry["kind"], string> = {
  said: "text-foreground",
  thought: "text-muted-foreground",
  to_you: "text-foreground",
  you: "text-primary",
  error: "text-destructive",
};

/** The newest complete feed line, for a caption's second line. Streaming text never reaches it. */
export function latestFeedLine(entries: readonly FeedEntry[] | undefined): string | null {
  const newest = entries?.at(-1);
  return newest ? newest.text : null;
}

function FeedTime({ ts }: { readonly ts: string }) {
  const nowMinute = useNowMinute();
  const m = useMessages();
  const label = formatCompactRelativeTime(ts, m, Date.parse(`${nowMinute}:00.000Z`));
  if (label.length === 0) return null;
  return <span className="shrink-0 text-3xs tabular-nums text-muted-foreground/75">{label}</span>;
}

function FeedLine({
  entry,
  activeTick,
}: {
  readonly entry: FeedEntry;
  readonly activeTick: boolean;
}) {
  return (
    <li className="relative flex items-start gap-1.5 ps-2.5 leading-4">
      <span
        aria-hidden
        className={cn(
          "absolute -start-1 top-1.5 size-1.5 rounded-full",
          activeTick
            ? "bg-success"
            : entry.kind === "error"
              ? "bg-destructive"
              : entry.kind === "you"
                ? "bg-primary"
                : "bg-muted-foreground/45",
        )}
      />
      <span className={cn("min-w-0 flex-1 break-words text-2xs", KIND_CLASS[entry.kind])}>
        {entry.kind === "you" ? (
          <>
            <span className="me-1 font-semibold">
              <T>You</T>
            </span>
            {entry.text}
          </>
        ) : entry.kind === "to_you" ? (
          <>
            <span className="me-1 font-semibold text-foreground">
              <T>To you</T>
            </span>
            {entry.text}
          </>
        ) : (
          entry.text
        )}
        {entry.kind === "you" && entry.state ? (
          <span className="ms-1 text-muted-foreground">
            {entry.state === "queued" ? <T>queued</T> : <T>not delivered</T>}
          </span>
        ) : null}
      </span>
      <FeedTime ts={entry.ts} />
    </li>
  );
}

export interface TodoFeedProps {
  readonly entries: readonly FeedEntry[] | undefined;
  readonly working?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly className?: string | undefined;
}

export function TodoFeed({ entries, working = false, loading = false, className }: TodoFeedProps) {
  const gt = useGT();
  const list = entries ?? [];
  return (
    <div
      data-todo-feed=""
      className={cn(
        "flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain rounded-lg bg-muted/60 px-2.5 py-2",
        className,
      )}
    >
      {list.length === 0 ? (
        loading ? (
          <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Spinner size="xs" tone="muted" />
          </span>
        ) : (
          <span className="text-2xs text-muted-foreground/80">
            <T>No updates yet</T>
          </span>
        )
      ) : (
        <ol
          className="ms-1 flex flex-col gap-1.5 border-s border-border/75"
          aria-label={gt`Live activity`}
        >
          {list.map((entry, index) => (
            <FeedLine
              key={entry.id}
              entry={entry}
              activeTick={working && index === list.length - 1}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
