import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advancePrologueQuest,
  initialPrologueQuestState,
  prologueCanPickUpBadge,
  prologueMinimapPhaseFor,
  prologueObjectiveLabel,
  prologueCheckpointLabel,
  prologuePhaseFor,
  prologueQuestStateForResume,
  prologueShouldAutosave,
  type PrologueQuestEvent,
  type PrologueQuestState,
} from "./prologueQuestFlow.ts";

function run(
  state: PrologueQuestState,
  ...events: PrologueQuestEvent[]
): PrologueQuestState {
  return events.reduce(advancePrologueQuest, state);
}

test("the minimap points back to Lab Seven after badge pickup while the reader stays locked", () => {
  const search = prologueQuestStateForResume("to-badge");
  assert.equal(prologueMinimapPhaseFor(search), "to-badge");

  const pickedUp = advancePrologueQuest(search, { type: "TAKE_BADGE" });
  assert.equal(prologueMinimapPhaseFor(pickedUp), "to-glass");
  assert.equal(prologuePhaseFor(pickedUp), "to-badge");
  assert.strictEqual(advancePrologueQuest(pickedUp, { type: "USE_READER" }), pickedUp);

  const ready = advancePrologueQuest(pickedUp, { type: "BADGE_LINE_FINISHED" });
  assert.equal(prologueMinimapPhaseFor(ready), "to-glass");
  const scanned = advancePrologueQuest(ready, { type: "USE_READER" });
  assert.equal(prologueMinimapPhaseFor(scanned), "to-sarah");
});

test("the ordered coffee-to-Sarah route reaches completion", () => {
  const events: PrologueQuestEvent[] = [
    { type: "TAKE_COFFEE", index: 0 },
    { type: "TAKE_COFFEE", index: 1 },
    { type: "USE_READER" },
    { type: "KNOCK" },
    { type: "TAKE_BADGE" },
    { type: "BADGE_LINE_FINISHED" },
    { type: "USE_READER" },
    { type: "REACH_SARAH" },
  ];

  let state = initialPrologueQuestState();
  const phases: string[] = [];
  const steps = events.map((event) => {
    state = advancePrologueQuest(state, event);
    phases.push(prologuePhaseFor(state));
    return state.step;
  });

  assert.deepEqual(steps, [
    "coffee-2",
    "reach-lab",
    "knock",
    "find-badge",
    "scan-badge",
    "scan-badge",
    "reach-sarah",
    "complete",
  ]);
  assert.deepEqual(phases, [
    "coffee",
    "to-glass",
    "knock",
    "to-badge",
    "to-badge",
    "to-glass",
    "to-sarah",
    "accident",
  ]);
});

test("early and out-of-order actions leave quest state unchanged", () => {
  const initial = initialPrologueQuestState();
  const attempted = run(
    initial,
    { type: "USE_READER" },
    { type: "KNOCK" },
    { type: "TAKE_BADGE" },
    { type: "BADGE_LINE_FINISHED" },
    { type: "REACH_SARAH" },
    { type: "TAKE_COFFEE", index: 1 },
  );

  assert.strictEqual(attempted, initial);
});

test("resume phases restore the matching stable quest state", () => {
  assert.deepEqual(prologueQuestStateForResume("to-glass"), {
    step: "reach-lab",
    coffeeCount: 2,
    hasBadge: false,
    readerEnabled: true,
  });
  assert.deepEqual(prologueQuestStateForResume("to-badge"), {
    step: "find-badge",
    coffeeCount: 2,
    hasBadge: false,
    readerEnabled: false,
  });
  assert.deepEqual(prologueQuestStateForResume("to-sarah"), {
    step: "reach-sarah",
    coffeeCount: 2,
    hasBadge: true,
    readerEnabled: true,
  });
});

test("a saved first coffee resumes at the second cup without duplicating pickup", () => {
  const resumed = prologueQuestStateForResume("coffee", false, ["coffee"]);
  assert.deepEqual(resumed, {
    step: "coffee-2",
    coffeeCount: 1,
    hasBadge: false,
    readerEnabled: false,
  });
  assert.equal(prologuePhaseFor(resumed), "coffee");
  assert.strictEqual(advancePrologueQuest(resumed, { type: "TAKE_COFFEE", index: 0 }), resumed);
  const both = advancePrologueQuest(resumed, { type: "TAKE_COFFEE", index: 1 });
  assert.equal(both.coffeeCount, 2);
  assert.equal(both.step, "reach-lab");
});

test("coffee resume counts only cups and caps restored progress at two", () => {
  assert.equal(prologueQuestStateForResume("coffee", false, ["badge"]).step, "coffee-1");
  assert.deepEqual(
    prologueQuestStateForResume("coffee", false, ["coffee", "badge", "coffee", "coffee"]),
    { step: "reach-lab", coffeeCount: 2, hasBadge: false, readerEnabled: true },
  );
});

