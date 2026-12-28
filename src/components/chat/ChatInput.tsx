"use client";

import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Command, PaperPlaneTilt, Plus, Stop } from "@phosphor-icons/react";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { AiCanBeWrongLine } from "./AiCanBeWrongLine";
import { CommandPalette } from "./CommandPalette";
import { fillMessageBox, textAfterClosingCommands } from "./fill-message-box";
import { useDemoAccount } from "@/components/demo/DemoAccountContext";
import { DemoPrivacyNotice } from "@/components/demo/DemoPrivacyNotice";
import { MAX_CHAT_ATTACHMENTS, chatRoleCanAttachFiles, type ChatRole, type SlashCommand } from "@/lib/chat/commands";

/**
 * What the chat upload route accepts (`validateFile` in src/lib/storage.ts,
 * which cannot be imported into a client bundle). ChatInput.test.tsx fails
 * if the two lists drift apart.
 */
const CHAT_UPLOAD_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/gif"];
const CHAT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_UPLOAD_ACCEPT = CHAT_UPLOAD_TYPES.join(",");

const PICK_A_FILE = "Pick a PDF, JPG, PNG or GIF file.";

/** Why the server would refuse this file, in words a student can act on; null if it would not. */
export function uploadProblemFor(file: { size: number; type: string }): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) return `This file is empty. ${PICK_A_FILE}`;
  if (file.size > CHAT_UPLOAD_MAX_BYTES) return "This file is too big. Pick a file smaller than 10 MB.";
  if (!CHAT_UPLOAD_TYPES.includes(file.type)) return `Sage cannot open this kind of file. ${PICK_A_FILE}`;
  return null;
}

/** The upload failed on the server or on the way there; `status` is null when no answer came back. */
export function uploadFailureMessage(status: number | null): string {
  // The upload route allows 20 files per rolling hour (src/app/api/chat/upload/route.ts).
  if (status === 429) return "You sent a lot of files this hour. Try again in one hour.";
  if (status !== null && status >= 400 && status < 500) {
    return `This file did not upload. ${PICK_A_FILE} Keep it under 10 MB, then try again.`;
  }
  return "This file did not upload. Check that you are online, then try again.";
}

/** A failed upload, read out by screen readers and wrapped to fit a 375px screen. */
export function UploadError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="mb-2 flex items-start gap-2 min-w-0 break-words rounded-xl border border-[var(--chat-error-border)] bg-[var(--chat-error-bg)] px-3 py-2 text-sm text-[var(--chat-error-text)]"
    >
      <WarningCircle size={20} weight="bold" aria-hidden="true" className="shrink-0" />
      <span className="min-w-0">{message}</span>
    </p>
  );
}

/**
 * Ends Sage's answer. Neutral colors: stopping is the student's choice, not
 * an error. The visible word is the button's name. Until the chat arms it
 * (stopArmed in wait-and-stop.ts) it is aria-disabled and drawn dimmed with
 * no hover change, since a phone shows no wait cursor. A press still goes to
 * the chat, whose gate (send-abort.ts) ignores a second tap on Send and
 * holds a later press until the stream's first event, so the 988 help is
 * not lost.
 */
export function StopButton({ onStop, armed = false }: { onStop: () => void; armed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onStop}
      aria-disabled={armed ? undefined : true}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--chat-panel-border)] bg-[var(--chat-panel-bg)] px-4 text-sm font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-interactive)] aria-disabled:cursor-wait aria-disabled:opacity-70 aria-disabled:hover:bg-[var(--chat-panel-bg)]"
    >
      <Stop size={16} weight="fill" aria-hidden="true" />
      <span>Stop</span>
    </button>
  );
}

/** What the chat may do with the message box. */
export interface MessageBoxHandle {
  focus(): void;
  /** Puts text in the box for the user to finish; it is not sent. */
  fill(text: string): void;
}

interface ChatInputProps {
  onSend: (message: string, attachmentIds?: string[]) => void;
  disabled?: boolean;
  compact?: boolean;
  role?: ChatRole;
  /** Text placed in the box on mount. It is only sent when the user presses Send. */
  initialMessage?: string;
  /** Lets the chat put focus in the message box, such as after Try again. */
  messageBoxRef?: Ref<MessageBoxHandle>;
  /** While Sage answers (`disabled`), a Stop button takes Send's place. */
  onStop?: () => void;
  /** Stop does something only once the chat arms it (wait-and-stop.ts). */
  stopArmed?: boolean;
}

