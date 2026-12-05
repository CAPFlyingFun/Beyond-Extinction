import assert from "node:assert/strict";
import { test } from "node:test";
import { Object3D, Vector3 } from "three";
import { reachablePrologueTarget } from "./prologueInteractionReach.ts";

test("a visible objective outside horizontal reach cannot be activated", () => {
  const objective = new Object3D();
  objective.position.set(6.01, 0, 0);
  assert.equal(reachablePrologueTarget(objective, new Vector3(), 6, new Vector3()), null);
});

test("reach uses world XZ and includes its boundary, regardless of height", () => {
  const parent = new Object3D();
  parent.position.set(2, 0, 1);
  const objective = new Object3D();
  objective.position.set(1, 12, 3);
  parent.add(objective);
  assert.equal(reachablePrologueTarget(objective, new Vector3(), 5, new Vector3()), objective);
  parent.position.x += 0.01;
  assert.equal(reachablePrologueTarget(objective, new Vector3(), 5, new Vector3()), null);
  assert.equal(reachablePrologueTarget(null, new Vector3(), 5, new Vector3()), null);
});
