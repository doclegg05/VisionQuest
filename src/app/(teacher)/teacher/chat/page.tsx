import ChatWindow from "@/components/chat/ChatWindow";
import { ChatPageFrame } from "@/components/chat/ChatPageFrame";

export default function TeacherChatPage() {
  return (
    <ChatPageFrame
      eyebrow="Sage for instructors"
      title="Ask Sage about your class"
      description="Pull program details, plan interventions, or draft student communications. Slash commands help — try /class or /intervene."
    >
      <ChatWindow role="teacher" defaultStage="teacher_assistant" />
    </ChatPageFrame>
  );
}
