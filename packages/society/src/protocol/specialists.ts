import type { SocietyStateSnapshot } from "./api.ts";
import type { SocietyAgent, SocietyProject } from "./entities.ts";
import type { PrState, Todo, TurnStatus } from "./todos.ts";

/**
 * Pure, browser-safe projection of a project agent's specialists for the right-side details rail.
 * Keeps scoping, live status, linked to-do/PR resolution, and active-vs-settled ordering in one
 * place so web, desktop, and future mobile clients stay identical.
 */

export type SpecialistDisplayStatus =
  | "needs"
  | "error"
  | "working"
  | "waiting"
  | "stopped"
  | "idle"
  | "settled";

export interface SpecialistPullRequest {
  readonly url: string;
  readonly state: PrState | null;
  /** Short badge text such as `#42` when a PR number is present, else the state word. */
  readonly label: string;
}

export interface ProjectSpecialistItem {
  readonly agent: SocietyAgent;
  readonly status: SpecialistDisplayStatus;
  readonly isCurrent: boolean;
  /** Linked to-do for this specialist (prefers active/non-deleted, then most recently updated). */
  readonly todo: Todo | null;
  /** Live PR from `snapshot.prStates`, falling back to a linked to-do's archived `pr_url`. */
  readonly pr: SpecialistPullRequest | null;
  /** Display name derived from agent title, linked to-do title, or short slug. */
  readonly displayTitle: string;
  /** Trailing slug after `project/` when present, otherwise the full address. */
  readonly shortAddress: string;
}

export interface ProjectSpecialistsView {
  readonly projectAgent: SocietyAgent;
  readonly project: SocietyProject | null;
  /** Whether the user is viewing the project agent's own thread or one of its specialists. */
  readonly viewingRole: "project" | "specialist";
  /** Non-settled specialists, sorted by urgency then most recently updated. */
  readonly active: readonly ProjectSpecialistItem[];
  /** Settled specialists, sorted most recently updated first. */
  readonly settled: readonly ProjectSpecialistItem[];
  /** Count of specialists actively working, waiting, or needing attention. */
  readonly workingCount: number;
  /** Total specialists (active + settled) belonging to this project agent. */
  readonly totalCount: number;
}

export type ProjectSpecialistsSnapshot = Pick<
  SocietyStateSnapshot,
  "agents" | "projects" | "todos" | "pendingRequestThreadIds" | "prStates" | "lastTurnStatuses"
>;

const ACTIVE_STATUS_RANK: Record<Exclude<SpecialistDisplayStatus, "settled">, number> = {
  needs: 0,
  error: 1,
  working: 2,
  waiting: 3,
  stopped: 4,
  idle: 5,
};

function compareIsoDesc(left: string, right: string): number {
  if (left === right) return 0;
  return left > right ? -1 : 1;
}

function compareAddressAsc(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function shortAddressOf(address: string): string {
  const slash = address.indexOf("/");
  return slash === -1 ? address : address.slice(slash + 1) || address;
}

function isGenericSpecialistTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  return normalized.length === 0 || normalized === "specialist";
}

function displayTitleOf(agent: SocietyAgent, todo: Todo | null, shortAddress: string): string {
  const title = agent.title.trim();
  if (!isGenericSpecialistTitle(title)) return title;
  const todoTitle = todo?.title.trim() ?? "";
  if (todoTitle.length > 0) return todoTitle;
  return shortAddress;
}

function lookupRecord<T>(
  table: Readonly<Record<string, T | undefined>> | undefined,
  agent: Pick<SocietyAgent, "id" | "t3_thread_id">,
): T | null {
  if (!table) return null;
  return table[agent.id] ?? table[agent.t3_thread_id] ?? null;
}

function formatPrLabel(url: string, state: PrState | null): string {
  const match = /\/pull\/(\d+)/.exec(url);
  if (match?.[1]) return `#${match[1]}`;
  return state ?? "PR";
}

export function deriveSpecialistStatus(
  agent: Pick<SocietyAgent, "id" | "t3_thread_id" | "activity" | "settled">,
  context: {
    readonly pendingSet: ReadonlySet<string>;
    readonly lastTurnStatuses: Readonly<Record<string, TurnStatus | undefined>>;
  },
): SpecialistDisplayStatus {
  if (agent.settled || agent.activity === "settled") return "settled";
  if (context.pendingSet.has(agent.t3_thread_id) || context.pendingSet.has(agent.id)) {
    return "needs";
  }
  if (agent.activity === "error") return "error";
  if (agent.activity === "working") return "working";
  if (agent.activity === "waiting") return "waiting";
  const lastTurn = lookupRecord(context.lastTurnStatuses, agent);
  if (lastTurn === "failed") return "error";
  if (lastTurn === "interrupted") return "stopped";
  return "idle";
}

function pickLinkedTodo(todos: readonly Todo[], agentId: string): Todo | null {
  let best: Todo | null = null;
  for (const todo of todos) {
    if (todo.agent_id !== agentId || todo.deleted_at !== null) continue;
    if (best === null) {
      best = todo;
      continue;
    }
    const bestLive = best.state !== "done";
    const nextLive = todo.state !== "done";
    if (nextLive !== bestLive) {
      if (nextLive) best = todo;
      continue;
    }
    if (compareIsoDesc(todo.updated_at, best.updated_at) < 0) {
      best = todo;
    }
  }
  return best;
}

