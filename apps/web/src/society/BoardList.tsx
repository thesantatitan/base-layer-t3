/**
 * The List arrangement of the Board: the exact same urgency order as the spatial canvas, rendered
 * as clean structured table rows with optional "By project" collapsible grouping (design 5.3).
 */

import {
  formatCompactRelativeTime,
  formatRelativeTimeLabel,
} from "@t3tools/client-runtime/relative-time";
import { groupByProject, isLivePhase, type OrderedTodo } from "@t3tools/society/layout";
import type { FeedEntry, SocietyProject, Todo } from "@t3tools/society/protocol";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon, ExternalLinkIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { PhaseMark, PhaseWord, phaseEdgeClass } from "./TodoBox";
import { latestFeedLine } from "./TodoFeed";
import {
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
  cn,
} from "./ui";

export interface PrLink {
  readonly url: string;
  readonly short: string;
}

export interface BoardListProps {
  readonly items: readonly OrderedTodo[];
  readonly projects: readonly SocietyProject[];
  readonly projectNameById: ReadonlyMap<string, string>;
  readonly hueOf: (projectId: string | null) => string | undefined;
  readonly whoOf: (todo: Todo) => string | null;
  readonly prOf: (todo: Todo) => PrLink | null;
  readonly feeds: Readonly<Record<string, readonly FeedEntry[]>>;
  readonly errors: Readonly<Record<string, string>>;
  readonly selectedId: string | null;
  readonly grouped: boolean;
  readonly collapsedGroups: readonly string[];
  readonly onToggleGroup: (key: string) => void;
  readonly onAddTodoInProject: (projectId: string | null) => void;
  readonly onSelect: (id: string) => void;
  readonly onStart: (id: string) => void;
  readonly onStartAgain: (id: string) => void;
  readonly onPlan: (id: string) => void;
  readonly onDone: (id: string) => void;
  readonly onOpenChat: (id: string) => void;
  readonly onAssign: (id: string, projectId: string | null) => void;
  readonly onAskMaster: (id: string) => void;
  readonly onContextMenu: (id: string, x: number, y: number) => void;
}

function RowTime({ item }: { readonly item: OrderedTodo }) {
  const nowMinute = useNowMinute();
  const m = useMessages();
  const nowMs = Date.parse(`${nowMinute}:00.000Z`);
  const { todo, phase } = item;
  if (isLivePhase(phase) && todo.started_at) {
    return <>{formatCompactRelativeTime(todo.started_at, m, nowMs)}</>;
  }
  return <>{formatRelativeTimeLabel(todo.touched_at, m, nowMs)}</>;
}

