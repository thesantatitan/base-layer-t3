/**
 * The Board: every open to-do across projects, placed by "nearer the middle is sooner, and
 * bigger" on a full-viewport pan-and-zoom canvas in Projects or All together arrangements, or as
 * a structured List. Matches original base-layer's ergonomics while staying on T3 Code's layout
 * shell, theme tokens, and society APIs.
 */

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  ALL_TOGETHER,
  BOX_HEADER,
  CAPTION_ZOOM,
  FAR_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  type Camera,
  type CountKind,
  type DetailLevel,
  type EdgeTabWant,
  type PlacedBox,
  type ScreenRect,
  boardCounts,
  bounds,
  clusterKey,
  detailLevel,
  doneTodos,
  fitBoard,
  homeCamera,
  inCount,
  isLivePhase,
  layoutBoard,
  mapCamera,
  nearestInDirection,
  orderTodos,
  placeEdgeTabs,
  regionAt,
  regionCamera,
  regionCounts,
  regionOutline,
  restingIds,
} from "@t3tools/society/layout";
import {
  PROJECT_HUES,
  projectHues,
  type FeedEntry,
  type SocietyAgent,
  type SocietyProject,
  type SocietyStateSnapshot,
  type Todo,
  type TodoInput,
  type TodoPatch,
  type TodoStart,
} from "@t3tools/society/protocol";
import { useRouter } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import {
  CheckIcon,
  HelpCircleIcon,
  MinusIcon,
  PlusIcon,
  ScanIcon,
  SearchIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { SidebarInset } from "~/components/ui/sidebar";
import { isElectron } from "~/env";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useNowMinute } from "~/hooks/useNowMinute";
import { observeResize } from "~/lib/observeResize";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { buildThreadRouteParams } from "~/threadRoutes";
import { fetchTodoFeed } from "./api";
import { BoardList, type PrLink } from "./BoardList";
import { DoneDrawer } from "./DoneDrawer";
import { PlanWindow } from "./PlanWindow";
import { ALL_TODO_PHASES, PhaseMark, PhaseWord, TodoBox, phaseEdgeClass } from "./TodoBox";
import { TodoForm, type TodoFormValues } from "./TodoForm";
import { societyActions, useSocietyRefreshOnMount, useSocietyStore } from "./store";
import {
  Badge,
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Spinner,
  cn,
} from "./ui";

const UNDO_MS = 6000;
const FEED_POLL_MS = 4000;
const BOARD_PREFS_STORAGE_KEY = "t3code:society-board-prefs";

type Arrangement = "projects" | "all" | "list";
type StageArrangement = "projects" | "all";

const BoardPrefsSchema = Schema.Struct({
  arrangement: Schema.optional(Schema.Literals(["projects", "all", "list"])),
  listGrouped: Schema.optional(Schema.Boolean),
  listCollapsed: Schema.optional(Schema.Array(Schema.String)),
  expanded: Schema.optional(Schema.Array(Schema.String)),
});

type BoardPrefs = typeof BoardPrefsSchema.Type;

const DEFAULT_BOARD_PREFS: BoardPrefs = {};

const ARRANGEMENTS: ReadonlyArray<Arrangement> = ["projects", "all", "list"];

type FormState =
  | { readonly mode: "new"; readonly project: string; readonly key: number }
  | { readonly mode: "edit"; readonly id: string; readonly key: number };

interface UndoState {
  readonly message: string;
  readonly token: number;
  readonly undo: () => Promise<unknown>;
}

interface ContextMenuState {
  readonly todoId: string;
  readonly x: number;
  readonly y: number;
}

interface DragState {
  readonly kind: "pan" | "box";
  readonly startX: number;
  readonly startY: number;
  readonly cx: number;
  readonly cy: number;
  readonly boxId: string | null;
  readonly regionId: string | null;
  moved: boolean;
}

interface DragOverlay {
  readonly boxId: string;
  readonly dx: number;
  readonly dy: number;
  readonly dropTarget: "done" | string | null;
}

const DOT_GRID_STYLE: CSSProperties = {
  backgroundImage:
    "radial-gradient(circle, color-mix(in srgb, var(--muted-foreground) 26%, transparent) 1px, transparent 1.2px)",
  backgroundSize: "22px 22px",
};

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hueMapOf(projects: readonly SocietyProject[]): ReadonlyMap<string, string> {
  const hues = projectHues(projects.map((project) => project.slug));
  const out = new Map<string, string>();
  for (const project of projects) {
    const index = hues[project.slug] ?? 0;
    const hue = PROJECT_HUES[index % PROJECT_HUES.length] ?? PROJECT_HUES[0] ?? "#3f6fd8";
    out.set(project.t3_project_id, hue);
  }
  return out;
}

function todoPr(
  todo: Todo,
  agentById: ReadonlyMap<string, SocietyAgent>,
  prStates: SocietyStateSnapshot["prStates"],
): PrLink | null {
  const agentId = todo.agent_id;
  if (!agentId) return null;
  const agent = agentById.get(agentId);
  if (!agent) return null;
  const pr = prStates[agent.id] ?? prStates[agent.t3_thread_id];
  if (!pr) return null;
  const number = /\/pull\/(\d+)/.exec(pr.url)?.[1];
  return { url: pr.url, short: number ? `#${number} ${pr.state}` : pr.state };
}

function projectChoiceOf(todo: Todo): string {
  if (todo.t3_project_id !== null) return todo.t3_project_id;
  return todo.no_project ? "none" : "";
}

function editInitial(todo: Todo | undefined): Partial<TodoFormValues> | undefined {
  if (!todo) return undefined;
  return { title: todo.title, body: todo.body, project: projectChoiceOf(todo) };
}

function virtualAnchor(x: number, y: number) {
  return {
    getBoundingClientRect: () => new DOMRect(x, y, 0, 0),
  };
}