test("a saved badge resumes at the reader without replaying the search", () => {
  // Pickup keeps to-badge until the voice finishes; afterward saves use to-glass.
  for (const phase of ["to-badge", "to-glass"] as const) {
    const resumed = prologueQuestStateForResume(phase, true);
    assert.deepEqual(resumed, {
      step: "scan-badge",
      coffeeCount: 2,
      hasBadge: true,
      readerEnabled: true,
    });
    assert.equal(prologuePhaseFor(resumed), "to-glass");
    assert.strictEqual(advancePrologueQuest(resumed, { type: "TAKE_BADGE" }), resumed);
    assert.equal(advancePrologueQuest(resumed, { type: "USE_READER" }).step, "reach-sarah");
  }
});

test("duplicate interactions are ignored and the badge line gates the reader", () => {
  const afterFirstCoffee = advancePrologueQuest(initialPrologueQuestState(), {
    type: "TAKE_COFFEE",
    index: 0,
  });
  assert.strictEqual(
    advancePrologueQuest(afterFirstCoffee, { type: "TAKE_COFFEE", index: 0 }),
    afterFirstCoffee,
  );

  const atKnock = run(
    afterFirstCoffee,
    { type: "TAKE_COFFEE", index: 1 },
    { type: "USE_READER" },
  );
  const afterKnock = advancePrologueQuest(atKnock, { type: "KNOCK" });
  assert.strictEqual(
    advancePrologueQuest(afterKnock, { type: "KNOCK" }),
    afterKnock,
  );

  const badgeFound = advancePrologueQuest(afterKnock, { type: "TAKE_BADGE" });
  assert.equal(badgeFound.readerEnabled, false);
  assert.strictEqual(
    advancePrologueQuest(badgeFound, { type: "USE_READER" }),
    badgeFound,
  );

  const readerReady = advancePrologueQuest(badgeFound, {
    type: "BADGE_LINE_FINISHED",
  });
  assert.equal(readerReady.readerEnabled, true);
  assert.equal(
    advancePrologueQuest(readerReady, { type: "USE_READER" }).step,
    "reach-sarah",
  );
});

test("autosaves only at stable interactive quest milestones", () => {
  const coffeeOne = advancePrologueQuest(initialPrologueQuestState(), {
    type: "TAKE_COFFEE",
    index: 0,
  });
  const bothCoffees = advancePrologueQuest(coffeeOne, {
    type: "TAKE_COFFEE",
    index: 1,
  });
  const knock = advancePrologueQuest(bothCoffees, { type: "USE_READER" });
  const badgeSearch = advancePrologueQuest(knock, { type: "KNOCK" });
  const badgeVoice = advancePrologueQuest(badgeSearch, { type: "TAKE_BADGE" });
  const badgeReady = advancePrologueQuest(badgeVoice, { type: "BADGE_LINE_FINISHED" });

  assert.equal(prologueShouldAutosave(coffeeOne), true);
  assert.equal(prologueShouldAutosave(bothCoffees), true);
  assert.equal(prologueShouldAutosave(knock), false);
  assert.equal(prologueShouldAutosave(badgeSearch), true);
  assert.equal(prologueShouldAutosave(badgeVoice), false);
  assert.equal(prologueShouldAutosave(badgeReady), true);
});

test("the badge pickup affordance ends before the reader unlocks", () => {
  const search = prologueQuestStateForResume("to-badge");
  assert.equal(prologueCanPickUpBadge(search), true);
  const held = advancePrologueQuest(search, { type: "TAKE_BADGE" });
  assert.equal(prologuePhaseFor(held), "to-badge");
  assert.equal(prologueCanPickUpBadge(held), false);
  assert.equal(prologueCanPickUpBadge(prologueQuestStateForResume("to-badge", true)), false);
});

test("checkpoint labels follow the next objective rather than the shared scene phase", () => {
  const coffee = prologueQuestStateForResume("coffee", false, ["coffee"]);
  assert.equal(prologueObjectiveLabel(coffee), "collect the second coffee");
  const search = prologueQuestStateForResume("to-badge");
  assert.equal(prologueObjectiveLabel(search), "find your badge");
  const held = advancePrologueQuest(search, { type: "TAKE_BADGE" });
  assert.equal(prologueObjectiveLabel(held), "scan your badge at Lab Seven");
  assert.equal(prologueObjectiveLabel(prologueQuestStateForResume("to-badge", true)),
    prologueObjectiveLabel(held));
});

test("manual checkpoint labels describe the objective restored after a transient beat", () => {
  assert.equal(prologueCheckpointLabel("knock", false, ["coffee", "coffee"]),
    "Prologue — badge in at Lab Seven");
  assert.equal(prologueCheckpointLabel("sarah-power", true, ["badge"]),
    "Prologue — reach Sarah");
});
