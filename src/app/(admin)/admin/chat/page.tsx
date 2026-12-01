import ChatWindow from "@/components/chat/ChatWindow";
import { ChatPageFrame } from "@/components/chat/ChatPageFrame";

export default function AdminChatPage() {
  return (
    <ChatPageFrame
      eyebrow="Sage for admins"
      title="Review program health with Sage"
      description="Check usage, explore outcomes, generate reports, and audit activity. Slash commands help — try /usage or /outcomes."
    >
      <ChatWindow role="admin" defaultStage="admin_assistant" />
    </ChatPageFrame>
  );
}
