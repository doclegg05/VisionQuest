"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import type { ConversationSummary } from "@/types";
import { apiFetch } from "@/lib/api";
import { LoadFailed } from "@/components/ui/LoadFailed";
import { useConfirm } from "@/components/ui/useConfirm";

interface ConversationListProps {
  onSelect: (conversationId: string) => void;
  onNewChat: () => void;
  onDelete?: (conversationId: string) => void;
  activeId: string | null;
  refreshKey?: number;
}

const STAGE_LABELS: Record<string, string> = {
  onboarding: "Getting Started",
  bhag: "Big Goal",
  monthly: "Monthly Goals",
  weekly: "Weekly Goals",
  daily: "Daily Goals",
  tasks: "Action Tasks",
  checkin: "Check-in",
  review: "Review",
  general: "General",
};

interface ConversationListItemProps {
  conv: ConversationSummary;
  isActive: boolean;
  isDeleting: boolean;
  onSelect: () => void;
  onDelete: (event: React.MouseEvent) => void;
}

/**
 * One row of the sidebar. The delete control is always visible in faint ink
 * with a 44px target so it is reachable on touch; hover only adds emphasis
 * (F45 / UX-06).
 */
export function ConversationListItem({ conv, isActive, isDeleting, onSelect, onDelete }: ConversationListItemProps) {
  const label = conv.title || STAGE_LABELS[conv.stage] || conv.stage;
  return (
    <div
      className={[
        "group relative mb-1 rounded-xl transition-colors",
        isActive ? "bg-[var(--chat-sidebar-active)]" : "hover:bg-[var(--chat-sidebar-hover)]",
        isDeleting ? "opacity-50" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <button onClick={onSelect} type="button" disabled={isDeleting} className="w-full px-3 py-2.5 text-left">
        <div className="flex items-start justify-between gap-2">
          <span
            className={[
              "min-w-0 flex-1 text-xs font-semibold uppercase tracking-[0.12em]",
              isActive ? "text-[var(--chat-sage-action)]" : "text-[var(--ink-muted)]",
            ].join(" ")}
          >
            {STAGE_LABELS[conv.stage] || conv.stage}
          </span>
          {conv.active && (
            <span
              className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-green)]"
              aria-label="Active conversation"
            />
          )}
        </div>
        <p className="mt-1 line-clamp-2 break-words pr-11 text-sm font-medium leading-5 text-[var(--ink-strong)]">
          {conv.title || "New conversation"}
        </p>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{new Date(conv.updatedAt).toLocaleDateString()}</p>
      </button>
      <button
        onClick={onDelete}
        type="button"
        disabled={isDeleting}
        aria-label={`Delete conversation "${label}"`}
        className="absolute right-1 top-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--ink-faint)] transition-colors hover:bg-[var(--badge-error-bg)] hover:text-[var(--badge-error-text)] focus-visible:text-[var(--badge-error-text)] disabled:cursor-not-allowed"
      >
        <Trash size={16} weight="regular" aria-hidden="true" />
      </button>
    </div>
  );
}

export default function ConversationList({
  onSelect,
  onNewChat,
  onDelete,
  activeId,
  refreshKey = 0,
}: ConversationListProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  /** The number of the newest load. An older one that ends late changes nothing. */
  const newestLoad = useRef(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { confirm, alert, confirmDialog } = useConfirm();

  const load = useCallback(async () => {
    const mine = ++newestLoad.current;
    let loaded: ConversationSummary[] | null = null;
    try {
      const res = await apiFetch("/api/chat/conversations");
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      loaded = data.conversations || [];
    } catch (err) {
      console.error("Failed to load conversations:", err instanceof Error ? err.message : "Unknown error");
    }
    if (mine !== newestLoad.current) return;
    if (loaded) setConversations(loaded);
    setLoadFailed(loaded === null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function handleDelete(
    e: React.MouseEvent,
    conv: ConversationSummary,
  ) {
    e.stopPropagation();
    if (deletingId) return;

    const label = conv.title || STAGE_LABELS[conv.stage] || "this conversation";
    const confirmed = await confirm({
      title: `Delete "${label}"?`,
      message: "This will remove the full message history and cannot be undone.",
      confirmLabel: "Delete",
    });
    if (!confirmed) return;

    setDeletingId(conv.id);
    try {
      const res = await apiFetch(`/api/chat/conversations/${conv.id}`, {
        method: "DELETE",
      });
      if (!res.ok && res.status !== 204) {
        throw new Error(`Delete failed (${res.status})`);
      }
      setConversations((prev) => prev.filter((c) => c.id !== conv.id));
      onDelete?.(conv.id);
    } catch (err) {
      console.error("Failed to delete conversation:", err instanceof Error ? err.message : "Unknown error");
      await alert({ title: "Could not delete conversation", message: "Please try again." });
    } finally {
      setDeletingId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full flex-col bg-[var(--chat-sidebar-bg)] p-5 text-sm text-[var(--ink-muted)]">
        Loading conversations...
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col border-r border-[var(--chat-panel-border)] bg-[var(--chat-sidebar-bg)] text-[var(--ink-strong)]">
      <div className="border-b border-[var(--chat-panel-border)] p-3">
        <button
          onClick={onNewChat}
          type="button"
          className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--chat-panel-border)] bg-[var(--chat-panel-bg)] px-4 text-sm font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--chat-sidebar-hover)]"
        >
          <Plus size={16} weight="bold" aria-hidden="true" />
          New chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {loadFailed && (
          <div className="mb-2">
            <LoadFailed message="We could not load your chats." onRetry={load} />
          </div>
        )}
        {conversations.length === 0 && !loadFailed && (
          <div className="rounded-xl border border-dashed border-[var(--chat-panel-border)] px-3 py-6 text-center text-sm text-[var(--ink-muted)]">
            No conversations yet. Start one!
          </div>
        )}
        {conversations.map((conv) => (
          <ConversationListItem
            key={conv.id}
            conv={conv}
            isActive={activeId === conv.id}
            isDeleting={deletingId === conv.id}
            onSelect={() => onSelect(conv.id)}
            onDelete={(e) => handleDelete(e, conv)}
          />
        ))}
      </div>
      {confirmDialog}
    </div>
  );
}
