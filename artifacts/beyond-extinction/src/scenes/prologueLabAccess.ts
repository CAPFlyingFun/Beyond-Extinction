import type { PrologueQuestState } from "./prologueQuestFlow.ts";

/** Restore the same physical cues after a valid scan or checkpoint resume. */
export function applyPrologueLabAccess(
  quest: PrologueQuestState,
  door?: { openPermanently(): void },
  light?: { emissive: { setHex(color: number): unknown } },
): void {
  if (quest.step !== "reach-sarah") return;
  light?.emissive.setHex(0x2ad24a);
  door?.openPermanently();
}