export default function ChatInput({ onSend, disabled, compact, role = "student", initialMessage, messageBoxRef, onStop, stopArmed = false }: ChatInputProps) {
  const canAttachFiles = chatRoleCanAttachFiles(role);
  const [message, setMessage] = useState(initialMessage ?? "");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [serverCommands, setServerCommands] = useState<SlashCommand[] | undefined>();
  const [focused, setFocused] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<{ id: string; filename: string }[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  /** Grows the box to its text, up to 160px (a phone caps it lower in CSS). Typing, prefills and fills share it. */
  const fitToText = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevDisabledRef = useRef(disabled);
  const commandListboxId = useId();
  const reduce = useReducedMotion();
  const demoAccount = useDemoAccount();

  useEffect(() => {
    if (prevDisabledRef.current && !disabled) {
      textareaRef.current?.focus();
    }
    prevDisabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    // Grow the box to fit prefilled text so the user can read all of it before Send.
    if (initialMessage) fitToText();
  }, [initialMessage, fitToText]);

  useEffect(() => {
    // On a phone the command list sits in the page above the box (SH3), so keep the box in view as it opens.
    if (paletteOpen) requestAnimationFrame(() => textareaRef.current?.scrollIntoView({ block: "nearest" }));
  }, [paletteOpen]);

  useEffect(() => {
    let cancelled = false;

    async function loadServerCommands() {
      try {
        const res = await fetch("/api/chat/slash-commands", { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json() as {
          agentEnabled?: boolean;
          commands?: Array<{
            name: string;
            label: string;
            description: string;
            argHint?: string;
            requiresArg?: boolean;
          }>;
        };
        if (cancelled) return;
        if (!data.agentEnabled || !data.commands?.length) {
          setServerCommands(undefined);
          return;
        }
        setServerCommands(
          data.commands.map((command) => {
            const slash = command.name.startsWith("/") ? command.name : `/${command.name}`;
            return {
              slash,
              label: command.label,
              description: command.description,
              prefill: command.requiresArg ? `${slash} ` : slash,
              roles: [role],
            };
          }),
        );
      } catch {
        if (!cancelled) setServerCommands(undefined);
      }
    }

    void loadServerCommands();
    return () => {
      cancelled = true;
    };
  }, [role]);

  const handleSubmit = useCallback(() => {
    const trimmed = message.trim();
    if ((!trimmed && attachments.length === 0) || disabled) return;
    onSend(
      trimmed || "I attached a file for you.",
      attachments.length > 0 ? attachments.map((attachment) => attachment.id) : undefined,
    );
    setMessage("");
    setAttachments([]);
    setUploadStatus(null);
    setUploadError(null);
    setPaletteOpen(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }
  }, [message, attachments, disabled, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // When palette is open, let it handle Enter/Arrow/Escape via its own listener.
    if (paletteOpen && (e.key === "Enter" || e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Escape")) {
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };


  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    setMessage(next);
    setPaletteOpen(next.startsWith("/") && !next.includes(" "));
  };

  const handleSelectCommand = useCallback(
    (command: { prefill: string }) => {
      setPaletteOpen(false);
      fillMessageBox(textareaRef.current, command.prefill, setMessage, fitToText);
    },
    [fitToText],
  );

  // Hands the same box to the chat, which focuses it after Try again and
  // fills it from a starter chip the way a slash command does.
  useImperativeHandle(
    messageBoxRef,
    () => ({
      focus: () => textareaRef.current?.focus(),
      fill: (text: string) => handleSelectCommand({ prefill: text }),
    }),
    [handleSelectCommand],
  );

  const handleCommandButton = useCallback(() => {
    if (disabled) return;
    setMessage((current) => {
      const next = current.trim().length === 0 ? "/" : current;
      setPaletteOpen(next.startsWith("/") && !next.includes(" "));
      return next;
    });
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [disabled]);

  const handleFileButton = useCallback(() => {
    if (disabled || uploading) return;
    if (attachments.length >= MAX_CHAT_ATTACHMENTS) {
      setUploadError(`You can send ${MAX_CHAT_ATTACHMENTS} files in one message. Send these first, or remove one.`);
      return;
    }
    fileInputRef.current?.click();
  }, [disabled, uploading, attachments.length]);

  const handleFileChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file || disabled) return;

      setUploadError(null);
      const problem = uploadProblemFor(file);
      if (problem) {
        setUploadStatus(null);
        setUploadError(problem);
        return;
      }
      setUploading(true);
      setUploadStatus(`Uploading ${file.name}...`);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/chat/upload", {
          method: "POST",
          body: formData,
          credentials: "include",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setUploadStatus(null);
          setUploadError(uploadFailureMessage(res.status));
          return;
        }

        const filename = data?.data?.filename || file.name;
        setAttachments((current) => [
          ...current,
          { id: data.data.fileUploadId as string, filename },
        ]);
        setUploadStatus(`${filename} is attached. Send your message and Sage will see it.`);
        requestAnimationFrame(() => textareaRef.current?.focus());
      } catch (error) {
        console.error("Chat upload failed:", error instanceof Error ? error.name : "Unknown error");
        setUploadStatus(null);
        setUploadError(uploadFailureMessage(null));
      } finally {
        setUploading(false);
      }
    },
    [disabled],
  );

  const removeAttachment = useCallback((id: string, filename: string) => {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
    setUploadError(null);
    // A file still uploading keeps its own line.
    if (!uploading) setUploadStatus(`${filename} was removed.`);
  }, [uploading]);

  const canSend = message.trim().length > 0 || attachments.length > 0;

  return (
    // chat-composer-area: a hook for globals.css's no-:has() phone fallback only; it carries no style of its own.
    <div className={compact ? "p-2" : "chat-composer-area px-1 pb-1 pt-1 sm:px-4 sm:pb-4"}>
      <div className={compact ? "" : "mx-auto max-w-3xl"}>
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((attachment) => (
              <span
                key={attachment.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--chat-panel-border)] bg-[var(--chat-panel-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-strong)]"
              >
                <span className="max-w-40 truncate">{attachment.filename}</span>
                <button
                  type="button"
                  onClick={(event) => {
                    // Keyboard and assistive clicks lose their focus target when this button
                    // disappears. A pointer tap should not bring up the phone keyboard.
                    if (event.detail === 0) textareaRef.current?.focus();
                    removeAttachment(attachment.id, attachment.filename);
                  }}
                  aria-label={`Remove attachment ${attachment.filename}`}
                  className="-my-3.5 -mr-3 inline-flex size-11 items-center justify-center text-[var(--ink-faint)] hover:text-[var(--badge-error-text)]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {uploadError && <UploadError message={uploadError} />}
        {/* A phone has one row for the box and its buttons, so upload news goes above it (SH3). */}
        {/* Always in the page and empty when idle, so a screen reader announces each change (SH3). */}
        <p role="status" className="px-1 text-xs text-[var(--ink-muted)] not-empty:mb-1 md:hidden">{uploadStatus ?? ""}</p>
        <input
          ref={fileInputRef}
          type="file"
          accept={CHAT_UPLOAD_ACCEPT}
          className="hidden"
          onChange={handleFileChange}
          aria-label="Upload file"
          aria-hidden="true"
          tabIndex={-1}
        />
        <div
          className={[
            // On a phone the box, Upload and Send share one row (SH3); the button row's own box steps aside.
            // The buttons move under the box, as one group, only when the box would be narrower than 8rem.
            "relative flex flex-col overflow-visible rounded-2xl border bg-[var(--chat-panel-bg)] max-md:flex-row max-md:flex-wrap max-md:items-end max-md:justify-end max-md:gap-1 max-md:pb-1 max-md:pr-1",
            "shadow-[0_8px_28px_rgba(0,19,63,0.08)] transition-[box-shadow,border-color] duration-200",
            focused
              ? "border-[var(--chat-sage-mark)] shadow-[0_0_0_3px_var(--chat-composer-focus)]"
              : "border-[var(--chat-panel-border)]",
            compact ? "rounded-xl" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <CommandPalette
            listboxId={commandListboxId}
            open={paletteOpen && !disabled}
            input={message}
            role={role}
            commands={serverCommands}
            onSelect={handleSelectCommand}
            onClose={() => {
              setPaletteOpen(false);
              setMessage(textAfterClosingCommands);
              textareaRef.current?.focus();
            }}
          />

          <textarea
            ref={textareaRef}
            value={message}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onInput={fitToText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Message Sage…"
            enterKeyHint="send"
            // Read-only rather than disabled while Sage answers: a disabled
            // box drops focus to the page, and after Try again focus must
            // stay in the message box.
            readOnly={disabled}
            aria-disabled={disabled || undefined}
            rows={1}
            role="combobox"
            aria-label="Message to Sage"
            aria-autocomplete={paletteOpen ? "list" : undefined}
            aria-controls={paletteOpen ? commandListboxId : undefined}
            aria-expanded={paletteOpen}
            className={[
              "custom-scrollbar relative w-full resize-none border-0 bg-transparent text-[var(--ink-strong)] placeholder:text-[var(--ink-muted)]",
              // On a phone the box takes the row's spare width but never less than 8rem, so at large
              // text the buttons wrap under it; it is one 2.75rem line tall and stops at 6rem (three lines).
              "max-md:min-w-32 max-md:flex-1 max-md:max-h-24 max-md:min-h-11 max-md:px-3 max-md:py-2.5",
              "focus:outline-none focus:ring-0 focus-visible:outline-none aria-disabled:cursor-not-allowed overflow-y-auto",
              // The fade is here and on the other buttons, not the composer, so Stop stays full strength.
              disabled ? "opacity-75" : "",
              compact ? "min-h-[40px] px-3 pb-1 pt-2.5 text-sm" : "min-h-[3.25rem] px-4 py-3 text-[0.9375rem] leading-6",
            ].join(" ")}
          />

          <div className={["flex items-center gap-2 max-md:shrink-0 max-md:p-0", compact ? "px-2 pb-2" : "px-3 pb-2.5"].join(" ")}>
            {canAttachFiles && <button
              onClick={handleFileButton}
              disabled={disabled || uploading}
              type="button"
              title="Upload file"
              className={[
                "grid shrink-0 place-items-center rounded-full text-[var(--ink-muted)]",
                "transition-colors hover:bg-[var(--surface-interactive)] hover:text-[var(--ink-strong)]",
                "disabled:cursor-not-allowed disabled:opacity-50",
              "h-11 w-11",
              ].join(" ")}
              aria-label="Upload file"
            >
              <Plus size={compact ? 17 : 19} weight="bold" />
            </button>}

            <button
              onClick={handleCommandButton}
              disabled={disabled}
              type="button"
              title="Open Sage commands"
              className={[
                "inline-flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-semibold",
                "text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-interactive)] hover:text-[var(--ink-strong)]",
                "disabled:cursor-not-allowed disabled:opacity-50",
                // Below md, as the tab bar (SH3): a student types a slash to open the list; staff keep an icon.
                "min-h-11",
                role === "student" ? "max-md:hidden" : "max-md:min-w-11",
              ].join(" ")}
              aria-label="Open Sage commands"
            >
              <Command size={compact ? 16 : 17} weight="bold" className="max-md:hidden" />
              <span aria-hidden="true" className="text-base font-semibold md:hidden">/</span>
              {!compact && <span className="max-md:hidden">Commands</span>}
            </button>

            {/* A phone keyboard has no Shift+Enter, so the hint is for desktop only (SH3). */}
            <p className="min-w-0 flex-1 truncate text-xs text-[var(--ink-muted)] max-md:hidden">
              <span role="status">{uploadStatus ?? ""}</span>
              {!uploadStatus && (compact ? "Enter sends" : "Enter to send · Shift+Enter for a new line")}
            </p>

            {disabled && onStop ? (
              <StopButton onStop={onStop} armed={stopArmed} />
            ) : (
              <motion.button
                onClick={handleSubmit}
                disabled={disabled || !canSend}
                aria-label="Send message"
                type="button"
                title="Send"
                whileTap={reduce || disabled || !canSend ? undefined : { scale: 0.92 }}
                transition={{ type: "spring", stiffness: 500, damping: 25 }}
                className={[
                  "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors",
                  canSend && !disabled
                    ? "bg-[var(--accent-strong)] text-[var(--on-accent)] shadow-[0_8px_18px_rgba(55,181,80,0.28)] hover:opacity-95"
                    : "cursor-not-allowed bg-[var(--surface-interactive)] text-[var(--ink-muted)] shadow-none",
                ].join(" ")}
              >
                <PaperPlaneTilt size={compact ? 18 : 20} weight="fill" />
              </motion.button>
            )}
          </div>
        </div>
        <AiCanBeWrongLine showLink={Boolean(compact) && role === "student"} />
        {demoAccount === "student" && (
          <div className="mt-2 px-1">
            <DemoPrivacyNotice />
          </div>
        )}
      </div>
    </div>
  );
}
