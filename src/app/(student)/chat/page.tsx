import ChatWindow from "@/components/chat/ChatWindow";
import { ChatPageFrame } from "@/components/chat/ChatPageFrame";
import { isChatProviderLocal } from "@/lib/ai/provider";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

/**
 * Only a boolean reaches the client. If the setting cannot be read, the chat
 * keeps today's behavior (the canned opener) rather than failing the page.
 */
async function readLocalProvider(): Promise<boolean> {
  try {
    return await isChatProviderLocal();
  } catch (error) {
    logger.warn("Chat page could not read the AI provider setting", { error: errorForLog(error) });
    return false;
  }
}

export default async function ChatPage() {
  await requireOrientationApproval();
  const localProvider = await readLocalProvider();
  return (
    <ChatPageFrame
      eyebrow="Sage coaching"
      title="Talk through the next step"
      description="Talk with Sage to sort out your goals and get past blockers. Leave with a plan for today."
    >
      <ChatWindow localProvider={localProvider} />
    </ChatPageFrame>
  );
}
