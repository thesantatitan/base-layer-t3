/**
 * One to-do on the Board in the form its place gives it: a lifted live box for work under way, a
 * flat slip for the next few, a one-line chip for the rest, or the "+N more" chip. Zoomed out the
 * same element becomes a fixed-size caption, and further out a dot, so the map stays legible.
 */

import {
  formatCompactRelativeTime,
  formatRelativeTimeLabel,
} from "@t3tools/client-runtime/relative-time";
import { BOX_SIZE, type BoxForm, type DetailLevel, isLivePhase } from "@t3tools/society/layout";
import type { FeedEntry, SocietyProject, Todo, TodoPhase } from "@t3tools/society/protocol";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  CheckIcon,
  ExternalLinkIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  SquareIcon,
} from "lucide-react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { latestFeedLine, TodoFeed } from "./TodoFeed";
import { Badge, Button, Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger, cn } from "./ui";

export const ALL_TODO_PHASES: readonly TodoPhase[] = [
  "needs",
  "failed",
  "working",
  "review",
  "handed",
  "idle",
  "stopped",
  "settled",
  "deleted",
  "open",
  "done",
];

/** Shared border treatment per phase for boxes and captions. */
function phaseCardBorderClass(phase: TodoPhase): string {
  switch (phase) {
    case "working":
      return "border-2 border-success/75";
    case "needs":
      return "border-2 border-double border-warning";
    case "failed":
      return "border-2 border-destructive/80";
    case "review":
      return "border border-dashed border-success/75";
    case "handed":
      return "border border-dashed border-primary/55";
    case "stopped":
      return "border-2 border-double border-muted-foreground/55";
    case "idle":
    case "settled":
    case "deleted":
      return "border border-dotted border-muted-foreground/55";
    default:
      return "border border-border";
  }
}

/** Left edge indicator used in the List state column and the Status legend popover. */
export function phaseEdgeClass(phase: TodoPhase): string {
  switch (phase) {
    case "working":
    case "done":
      return "border-s-2 border-s-success";
    case "needs":
      return "border-s-2 border-s-warning";
    case "failed":
      return "border-s-2 border-s-destructive";
    case "review":
      return "border-s border-dashed border-s-success";
    case "handed":
      return "border-s border-dashed border-s-primary/65";
    case "stopped":
      return "border-s-2 border-double border-s-muted-foreground/65";
    case "idle":
    case "settled":
    case "deleted":
      return "border-s border-dotted border-s-muted-foreground/60";
    default:
      return "border-s border-s-transparent";
  }
}

/** Distinct static phase silhouette so state reads at every zoom level without relying on colour alone. */
export function PhaseMark({
  phase,
  className,
}: {
  readonly phase: TodoPhase;
  readonly className?: string | undefined;
}) {
  if (phase === "done") {
    return (
      <CheckIcon aria-hidden className={cn("size-3 shrink-0 text-success-foreground", className)} />
    );
  }
  if (phase === "open") {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-block size-2 shrink-0 rounded-full border border-muted-foreground/55",
          className,
        )}
      />
    );
  }
  if (phase === "working") {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-block size-2.5 shrink-0 rounded-full border-2 border-success",
          className,
        )}
      />
    );
  }
  if (phase === "needs") {
    return (
      <span
        aria-hidden
        className={cn("inline-block size-2.5 shrink-0 rounded-xs bg-warning", className)}
      />
    );
  }
  if (phase === "failed") {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-block size-2 shrink-0 rotate-45 rounded-xs bg-destructive",
          className,
        )}
      />
    );
  }
  if (phase === "review") {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-block size-2.5 shrink-0 rounded-xs border border-dashed border-success",
          className,
        )}
      />
    );
  }
  if (phase === "handed") {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-block size-2 shrink-0 rotate-45 rounded-xs border border-dashed border-primary/70",
          className,
        )}
      />
    );
  }
  if (phase === "stopped") {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-block size-2.5 shrink-0 rounded-xs border-2 border-double border-muted-foreground",
          className,
        )}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full border border-dotted border-muted-foreground/80",
        className,
      )}
    />
  );
}

