/** A message as `/api/chat/history` sends it. */
interface SavedMessage {
  id: string;
  role: string;
  content: string;
}

/** A saved conversation's messages, ready for the screen. Every role but the person's own is Sage's. */
export function toShownMessages(
  saved: SavedMessage[],
): Array<{ id: string; role: "user" | "assistant"; content: string }> {
  return saved.map((m) => ({ id: m.id, role: m.role === "user" ? "user" : "assistant", content: m.content }));
}
