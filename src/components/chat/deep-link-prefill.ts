/**
 * Message text from an "Ask Sage" deep link (?prompt=, or ?topic= with ?name=).
 * Anyone can write these URLs, so the text only prefills the input box: the
 * user reads it and presses Send themselves. It is never sent on load (F19).
 */
export function buildDeepLinkPrefill(searchParams: Pick<URLSearchParams, "get">): string {
  const prompt = searchParams.get("prompt")?.trim();
  const topic = searchParams.get("topic");
  const name = searchParams.get("name");

  if (prompt) return prompt.slice(0, 1000);
  if (topic === "form" && name) {
    return `Can you tell me about the "${name}" form? What is it for and what do I need to know about it?`;
  }
  if (topic === "cert" && name) {
    return `I'd like to learn about the ${name} certification. What does it involve and how do I get started?`;
  }
  if (topic === "platform" && name) {
    return `Can you help me understand how to use ${name}? How do I get started with it?`;
  }
  if (name) return `I have a question about ${name}.`;
  return "";
}
