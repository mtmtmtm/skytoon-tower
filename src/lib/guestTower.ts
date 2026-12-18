import { useGameStore } from "@/store/useGameStore";

const KEY = "skytoon:beforeRedirect";

/** Keep a recoverable copy across same-tab redirects, separate from autosaves. */
export function rememberGuestTower(event?: { preventDefault(): void }): boolean {
  const game = useGameStore.getState();
  if (game.visitSession) return true;
  try {
    window.sessionStorage.setItem(KEY, game.exportTowerJson());
    return true;
  } catch {
    const proceed = window.confirm(game.language === "zh"
      ? "此瀏覽器無法暫存大樓。離開可能會失去未儲存的進度。要繼續嗎？"
      : "This browser could not back up your tower. Leaving may lose unsaved progress. Continue?");
    if (!proceed) event?.preventDefault();
    return proceed;
  }
}

export function readGuestTower(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