function ListRow(props: {
  readonly item: OrderedTodo;
  readonly grouped: boolean;
  readonly selected: boolean;
  readonly projects: readonly SocietyProject[];
  readonly projectName: string | null;
  readonly hue: string | undefined;
  readonly hueOf: (projectId: string | null) => string | undefined;
  readonly who: string | null;
  readonly pr: PrLink | null;
  readonly latestLine: string | null;
  readonly error: string | null;
  readonly onSelect: (id: string) => void;
  readonly onStart: (id: string) => void;
  readonly onStartAgain: (id: string) => void;
  readonly onPlan: (id: string) => void;
  readonly onDone: (id: string) => void;
  readonly onOpenChat: (id: string) => void;
  readonly onAssign: (id: string, projectId: string | null) => void;
  readonly onAskMaster: (id: string) => void;
  readonly onContextMenu: (id: string, x: number, y: number) => void;
}) {
  const gt = useGT();
  const { todo, phase } = props.item;
  const id = todo.id;
  const live = isLivePhase(phase);
  const unassigned = todo.t3_project_id === null;
  const hasPlan = Boolean(todo.plan_agent_id);

  return (
    <tr
      data-board-row={id}
      tabIndex={0}
      aria-selected={props.selected}
      onFocus={() => props.onSelect(id)}
      onClick={(event) => {
        if ((event.target as Element).closest("button, a")) return;
        props.onSelect(id);
      }}
      onDoubleClick={(event) => {
        if ((event.target as Element).closest("button, a")) return;
        if (live || (phase === "handed" && todo.handed_to)) props.onOpenChat(id);
        else props.onPlan(id);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        props.onSelect(id);
        props.onContextMenu(id, event.clientX, event.clientY);
      }}
      className={cn(
        "group border-b border-border/75 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.selected && "bg-accent/65",
      )}
    >
      <td className="w-36 whitespace-nowrap px-2.5 py-2 align-top">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 ps-2 text-xs",
            phaseEdgeClass(phase),
            phase === "needs"
              ? "font-semibold text-warning-foreground"
              : phase === "failed"
                ? "font-semibold text-destructive"
                : "text-muted-foreground",
          )}
        >
          <PhaseMark phase={phase} />
          <PhaseWord phase={phase} />
        </span>
      </td>
      <td className="min-w-48 px-2.5 py-2 align-top">
        <div className="min-w-0">
          <div className="text-sm font-medium leading-4.5 text-foreground">{todo.title}</div>
          {live && props.latestLine ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{props.latestLine}</p>
          ) : null}
          {props.error ? (
            <p role="alert" className="mt-0.5 line-clamp-1 text-xs text-destructive">
              {props.error}
            </p>
          ) : null}
        </div>
      </td>
      {!props.grouped ? (
        <td className="whitespace-nowrap px-2.5 py-2 align-top text-xs text-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full"
              style={{ background: props.hue ?? "var(--muted-foreground)" }}
            />
            <span className={cn(!props.projectName && "text-muted-foreground")}>
              {props.projectName ?? <T>Unassigned</T>}
            </span>
          </span>
        </td>
      ) : null}
      <td className="hidden whitespace-nowrap px-2.5 py-2 align-top text-2xs text-muted-foreground lg:table-cell">
        <div className="flex items-center gap-1.5">
          {props.who ? <span className="max-w-52 truncate font-mono">{props.who}</span> : null}
          {props.pr ? (
            <a
              href={props.pr.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-0.5 font-medium text-success-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <ExternalLinkIcon aria-hidden className="size-3" />
              {props.pr.short}
            </a>
          ) : null}
        </div>
      </td>
      <td className="hidden whitespace-nowrap px-2.5 py-2 align-top text-xs tabular-nums text-muted-foreground xl:table-cell">
        <RowTime item={props.item} />
      </td>
      <td className="whitespace-nowrap px-2.5 py-1.5 text-end align-top">
        <div className="inline-flex items-center justify-end gap-1">
          {phase === "open" && unassigned ? (
            <Menu>
              <MenuTrigger
                render={
                  <Button size="micro" variant="outline">
                    <T>Assign</T>
                  </Button>
                }
              />
              <MenuPopup align="end" side="bottom" width="content">
                {props.projects.map((project) => (
                  <MenuItem
                    key={project.t3_project_id}
                    onClick={() => props.onAssign(id, project.t3_project_id)}
                  >
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: props.hueOf(project.t3_project_id) }}
                    />
                    <span className="truncate">{project.name}</span>
                  </MenuItem>
                ))}
                {props.projects.length > 0 ? <MenuSeparator /> : null}
                <MenuItem onClick={() => props.onAssign(id, null)}>
                  <T>No project</T>
                </MenuItem>
                <MenuItem onClick={() => props.onAskMaster(id)}>
                  <T>Ask the master to choose</T>
                </MenuItem>
              </MenuPopup>
            </Menu>
          ) : null}
          {phase === "open" || hasPlan ? (
            <Button size="micro" variant="outline" data-act="plan" onClick={() => props.onPlan(id)}>
              {hasPlan ? <span aria-hidden className="size-1.5 rounded-full bg-primary" /> : null}
              <T>Plan</T>
            </Button>
          ) : null}
          {phase === "open" ? (
            <Button
              size="micro"
              variant="outline"
              data-act="start"
              onClick={() => props.onStart(id)}
            >
              <T>Start</T>
            </Button>
          ) : phase === "settled" || phase === "deleted" ? (
            <>
              <Button
                size="micro"
                variant="outline"
                data-act="done"
                onClick={() => props.onDone(id)}
              >
                <T>Mark done</T>
              </Button>
              <Button
                size="micro"
                variant="outline"
                data-act="start"
                onClick={() => props.onStartAgain(id)}
              >
                <T>Start again</T>
              </Button>
            </>
          ) : live || (phase === "handed" && todo.handed_to) ? (
            <Button
              size="micro"
              variant="outline"
              data-act="chat"
              onClick={() => props.onOpenChat(id)}
            >
              <T>Open</T>
            </Button>
          ) : null}
          <Button
            size="icon-micro"
            variant="ghost-muted"
            aria-label={gt`More actions`}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              props.onContextMenu(id, rect.right, rect.bottom + 4);
            }}
          >
            <MoreHorizontalIcon aria-hidden />
          </Button>
        </div>
      </td>
    </tr>
  );
}

