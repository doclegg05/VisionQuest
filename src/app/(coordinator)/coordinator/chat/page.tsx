import ChatWindow from "@/components/chat/ChatWindow";
import { ChatPageFrame } from "@/components/chat/ChatPageFrame";

/**
 * Sage for both coordinator roles (owner decision, 2026-11-06). The
 * (coordinator) layout admits regional coordinators, program coordinators and
 * admins. The chat route picks the coordinator_assistant stage from the
 * session role, and coordinators get read-only tools only.
 */
export default function CoordinatorChatPage() {
  return (
    <ChatPageFrame
      eyebrow="Sage for coordinators"
      title="Ask Sage about the program"
      description="Look up program rules, forms, and career facts, or see which students need attention. Sage cannot make changes from this account."
      phoneNote="Sage cannot make changes from this account."
    >
      <ChatWindow role="coordinator" defaultStage="coordinator_assistant" />
    </ChatPageFrame>
  );
}
