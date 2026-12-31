import type { FeedEntry, SocietyStateSnapshot } from "@t3tools/society/protocol";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";

import { Sidebar, SidebarProvider } from "~/components/ui/sidebar";
import { render, stubGlobal } from "../../test/render";
import { BoardView } from "./BoardView";

const T0 = "2026-12-30T10:00:00.000Z";
const T_OLD = "2026-12-27T10:00:00.000Z";

function makePopulatedSnapshot(): SocietyStateSnapshot {
  return {
    master: {
      id: "agt_master",
      t3_thread_id: "thr_master",
      address: "master",
      kind: "master",
      parent_id: null,
      t3_project_id: null,
      brief: "",
      notify_owner: false,
      plan_todo_id: null,
      title: "Master",
      activity: "idle",
      settled: false,
      created_at: T0,
      updated_at: T0,
    },
    projects: [
      {
        t3_project_id: "prj_base",
        slug: "base-layer",
        name: "base-layer",
        root_path: "/Users/dev/base-layer",
        merge_by: "project-agent",
        project_prompt: "",
        auto_agent: true,
        project_agent_id: "agt_prj_base",
        created_at: T0,
        updated_at: T0,
      },
      {
        t3_project_id: "prj_arm",
        slug: "openarm-control",
        name: "openarm-control",
        root_path: "/Users/dev/openarm-control",
        merge_by: "project-agent",
        project_prompt: "",
        auto_agent: true,
        project_agent_id: "agt_prj_arm",
        created_at: T0,
        updated_at: T0,
      },
      {
        t3_project_id: "prj_exp",
        slug: "openarm-sgs-exp",
        name: "openarm-sgs-exp",
        root_path: "/Users/dev/openarm-sgs-exp",
        merge_by: "human",
        project_prompt: "",
        auto_agent: false,
        project_agent_id: null,
        created_at: T0,
        updated_at: T0,
      },
    ],
    agents: [
      {
        id: "agt_work_1",
        t3_thread_id: "thr_work_1",
        address: "base-layer/board-layout",
        kind: "specialist",
        parent_id: "agt_prj_base",
        t3_project_id: "prj_base",
        brief: "Objective: raw prompt text that must never leak onto the canvas card",
        notify_owner: true,
        plan_todo_id: null,
        title: "Fix Board layout and canvas parity",
        activity: "working",
        settled: false,
        created_at: T0,
        updated_at: T0,
      },
      {
        id: "agt_needs_1",
        t3_thread_id: "thr_needs_1",
        address: "openarm-control/camera-cal",
        kind: "specialist",
        parent_id: "agt_prj_arm",
        t3_project_id: "prj_arm",
        brief: "",
        notify_owner: true,
        plan_todo_id: null,
        title: "Fix bugs in the chest camera calibration UI",
        activity: "working",
        settled: false,
        created_at: T0,
        updated_at: T0,
      },
      {
        id: "agt_rest_1",
        t3_thread_id: "thr_rest_1",
        address: "base-layer/memory-explainer",
        kind: "specialist",
        parent_id: null,
        t3_project_id: "prj_base",
        brief: "",
        notify_owner: false,
        plan_todo_id: null,
        title: "explain to me how the memory system works",
        activity: "idle",
        settled: false,
        created_at: T_OLD,
        updated_at: T_OLD,
      },
    ],
    todos: [
      {
        id: "tdo_work_1",
        title: "Fix Board layout and canvas parity",
        body: "RAW_SPECIALIST_PROMPT_SECRET_SENTINEL should never be dumped onto live canvas cards.",
        t3_project_id: "prj_base",
        state: "active",
        touched_at: T0,
        tracked: false,
        agent_id: "agt_work_1",
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: T0,
        started_by: "human",
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_needs_1",
        title: "Fix bugs in the chest camera calibration UI",
        body: "",
        t3_project_id: "prj_arm",
        state: "active",
        touched_at: T0,
        tracked: false,
        agent_id: "agt_needs_1",
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: T0,
        started_by: "human",
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_rest_1",
        title: "explain to me how the memory system works",
        body: "",
        t3_project_id: "prj_base",
        state: "active",
        touched_at: T_OLD,
        tracked: true,
        agent_id: "agt_rest_1",
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T_OLD,
        updated_at: T_OLD,
        started_at: T_OLD,
        started_by: "human",
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_1",
        title: "Research idea: hand-eye coordination encoder",
        body: "RAW_OPEN_NOTES_SENTINEL should only appear in edit or plan panel.",
        t3_project_id: null,
        state: "open",
        touched_at: "2026-12-30T09:50:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_2",
        title: "Train a compute-efficient OpenArm bottle unscrewing policy",
        body: "",
        t3_project_id: "prj_exp",
        state: "open",
        touched_at: "2026-12-30T09:40:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_3",
        title: "Daemon refuses to start after a reboot",
        body: "",
        t3_project_id: "prj_base",
        state: "open",
        touched_at: "2026-12-30T09:30:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_4",
        title: "Research idea: Plato's key for cross-embodiment learning",
        body: "",
        t3_project_id: null,
        state: "open",
        touched_at: "2026-12-30T09:20:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_5",
        title: "Antigravity turn stays Working after agent finishes",
        body: "",
        t3_project_id: "prj_base",
        state: "open",
        touched_at: "2026-12-30T09:10:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_6",
        title: "Build foot-pedal data collection and dataset UI",
        body: "",
        t3_project_id: "prj_arm",
        state: "open",
        touched_at: "2026-12-30T09:00:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_7",
        title: "flash-aloha style image compression",
        body: "",
        t3_project_id: "prj_exp",
        state: "open",
        touched_at: "2026-12-30T08:50:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_open_8",
        title: "memory system overhaul",
        body: "",
        t3_project_id: "prj_base",
        state: "open",
        touched_at: "2026-12-30T08:40:00.000Z",
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: null,
        started_by: null,
        done_at: null,
        done_by: null,
        outcome: null,
        pr_url: null,
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
      {
        id: "tdo_done_1",
        title: "Rebrand icons and branding",
        body: "",
        t3_project_id: "prj_base",
        state: "done",
        touched_at: T0,
        tracked: false,
        agent_id: null,
        handed_to: null,
        plan_agent_id: null,
        created_by: "human",
        created_at: T0,
        updated_at: T0,
        started_at: T0,
        started_by: "human",
        done_at: T0,
        done_by: "merge",
        outcome: "Pull request merged",
        pr_url: "https://github.com/thesantatitan/base-layer-t3/pull/1",
        assign_asked_at: null,
        no_project: false,
        deleted_at: null,
      },
    ],
    doneTotal: 1,
    notifications: [],
    heldMessages: [],
    prompts: [],
    roleModels: {
      master: null,
      project: null,
      specialist: null,
      plan: null,
      compactor: null,
    },
    availableModels: [],
    defaultModel: null,
    processes: [],
    pendingRequestThreadIds: ["thr_needs_1"],
    prStates: {},
    lastTurnStatuses: {},
  };
}

const SAMPLE_FEEDS: Record<string, FeedEntry[]> = {
  tdo_work_1: [
    {
      id: "f1",
      seq: 1,
      ts: T0,
      kind: "thought",
      text: "Inspecting SidebarProvider flex sizing and BoardView container.",
    },
    {
      id: "f2",
      seq: 2,
      ts: T0,
      kind: "said",
      text: "Wrapped BoardView in SidebarInset and restored all three view modes.",
    },
  ],
  tdo_needs_1: [
    {
      id: "f3",
      seq: 3,
      ts: T0,
      kind: "said",
      text: "Should calibration persist intrinsics per serial number or per mount slot?",
    },
  ],
};

function stubSocietyFetch(snapshot: SocietyStateSnapshot): Disposable {
  return stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/api/society/state")) {
      return new Response(JSON.stringify(snapshot), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/api/society/todos/feed")) {
      return new Response(JSON.stringify({ feeds: SAMPLE_FEEDS }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/api/society/events")) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("event: hello\ndata: {}\n\n"));
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    }
    return new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
}

function cleanBoardStorage(): Disposable {
  localStorage.removeItem("t3code:society-board-prefs");
  localStorage.removeItem("board_test_sidebar");
  return {
    [Symbol.dispose]() {
      localStorage.removeItem("t3code:society-board-prefs");
      localStorage.removeItem("board_test_sidebar");
      document.documentElement.classList.remove("dark");
    },
  };
}

describe("BoardView", () => {
  it("fills the full viewport width beside the sidebar and switches between All together, Projects, and List", async () => {
    await page.viewport(1440, 900);
    using _storage = cleanBoardStorage();
    using _fetch = stubSocietyFetch(makePopulatedSnapshot());

    await using screen = await render(
      <SidebarProvider className="h-dvh! min-h-0!" storageKey="board_test_sidebar">
        <Sidebar side="left" collapsible="offcanvas">
          <div className="p-3 text-xs font-medium">Sidebar</div>
        </Sidebar>
        <BoardView />
      </SidebarProvider>,
      { router: "/board" },
    );

    await expect.element(screen.getByRole("heading", { name: "Board" })).toBeVisible();
    await expect.element(screen.getByText(/Fix Board layout and canvas parity/)).toBeVisible();

    // Verify full-viewport width: SidebarInset must reach the right edge of the window (1440px),
    // not shrink to ~65% intrinsic header width.
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]');
    expect(inset).not.toBeNull();
    const insetRect = inset!.getBoundingClientRect();
    expect(Math.round(insetRect.right)).toBe(1440);
    expect(insetRect.width).toBeGreaterThan(1050);

    // Cards must never dump raw todo.body specialist prompts onto the canvas.
    expect(screen.container.textContent).not.toContain("RAW_SPECIALIST_PROMPT_SECRET_SENTINEL");
    expect(screen.container.textContent).not.toContain("RAW_OPEN_NOTES_SENTINEL");

    // Default desktop arrangement is "All together": no project regions, bottom hint visible.
    await expect
      .element(screen.getByRole("button", { name: "All together" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.container.querySelectorAll("[data-board-region]").length).toBe(0);

    // Status legend popover opens cleanly.
    await userEvent.click(screen.getByRole("button", { name: "Status legend" }));
    await expect.element(page.getByText("Status legend")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    // Switch to "Projects": regions render for each project + Unassigned.
    await userEvent.click(screen.getByRole("button", { name: "Projects" }));
    await expect
      .element(screen.getByRole("button", { name: "Projects" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.container.querySelectorAll("[data-board-region]").length).toBeGreaterThanOrEqual(
      3,
    );

    // Switch to "List": table rows render and "By project" toggle groups them.
    await userEvent.click(screen.getByRole("button", { name: "List" }));
    await expect
      .element(screen.getByRole("table", { name: "To-dos, most urgent first" }))
      .toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "By project" }));
    await expect
      .element(screen.getByRole("button", { name: "By project" }))
      .toHaveAttribute("aria-pressed", "true");

    // Keyboard shortcut G cycles from List back to Projects.
    await userEvent.keyboard("g");
    await expect
      .element(screen.getByRole("button", { name: "Projects" }))
      .toHaveAttribute("aria-pressed", "true");

    // Narrower desktop viewport still fills 100% of available width.
    await page.viewport(960, 720);
    await expect.poll(() => Math.round(inset!.getBoundingClientRect().right)).toBe(960);
  });

  it("renders a clean empty state spanning the full viewport when there are no open to-dos", async () => {
    await page.viewport(1280, 800);
    using _storage = cleanBoardStorage();
    const emptySnapshot: SocietyStateSnapshot = {
      ...makePopulatedSnapshot(),
      todos: [],
      doneTotal: 0,
    };
    using _fetch = stubSocietyFetch(emptySnapshot);

    await using screen = await render(
      <SidebarProvider className="h-dvh! min-h-0!" storageKey="board_test_sidebar">
        <Sidebar side="left" collapsible="offcanvas">
          <div className="p-3 text-xs font-medium">Sidebar</div>
        </Sidebar>
        <BoardView />
      </SidebarProvider>,
      { router: "/board" },
    );

    await expect.element(screen.getByText("Nothing to do yet")).toBeVisible();
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]');
    expect(Math.round(inset!.getBoundingClientRect().right)).toBe(1280);
  });
});
