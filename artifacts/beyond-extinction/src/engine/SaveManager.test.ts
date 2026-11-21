import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { SaveManager } from "./SaveManager.ts";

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
