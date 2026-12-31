/**
 * Dedicated right-rail card directly below the workspace/git card showing the base-layer society
 * specialist agents belonging to the current project agent (or sibling specialists when viewing a
 * project specialist's thread). Renders nothing for non-society threads or projects with zero
 * specialists.
 */

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveSubagentMetadata } from "@t3tools/client-runtime/state/subagent-display";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  deriveProjectSpecialistsView,
  type ProjectSpecialistItem,
  type ProjectSpecialistsView,
  type SpecialistDisplayStatus,
} from "@t3tools/society/protocol";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import { BotIcon, ChevronDownIcon, CornerLeftUpIcon, SquareIcon } from "lucide-react";
import { useState } from "react";

import { RelativeTime } from "~/components/RelativeTime";
import { ThreadDetailsControl } from "~/components/chat/ThreadDetailsControl";
import { ThreadRelationshipIcon } from "~/components/chat/ThreadRelationshipIcon";
import {
  THREAD_DETAILS_PANEL_CHEVRON_CLASS,
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "~/components/chat/threadDetailsPanelStyles";
import {
  PULL_REQUEST_STATE_PRESENTATION,
  PullRequestGlyph,
} from "~/components/pullRequest/pullRequestIcons";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { toastManager } from "~/components/ui/toast";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { useQuietThreadShell } from "~/state/entities";
import {
  useEnvironmentProvidersIgnoringCheckedAt,
  usePrimaryEnvironmentId,
} from "~/state/environments";
import { textDirection } from "~/textDirection";
import { buildThreadRouteParams } from "~/threadRoutes";
import { societyActions, useSocietyState } from "./store";

function relationshipIconStatus(status: SpecialistDisplayStatus): string {
  switch (status) {
    case "needs":
      return "waiting";
    case "error":
      return "error";
    case "working":
      return "running";
    case "waiting":
      return "waiting";
    case "stopped":
      return "interrupted";
    case "idle":
    case "settled":
      return "idle";
  }
}

function statusToneClass(status: SpecialistDisplayStatus): string {
  switch (status) {
    case "needs":
      return "font-medium text-warning-foreground";
    case "error":
      return "text-destructive";
    case "working":
    case "waiting":
      return "text-info";
    case "stopped":
    case "idle":
      return "text-muted-foreground";
    case "settled":
      return "text-muted-foreground/75";
  }
}

function useSpecialistStatusLabel(status: SpecialistDisplayStatus): string {
  const gt = useGT();
  switch (status) {
    case "needs":
      return gt`Needs you`;
    case "error":
      return gt`Failed`;
    case "working":
      return gt`Working`;
    case "waiting":
      return gt`Waiting`;
    case "stopped":
      return gt`Stopped`;
    case "idle":
      return gt`Idle`;
    case "settled":
      return gt`Settled`;
  }
}

function SpecialistPrChip({ pr }: { readonly pr: NonNullable<ProjectSpecialistItem["pr"]> }) {
  const presentation = pr.state !== null ? PULL_REQUEST_STATE_PRESENTATION[pr.state] : null;
  const Icon = presentation?.Icon ?? PullRequestGlyph.pullRequest;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 tabular-nums",
        presentation?.toneClassName ?? "text-muted-foreground",
      )}
    >
      <Icon aria-hidden className="size-2.5 shrink-0" />
      <span>{pr.label}</span>
    </span>
  );
}

