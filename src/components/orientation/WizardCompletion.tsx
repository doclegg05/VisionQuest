"use client";

import Link from "next/link";
import { ConsentSection } from "@/components/settings/ConsentSection";

interface CompletedForm {
  title: string;
  type: "signed" | "acknowledged" | "read";
}

interface WizardCompletionProps {
  completedForms: CompletedForm[];
}

export default function WizardCompletion({ completedForms }: WizardCompletionProps) {
  return (
    <div className="mx-auto max-w-xl text-center">
      <div className="text-5xl mb-4">🎉</div>
      <h2 className="font-display text-2xl text-success">
        Orientation Complete!
      </h2>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">
        You signed all your documents and earned{" "}
        <span className="font-bold text-warning">75 XP</span>
      </p>

      <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 text-left">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)] mb-3">
          Documents Completed
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {completedForms.map((form) => (
            <div key={form.title} className="flex items-center gap-2 text-sm text-success">
              <span className="text-success">✓</span>
              <span className="truncate">{form.title}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs text-[var(--ink-muted)]">
        You can still open this page from your menu to see your documents.
      </p>

      <div className="mt-6 text-left">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)]">
          One choice before you go
        </p>
        <ConsentSection />
      </div>

      <Link href="/dashboard" className="primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm">
        Go to Home
      </Link>
    </div>
  );
}
