const activeOverlays = new Set<string>();
export const UI_OVERLAY_CHANGE_EVENT = "epic:ui-overlay-change";

export function setUiOverlayActive(id: string, active: boolean) {
  if (active) activeOverlays.add(id);
  else activeOverlays.delete(id);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(UI_OVERLAY_CHANGE_EVENT, {
      detail: { open: activeOverlays.size > 0 },
    }));
  }
}

export function hasActiveUiOverlay() {
  return activeOverlays.size > 0;
}