function SpecialistRow({
  environmentId,
  item,
  providersByInstanceId,
  stopping,
  stopDisabled,
  onOpen,
  onStop,
}: {
  readonly environmentId: EnvironmentId;
  readonly item: ProjectSpecialistItem;
  readonly providersByInstanceId: ReadonlyMap<string, ServerProvider>;
  readonly stopping: boolean;
  readonly stopDisabled: boolean;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onStop: (agentId: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const threadId = item.agent.t3_thread_id as ThreadId;
  const shell = useQuietThreadShell(scopeThreadRef(environmentId, threadId));

  const shellTitle = shell?.title?.trim();
  const title = shellTitle && shellTitle.length > 0 ? shellTitle : item.displayTitle;
  const providerInstanceId = shell?.modelSelection?.instanceId ?? shell?.providerInstanceId;
  const provider =
    providerInstanceId !== undefined ? providersByInstanceId.get(providerInstanceId) : undefined;
  const modelMetadata =
    shell?.modelSelection !== undefined
      ? resolveSubagentMetadata(
          {
            model: null,
            modelSelection: shell.modelSelection,
            provider,
          },
          m,
        )
      : null;
  const modelLabel =
    modelMetadata !== null && modelMetadata.modelSlug !== null ? modelMetadata.modelLabel : null;
  const statusLabel = useSpecialistStatusLabel(item.status);
  const canStop = item.status === "working" || item.status === "waiting";
  const showShortAddress =
    modelLabel === null && item.shortAddress.toLowerCase() !== title.toLowerCase();
  const secondaryLeft = modelLabel ?? (showShortAddress ? item.shortAddress : null);
  const showRelativeTime =
    item.status !== "working" && item.status !== "waiting" && item.status !== "needs";
  const hasSecondaryLine = secondaryLeft !== null || item.pr !== null || showRelativeTime;
  const trailingHoverHide = canStop
    ? "transition-opacity group-hover/specialist:opacity-0 group-focus-within/specialist:opacity-0 pointer-coarse:opacity-0 [@media(hover:none)]:opacity-0"
    : "";

  return (
    <li
      data-project-specialist-row={item.agent.address}
      data-specialist-status={item.status}
      className="group/specialist relative flex items-center rounded-lg"
    >
      <Tooltip>
        <TooltipTrigger
          delay={250}
          render={
            <ThreadDetailsControl
              size="sm"
              variant="ghost"
              part="row"
              multiline={hasSecondaryLine}
              tone={item.isCurrent ? "primary" : item.status === "settled" ? "muted" : "default"}
              aria-current={item.isCurrent ? "page" : undefined}
              onClick={() => {
                if (!item.isCurrent) onOpen(threadId);
              }}
            />
          }
        >
          <ThreadRelationshipIcon
            driver={provider?.driver}
            provider={provider}
            fallbackIcon={BotIcon}
            status={relationshipIconStatus(item.status)}
          />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className="min-w-0 flex-1 truncate text-left text-sm font-medium leading-4 text-foreground/85"
                dir={textDirection(title)}
              >
                {title}
              </span>
              <span
                className={cn(
                  "shrink-0 text-2xs tabular-nums",
                  statusToneClass(item.status),
                  trailingHoverHide,
                )}
              >
                {statusLabel}
              </span>
            </span>
            {hasSecondaryLine ? (
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-3xs leading-3.5 text-muted-foreground">
                {secondaryLeft !== null ? (
                  <span
                    className={cn("min-w-0 flex-1 truncate", modelLabel === null && "font-mono")}
                    dir={modelLabel === null ? "ltr" : "auto"}
                  >
                    {secondaryLeft}
                  </span>
                ) : (
                  <span className="min-w-0 flex-1" />
                )}
                {item.pr !== null ? <SpecialistPrChip pr={item.pr} /> : null}
                {item.pr === null && showRelativeTime ? (
                  <span className={cn("shrink-0 tabular-nums", trailingHoverHide)}>
                    <RelativeTime timestamp={item.agent.updated_at} />
                  </span>
                ) : null}
              </span>
            ) : null}
          </span>
        </TooltipTrigger>
        <TooltipPopup side="left" className="max-w-64">
          <span className="block font-medium" dir={textDirection(title)}>
            {title}
          </span>
          <span className="block truncate font-mono text-3xs text-muted-foreground" dir="ltr">
            {item.agent.address}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-3xs text-muted-foreground">
            <span className={statusToneClass(item.status)}>{statusLabel}</span>
            {modelLabel !== null ? (
              <>
                <span aria-hidden>·</span>
                <span>{modelLabel}</span>
              </>
            ) : null}
            {item.pr !== null ? (
              <>
                <span aria-hidden>·</span>
                <SpecialistPrChip pr={item.pr} />
              </>
            ) : null}
          </span>
          {item.todo !== null && item.todo.title.trim() !== title ? (
            <span
              className="mt-1 block line-clamp-2 text-3xs text-muted-foreground"
              dir={textDirection(item.todo.title)}
            >
              {item.todo.title}
            </span>
          ) : null}
          <span className="mt-1 block text-3xs text-muted-foreground/80">
            {item.isCurrent ? <T>Current thread</T> : <T>Open specialist chat</T>}
          </span>
        </TooltipPopup>
      </Tooltip>
      {canStop ? (
        <div className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover/specialist:pointer-events-auto group-hover/specialist:opacity-100 group-focus-within/specialist:pointer-events-auto group-focus-within/specialist:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
          <SharedTooltipTrigger
            render={
              <ThreadDetailsControl
                size="icon-xs"
                variant="ghost"
                part="icon"
                tone="destructive"
                aria-label={gt`Stop specialist ${{ title }}`}
                disabled={stopDisabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onStop(item.agent.id);
                }}
              />
            }
            label={<T>Stop specialist</T>}
            side="left"
          >
            {stopping ? (
              <Spinner aria-hidden size="xs" />
            ) : (
              <SquareIcon aria-hidden className="size-3 fill-current" />
            )}
          </SharedTooltipTrigger>
        </div>
      ) : null}
    </li>
  );
}

export function ProjectSpecialistsCard({
  environmentId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const snapshot = useSocietyState();
  const primaryEnvironmentId = usePrimaryEnvironmentId();

  if (primaryEnvironmentId !== null && environmentId !== primaryEnvironmentId) {
    return null;
  }

  const view = deriveProjectSpecialistsView(snapshot, threadId);
  if (view === null) return null;

  return (
    <ProjectSpecialistsCardContent environmentId={environmentId} threadId={threadId} view={view} />
  );
}

function ProjectSpecialistsCardContent({
  environmentId,
  threadId,
  view,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly view: ProjectSpecialistsView;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const providersByEnvironment = useEnvironmentProvidersIgnoringCheckedAt();
  const providers = providersByEnvironment.get(environmentId);
  const [settledToggle, setSettledToggle] = useState<{
    readonly scope: string;
    readonly open: boolean;
  } | null>(null);
  const [stoppingAgentId, setStoppingAgentId] = useState<string | null>(null);

  const scopeKey = `${environmentId}:${view.projectAgent.id}`;
  const defaultSettledExpanded = view.active.length === 0;
  const settledExpanded =
    settledToggle !== null && settledToggle.scope === scopeKey
      ? settledToggle.open
      : defaultSettledExpanded;

  const providersByInstanceId = new Map<string, ServerProvider>(
    (providers ?? []).map((provider) => [provider.instanceId, provider]),
  );

  const openThread = (targetThreadId: ThreadId) => {
    const currentRef = scopeThreadRef(environmentId, threadId);
    useRightPanelStore.getState().setThreadPanelOpen(currentRef, "popover", false);
    const targetRef = scopeThreadRef(environmentId, targetThreadId);
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(targetRef),
    });
  };

  const stopSpecialist = async (agentId: string) => {
    if (stoppingAgentId !== null) return;
    setStoppingAgentId(agentId);
    const stopped = await societyActions.stopAgent(agentId).then(
      () => true,
      () => false,
    );
    setStoppingAgentId(null);
    if (!stopped) {
      toastManager.add({ type: "error", title: gt`Could not stop specialist` });
    }
  };

  const countLabel =
    view.settled.length > 0 ? `${view.active.length}/${view.totalCount}` : `${view.active.length}`;
  const projectLabel = view.project?.name || view.projectAgent.title || view.projectAgent.address;

  return (
    <TooltipProvider>
      <section
        aria-labelledby="project-specialists-heading"
        data-project-specialists-card
        className="dropdown-glass isolate contain-paint flex min-h-0 shrink flex-col overflow-hidden rounded-2xl"
      >
        <div className="flex min-h-8 shrink-0 items-center justify-between gap-2 px-4 pt-2 pb-1">
          <h3
            id="project-specialists-heading"
            className="min-w-0 truncate text-2xs font-medium text-muted-foreground select-none"
          >
            {view.workingCount > 0 ? (
              <T>
                Specialists · <Var>{view.workingCount}</Var> active
              </T>
            ) : (
              <T>Specialists</T>
            )}
          </h3>
          <div className="flex shrink-0 items-center gap-1">
            {view.viewingRole === "specialist" ? (
              <SharedTooltipTrigger
                render={
                  <ThreadDetailsControl
                    size="icon-xs"
                    variant="ghost"
                    part="icon"
                    aria-label={gt`Open project agent ${{ project: projectLabel }}`}
                    onClick={() => openThread(view.projectAgent.t3_thread_id as ThreadId)}
                  />
                }
                label={gt`Open project agent ${{ project: projectLabel }}`}
                side="left"
              >
                <CornerLeftUpIcon aria-hidden className="size-3.5" />
              </SharedTooltipTrigger>
            ) : null}
            <span
              data-project-specialists-count
              className="inline-flex h-5 items-center gap-1 rounded-full bg-black/[0.045] px-1.5 text-3xs font-medium tabular-nums text-muted-foreground dark:bg-white/[0.08]"
            >
              {view.workingCount > 0 ? (
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-info" />
              ) : null}
              <span>{countLabel}</span>
            </span>
          </div>
        </div>

        <div className="min-h-0 max-h-[min(18rem,40dvh)] flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
          {view.active.length > 0 ? (
            <ul
              aria-label={gt`Active specialists`}
              className="m-0 flex list-none flex-col gap-0.5 p-0"
            >
              {view.active.map((item) => (
                <SpecialistRow
                  key={item.agent.id}
                  environmentId={environmentId}
                  item={item}
                  providersByInstanceId={providersByInstanceId}
                  stopping={stoppingAgentId === item.agent.id}
                  stopDisabled={stoppingAgentId !== null}
                  onOpen={openThread}
                  onStop={(agentId) => void stopSpecialist(agentId)}
                />
              ))}
            </ul>
          ) : null}

          {view.settled.length > 0 ? (
            <div
              className={cn(view.active.length > 0 && "mt-1.5 border-t border-border/65 pt-1.5")}
            >
              <ThreadDetailsControl
                aria-expanded={settledExpanded}
                data-project-specialists-settled-toggle
                onClick={() =>
                  setSettledToggle({
                    scope: scopeKey,
                    open: !settledExpanded,
                  })
                }
              >
                <BotIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />
                <span className={cn(THREAD_DETAILS_PANEL_LABEL_CLASS, "min-w-0 flex-1 truncate")}>
                  <T>Settled specialists</T>
                </span>
                {!settledExpanded ? (
                  <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                    {view.settled.length}
                  </span>
                ) : null}
                <ChevronDownIcon
                  aria-hidden
                  className={cn(
                    THREAD_DETAILS_PANEL_CHEVRON_CLASS,
                    "transition-transform",
                    !settledExpanded && "-rotate-90",
                  )}
                />
              </ThreadDetailsControl>
              {settledExpanded ? (
                <ul
                  aria-label={gt`Settled specialists`}
                  className="m-0 mt-0.5 flex list-none flex-col gap-0.5 p-0"
                >
                  {view.settled.map((item) => (
                    <SpecialistRow
                      key={item.agent.id}
                      environmentId={environmentId}
                      item={item}
                      providersByInstanceId={providersByInstanceId}
                      stopping={stoppingAgentId === item.agent.id}
                      stopDisabled={stoppingAgentId !== null}
                      onOpen={openThread}
                      onStop={(agentId) => void stopSpecialist(agentId)}
                    />
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
    </TooltipProvider>
  );
}