function resolveProjectAgentForSpecialist(
  specialist: SocietyAgent,
  agentsById: ReadonlyMap<string, SocietyAgent>,
  projectsByT3Id: ReadonlyMap<string, SocietyProject>,
  agents: readonly SocietyAgent[],
): SocietyAgent | null {
  if (specialist.parent_id !== null) {
    const parent = agentsById.get(specialist.parent_id);
    if (parent?.kind === "project") return parent;
  }
  if (specialist.t3_project_id !== null) {
    const project = projectsByT3Id.get(specialist.t3_project_id);
    if (project?.project_agent_id !== null && project?.project_agent_id !== undefined) {
      const linked = agentsById.get(project.project_agent_id);
      if (linked?.kind === "project") return linked;
    }
    const fallback = agents.find(
      (candidate) =>
        candidate.kind === "project" && candidate.t3_project_id === specialist.t3_project_id,
    );
    if (fallback) return fallback;
  }
  return null;
}

function belongsToProjectAgent(candidate: SocietyAgent, projectAgent: SocietyAgent): boolean {
  if (candidate.kind !== "specialist" || candidate.plan_todo_id !== null) return false;
  if (candidate.parent_id === projectAgent.id) return true;
  return (
    projectAgent.t3_project_id !== null && candidate.t3_project_id === projectAgent.t3_project_id
  );
}

/**
 * Resolves the project specialists view for the currently open thread, or `null` when the thread
 * is not a society project agent or project specialist, or when the project has zero specialists.
 */
export function deriveProjectSpecialistsView(
  snapshot: ProjectSpecialistsSnapshot | null,
  threadId: string | null | undefined,
): ProjectSpecialistsView | null {
  if (snapshot === null || !threadId) return null;

  const currentAgent = snapshot.agents.find((agent) => agent.t3_thread_id === threadId) ?? null;
  if (currentAgent === null || currentAgent.plan_todo_id !== null) return null;

  const agentsById = new Map(snapshot.agents.map((agent) => [agent.id, agent]));
  const projectsByT3Id = new Map(
    snapshot.projects.map((project) => [project.t3_project_id, project]),
  );

  let projectAgent: SocietyAgent | null = null;
  let viewingRole: "project" | "specialist";
  if (currentAgent.kind === "project") {
    projectAgent = currentAgent;
    viewingRole = "project";
  } else if (currentAgent.kind === "specialist") {
    projectAgent = resolveProjectAgentForSpecialist(
      currentAgent,
      agentsById,
      projectsByT3Id,
      snapshot.agents,
    );
    viewingRole = "specialist";
  } else {
    return null;
  }

  if (projectAgent === null) return null;

  const matching = snapshot.agents.filter((candidate) =>
    belongsToProjectAgent(candidate, projectAgent),
  );
  if (matching.length === 0) return null;

  const pendingSet = new Set(snapshot.pendingRequestThreadIds);
  const active: ProjectSpecialistItem[] = [];
  const settled: ProjectSpecialistItem[] = [];

  for (const agent of matching) {
    const status = deriveSpecialistStatus(agent, {
      pendingSet,
      lastTurnStatuses: snapshot.lastTurnStatuses,
    });
    const todo = pickLinkedTodo(snapshot.todos, agent.id);
    const livePr = lookupRecord(snapshot.prStates, agent);
    const prUrl = livePr?.url ?? todo?.pr_url ?? null;
    const prState = livePr?.state ?? (todo?.pr_url && todo.state === "done" ? "merged" : null);
    const pr =
      prUrl !== null ? { url: prUrl, state: prState, label: formatPrLabel(prUrl, prState) } : null;
    const shortAddress = shortAddressOf(agent.address);
    const item: ProjectSpecialistItem = {
      agent,
      status,
      isCurrent: agent.t3_thread_id === threadId,
      todo,
      pr,
      displayTitle: displayTitleOf(agent, todo, shortAddress),
      shortAddress,
    };
    if (status === "settled") settled.push(item);
    else active.push(item);
  }

  active.sort((left, right) => {
    const leftRank = ACTIVE_STATUS_RANK[left.status as Exclude<SpecialistDisplayStatus, "settled">];
    const rightRank =
      ACTIVE_STATUS_RANK[right.status as Exclude<SpecialistDisplayStatus, "settled">];
    if (leftRank !== rightRank) return leftRank - rightRank;
    const updated = compareIsoDesc(left.agent.updated_at, right.agent.updated_at);
    if (updated !== 0) return updated;
    const created = compareIsoDesc(left.agent.created_at, right.agent.created_at);
    if (created !== 0) return created;
    return compareAddressAsc(left.agent.address, right.agent.address);
  });

  settled.sort((left, right) => {
    const updated = compareIsoDesc(left.agent.updated_at, right.agent.updated_at);
    if (updated !== 0) return updated;
    const created = compareIsoDesc(left.agent.created_at, right.agent.created_at);
    if (created !== 0) return created;
    return compareAddressAsc(left.agent.address, right.agent.address);
  });

  const workingCount = active.filter(
    (item) => item.status === "working" || item.status === "waiting" || item.status === "needs",
  ).length;
  const project =
    projectAgent.t3_project_id !== null
      ? (projectsByT3Id.get(projectAgent.t3_project_id) ?? null)
      : null;

  return {
    projectAgent,
    project,
    viewingRole,
    active,
    settled,
    workingCount,
    totalCount: active.length + settled.length,
  };
}
