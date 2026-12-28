interface ShownMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

/** A message as `/api/chat/history` sends it. */
interface SavedMessage {
  id: string;
  role: string;
  content: string;
}

/** A saved conversation's messages, ready for the screen. Every role but the person's own is Sage's. */
export function toShownMessages(saved: SavedMessage[]): ShownMessage[] {
  return saved.map((m) => ({ id: m.id, role: m.role === "user" ? "user" : "assistant", content: m.content }));
}

/**
 * Whether the screen already ends with everything the person said in the saved
 * chat. Their own words are compared because a sent message has no saved id
 * here, and a reply can be stored in slightly different words than it streamed.
 */
export function isUpToDate(shown: Pick<ShownMessage, "role" | "content">[], saved: ShownMessage[]): boolean {
  const said = (messages: Pick<ShownMessage, "role" | "content">[]) =>
    messages.filter((m) => m.role === "user").map((m) => m.content.trim());
  const [here, there] = [said(shown), said(saved)];
  const overlap = Math.min(here.length, there.length);
  return overlap > 0 && here.slice(-overlap).join("\0") === there.slice(-overlap).join("\0");
}