export function BoardList(props: BoardListProps) {
  const gt = useGT();
  if (props.items.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center pt-14">
        <Empty size="compact">
          <EmptyHeader>
            <EmptyTitle>
              <T>No matching to-dos</T>
            </EmptyTitle>
            <EmptyDescription>
              <T>Try a different search term or add a new to-do.</T>
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  const renderRow = (item: OrderedTodo) => (
    <ListRow
      key={item.todo.id}
      item={item}
      grouped={props.grouped}
      selected={props.selectedId === item.todo.id}
      projects={props.projects}
      projectName={
        item.todo.t3_project_id
          ? (props.projectNameById.get(item.todo.t3_project_id) ?? null)
          : null
      }
      hue={props.hueOf(item.todo.t3_project_id)}
      hueOf={props.hueOf}
      who={props.whoOf(item.todo)}
      pr={props.prOf(item.todo)}
      latestLine={latestFeedLine(props.feeds[item.todo.id])}
      error={props.errors[item.todo.id] ?? null}
      onSelect={props.onSelect}
      onStart={props.onStart}
      onStartAgain={props.onStartAgain}
      onPlan={props.onPlan}
      onDone={props.onDone}
      onOpenChat={props.onOpenChat}
      onAssign={props.onAssign}
      onAskMaster={props.onAskMaster}
      onContextMenu={props.onContextMenu}
    />
  );

  const groups = props.grouped ? groupByProject(props.items) : null;
  const colSpan = props.grouped ? 5 : 6;

  return (
    <div className="h-full min-h-0 flex-1 overflow-auto px-3 pt-14 pb-8">
      <table
        aria-label={gt`To-dos, most urgent first`}
        className="w-full border-collapse text-left"
      >
        <thead>
          <tr className="border-b border-border text-2xs font-medium text-muted-foreground">
            <th
              scope="col"
              className="sticky top-0 z-10 whitespace-nowrap bg-background px-2.5 py-1.5 font-medium"
            >
              <T>State</T>
            </th>
            <th
              scope="col"
              className="sticky top-0 z-10 whitespace-nowrap bg-background px-2.5 py-1.5 font-medium"
            >
              <T>To-do</T>
            </th>
            {!props.grouped ? (
              <th
                scope="col"
                className="sticky top-0 z-10 whitespace-nowrap bg-background px-2.5 py-1.5 font-medium"
              >
                <T>Project</T>
              </th>
            ) : null}
            <th
              scope="col"
              className="sticky top-0 z-10 hidden whitespace-nowrap bg-background px-2.5 py-1.5 font-medium lg:table-cell"
            >
              <T>Agent</T>
            </th>
            <th
              scope="col"
              className="sticky top-0 z-10 hidden whitespace-nowrap bg-background px-2.5 py-1.5 font-medium xl:table-cell"
            >
              <T>Last touched</T>
            </th>
            <th
              scope="col"
              className="sticky top-0 z-10 whitespace-nowrap bg-background px-2.5 py-1.5"
            >
              <span className="sr-only">
                <T>Action</T>
              </span>
            </th>
          </tr>
        </thead>
        {groups ? (
          groups.map((group) => {
            const collapsed = props.collapsedGroups.includes(group.key);
            const name = group.projectId
              ? (props.projectNameById.get(group.projectId) ?? gt`Project`)
              : gt`No project`;
            const hue = props.hueOf(group.projectId);
            return (
              <tbody key={group.key}>
                <tr className="border-b border-border/80">
                  <th colSpan={colSpan} scope="rowgroup" className="px-1 pt-3.5 pb-1.5 font-normal">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-expanded={!collapsed}
                        onClick={() => props.onToggleGroup(group.key)}
                        className="inline-flex h-6 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <ChevronRightIcon
                          aria-hidden
                          className={cn(
                            "size-3.5 shrink-0 text-muted-foreground transition-transform",
                            !collapsed && "rotate-90",
                          )}
                        />
                        <span
                          aria-hidden
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ background: hue ?? "var(--muted-foreground)" }}
                        />
                        <span className="truncate">{name}</span>
                        <span className="font-normal tabular-nums text-muted-foreground">
                          {group.items.length}
                        </span>
                      </button>
                      {group.needs > 0 ? (
                        <Badge variant="warning" size="sm">
                          {group.needs === 1
                            ? gt`1 needs you`
                            : gt`${{ count: group.needs }} need you`}
                        </Badge>
                      ) : null}
                      {group.failed > 0 ? (
                        <Badge variant="error" size="sm">
                          {gt`${{ count: group.failed }} failed`}
                        </Badge>
                      ) : null}
                      <span className="flex-1" />
                      <Button
                        size="icon-micro"
                        variant="ghost-muted"
                        aria-label={gt`Add a to-do to ${{ name }}`}
                        onClick={() => props.onAddTodoInProject(group.projectId)}
                      >
                        <PlusIcon aria-hidden />
                      </Button>
                    </div>
                  </th>
                </tr>
                {!collapsed ? group.items.map(renderRow) : null}
              </tbody>
            );
          })
        ) : (
          <tbody>{props.items.map(renderRow)}</tbody>
        )}
      </table>
    </div>
  );
}
