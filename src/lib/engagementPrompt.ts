/** Client + test helpers for the post-playtime login / tip nudge. */

export const ENGAGEMENT_PLAY_MS = 5 * 60 * 1000;

export const LS_PLAY_MS = "skytoon:playMs";
export const LS_ENGAGEMENT_DISMISSED = "skytoon:engagementPromptDismissed";
export const LS_HAS_TIPPED = "skytoon:hasTipped";

export interface EngagementPromptDecision {
  show: boolean;
  showLogin: boolean;
  showTip: boolean;
}

export function decideEngagementPrompt(input: {
  playMs: number;
  dismissed: boolean;
  signedIn: boolean;
  /** True when account tip record OR local tip flag says they already supported. */
  hasTipped: boolean;
  thresholdMs?: number;
}): EngagementPromptDecision {
  const threshold = input.thresholdMs ?? ENGAGEMENT_PLAY_MS;
  if (input.dismissed || input.playMs < threshold) {
    return { show: false, showLogin: false, showTip: false };
  }
  const showLogin = !input.signedIn;
  const showTip = !input.hasTipped;
  return {
    show: showLogin || showTip,
    showLogin,
    showTip,
  };
}

export function readLocalHasTipped(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(LS_HAS_TIPPED) === "1";
  } catch {
    return false;
  }
}

export function writeLocalHasTipped(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_HAS_TIPPED, "1");
  } catch {
    // ignore quota / private mode
  }
}
