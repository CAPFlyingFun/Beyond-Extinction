import type { SaveSnapshot } from "../engine/SaveManager.ts";
import { prologueCheckpointLabel } from "./prologueQuestFlow.ts";

/** Derive prologue labels on display so older saves need no migration. */
export function saveSlotLabel(snap: SaveSnapshot): string {
  return snap.scene === "prologue"
    ? prologueCheckpointLabel(snap.phase, snap.inventory.hasBadge, snap.inventory.heldItems)
    : snap.label;
}