export function BoardView() {
  const gt = useGT();
  const router = useRouter();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const store = useSocietyStore();
  useSocietyRefreshOnMount();
  const snapshot = store.snapshot;
  const mobile = useMediaQuery("(width < 48rem)");
  const nowMinute = useNowMinute();
  const parsedNow = Date.parse(`${nowMinute}:00.000Z`);
  const nowMs = Number.isNaN(parsedNow) ? 0 : parsedNow;

  const [prefs, setPrefs] = useLocalStorage(
    BOARD_PREFS_STORAGE_KEY,
    DEFAULT_BOARD_PREFS,
    BoardPrefsSchema,
  );
  const arrangement: Arrangement = prefs.arrangement ?? (mobile ? "list" : "all");
  const listGrouped = prefs.listGrouped ?? false;
  const listCollapsed = prefs.listCollapsed ?? [];
  const expanded = prefs.expanded ?? [];
  const listing = arrangement === "list";
  const stageArrangement: StageArrangement = arrangement === "projects" ? "projects" : "all";

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [planTodoId, setPlanTodoId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [feeds, setFeeds] = useState<Readonly<Record<string, FeedEntry[]>>>({});
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [cameras, setCameras] = useState<Partial<Record<StageArrangement, Camera>>>({});
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [panning, setPanning] = useState(false);
  const [dragOverlay, setDragOverlay] = useState<DragOverlay | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const doneButtonRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const jumpCursorRef = useRef<Partial<Record<CountKind, number>>>({});
  const formCounterRef = useRef(0);
  const undoCounterRef = useRef(0);

  const todos = snapshot?.todos ?? [];
  const projects = snapshot?.projects ?? [];
  const agents = snapshot?.agents ?? [];
  const todoRecord: Record<string, Todo> = Object.fromEntries(todos.map((t) => [t.id, t]));
  const agentRecord: Record<string, SocietyAgent> = Object.fromEntries(
    agents.map((agent) => [agent.id, agent]),
  );
  const agentById = new Map(agents.map((agent) => [agent.id, agent]));
  const projectNameById = new Map(projects.map((project) => [project.t3_project_id, project.name]));
  const hues = hueMapOf(projects);
  const hueOf = (projectId: string | null): string | undefined =>
    projectId ? hues.get(projectId) : undefined;

  const openTodos = todos.filter((todo) => todo.state !== "done" && !todo.deleted_at);
  const openRecord: Record<string, Todo> = Object.fromEntries(
    openTodos.map((todo) => [todo.id, todo]),
  );
  const filterLower = query.trim().toLowerCase();
  const matchesQuery = (todo: Todo): boolean => {
    if (filterLower.length === 0) return true;
    const projectName = todo.t3_project_id ? (projectNameById.get(todo.t3_project_id) ?? "") : "";
    return (
      todo.title.toLowerCase().includes(filterLower) ||
      projectName.toLowerCase().includes(filterLower)
    );
  };

  const pendingRequestThreadIds = snapshot?.pendingRequestThreadIds ?? [];
  const prStates = snapshot?.prStates ?? {};
  const lastTurnStatuses = snapshot?.lastTurnStatuses ?? {};
  const orderedOpen = orderTodos(openRecord, {
    agents: agentRecord,
    pendingRequestThreadIds,
    prStates,
    lastTurnStatuses,
  });
  const resting = restingIds(orderedOpen, agentRecord, nowMs);
  const layout = layoutBoard({
    todos: openRecord,
    agents: agentRecord,
    pendingRequestThreadIds,
    prStates,
    lastTurnStatuses,
    projectOrder: projects.map((project) => project.t3_project_id),
    expanded,
    resting,
    regions: stageArrangement === "projects",
    now: nowMs,
  });
  const ordered = layout.ordered;
  const filteredOrdered =
    filterLower.length === 0 ? ordered : ordered.filter((item) => matchesQuery(item.todo));
  const phaseById = new Map(ordered.map((item) => [item.todo.id, item.phase]));
  const counts = boardCounts(ordered);
  const done = doneTodos(todoRecord);
  const doneTotal = snapshot?.doneTotal ?? done.length;

  const setArrangement = (next: Arrangement) => {
    setPrefs((prev) => ({ ...prev, arrangement: next }));
  };

  const toggleListGrouped = () => {
    setPrefs((prev) => ({ ...prev, listGrouped: !(prev.listGrouped ?? false) }));
  };

  const toggleListGroup = (key: string) => {
    setPrefs((prev) => {
      const current = prev.listCollapsed ?? [];
      const next = current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key];
      return { ...prev, listCollapsed: next };
    });
  };

  const toggleExpanded = (key: string) => {
    setPrefs((prev) => {
      const current = prev.expanded ?? [];
      const next = current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key];
      return { ...prev, expanded: next };
    });
  };

  const setActiveCamera = (updater: Camera | ((previous: Camera) => Camera)) => {
    setCameras((previous) => {
      const current = previous[stageArrangement] ?? camera;
      const next = typeof updater === "function" ? updater(current) : updater;
      return { ...previous, [stageArrangement]: next };
    });
  };

  const liveIds = ordered
    .filter((item) => isLivePhase(item.phase) && item.todo.agent_id !== null)
    .map((item) => item.todo.id);
  const liveKey = liveIds.join(",");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the live feed endpoint while live to-dos are on the board
  useEffect(() => {
    if (liveKey.length === 0) return;
    const ids = liveKey.split(",");
    let alive = true;
    const load = () => {
      fetchTodoFeed(ids, 8)
        .then((result) => {
          if (alive) setFeeds(result.feeds);
        })
        .catch(() => {
          // Keep the last lines on a failed poll; the next tick tries again.
        });
    };
    load();
    const timer = setInterval(load, FEED_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [liveKey]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- expires the undo banner after its six-second window
  useEffect(() => {
    if (undo === null) return;
    const token = undo.token;
    const timer = setTimeout(() => {
      setUndo((current) => (current?.token === token ? null : current));
    }, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const stageReady = !(snapshot === null && store.loading) && !listing;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the canvas viewport in step with the stage's size
  useEffect(() => {
    if (!stageReady) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setViewport((prev) =>
        prev.w === rect.width && prev.h === rect.height ? prev : { w: rect.width, h: rect.height },
      );
    }
    return observeResize(stage, (entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setViewport((prev) =>
        prev.w === width && prev.h === height ? prev : { w: width, h: height },
      );
    });
  }, [stageReady]);

  const fitZoom =
    layout.regions.length > 0 && viewport.w > 0 && viewport.h > 0
      ? mapCamera(layout.regions, viewport).zoom
      : null;
  const defaultCamera: Camera =
    viewport.w === 0 || viewport.h === 0
      ? { cx: 0, cy: 0, zoom: 1 }
      : stageArrangement === "projects" && layout.regions.length > 0
        ? mapCamera(layout.regions, viewport)
        : homeCamera(layout.boxes, viewport);
  const camera: Camera = cameras[stageArrangement] ?? defaultCamera;
  const level: DetailLevel = detailLevel(camera.zoom, fitZoom);
  const far = camera.zoom < FAR_ZOOM;

  // Compute off-screen "Needs you" edge tabs when on the canvas.
  const edgeTabs = (() => {
    if (listing || viewport.w === 0 || viewport.h === 0) return [];
    const wants: EdgeTabWant[] = [];
    for (const box of layout.boxes) {
      if (box.item?.phase !== "needs") continue;
      const sx = viewport.w / 2 + (box.x - camera.cx) * camera.zoom;
      const sy = viewport.h / 2 + (box.y - camera.cy) * camera.zoom;
      if (sx > -40 && sx < viewport.w + 40 && sy > 20 && sy < viewport.h + 40) continue;
      wants.push({ id: box.id, title: box.item.todo.title, sx, sy });
    }
    if (wants.length === 0) return [];
    const obstacles: ScreenRect[] = [];
    for (const box of layout.boxes) {
      const w = box.w * camera.zoom;
      const h = box.h * camera.zoom;
      const x = viewport.w / 2 + (box.x - camera.cx) * camera.zoom - w / 2;
      const y = viewport.h / 2 + (box.y - camera.cy) * camera.zoom - h / 2;
      if (x + w < 0 || x > viewport.w || y + h < 0 || y > viewport.h) continue;
      obstacles.push({ x, y, w, h: Math.min(BOX_HEADER, h) });
    }
    return placeEdgeTabs(wants, obstacles, viewport);
  })();

  const zoomAt = (factor: number, sx: number, sy: number) => {
    setActiveCamera((current) => {
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor));
      const dx = sx - viewport.w / 2;
      const dy = sy - viewport.h / 2;
      const worldX = current.cx + dx / current.zoom;
      const worldY = current.cy + dy / current.zoom;
      return {
        cx: worldX - dx / nextZoom,
        cy: worldY - dy / nextZoom,
        zoom: nextZoom,
      };
    });
  };

  const fitView = (home = false) => {
    if (viewport.w === 0 || viewport.h === 0) return;
    if (stageArrangement === "projects" && layout.regions.length > 0) {
      setActiveCamera(mapCamera(layout.regions, viewport));
      return;
    }
    if (home) {
      setActiveCamera(homeCamera(layout.boxes, viewport));
      return;
    }
    const b = bounds(layout.boxes);
    setActiveCamera(b ? fitBoard(b, viewport, { margin: 36, top: 56 }) : { cx: 0, cy: 0, zoom: 1 });
  };

  const flyToTodo = (id: string, minZoom = 0.9) => {
    setSelectedId(id);
    if (listing) {
      const item = ordered.find((candidate) => candidate.todo.id === id);
      if (item && listGrouped) {
        const key = clusterKey(item.todo.t3_project_id ?? null);
        if (listCollapsed.includes(key)) toggleListGroup(key);
      }
      stageRef.current
        ?.querySelector<HTMLElement>(`[data-board-row="${id}"]`)
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    const box = layout.boxes.find((candidate) => candidate.id === id);
    if (!box) {
      const item = ordered.find((candidate) => candidate.todo.id === id);
      if (item) {
        const key =
          stageArrangement === "projects"
            ? clusterKey(item.todo.t3_project_id ?? null)
            : ALL_TOGETHER.key;
        if (!expanded.includes(key)) toggleExpanded(key);
      }
      return;
    }
    setActiveCamera((current) => ({
      cx: box.x,
      cy: box.y - 16,
      zoom: Math.min(MAX_ZOOM, Math.max(current.zoom, minZoom)),
    }));
  };

  const jumpToCount = (kind: CountKind) => {
    const ids = ordered.filter((item) => inCount(kind, item.phase)).map((item) => item.todo.id);
    if (ids.length === 0) return;
    const nextIdx = ((jumpCursorRef.current[kind] ?? -1) + 1) % ids.length;
    jumpCursorRef.current[kind] = nextIdx;
    const targetId = ids[nextIdx];
    if (targetId) flyToTodo(targetId, 0.9);
  };

  const onWheel = useEffectEvent((event: WheelEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    const target = event.target as Element | null;
    if (target?.closest?.("[data-plan-window], dialog, [role=dialog], [role=menu]")) return;
    const feed = target?.closest<HTMLElement>("[data-todo-feed]");
    if (feed && !event.ctrlKey && !event.metaKey) {
      const remaining = feed.scrollHeight - feed.clientHeight - feed.scrollTop;
      if ((event.deltaY < 0 && feed.scrollTop > 1) || (event.deltaY > 0 && remaining > 1)) return;
    }
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    if (event.ctrlKey || event.metaKey) {
      zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX - rect.left, event.clientY - rect.top);
    } else {
      setActiveCamera((current) => ({
        cx: current.cx + event.deltaX / current.zoom,
        cy: current.cy + event.deltaY / current.zoom,
        zoom: current.zoom,
      }));
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- binds a non-passive wheel listener so the canvas can zoom and pan
  useEffect(() => {
    if (!stageReady) return;
    const stage = stageRef.current;
    if (!stage) return;
    const handler = (event: WheelEvent) => onWheel(event);
    stage.addEventListener("wheel", handler, { passive: false });
    return () => stage.removeEventListener("wheel", handler);
  }, [stageReady]);

  const openThread = (threadId: string) => {
    if (primaryEnvironmentId === null) return;
    const threadRef = scopeThreadRef(primaryEnvironmentId, threadId as ThreadId);
    void router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(threadRef),
    });
  };

  const setTodoError = (id: string, message: string | null) => {
    setErrors((previous) => {
      if (message === null) {
        if (!(id in previous)) return previous;
        const next = { ...previous };
        delete next[id];
        return next;
      }
      return { ...previous, [id]: message };
    });
  };

  const showUndo = (message: string, undoAction: () => Promise<unknown>) => {
    undoCounterRef.current += 1;
    setUndo({ message, token: undoCounterRef.current, undo: undoAction });
  };

  const openTodo = (id: string) => {
    setSelectedId(id);
    const todo = todoRecord[id];
    if (!todo) return;
    const phase = phaseById.get(id) ?? "open";
    const agentId = todo.agent_id ?? todo.handed_to;
    const agent = agentId ? agentById.get(agentId) : undefined;
    if ((isLivePhase(phase) || phase === "handed") && agent) {
      openThread(agent.t3_thread_id);
      return;
    }
    if (phase === "open") {
      setPlanTodoId(id);
      return;
    }
    openEdit(id);
  };

  const openChat = (id: string) => {
    const todo = todoRecord[id];
    const agentId = todo?.agent_id ?? todo?.handed_to;
    const agent = agentId ? agentById.get(agentId) : undefined;
    if (agent) openThread(agent.t3_thread_id);
  };

  const startTodo = (id: string, via?: "owner" | "direct") => {
    setTodoError(id, null);
    const input: TodoStart | undefined = via ? { via } : undefined;
    societyActions.startTodo(id, input).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const startAgain = (id: string) => {
    setTodoError(id, null);
    societyActions
      .updateTodo(id, { state: "open" })
      .then(() => societyActions.startTodo(id))
      .catch((error: unknown) => {
        setTodoError(id, reason(error));
      });
  };

  const stopTodoAgent = (id: string) => {
    const todo = todoRecord[id];
    if (!todo?.agent_id) return;
    setTodoError(id, null);
    societyActions.stopAgent(todo.agent_id).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const markDone = (id: string) => {
    const todo = todoRecord[id];
    if (!todo) return;
    setTodoError(id, null);
    if (planTodoId === id) setPlanTodoId(null);
    if (selectedId === id) setSelectedId(null);
    showUndo(gt`Done: ${{ title: todo.title }}`, () =>
      societyActions.updateTodo(id, { undo_done: true }),
    );
    societyActions.updateTodo(id, { state: "done" }).catch((error: unknown) => {
      setUndo(null);
      setTodoError(id, reason(error));
    });
  };

  const runUndo = () => {
    if (undo === null) return;
    const action = undo.undo;
    setUndo(null);
    void action().catch(() => {});
  };

  const reopen = (id: string) => {
    setTodoError(id, null);
    societyActions.updateTodo(id, { state: "open" }).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const assignTodo = (id: string, projectId: string | null) => {
    const todo = todoRecord[id];
    if (!todo) return;
    const before = todo.t3_project_id;
    const undoPatch: TodoPatch =
      before === null && !todo.no_project ? { undo_assign: true } : { project: before };
    setTodoError(id, null);
    const label = projectId
      ? gt`Moved to ${{ project: projectNameById.get(projectId) ?? projectId }}`
      : gt`Moved to no project`;
    societyActions
      .updateTodo(id, { project: projectId })
      .then(() => {
        showUndo(label, () => societyActions.updateTodo(id, undoPatch));
      })
      .catch((error: unknown) => {
        setTodoError(id, reason(error));
      });
  };

  const askMasterToAssign = (id: string) => {
    setTodoError(id, null);
    societyActions.updateTodo(id, { ask_master: true }).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const bringToFront = (id: string) => {
    setTodoError(id, null);
    societyActions.updateTodo(id, { touch: true }).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const putBackTodo = (id: string) => {
    setTodoError(id, null);
    societyActions.updateTodo(id, { state: "open" }).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const removeTodo = (id: string) => {
    setTodoError(id, null);
    if (planTodoId === id) setPlanTodoId(null);
    if (selectedId === id) setSelectedId(null);
    societyActions.removeTodo(id).catch((error: unknown) => {
      setTodoError(id, reason(error));
    });
  };

  const openNewForm = (project: string) => {
    setFormError(null);
    formCounterRef.current += 1;
    setForm({ mode: "new", project, key: formCounterRef.current });
  };

  const openEdit = (id: string) => {
    setFormError(null);
    formCounterRef.current += 1;
    setForm({ mode: "edit", id, key: formCounterRef.current });
  };

  const submitForm = (state: FormState, values: TodoFormValues) => {
    setFormBusy(true);
    setFormError(null);
    if (state.mode === "new") {
      const input: TodoInput = {
        title: values.title,
        ...(values.body.length > 0 ? { body: values.body } : {}),
        ...(values.project === "none"
          ? { project: null }
          : values.project.length > 0
            ? { project: values.project }
            : {}),
      };
      societyActions
        .addTodo(input)
        .then(() => {
          setFormBusy(false);
          setForm(null);
        })
        .catch((error: unknown) => {
          setFormBusy(false);
          setFormError(reason(error));
        });
      return;
    }
    const patch: TodoPatch =
      values.project === ""
        ? { title: values.title, body: values.body, undo_assign: true }
        : {
            title: values.title,
            body: values.body,
            project: values.project === "none" ? null : values.project,
          };
    societyActions
      .updateTodo(state.id, patch)
      .then(() => {
        setFormBusy(false);
        setForm(null);
      })
      .catch((error: unknown) => {
        setFormBusy(false);
        setFormError(reason(error));
      });
  };

  const focusBox = (box: PlacedBox) => {
    setSelectedId(box.id);
    setActiveCamera((current) => ({
      cx: box.x,
      cy: box.y,
      zoom: Math.min(MAX_ZOOM, Math.max(current.zoom * 1.8, CAPTION_ZOOM + 0.14)),
    }));
  };

  const openBox = (id: string) => {
    if (level !== "boxes") {
      const box = layout.boxes.find((candidate) => candidate.id === id);
      if (box) {
        focusBox(box);
        return;
      }
    }
    openTodo(id);
  };

  const whoOf = (todo: Todo): string | null => {
    const agentId = todo.agent_id ?? todo.handed_to;
    const agent = agentId ? agentById.get(agentId) : undefined;
    return agent?.address ?? null;
  };

  const prOfTodo = (todo: Todo): PrLink | null => todoPr(todo, agentById, prStates);

  // Keyboard shortcuts (design 5.6): N, J, G, F, /, P, Arrows, Enter, Escape, D.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.("dialog, [role=dialog], [role=menu]")) return;
    const typing = Boolean(target?.closest?.("input, textarea, select, [contenteditable=true]"));

    if (event.key === "Escape") {
      if (contextMenu) {
        setContextMenu(null);
        event.preventDefault();
      } else if (typing) {
        target?.blur();
        event.preventDefault();
      } else if (selectedId) {
        setSelectedId(null);
        event.preventDefault();
      } else if (planTodoId) {
        setPlanTodoId(null);
        event.preventDefault();
      } else if (doneOpen) {
        setDoneOpen(false);
        event.preventDefault();
      }
      return;
    }

    if (typing || target?.closest?.("[data-todo-feed]")) return;

    if (listing && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const ids = filteredOrdered.map((item) => item.todo.id);
      if (ids.length === 0) return;
      event.preventDefault();
      const index = selectedId ? ids.indexOf(selectedId) : -1;
      const nextIndex =
        index < 0
          ? 0
          : Math.max(0, Math.min(ids.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
      const nextId = ids[nextIndex];
      if (nextId) {
        setSelectedId(nextId);
        stageRef.current
          ?.querySelector<HTMLElement>(`[data-board-row="${nextId}"]`)
          ?.focus({ preventScroll: false });
      }
      return;
    }

    if (!listing && event.key.startsWith("Arrow")) {
      const dx = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      const dy = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const next = nearestInDirection(layout.boxes, selectedId, dx, dy);
      if (!next) return;
      event.preventDefault();
      setSelectedId(next.id);
      const sx = viewport.w / 2 + (next.x - camera.cx) * camera.zoom;
      const sy = viewport.h / 2 + (next.y - camera.cy) * camera.zoom;
      if (sx < 140 || sx > viewport.w - 140 || sy < 130 || sy > viewport.h - 110) {
        setActiveCamera((current) => ({ cx: next.x, cy: next.y, zoom: current.zoom }));
      }
      return;
    }

    if (event.key === "Enter" && selectedId && todoRecord[selectedId]) {
      if (target?.closest?.("button, a")) return;
      event.preventDefault();
      openBox(selectedId);
      return;
    }

    const key = event.key.toLowerCase();
    if (key === "n") {
      event.preventDefault();
      openNewForm("");
    } else if (key === "j") {
      event.preventDefault();
      jumpToCount("needs");
    } else if (key === "g") {
      event.preventDefault();
      const idx = ARRANGEMENTS.indexOf(arrangement);
      const next = ARRANGEMENTS[(idx + 1) % ARRANGEMENTS.length] ?? "all";
      setArrangement(next);
    } else if (key === "p" && listing) {
      event.preventDefault();
      toggleListGrouped();
    } else if (key === "f" && !listing) {
      event.preventDefault();
      fitView(true);
    } else if (event.key === "/") {
      event.preventDefault();
      findInputRef.current?.focus();
    } else if (key === "d" && selectedId && todoRecord[selectedId]) {
      const onSelectedItem = Boolean(
        target?.closest?.(`[data-todo-box="${selectedId}"], [data-board-row="${selectedId}"]`),
      );
      if (onSelectedItem) {
        event.preventDefault();
        markDone(selectedId);
      }
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- binds Board keyboard navigation shortcuts on window
  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Dragging: background pans; dragging a box onto Done marks it done, onto another project's region assigns it.
  const resolveDropTarget = (
    clientX: number,
    clientY: number,
    boxId: string,
  ): "done" | string | null => {
    const doneRect = doneButtonRef.current?.getBoundingClientRect();
    if (
      doneRect &&
      doneRect.width > 0 &&
      clientX >= doneRect.left &&
      clientX <= doneRect.right &&
      clientY >= doneRect.top &&
      clientY <= doneRect.bottom
    ) {
      return "done";
    }
    if (stageArrangement !== "projects" || !stageRef.current) return null;
    const rect = stageRef.current.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const worldX = camera.cx + (sx - viewport.w / 2) / camera.zoom;
    const worldY = camera.cy + (sy - viewport.h / 2) / camera.zoom;
    const targetRegion = regionAt(layout.regions, worldX, worldY);
    const todo = todoRecord[boxId];
    if (!targetRegion || !todo || targetRegion.projectId === todo.t3_project_id) return null;
    return targetRegion.id;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || listing) return;
    const target = event.target as Element | null;
    if (
      target?.closest?.(
        "[data-board-overlay], button, a, input, textarea, select, label, [data-todo-feed]",
      )
    ) {
      return;
    }
    const boxEl = target?.closest<HTMLElement>("[data-todo-box]");
    const boxId = boxEl?.dataset.todoBox ?? null;
    if (boxId && boxEl?.dataset.todoForm !== "more") {
      dragRef.current = {
        kind: "box",
        startX: event.clientX,
        startY: event.clientY,
        cx: camera.cx,
        cy: camera.cy,
        boxId,
        regionId: null,
        moved: false,
      };
      return;
    }
    const regionId =
      target?.closest<HTMLElement>("[data-board-region]")?.dataset.boardRegion ?? null;
    dragRef.current = {
      kind: "pan",
      startX: event.clientX,
      startY: event.clientY,
      cx: camera.cx,
      cy: camera.cy,
      boxId: null,
      regionId,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPanning(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (event.buttons === 0) {
      dragRef.current = null;
      setPanning(false);
      setDragOverlay(null);
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      if (drag.kind === "box") {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }
    if (drag.kind === "box" && drag.boxId) {
      setDragOverlay({
        boxId: drag.boxId,
        dx,
        dy,
        dropTarget: resolveDropTarget(event.clientX, event.clientY, drag.boxId),
      });
      return;
    }
    setActiveCamera({
      cx: drag.cx - dx / camera.zoom,
      cy: drag.cy - dy / camera.zoom,
      zoom: camera.zoom,
    });
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    setDragOverlay(null);
    if (!drag) return;
    if (drag.kind === "box" && drag.boxId && drag.moved && event.type === "pointerup") {
      const drop = resolveDropTarget(event.clientX, event.clientY, drag.boxId);
      if (drop === "done") {
        markDone(drag.boxId);
      } else if (drop !== null) {
        const region = layout.regions.find((candidate) => candidate.id === drop);
        if (region) assignTodo(drag.boxId, region.projectId);
      }
      return;
    }
    if (drag.kind === "pan" && !drag.moved) {
      if (drag.regionId && level !== "boxes") {
        const region = layout.regions.find((candidate) => candidate.id === drag.regionId);
        if (region) {
          setActiveCamera(regionCamera(region, viewport));
          return;
        }
      }
      setSelectedId(null);
    }
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (listing) return;
    const target = event.target as Element | null;
    if (
      target?.closest?.(
        "[data-todo-box], [data-board-overlay], button, a, input, textarea, select, label",
      )
    ) {
      return;
    }
    openNewForm("");
  };

  const planTodo = planTodoId ? (todoRecord[planTodoId] ?? null) : null;
  const planAgent = planTodo?.plan_agent_id
    ? (agentById.get(planTodo.plan_agent_id) ?? null)
    : null;
  const planWorker = planTodo
    ? (() => {
        const agentId = planTodo.agent_id ?? planTodo.handed_to;
        return agentId ? (agentById.get(agentId) ?? null) : null;
      })()
    : null;

  const contextTodo = contextMenu ? (todoRecord[contextMenu.todoId] ?? null) : null;
  const contextPhase = contextTodo ? (phaseById.get(contextTodo.id) ?? "open") : null;

  const renderBox = (box: PlacedBox, detail: DetailLevel) => {
    if (box.form === "more") {
      return (
        <TodoBox
          form="more"
          detail={detail}
          more={box.more}
          onToggleMore={() => toggleExpanded(box.more?.key ?? ALL_TOGETHER.key)}
        />
      );
    }
    const item = ordered.find((candidate) => candidate.todo.id === box.id) ?? box.item;
    if (!item) return null;
    const { todo, phase } = item;
    const agent = todo.agent_id ? agentById.get(todo.agent_id) : undefined;
    const handed = todo.handed_to ? agentById.get(todo.handed_to) : undefined;
    const pr = todoPr(todo, agentById, prStates);
    return (
      <TodoBox
        form={box.form}
        detail={detail}
        todo={todo}
        phase={phase}
        projectName={todo.t3_project_id ? (projectNameById.get(todo.t3_project_id) ?? null) : null}
        projectHue={hueOf(todo.t3_project_id)}
        showProject={stageArrangement === "all"}
        projects={projects}
        hueOf={hueOf}
        who={
          isLivePhase(phase)
            ? (agent?.address ?? null)
            : phase === "handed"
              ? (handed?.address ?? null)
              : null
        }
        agentUpdatedAt={agent?.updated_at ?? null}
        prUrl={pr?.url ?? null}
        prLabel={pr?.short ?? null}
        feed={feeds[todo.id]}
        error={errors[todo.id] ?? null}
        centre={box.centre}
        selected={selectedId === box.id}
        far={far}
        onOpen={openBox}
        onStart={(id) => startTodo(id)}
        onStartAgain={startAgain}
        onStop={stopTodoAgent}
        onDone={markDone}
        onPlan={(id) => setPlanTodoId(id)}
        onOpenChat={openChat}
        onAssign={assignTodo}
        onAskMaster={askMasterToAssign}
        onContextMenu={(id, x, y) => {
          setSelectedId(id);
          setContextMenu({ todoId: id, x, y });
        }}
      />
    );
  };

  const renderFloatingToolbar = () => (
    <div
      data-board-overlay=""
      role="toolbar"
      aria-label={gt`Board controls`}
      className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center gap-2"
    >
      <div className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-lg border border-border bg-card/90 p-1 shadow-sm backdrop-blur-md">
        <div role="group" aria-label={gt`Arrange`} className="flex items-center gap-0.5">
          {(
            [
              { id: "projects", label: gt`Projects` },
              { id: "all", label: gt`All together` },
              { id: "list", label: gt`List` },
            ] as const
          ).map((option) => {
            const active = arrangement === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setArrangement(option.id)}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center rounded-md px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active
                    ? "bg-muted font-medium text-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />

        <label className="flex h-7 items-center gap-1.5 px-2 text-muted-foreground">
          <SearchIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="sr-only">
            <T>Find a to-do</T>
          </span>
          <input
            ref={findInputRef}
            type="search"
            value={query}
            placeholder={gt`Find`}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                const first = listing
                  ? filteredOrdered[0]?.todo.id
                  : layout.boxes.find((b) => b.item && matchesQuery(b.item.todo))?.id;
                if (first) flyToTodo(first, 0.9);
              } else if (event.key === "Escape" && query.length > 0) {
                event.stopPropagation();
                setQuery("");
              }
            }}
            className="w-24 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground sm:w-32"
          />
        </label>

        {listing ? (
          <>
            <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />
            <button
              type="button"
              aria-pressed={listGrouped}
              onClick={toggleListGrouped}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center whitespace-nowrap rounded-md px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                listGrouped
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <T>By project</T>
            </button>
          </>
        ) : (
          <>
            <span aria-hidden className="mx-0.5 hidden h-4 w-px bg-border sm:block" />
            <div className="hidden items-center gap-0.5 sm:flex">
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Fit to screen`}
                onClick={() => fitView(false)}
              >
                <ScanIcon aria-hidden />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Zoom out`}
                onClick={() => zoomAt(0.8, viewport.w / 2, viewport.h / 2)}
              >
                <MinusIcon aria-hidden />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Zoom in`}
                onClick={() => zoomAt(1.25, viewport.w / 2, viewport.h / 2)}
              >
                <PlusIcon aria-hidden />
              </Button>
            </div>
          </>
        )}
      </div>

      <span className="flex-1" />

      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <Popover>
          <PopoverTrigger
            render={
              <Button size="icon-sm" variant="outline" aria-label={gt`Status legend`}>
                <HelpCircleIcon aria-hidden className="size-4" />
              </Button>
            }
          />
          <PopoverPopup align="end" side="bottom" padding="compact" width="auto">
            <div className="flex flex-col gap-1">
              <p className="px-1.5 pb-1 text-3xs font-semibold uppercase tracking-wide text-muted-foreground">
                <T>Status legend</T>
              </p>
              <ul className="flex flex-col gap-0.5">
                {ALL_TODO_PHASES.map((phase) => (
                  <li
                    key={phase}
                    className={cn(
                      "flex items-center gap-2 rounded-sm py-0.5 pe-2 ps-2 text-xs text-foreground",
                      phaseEdgeClass(phase),
                    )}
                  >
                    <PhaseMark phase={phase} />
                    <PhaseWord phase={phase} />
                  </li>
                ))}
              </ul>
            </div>
          </PopoverPopup>
        </Popover>

        <Button size="sm" variant="default" onClick={() => openNewForm("")}>
          <PlusIcon aria-hidden />
          <T>To-do</T>
        </Button>
      </div>
    </div>
  );

  const renderCanvas = () => (
    <div
      ref={stageRef}
      style={DOT_GRID_STYLE}
      className={cn(
        "relative min-h-0 flex-1 overflow-clip bg-background select-none",
        panning || dragOverlay ? "cursor-grabbing" : "cursor-grab",
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      {stageArrangement === "projects"
        ? layout.regions.map((region) => {
            const hue = hueOf(region.projectId);
            const sx = viewport.w / 2 + (region.x - camera.cx) * camera.zoom;
            const sy = viewport.h / 2 + (region.y - camera.cy) * camera.zoom;
            const w = region.w * camera.zoom;
            const h = region.h * camera.zoom;
            const isDrop = dragOverlay?.dropTarget === region.id;
            const isUnassigned = region.projectId === null;
            return (
              <div
                key={region.id}
                data-board-region={region.id}
                aria-hidden
                className={cn(
                  "absolute transition-colors",
                  level !== "boxes" && "cursor-zoom-in",
                  isUnassigned && "border-dashed",
                )}
                style={{
                  left: sx - w / 2,
                  top: sy - h / 2,
                  width: w,
                  height: h,
                  borderRadius: regionOutline(region.key),
                  borderWidth: level !== "boxes" ? 2 : 1.5,
                  borderStyle: isUnassigned ? "dashed" : "solid",
                  borderColor: hue
                    ? `color-mix(in srgb, ${hue} ${isDrop ? 60 : 34}%, var(--background))`
                    : "var(--border)",
                  backgroundColor: isUnassigned
                    ? isDrop
                      ? "color-mix(in srgb, var(--muted) 45%, transparent)"
                      : "transparent"
                    : hue
                      ? `color-mix(in srgb, ${hue} ${isDrop ? 16 : 9}%, var(--background))`
                      : "color-mix(in srgb, var(--muted) 35%, transparent)",
                }}
              />
            );
          })
        : null}

      {stageArrangement === "projects"
        ? layout.regions.map((region) => {
            const sx = viewport.w / 2 + (region.label.x - camera.cx) * camera.zoom;
            const sy = viewport.h / 2 + (region.label.y - camera.cy) * camera.zoom;
            const name = region.projectId ? (projectNameById.get(region.projectId) ?? null) : null;
            const hue = hueOf(region.projectId);
            const counted = regionCounts(region);
            const labelZoom =
              level === "map" ? Math.max(camera.zoom * 2.4, 0.95) : Math.max(camera.zoom, 0.78);
            const maxWidthPx = Math.max(
              80,
              (region.w - 2 * (region.label.x - (region.x - region.w / 2))) *
                (camera.zoom / labelZoom),
            );
            return (
              <div
                key={region.id}
                data-board-overlay=""
                className="absolute flex items-center gap-2 whitespace-nowrap"
                style={{
                  left: sx,
                  top: sy,
                  maxWidth: maxWidthPx,
                  transform: `scale(${labelZoom})`,
                  transformOrigin: "top left",
                }}
              >
                <button
                  type="button"
                  aria-label={name ? gt`Go into ${{ name }}` : gt`Go into Unassigned`}
                  onClick={() => setActiveCamera(regionCamera(region, viewport))}
                  className="min-w-0 shrink cursor-zoom-in truncate text-sm font-semibold tracking-tight hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  style={{
                    color: hue
                      ? `color-mix(in srgb, ${hue} 74%, var(--foreground))`
                      : "var(--muted-foreground)",
                  }}
                >
                  {name ?? <T>Unassigned</T>}
                </button>
                {counted.length > 0 && !(far && level !== "map") ? (
                  <span
                    className="min-w-0 truncate text-xs text-muted-foreground"
                    style={{ flexShrink: 1000 }}
                  >
                    {counted}
                  </span>
                ) : null}
                {region.needs > 0 ? (
                  <Badge variant="warning" size="sm">
                    {region.needs === 1 ? gt`1 needs you` : gt`${{ count: region.needs }} need you`}
                  </Badge>
                ) : null}
                {region.failed > 0 ? (
                  <Badge variant="error" size="sm">
                    {gt`${{ count: region.failed }} failed`}
                  </Badge>
                ) : null}
                {level === "boxes" ? (
                  <Button
                    size="icon-micro"
                    variant="ghost-muted"
                    aria-label={
                      name ? gt`Add a to-do to ${{ name }}` : gt`Add a to-do to Unassigned`
                    }
                    onClick={() => openNewForm(region.projectId ?? "none")}
                  >
                    <PlusIcon aria-hidden />
                  </Button>
                ) : null}
              </div>
            );
          })
        : null}

      {level === "boxes"
        ? layout.boxes.map((box) => {
            const draggingThis = dragOverlay?.boxId === box.id;
            const recede =
              filterLower.length > 0 && box.item !== undefined && !matchesQuery(box.item.todo);
            const left =
              viewport.w / 2 +
              (box.x - camera.cx) * camera.zoom -
              (box.w * camera.zoom) / 2 +
              (draggingThis ? dragOverlay.dx : 0);
            const top =
              viewport.h / 2 +
              (box.y - camera.cy) * camera.zoom -
              (box.h * camera.zoom) / 2 +
              (draggingThis ? dragOverlay.dy : 0);
            return (
              <div
                key={box.id}
                data-todo-box={box.id}
                data-todo-form={box.form}
                className={cn(
                  "absolute transition-opacity",
                  recede && "opacity-25",
                  draggingThis && "z-30 opacity-95",
                )}
                style={{
                  left,
                  top,
                  width: box.w * camera.zoom,
                  height: box.h * camera.zoom,
                }}
                onClick={(event) => {
                  if (!(event.target as Element).closest("button, a")) {
                    setSelectedId(box.id);
                  }
                }}
                onContextMenu={(event) => {
                  if (box.form === "more") return;
                  event.preventDefault();
                  event.stopPropagation();
                  setSelectedId(box.id);
                  setContextMenu({ todoId: box.id, x: event.clientX, y: event.clientY });
                }}
              >
                <div
                  style={{
                    width: box.w,
                    height: box.h,
                    transform: `scale(${camera.zoom})`,
                    transformOrigin: "top left",
                  }}
                >
                  {renderBox(box, "boxes")}
                </div>
              </div>
            );
          })
        : layout.boxes.map((box) => {
            if (box.form === "more") return null;
            const recede =
              filterLower.length > 0 && box.item !== undefined && !matchesQuery(box.item.todo);
            const sx = viewport.w / 2 + (box.x - camera.cx) * camera.zoom;
            const sy = viewport.h / 2 + (box.y - camera.cy) * camera.zoom;
            return (
              <div
                key={box.id}
                data-todo-box={box.id}
                data-todo-form={box.form}
                className={cn("absolute transition-opacity", recede && "opacity-25")}
                style={{ left: sx, top: sy, transform: "translate(-50%, -50%)" }}
              >
                {renderBox(box, level)}
              </div>
            );
          })}

      {edgeTabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          data-board-overlay=""
          onClick={() => flyToTodo(tab.id, 0.9)}
          style={{ transform: `translate(${tab.x}px, ${tab.y}px)` }}
          className="absolute start-0 top-0 z-10 flex h-6 max-w-56 cursor-pointer items-center truncate rounded-full bg-warning px-2.5 text-2xs font-semibold text-background shadow-md hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="truncate">{gt`Needs you: ${{ title: tab.title }}`}</span>
        </button>
      ))}

      {ordered.length > 0 ? (
        <p className="pointer-events-none absolute bottom-2.5 start-3 z-10 rounded-md bg-background/85 px-2 py-0.5 text-2xs text-muted-foreground">
          {stageArrangement === "projects" ? (
            <T>A map of your projects. Click one to go in. Inside, nearer the middle is sooner.</T>
          ) : (
            <T>Nearer the middle is sooner. N adds a to-do, J jumps to what needs you.</T>
          )}
        </p>
      ) : (
        <div
          data-board-overlay=""
          className="absolute inset-0 flex items-center justify-center p-6"
        >
          <Empty size="compact">
            <EmptyHeader>
              <EmptyTitle>
                <T>Nothing to do yet</T>
              </EmptyTitle>
              <EmptyDescription>
                <T>
                  A to-do is something you want done, in any project. It waits here until you start
                  it; then an agent works on it and you can follow along from its box.
                </T>
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="default" size="sm" onClick={() => openNewForm("")}>
                <PlusIcon aria-hidden />
                <T>Add a to-do</T>
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      )}
    </div>
  );

  return (
    <SidebarInset className="relative h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <WorkspacePageHeader
        electron={isElectron}
        className="gap-2 border-b border-border bg-background"
      >
        <h1 className="shrink-0 text-sm font-semibold text-foreground">
          <T>Board</T>
        </h1>
        <div className="hidden items-center gap-1.5 md:flex">
          {counts.needs > 0 ? (
            <button
              type="button"
              onClick={() => jumpToCount("needs")}
              className="inline-flex h-6 cursor-pointer items-center rounded-full border border-warning/50 bg-transparent px-2.5 text-xs font-medium text-warning-foreground transition-colors hover:bg-warning-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {counts.needs === 1 ? gt`1 needs you` : gt`${{ count: counts.needs }} need you`}
            </button>
          ) : null}
          {counts.failed > 0 ? (
            <button
              type="button"
              onClick={() => jumpToCount("failed")}
              className="inline-flex h-6 cursor-pointer items-center rounded-full border border-destructive/40 bg-transparent px-2.5 text-xs font-medium text-destructive transition-colors hover:bg-error-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {gt`${{ count: counts.failed }} failed`}
            </button>
          ) : null}
          {counts.working > 0 ? (
            <button
              type="button"
              onClick={() => jumpToCount("working")}
              className="inline-flex h-6 cursor-pointer items-center rounded-full border border-border bg-transparent px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {gt`${{ count: counts.working }} working`}
            </button>
          ) : null}
          {counts.review > 0 ? (
            <button
              type="button"
              onClick={() => jumpToCount("review")}
              className="inline-flex h-6 cursor-pointer items-center rounded-full border border-border bg-transparent px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {gt`${{ count: counts.review }} in review`}
            </button>
          ) : null}
          {counts.toStart > 0 ? (
            <span className="inline-flex h-6 items-center rounded-full border border-border px-2.5 text-xs text-muted-foreground">
              {gt`${{ count: counts.toStart }} to start`}
            </span>
          ) : null}
        </div>
        <span className="min-w-0 flex-1" />
        <div
          className={cn(
            "rounded-lg",
            dragOverlay?.dropTarget === "done" && "ring-2 ring-inset ring-success",
          )}
        >
          <Button
            ref={doneButtonRef}
            size="sm"
            variant={doneOpen ? "secondary" : "outline"}
            aria-pressed={doneOpen}
            onClick={() => setDoneOpen((open) => !open)}
          >
            <CheckIcon aria-hidden />
            <span>{gt`Done ${{ count: doneTotal }}`}</span>
          </Button>
        </div>
      </WorkspacePageHeader>

      {store.error ? (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5 text-3xs text-destructive"
        >
          <span className="min-w-0 flex-1 truncate">{store.error}</span>
          <Button size="micro" variant="outline" onClick={() => void societyActions.refresh()}>
            <T>Retry</T>
          </Button>
        </div>
      ) : null}

      {snapshot === null && store.loading ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Spinner size="lg" tone="muted" />
        </div>
      ) : (
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            {renderFloatingToolbar()}
            {listing ? (
              ordered.length === 0 ? (
                <div className="flex min-h-0 flex-1 items-center justify-center p-6">
                  <Empty size="compact">
                    <EmptyHeader>
                      <EmptyTitle>
                        <T>Nothing to do yet</T>
                      </EmptyTitle>
                      <EmptyDescription>
                        <T>
                          A to-do is something you want done, in any project. It waits here until
                          you start it.
                        </T>
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button variant="default" size="sm" onClick={() => openNewForm("")}>
                        <PlusIcon aria-hidden />
                        <T>Add a to-do</T>
                      </Button>
                    </EmptyContent>
                  </Empty>
                </div>
              ) : (
                <BoardList
                  items={filteredOrdered}
                  projects={projects}
                  projectNameById={projectNameById}
                  hueOf={hueOf}
                  whoOf={whoOf}
                  prOf={prOfTodo}
                  feeds={feeds}
                  errors={errors}
                  selectedId={selectedId}
                  grouped={listGrouped}
                  collapsedGroups={listCollapsed}
                  onToggleGroup={toggleListGroup}
                  onAddTodoInProject={(projectId) => openNewForm(projectId ?? "none")}
                  onSelect={setSelectedId}
                  onStart={(id) => startTodo(id)}
                  onStartAgain={startAgain}
                  onPlan={(id) => setPlanTodoId(id)}
                  onDone={markDone}
                  onOpenChat={openChat}
                  onAssign={assignTodo}
                  onAskMaster={askMasterToAssign}
                  onContextMenu={(id, x, y) => {
                    setSelectedId(id);
                    setContextMenu({ todoId: id, x, y });
                  }}
                />
              )
            ) : (
              renderCanvas()
            )}
          </div>

          {doneOpen ? (
            <DoneDrawer
              open
              onOpenChange={setDoneOpen}
              todos={done}
              doneTotal={doneTotal}
              projects={projects}
              query={query}
              onReopen={reopen}
            />
          ) : null}

          {planTodo ? (
            <PlanWindow
              key={planTodo.id}
              todo={planTodo}
              projects={projects}
              planAgent={planAgent}
              workerAgent={planWorker}
              projectHue={hueOf(planTodo.t3_project_id)}
              onClose={() => setPlanTodoId(null)}
              onOpenThread={openThread}
            />
          ) : null}
        </div>
      )}

      {contextMenu && contextTodo && contextPhase ? (
        <Menu
          open
          onOpenChange={(open) => {
            if (!open) setContextMenu(null);
          }}
        >
          <MenuPopup
            anchor={virtualAnchor(contextMenu.x, contextMenu.y)}
            align="start"
            side="bottom"
            width="content"
          >
            {contextPhase === "open" ? (
              <>
                <MenuItem onClick={() => startTodo(contextTodo.id)}>
                  <T>Start</T>
                </MenuItem>
                {contextTodo.t3_project_id ? (
                  <MenuItem onClick={() => startTodo(contextTodo.id, "direct")}>
                    <T>Start without the project agent</T>
                  </MenuItem>
                ) : null}
                <MenuItem onClick={() => setPlanTodoId(contextTodo.id)}>
                  {contextTodo.plan_agent_id ? <T>Open plan chat</T> : <T>Plan…</T>}
                </MenuItem>
                <MenuSeparator />
              </>
            ) : (
              <>
                {contextTodo.agent_id || contextTodo.handed_to ? (
                  <MenuItem onClick={() => openChat(contextTodo.id)}>
                    <T>Open chat</T>
                  </MenuItem>
                ) : null}
                <MenuItem onClick={() => setPlanTodoId(contextTodo.id)}>
                  {contextTodo.plan_agent_id ? <T>Open plan chat</T> : <T>Plan…</T>}
                </MenuItem>
                {contextPhase === "working" || contextPhase === "needs" ? (
                  <MenuItem onClick={() => stopTodoAgent(contextTodo.id)}>
                    <T>Stop</T>
                  </MenuItem>
                ) : null}
                {contextPhase === "handed" ? (
                  <MenuItem onClick={() => putBackTodo(contextTodo.id)}>
                    <T>Put back</T>
                  </MenuItem>
                ) : null}
                <MenuSeparator />
              </>
            )}
            <MenuItem onClick={() => openEdit(contextTodo.id)}>
              <T>Edit…</T>
            </MenuItem>
            <MenuSub>
              <MenuSubTrigger>
                <T>Move to project</T>
              </MenuSubTrigger>
              <MenuSubPopup>
                {projects.map((project) => (
                  <MenuItem
                    key={project.t3_project_id}
                    disabled={project.t3_project_id === contextTodo.t3_project_id}
                    onClick={() => assignTodo(contextTodo.id, project.t3_project_id)}
                  >
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: hueOf(project.t3_project_id) }}
                    />
                    <span className="truncate">{project.name}</span>
                  </MenuItem>
                ))}
                {projects.length > 0 ? <MenuSeparator /> : null}
                <MenuItem onClick={() => assignTodo(contextTodo.id, null)}>
                  <T>No project</T>
                </MenuItem>
                {contextTodo.t3_project_id === null ? (
                  <MenuItem onClick={() => askMasterToAssign(contextTodo.id)}>
                    <T>Ask the master to choose</T>
                  </MenuItem>
                ) : null}
              </MenuSubPopup>
            </MenuSub>
            <MenuItem onClick={() => bringToFront(contextTodo.id)}>
              <T>Bring to front</T>
            </MenuItem>
            <MenuSeparator />
            <MenuItem onClick={() => markDone(contextTodo.id)}>
              <T>Mark done</T>
            </MenuItem>
            <MenuItem variant="destructive" onClick={() => removeTodo(contextTodo.id)}>
              <T>Delete</T>
            </MenuItem>
          </MenuPopup>
        </Menu>
      ) : null}

      {undo ? (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-0 bottom-4 z-50 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
            <CheckIcon aria-hidden className="size-3.5 shrink-0 text-success-foreground" />
            <span className="min-w-0 max-w-64 truncate">{undo.message}</span>
            <Button size="xs" variant="outline" onClick={runUndo}>
              <Undo2Icon aria-hidden />
              <T>Undo</T>
            </Button>
            <Button
              size="icon-tiny"
              variant="ghost-muted"
              aria-label={gt`Dismiss`}
              onClick={() => setUndo(null)}
            >
              <XIcon aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}

      {form ? (
        <TodoForm
          key={form.key}
          open
          mode={form.mode}
          projects={projects}
          initial={
            form.mode === "new" ? { project: form.project } : editInitial(todoRecord[form.id])
          }
          saving={formBusy}
          error={formError}
          onSubmit={(values) => submitForm(form, values)}
          onClose={() => {
            setForm(null);
            setFormError(null);
          }}
        />
      ) : null}
    </SidebarInset>
  );
}
