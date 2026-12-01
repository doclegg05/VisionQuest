/**
 * What the box keeps when the command list closes without a choice (Close, or
 * Escape): a lone "/" goes, so it is not sent as a message; anything else stays.
 */
export function textAfterClosingCommands(text: string): string {
  return text.trim() === "/" ? "" : text;
}

/** The parts of the message box this needs, so a test can pass a stand-in. */
export interface FillableBox {
  focus(): void;
  setSelectionRange(start: number, end: number): void;
}

/**
 * Puts text in the message box without sending it: the text replaces what is
 * there, focus moves to the box, and the caret goes to the end, so the student
 * can finish the sentence and press Send. Slash commands and starter chips
 * (FS5) both use it.
 *
 * Focus happens at once, inside the tap: iOS opens the keyboard only for a
 * focus made there (SH3 review). The caret and `fit` (growing the box to show
 * the text) wait a frame, until React has shown the new text.
 */
export function fillMessageBox(
  el: FillableBox | null,
  text: string,
  setMessage: (text: string) => void,
  fit?: () => void,
): void {
  setMessage(text);
  if (!el) return;
  el.focus();
  requestAnimationFrame(() => {
    el.setSelectionRange(text.length, text.length);
    fit?.();
  });
}
