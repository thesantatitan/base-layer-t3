import { describe, expect, it } from "vite-plus/test";

import { societyAgentLabel } from "./societyAgentLabel.ts";

describe("societyAgentLabel", () => {
  it.each([
    ["base-layer-t3/fix-board-layout", "base-layer-t3", "fix-board-layout"],
    ["base-layer-t3/fix-board-layout", "base-layer", "base-layer-t3/fix-board-layout"],
    ["base-layer-t3/fix-board-layout", undefined, "base-layer-t3/fix-board-layout"],
    ["master/fix-board-layout", null, "master/fix-board-layout"],
    ["base-layer-t3", "base-layer-t3", "base-layer-t3"],
    ["base-layer-t3/", "base-layer-t3", "base-layer-t3/"],
  ])("displays %s with project badge %s as %s", (address, projectSlug, expected) => {
    expect(societyAgentLabel(address, projectSlug)).toBe(expected);
  });
});
