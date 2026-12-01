/** The parts of the message box this needs, so a test can pass a stand-in. */
export interface FillableBox {
  focus(): void;
  setSelectionRange(start: number, end: number): void;
}

/**
 * Puts text in the message box without sending it: the text replaces what is
 * there, then focus moves to the box with the caret at the end, so the student
 * can finish the sentence and press Send. Slash commands and starter chips
 * (FS5) both use it.
 */
export function fillMessageBox(
  el: FillableBox | null,
  text: string,
  setMessage: (text: string) => void,
): void {
  setMessage(text);
  if (!el) return;
  // After React has shown the new text, or the caret lands in the old one.
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(text.length, text.length);
  });
}
