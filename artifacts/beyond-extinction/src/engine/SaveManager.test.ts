import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { SaveManager, type SaveSnapshot } from "./SaveManager.ts";
import { prologueQuestStateForResume } from "../scenes/prologueQuestFlow.ts";

function storageFor(t: TestContext, book: unknown): Storage {
  const values = new Map([["beyond-extinction.saves.v1", JSON.stringify(book)]]);
  const storage: Storage = {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  return storage;
}

const valid = {
  version: 1,
  savedAt: 100,
  label: "Prologue — scan your badge",
  scene: "prologue",
  phase: "to-glass",
  inventory: { hasBadge: true, heldItems: ["coffee", "coffee", "badge"] },
};

test("Continue skips malformed newer slots and preserves a valid quest save", (t) => {
  storageFor(t, {
    autosave: { ...valid, savedAt: 200, inventory: {} },
    "manual-1": valid,
  });
  assert.equal(SaveManager.load("autosave"), null);
  assert.deepEqual(SaveManager.latest(), { slot: "manual-1", snap: valid });
  assert.deepEqual(SaveManager.load("manual-1"), valid);
  assert.equal(SaveManager.list()[0].snap, null);
  assert.equal(SaveManager.hasAny(), true);
});

test("malformed save fields never become resumable slots", (t) => {
  const storage = storageFor(t, {});
  for (const fields of [
    { inventory: undefined },
    { inventory: { hasBadge: "yes", heldItems: [] } },
    { inventory: { hasBadge: true, heldItems: "coffee" } },
    { inventory: { hasBadge: false, heldItems: [null] } },
    { savedAt: null },
    { savedAt: "200" },
    { label: null },
    { scene: 12 },
    { phase: {} },
    { flags: [] },
    { version: 2 },
  ]) {
    storage.setItem("beyond-extinction.saves.v1", JSON.stringify({ autosave: { ...valid, ...fields } }));
    assert.equal(SaveManager.load("autosave"), null, JSON.stringify(fields));
    assert.equal(SaveManager.hasAny(), false);
    assert.ok(SaveManager.list().every((slot) => slot.snap === null));
  }
});


test("Continue skips newer saves for scenes this build cannot open", (t) => {
  storageFor(t, {
    autosave: { ...valid, scene: "removed-scene", savedAt: 300 },
    "manual-1": { ...valid, scene: "prologue", savedAt: 200 },
    "manual-2": { ...valid, scene: "constructor", savedAt: 400 },
  });
  const canResume = (snap: SaveSnapshot) =>
    ["prologue", "island", "kauai-stream"].includes(snap.scene);

  // Unfiltered history still exposes the newest snapshot for diagnostics,
  // while Continue falls back to the newest scene supported by this build.
  assert.equal(SaveManager.latest()?.slot, "manual-2");
  assert.equal(SaveManager.latest(canResume)?.slot, "manual-1");
  assert.equal(SaveManager.hasAny(canResume), true);
});

test("Continue has no candidate when every valid save targets an unsupported scene", (t) => {
  storageFor(t, {
    autosave: { ...valid, scene: "removed-scene", savedAt: 300 },
    "manual-1": { ...valid, scene: "constructor", savedAt: 200 },
  });
  const canResume = (snap: SaveSnapshot) =>
    ["prologue", "island", "kauai-stream"].includes(snap.scene);

  assert.equal(SaveManager.latest(canResume), null);
  assert.equal(SaveManager.hasAny(canResume), false);
});

test("writing a new checkpoint keeps other valid slots and scene flags", (t) => {
  storageFor(t, { "manual-1": { ...valid, flags: { collected: ["badge"] } }, "manual-2": { version: 1 } });
  const saved = SaveManager.autosave({
    label: "Coffee 2", scene: "prologue", phase: "coffee",
    inventory: { hasBadge: false, heldItems: ["coffee"] },
  });
  assert.deepEqual(SaveManager.load("autosave"), saved);
  assert.deepEqual(SaveManager.load("manual-1"), { ...valid, flags: { collected: ["badge"] } });
  assert.equal(SaveManager.load("manual-2"), null);
  assert.equal(SaveManager.latest()?.slot, "autosave");
});

test("save reports a storage write failure instead of claiming persistence", (t) => {
  const storage = storageFor(t, { "manual-1": valid });
  storage.setItem = () => { throw new Error("quota exceeded"); };

  const saved = SaveManager.save("manual-1", {
    label: "Coffee 2", scene: "prologue", phase: "coffee",
    inventory: { hasBadge: false, heldItems: ["coffee"] },
  });

  assert.equal(saved, null);
  assert.deepEqual(SaveManager.load("manual-1"), valid);
});

test("autosave exposes the same storage failure contract", (t) => {
  const storage = storageFor(t, { "manual-1": valid });
  storage.setItem = () => { throw new Error("storage unavailable"); };

  const saved = SaveManager.autosave({
    label: "Prologue — grab the coffees",
    scene: "prologue",
    phase: "coffee",
    inventory: { hasBadge: false, heldItems: ["coffee"] },
  });

  assert.equal(saved, null);
  assert.deepEqual(SaveManager.load("manual-1"), valid);
});

test("a failed storage read cannot overwrite existing checkpoints", (t) => {
  const previous = { ...valid, savedAt: 200 };
  const storage = storageFor(t, { autosave: previous, "manual-1": valid });
  const originalRead = storage.getItem;
  storage.getItem = () => { throw new Error("storage read unavailable"); };

  assert.equal(SaveManager.autosave({
    label: "Reach Sarah",
    scene: "prologue",
    phase: "to-sarah",
    inventory: valid.inventory,
  }), null);
  SaveManager.clear("manual-1");
  assert.equal(SaveManager.latest(), null);

  storage.getItem = originalRead;
  assert.deepEqual(SaveManager.latest(), { slot: "autosave", snap: previous });
  assert.deepEqual(SaveManager.load("manual-1"), valid);
});

test("Continue resumes the last coffee checkpoint after a rejected write and advances after retry", (t) => {
  const storage = storageFor(t, {});
  const firstCup = {
    label: "Collect the second coffee",
    scene: "prologue",
    phase: "coffee",
    inventory: { hasBadge: false, heldItems: ["coffee"] },
  };
  const secondCup = {
    ...firstCup,
    label: "Head to Lab Seven",
    phase: "to-glass",
    inventory: { hasBadge: false, heldItems: ["coffee", "coffee"] },
  };
  const resume = () => {
    const checkpoint = SaveManager.latest();
    assert.equal(checkpoint?.slot, "autosave");
    const snap = checkpoint!.snap;
    assert.ok(snap.phase === "coffee" || snap.phase === "to-glass");
    return prologueQuestStateForResume(snap.phase, snap.inventory.hasBadge, snap.inventory.heldItems);
  };

  assert.ok(SaveManager.autosave(firstCup));
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("quota exceeded"); };
  assert.equal(SaveManager.autosave(secondCup), null);
  assert.equal(resume().step, "coffee-2");
  assert.equal(resume().coffeeCount, 1);

  storage.setItem = write;
  assert.ok(SaveManager.autosave(secondCup));
  assert.equal(resume().step, "reach-lab");
  assert.equal(resume().coffeeCount, 2);
});
