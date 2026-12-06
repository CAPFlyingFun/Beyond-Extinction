import type { Object3D, Vector3 } from "three";

/** Match interaction reach to the prompt's world-space floor distance. */
export function reachablePrologueTarget(
  target: Object3D | null,
  player: Vector3,
  reach: number,
  worldPosition: Vector3,
): Object3D | null {
  if (!target) return null;
  target.getWorldPosition(worldPosition);
  const distance = Math.hypot(worldPosition.x - player.x, worldPosition.z - player.z);
  return distance <= reach ? target : null;
}
