export interface PointerPoint {
  x: number;
  y: number;
}

/**
 * True when a mouse event comes from the pointer moving, not from the page scrolling under a
 * pointer that stayed put. Browsers send mouse events to whatever scrolls under a resting pointer,
 * so a hover highlight that trusts them takes the highlight back from the keyboard each time the
 * list scrolls to show the keyboard's choice (CommandPalette, PR #325).
 */
export function pointerMoved(last: PointerPoint | null, next: PointerPoint): boolean {
  return last === null || last.x !== next.x || last.y !== next.y;
}
