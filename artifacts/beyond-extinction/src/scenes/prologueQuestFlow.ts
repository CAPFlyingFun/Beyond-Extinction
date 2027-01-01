export type PrologueQuestStep =
  | "coffee-1"
  | "coffee-2"
  | "reach-lab"
  | "knock"
  | "find-badge"
  | "scan-badge"
  | "reach-sarah"
  | "complete";

export interface PrologueQuestState {
  readonly step: PrologueQuestStep;
  readonly coffeeCount: 0 | 1 | 2;
  readonly hasBadge: boolean;
  readonly readerEnabled: boolean;
}

export type PrologueQuestEvent =
  | { readonly type: "TAKE_COFFEE"; readonly index: 0 | 1 }
  | { readonly type: "USE_READER" }
  | { readonly type: "KNOCK" }
  | { readonly type: "TAKE_BADGE" }
  | { readonly type: "BADGE_LINE_FINISHED" }
  | { readonly type: "REACH_SARAH" };

export type PrologueQuestPhase =
  | "coffee"
  | "to-glass"
  | "knock"
  | "to-badge"
  | "to-sarah"
  | "accident";

export function initialPrologueQuestState(): PrologueQuestState {
  return {
    step: "coffee-1",
    coffeeCount: 0,
    hasBadge: false,
    readerEnabled: false,
  };
}

export function prologueQuestStateForResume(
  phase: "coffee" | "to-glass" | "to-badge" | "to-sarah",
  hasSavedBadge = false,
  savedHeldItems: readonly string[] = [],
): PrologueQuestState {
  // A reload cannot resume an in-flight voice. Keep the collected badge and
  // resume at its next stable interaction, with the door still awaiting a scan.
  if (hasSavedBadge && (phase === "to-glass" || phase === "to-badge")) {
    return { step: "scan-badge", coffeeCount: 2, hasBadge: true, readerEnabled: true };
  }
  switch (phase) {
    case "coffee":
      // Coffee pickup is saved as inventory even while the phase is still
      // coffee. Rebuild the next objective instead of starting the cart over.
      if (savedHeldItems.filter((item) => item === "coffee").length >= 2) {
        return { step: "reach-lab", coffeeCount: 2, hasBadge: false, readerEnabled: true };
      }
      if (savedHeldItems.includes("coffee")) {
        return { step: "coffee-2", coffeeCount: 1, hasBadge: false, readerEnabled: false };
      }
      return initialPrologueQuestState();
    case "to-glass":
      return {
        step: "reach-lab",
        coffeeCount: 2,
        hasBadge: false,
        readerEnabled: true,
      };
    case "to-badge":
      return {
        step: "find-badge",
        coffeeCount: 2,
        hasBadge: false,
        readerEnabled: false,
      };
    case "to-sarah":
      return {
        step: "reach-sarah",
        coffeeCount: 2,
        hasBadge: true,
        readerEnabled: true,
      };
  }
}

/** The pickup affordances end immediately, even while its voice line plays. */
export function prologueCanPickUpBadge(state: PrologueQuestState): boolean {
  return state.step === "find-badge";
}

export function advancePrologueQuest(
  state: PrologueQuestState,
  event: PrologueQuestEvent,
): PrologueQuestState {
  switch (event.type) {
    case "TAKE_COFFEE":
      if (state.step === "coffee-1" && event.index === 0) {
        return { ...state, step: "coffee-2", coffeeCount: 1 };
      }
      if (state.step === "coffee-2" && event.index === 1) {
        return { ...state, step: "reach-lab", coffeeCount: 2 };
      }
      return state;
    case "USE_READER":
      if (state.step === "reach-lab") return { ...state, step: "knock" };
      if (
        state.step === "scan-badge" &&
        state.hasBadge &&
        state.readerEnabled
      ) {
        return { ...state, step: "reach-sarah" };
      }
      return state;
    case "KNOCK":
      return state.step === "knock" ? { ...state, step: "find-badge" } : state;
    case "TAKE_BADGE":
      return prologueCanPickUpBadge(state)
        ? { ...state, step: "scan-badge", hasBadge: true, readerEnabled: false }
        : state;
    case "BADGE_LINE_FINISHED":
      return state.step === "scan-badge" &&
        state.hasBadge &&
        !state.readerEnabled
        ? { ...state, readerEnabled: true }
        : state;
    case "REACH_SARAH":
      return state.step === "reach-sarah"
        ? { ...state, step: "complete" }
        : state;
  }
}

export function prologuePhaseFor(
  state: PrologueQuestState,
): PrologueQuestPhase {
  switch (state.step) {
    case "coffee-1":
    case "coffee-2":
      return "coffee";
    case "reach-lab":
      return "to-glass";
    case "knock":
      return "knock";
    case "find-badge":
      return "to-badge";
    case "scan-badge":
      return state.readerEnabled ? "to-glass" : "to-badge";
    case "reach-sarah":
      return "to-sarah";
    case "complete":
      return "accident";
  }
}

/** Navigation points to the lab as soon as the badge is held, even during VO. */
export function prologueMinimapPhaseFor(state: PrologueQuestState): PrologueQuestPhase {
  return state.step === "scan-badge" ? "to-glass" : prologuePhaseFor(state);
}

/**
 * Stable interactive milestones that are safe to restore after an unexpected
 * mobile/PWA shutdown. Transient animation and voice-gated steps deliberately
 * stay out of the autosave path.
 */
export function prologueShouldAutosave(state: PrologueQuestState): boolean {
  switch (state.step) {
    case "coffee-2":
    case "reach-lab":
    case "find-badge":
    case "reach-sarah":
      return true;
    case "scan-badge":
      return state.hasBadge && state.readerEnabled;
    case "coffee-1":
    case "knock":
    case "complete":
      return false;
  }
}

/** Objective text for the save menu and the hint shown on Continue. */
export function prologueObjectiveLabel(state: PrologueQuestState): string {
  switch (state.step) {
    case "coffee-1": return "grab the coffees";
    case "coffee-2": return "collect the second coffee";
    case "reach-lab": return "badge in at Lab Seven";
    case "knock": return "knock on the lab door";
    case "find-badge": return "find your badge";
    case "scan-badge": return "scan your badge at Lab Seven";
    case "reach-sarah": return "reach Sarah";
    case "complete": return "Lab Seven";
  }
}

/** Map transient saved beats to the walkable phase restored on Continue. */
export function resolvePrologueResumePhase(saved: string | undefined): Parameters<typeof prologueQuestStateForResume>[0] {
  switch (saved) {
    case "to-glass":
    case "knock":
      return "to-glass";
    case "to-badge":
      return "to-badge";
    case "to-sarah":
    case "accident":
    case "sarah-flashlight":
    case "sarah-power":
    case "cutscene":
    case "done":
      return "to-sarah";
    default:
      return "coffee";
  }
}

export function prologueCheckpointLabel(
  phase: string | undefined, hasBadge: boolean, heldItems: readonly string[],
): string {
  const resumed = prologueQuestStateForResume(resolvePrologueResumePhase(phase), hasBadge, heldItems);
  return `Prologue — ${prologueObjectiveLabel(resumed)}`;
}