export function PhaseWord({ phase }: { readonly phase: TodoPhase }) {
  switch (phase) {
    case "needs":
      return <T>Needs you</T>;
    case "failed":
      return <T>Failed</T>;
    case "working":
      return <T>Working</T>;
    case "review":
      return <T>In review</T>;
    case "stopped":
      return <T>Stopped</T>;
    case "idle":
      return <T>Idle</T>;
    case "handed":
      return <T>Handed over</T>;
    case "settled":
      return <T>Settled</T>;
    case "deleted":
      return <T>Agent deleted</T>;
    case "done":
      return <T>Done</T>;
    case "open":
      return <T>Not started</T>;
  }
}

function RelativeStamp({
  iso,
  compact = false,
}: {
  readonly iso: string;
  readonly compact?: boolean | undefined;
}) {
  const nowMinute = useNowMinute();
  const m = useMessages();
  const nowMs = Date.parse(`${nowMinute}:00.000Z`);
  const label = compact
    ? formatCompactRelativeTime(iso, m, nowMs)
    : formatRelativeTimeLabel(iso, m, nowMs);
  if (label.length === 0) return null;
  return <>{label}</>;
}

function AssignProjectMenu({
  projects,
  hueOf,
  disabled,
  onAssign,
  onAskMaster,
}: {
  readonly projects: readonly SocietyProject[];
  readonly hueOf: (projectId: string | null) => string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onAssign: (projectId: string | null) => void;
  readonly onAskMaster: () => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        disabled={disabled}
        render={
          <Button
            size="micro"
            variant="outline"
            disabled={disabled}
            onClick={(event) => event.stopPropagation()}
          >
            <T>Assign</T>
          </Button>
        }
      />
      <MenuPopup align="end" side="bottom" width="content">
        {projects.map((project) => (
          <MenuItem key={project.t3_project_id} onClick={() => onAssign(project.t3_project_id)}>
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full"
              style={{ background: hueOf(project.t3_project_id) }}
            />
            <span className="truncate">{project.name}</span>
          </MenuItem>
        ))}
        {projects.length > 0 ? <MenuSeparator /> : null}
        <MenuItem onClick={() => onAssign(null)}>
          <T>No project</T>
        </MenuItem>
        <MenuItem onClick={onAskMaster}>
          <T>Ask the master to choose</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

export interface TodoBoxProps {
  readonly form: BoxForm;
  readonly detail?: DetailLevel | undefined;
  readonly far?: boolean | undefined;
  readonly todo?: Todo | undefined;
  readonly phase?: TodoPhase | undefined;
  readonly projectName?: string | null | undefined;
  readonly projectHue?: string | null | undefined;
  /** All together: each box names its project, since position no longer does. */
  readonly showProject?: boolean | undefined;
  /** Projects list for the inline Assign menu on unassigned slips. */
  readonly projects?: readonly SocietyProject[] | undefined;
  readonly hueOf?: ((projectId: string | null) => string | undefined) | undefined;
  /** Live: the working agent's address. Handed over: who is briefing a task agent. */
  readonly who?: string | null | undefined;
  /** Resting live box: when its linked agent last changed. */
  readonly agentUpdatedAt?: string | null | undefined;
  readonly prUrl?: string | null | undefined;
  readonly prLabel?: string | null | undefined;
  readonly feed?: readonly FeedEntry[] | undefined;
  readonly error?: string | null | undefined;
  /** A slip alone at the centre of a cluster keeps its title when zoomed out. */
  readonly centre?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly saving?: boolean | undefined;
  readonly more?: { readonly count: number; readonly showingAll: boolean } | undefined;
  readonly onOpen?: ((id: string) => void) | undefined;
  readonly onStart?: ((id: string) => void) | undefined;
  readonly onStartAgain?: ((id: string) => void) | undefined;
  readonly onStop?: ((id: string) => void) | undefined;
  readonly onDone?: ((id: string) => void) | undefined;
  readonly onPlan?: ((id: string) => void) | undefined;
  readonly onOpenChat?: ((id: string) => void) | undefined;
  readonly onAssign?: ((id: string, projectId: string | null) => void) | undefined;
  readonly onAskMaster?: ((id: string) => void) | undefined;
  readonly onContextMenu?: ((id: string, x: number, y: number) => void) | undefined;
  readonly onToggleMore?: (() => void) | undefined;
}

export function TodoBox(props: TodoBoxProps) {
  const gt = useGT();
  const { form, todo, phase, detail = "boxes" } = props;

  if (form === "more") {
    const more = props.more;
    return (
      <button
        type="button"
        onClick={props.onToggleMore}
        className="flex h-full w-full cursor-pointer items-center justify-center rounded-md border border-dashed border-border bg-transparent text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        style={{ width: BOX_SIZE.more.w, height: BOX_SIZE.more.h }}
      >
        {more && !more.showingAll ? gt`+${{ count: more.count }} more` : <T>Show fewer</T>}
      </button>
    );
  }

  if (!todo || !phase) return null;

  const id = todo.id;
  const live = isLivePhase(phase);
  const handed = phase === "handed";
  const hue = props.projectHue ?? undefined;
  const latest = latestFeedLine(props.feed);
  const showProject = props.showProject ?? false;
  const unassigned = todo.t3_project_id === null;
  const hasPlan = Boolean(todo.plan_agent_id);

  if (detail === "map") {
    return (
      <button
        type="button"
        aria-label={todo.title}
        onClick={() => props.onOpen?.(id)}
        className={cn(
          "flex size-5 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          props.selected && "ring-2 ring-inset ring-primary",
        )}
      >
        {phase === "open" ? (
          <span
            aria-hidden
            className={cn(
              "rounded-full",
              form === "next"
                ? "size-2 border border-muted-foreground/65 bg-transparent"
                : "size-1.5 bg-muted-foreground/50",
            )}
          />
        ) : (
          <span className="flex items-center justify-center rounded-full bg-background p-0.5 shadow-xs">
            <PhaseMark phase={phase} />
          </span>
        )}
      </button>
    );
  }

  if (detail === "captions") {
    if (form === "later") {
      return (
        <button
          type="button"
          aria-label={todo.title}
          onClick={() => props.onOpen?.(id)}
          className="flex size-3 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span aria-hidden className="block size-1.5 rounded-full bg-muted-foreground/55" />
        </button>
      );
    }
    if (form === "next") {
      return (
        <button
          type="button"
          aria-label={todo.title}
          onClick={() => props.onOpen?.(id)}
          className={cn(
            "group flex max-w-44 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            handed && "border border-dashed border-primary/50 bg-card",
            props.selected && "ring-2 ring-inset ring-primary",
          )}
        >
          <PhaseMark phase={phase} />
          <span className={cn("truncate", !props.centre && "hidden group-hover:inline")}>
            {todo.title}
          </span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => props.onOpen?.(id)}
        className={cn(
          "flex w-44 cursor-pointer flex-col items-start gap-0.5 rounded-lg bg-card px-2.5 py-1.5 text-left shadow-sm transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          phaseCardBorderClass(phase),
          props.selected && "ring-2 ring-inset ring-primary",
        )}
      >
        <span className="flex min-w-0 max-w-full items-start gap-1.5">
          <PhaseMark phase={phase} className="mt-0.5" />
          <span className="line-clamp-2 text-xs font-semibold leading-4 text-foreground">
            {todo.title}
          </span>
        </span>
        {!props.far ? (
          <span className="line-clamp-1 w-full text-2xs leading-3.5 text-muted-foreground">
            {latest ?? <PhaseWord phase={phase} />}
          </span>
        ) : null}
      </button>
    );
  }

  if (form === "later") {
    return (
      <div
        data-box-focus=""
        tabIndex={0}
        role="group"
        aria-label={todo.title}
        className={cn(
          "group flex h-full w-full items-center gap-2 rounded-md border border-transparent bg-muted px-2.5 text-xs text-muted-foreground transition-colors hover:border-border hover:bg-card hover:text-foreground focus-within:border-border focus-within:bg-card focus-within:text-foreground focus-visible:outline-none",
          props.selected && "border-border bg-card text-foreground ring-2 ring-inset ring-primary",
          props.error && "border-destructive/50",
        )}
        style={{ width: BOX_SIZE.later.w, height: BOX_SIZE.later.h }}
        onDoubleClick={() => props.onOpen?.(id)}
      >
        <PhaseMark phase={phase} />
        <span className="min-w-0 flex-1 truncate">{todo.title}</span>
        {phase === "open" && props.onStart ? (
          <div
            className={cn(
              "hidden shrink-0 group-hover:flex group-focus-within:flex",
              props.selected && "flex",
            )}
          >
            <Button
              size="micro"
              variant="outline"
              data-act="start"
              disabled={props.saving}
              onClick={(event) => {
                event.stopPropagation();
                props.onStart?.(id);
              }}
            >
              <T>Start</T>
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  if (form === "next") {
    const resting = live;
    return (
      <div
        data-box-focus=""
        tabIndex={0}
        role="group"
        aria-label={todo.title}
        className={cn(
          "flex h-full w-full flex-col rounded-lg bg-card px-3 py-2.5 text-left transition-colors hover:border-muted-foreground/50 focus-within:border-muted-foreground/60 focus-visible:outline-none",
          unassigned && !resting && !handed
            ? "border border-dashed border-muted-foreground/45"
            : phaseCardBorderClass(phase),
          props.selected && "ring-2 ring-inset ring-primary",
        )}
        style={{ width: BOX_SIZE.next.w, height: BOX_SIZE.next.h }}
        onDoubleClick={() => {
          if (resting || handed) props.onOpenChat?.(id);
          else props.onPlan?.(id);
        }}
      >
        <button
          type="button"
          onClick={() => props.onOpen?.(id)}
          className="line-clamp-2 w-full cursor-pointer text-left text-xs font-semibold leading-4.5 text-foreground focus-visible:outline-none"
        >
          {todo.title}
        </button>

        <div className="mt-auto flex min-w-0 items-center gap-1 pt-1.5">
          {props.error ? (
            <span role="alert" className="min-w-0 flex-1 truncate text-2xs text-destructive">
              {props.error}
            </span>
          ) : resting ? (
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-2xs text-muted-foreground">
              <PhaseMark phase={phase} />
              <span className="min-w-0 truncate">
                <PhaseWord phase={phase} />
                {props.agentUpdatedAt ? (
                  <>
                    {", "}
                    <RelativeStamp iso={props.agentUpdatedAt} compact />
                  </>
                ) : null}
              </span>
            </span>
          ) : handed ? (
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-2xs text-muted-foreground">
              <PhaseMark phase="handed" />
              <span className="min-w-0 truncate">
                {props.who ? gt`${{ who: props.who }} is briefing…` : <T>Starting…</T>}
              </span>
            </span>
          ) : unassigned ? (
            <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground">
              {todo.assign_asked_at ? <T>master is choosing…</T> : <T>No project</T>}
            </span>
          ) : showProject && props.projectName ? (
            <span className="flex min-w-0 flex-1 items-center gap-1 text-2xs text-muted-foreground">
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full"
                style={{ background: hue ?? "var(--muted-foreground)" }}
              />
              <span className="min-w-0 truncate">
                {props.projectName}
                {", "}
                <RelativeStamp iso={todo.touched_at} compact />
              </span>
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground">
              {todo.created_by === "human" ? (
                <T>
                  Added{" "}
                  <Var>
                    <RelativeStamp iso={todo.touched_at} />
                  </Var>
                </T>
              ) : (
                <T>
                  From <Var>{todo.created_by}</Var>,{" "}
                  <Var>
                    <RelativeStamp iso={todo.touched_at} />
                  </Var>
                </T>
              )}
            </span>
          )}

          {resting ? (
            <>
              {props.onOpenChat ? (
                <Button
                  size="micro"
                  variant="outline"
                  data-act="chat"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onOpenChat?.(id);
                  }}
                >
                  <T>Open</T>
                </Button>
              ) : null}
              <Button
                size="micro"
                variant="outline"
                data-act="done"
                disabled={props.saving}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onDone?.(id);
                }}
              >
                <T>Mark done</T>
              </Button>
            </>
          ) : handed ? (
            <>
              {hasPlan && props.onPlan ? (
                <Button
                  size="micro"
                  variant="outline"
                  data-act="plan"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onPlan?.(id);
                  }}
                >
                  <T>Plan</T>
                </Button>
              ) : null}
              {todo.handed_to && props.onOpenChat ? (
                <Button
                  size="micro"
                  variant="outline"
                  data-act="chat"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onOpenChat?.(id);
                  }}
                >
                  <T>Open</T>
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {unassigned &&
              props.projects &&
              props.hueOf &&
              props.onAssign &&
              props.onAskMaster ? (
                <AssignProjectMenu
                  projects={props.projects}
                  hueOf={props.hueOf}
                  disabled={props.saving}
                  onAssign={(projectId) => props.onAssign?.(id, projectId)}
                  onAskMaster={() => props.onAskMaster?.(id)}
                />
              ) : null}
              {props.onPlan ? (
                <Button
                  size="micro"
                  variant="outline"
                  data-act="plan"
                  disabled={props.saving}
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onPlan?.(id);
                  }}
                >
                  {hasPlan ? (
                    <span aria-hidden className="size-1.5 rounded-full bg-primary" />
                  ) : null}
                  <T>Plan</T>
                </Button>
              ) : null}
              {props.onStart ? (
                <Button
                  size="micro"
                  variant="outline"
                  data-act="start"
                  disabled={props.saving}
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onStart?.(id);
                  }}
                >
                  <T>Start</T>
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  // Live box (332 x 218): the only lifted card on the board. Never dumps raw todo.body.
  const canStop = phase === "working" || phase === "needs";
  const canStartAgain = phase === "settled" || phase === "deleted" || phase === "failed";

  return (
    <div
      role="group"
      aria-label={todo.title}
      className={cn(
        "flex h-full w-full flex-col rounded-xl bg-card text-left shadow-md transition-colors",
        phaseCardBorderClass(phase),
        props.selected && "ring-2 ring-inset ring-primary",
      )}
      style={{
        width: BOX_SIZE.live.w,
        height: BOX_SIZE.live.h,
        ...(phase === "needs"
          ? { backgroundColor: "color-mix(in srgb, var(--warning) 10%, var(--card))" }
          : {}),
      }}
      onDoubleClick={(event) => {
        if ((event.target as Element).closest("button, a")) return;
        props.onOpenChat?.(id);
      }}
    >
      <div className="flex shrink-0 items-start gap-1.5 px-3.5 pt-2.5">
        <button
          type="button"
          data-box-focus=""
          onClick={() => props.onOpen?.(id)}
          className="line-clamp-2 min-w-0 flex-1 cursor-pointer text-left text-sm font-semibold leading-4.5 text-foreground focus-visible:outline-none"
        >
          {showProject && props.projectName ? (
            <span
              className="font-medium"
              style={{
                color: hue ? `color-mix(in srgb, ${hue} 76%, var(--foreground))` : undefined,
              }}
            >
              <span
                aria-hidden
                className="me-1 inline-block size-1.5 rounded-full align-middle"
                style={{ background: hue ?? "var(--muted-foreground)" }}
              />
              {props.projectName}
              {" / "}
            </span>
          ) : null}
          {todo.title}
        </button>
        <div className="flex shrink-0 items-center gap-0.5">
          {props.onPlan ? (
            <Button
              size="icon-micro"
              variant="ghost-muted"
              aria-label={hasPlan ? gt`Open plan chat` : gt`Plan`}
              onClick={(event) => {
                event.stopPropagation();
                props.onPlan?.(id);
              }}
            >
              <MessageSquareIcon aria-hidden />
            </Button>
          ) : null}
          <Button
            size="icon-micro"
            variant="ghost-muted"
            aria-label={gt`Mark done`}
            disabled={props.saving}
            onClick={(event) => {
              event.stopPropagation();
              props.onDone?.(id);
            }}
          >
            <CheckIcon aria-hidden />
          </Button>
          {props.onOpenChat ? (
            <Button
              size="icon-micro"
              variant="ghost-muted"
              aria-label={gt`Open chat`}
              onClick={(event) => {
                event.stopPropagation();
                props.onOpenChat?.(id);
              }}
            >
              <ExternalLinkIcon aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-2 px-3.5 pt-1 pb-2 text-2xs text-muted-foreground">
        {phase === "needs" ? (
          <Badge variant="warning" size="sm">
            <T>Needs you</T>
          </Badge>
        ) : (
          <span
            className={cn(
              "shrink-0 font-semibold",
              phase === "failed"
                ? "text-destructive"
                : phase === "working" || phase === "review"
                  ? "text-foreground/85"
                  : "text-muted-foreground",
            )}
          >
            <PhaseWord phase={phase} />
          </span>
        )}
        {props.who ? (
          <span className="min-w-0 truncate font-mono text-2xs">{props.who}</span>
        ) : null}
        <span className="min-w-0 flex-1" />
        {props.prUrl ? (
          <a
            href={props.prUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="inline-flex shrink-0 items-center gap-0.5 font-medium text-success-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <ExternalLinkIcon aria-hidden className="size-3" />
            {props.prLabel ?? props.prUrl}
          </a>
        ) : null}
        {todo.tracked ? (
          <span className="shrink-0 text-3xs text-muted-foreground/80">
            <T>from a chat</T>
          </span>
        ) : null}
        {todo.started_at ? (
          <span className="shrink-0 tabular-nums">
            <RelativeStamp iso={todo.started_at} compact />
          </span>
        ) : null}
      </div>

      {props.error ? (
        <p role="alert" className="line-clamp-1 shrink-0 px-3.5 pb-1 text-2xs text-destructive">
          {props.error}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 px-2.5">
        <TodoFeed entries={props.feed} working={phase === "working"} />
      </div>

      <div className="flex shrink-0 items-center gap-1.5 px-3 py-2">
        {props.onOpenChat ? (
          <button
            type="button"
            data-act="chat"
            className="min-w-0 flex-1 cursor-pointer truncate rounded-md px-1 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={(event) => {
              event.stopPropagation();
              props.onOpenChat?.(id);
            }}
          >
            {props.who ? gt`Open ${{ who: props.who }}` : <T>Open chat</T>}
          </button>
        ) : (
          <span className="flex-1" />
        )}
        {canStartAgain && props.onStartAgain ? (
          <Button
            size="micro"
            variant="outline"
            data-act="start"
            onClick={(event) => {
              event.stopPropagation();
              props.onStartAgain?.(id);
            }}
          >
            {phase === "failed" ? <T>Try again</T> : <T>Start again</T>}
          </Button>
        ) : null}
        {canStop && props.onStop ? (
          <button
            type="button"
            aria-label={gt`Stop`}
            onClick={(event) => {
              event.stopPropagation();
              props.onStop?.(id);
            }}
            className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <SquareIcon aria-hidden className="size-2.5 fill-current" />
          </button>
        ) : null}
        {props.onContextMenu ? (
          <Button
            size="icon-micro"
            variant="ghost-muted"
            aria-label={gt`More actions`}
            onClick={(event) => {
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              props.onContextMenu?.(id, rect.right, rect.bottom + 4);
            }}
          >
            <MoreHorizontalIcon aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
