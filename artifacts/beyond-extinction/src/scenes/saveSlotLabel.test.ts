import { test } from "node:test";
import assert from "node:assert/strict";
import { saveSlotLabel } from "./saveSlotLabel.ts";

test("Load Game displays the restored objective for a legacy prologue save", () => {
  const legacy = {
    version: 1 as const, savedAt: 100, label: "Find your badge", scene: "prologue",
    phase: "to-badge", inventory: { hasBadge: true, heldItems: ["coffee", "coffee", "badge"] },
  };
  assert.equal(saveSlotLabel(legacy), "Prologue — scan your badge at Lab Seven");
  assert.equal(saveSlotLabel({ ...legacy, scene: "island", label: "Beach" }), "Beach");
  assert.equal(legacy.label, "Find your badge");
});
