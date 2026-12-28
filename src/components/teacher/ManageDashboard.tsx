"use client";

import { useState } from "react";
import OrientationManager from "./OrientationManager";
import LmsManager from "./LmsManager";
import CertManager from "./CertManager";
import AuditTrail from "./AuditTrail";
import AdvisingManager from "./AdvisingManager";
import CareerManager from "./CareerManager";
import OutcomesReport from "./OutcomesReport";
import SpokesManager from "./SpokesManager";
import SpokesReport from "./SpokesReport";
import AcademicKpiReport from "./AcademicKpiReport";
import GrantKpiReport from "./GrantKpiReport";
import DocumentBrowser from "@/components/documents/DocumentBrowser";
import { JobConfigSection } from "./JobConfigSection";
import PathwayManager from "./PathwayManager";
import AiConfigPanel from "./AiConfigPanel";
import AiProviderPanel from "./AiProviderPanel";
import AiSafetyReportPanel from "./AiSafetyReportPanel";
import MonthlyKpiDashboard from "./MonthlyKpiDashboard";
import FormTemplatesList from "./forms/FormTemplatesList";
import FormResponsesReview from "./forms/FormResponsesReview";

type Tab = "orientation" | "learning" | "career" | "forms" | "reports" | "ai";

interface ManageDashboardProps {
  canViewAudit: boolean;
  canViewAiConfig: boolean;
  /** Orientation steps, SPOKES templates and certification requirements. Instructors view them. */
  canEditSharedLists: boolean;
}

const BASE_TABS: Array<{ key: Tab; label: string; icon: string }> = [
  { key: "orientation", label: "Orientation", icon: "🧭" },
  { key: "learning", label: "Learning", icon: "📚" },
  { key: "career", label: "Career", icon: "💼" },
  { key: "forms", label: "Forms", icon: "📝" },
  { key: "reports", label: "Reports", icon: "📊" },
];
const AI_TAB = { key: "ai" as Tab, label: "AI", icon: "🤖" };

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-4 border-b border-[var(--border)] pb-2 text-lg font-semibold text-[var(--ink-strong)]">
      {children}
    </h3>
  );
}

export default function ManageDashboard({ canViewAudit, canViewAiConfig, canEditSharedLists }: ManageDashboardProps) {
  const [tab, setTab] = useState<Tab>("orientation");
  const tabs = canViewAiConfig ? [...BASE_TABS, AI_TAB] : BASE_TABS;

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-1 rounded-xl theme-segmented p-1">
        {tabs.map((tabOption) => (
          <button
            key={tabOption.key}
            onClick={() => setTab(tabOption.key)}
            className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
              tab === tabOption.key
                ? "bg-[var(--surface-raised)] text-[var(--ink-strong)] shadow-sm"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-strong)]"
            }`}
          >
            <span className="mr-1.5">{tabOption.icon}</span>
            {tabOption.label}
          </button>
        ))}
      </div>

      {tab === "orientation" && (
        <div className="space-y-8">
          <section>
            <SectionHeading>Orientation</SectionHeading>
            <OrientationManager canEdit={canEditSharedLists} />
          </section>
          <section>
            <SectionHeading>SPOKES</SectionHeading>
            <SpokesManager canEdit={canEditSharedLists} />
          </section>
        </div>
      )}

      {tab === "learning" && (
        <div className="space-y-8">
          <section>
            <SectionHeading>Pathways</SectionHeading>
            <PathwayManager />
          </section>
          <section>
            <SectionHeading>Courses</SectionHeading>
            <LmsManager />
          </section>
          <section>
            <SectionHeading>Certifications</SectionHeading>
            <CertManager canEdit={canEditSharedLists} />
          </section>
          <section>
            <SectionHeading>Documents</SectionHeading>
            <DocumentBrowser />
          </section>
        </div>
      )}

      {tab === "career" && (
        <div className="space-y-8">
          <section>
            <SectionHeading>Career</SectionHeading>
            <CareerManager />
          </section>
          <section>
            <SectionHeading>Advising</SectionHeading>
            <AdvisingManager />
          </section>
          <section>
            <SectionHeading>Job Board</SectionHeading>
            <JobConfigSection />
          </section>
        </div>
      )}

      {tab === "forms" && (
        <div className="space-y-8">
          <section>
            <SectionHeading>Templates</SectionHeading>
            <FormTemplatesList />
          </section>
          <section>
            <SectionHeading>Responses</SectionHeading>
            <FormResponsesReview />
          </section>
        </div>
      )}

      {tab === "reports" && (
        <div className="space-y-8">
          <section>
            <SectionHeading>Monthly KPI Dashboard</SectionHeading>
            <MonthlyKpiDashboard />
          </section>
          <section>
            <SectionHeading>Outcomes Report</SectionHeading>
            <OutcomesReport />
          </section>
          <section>
            <SectionHeading>SPOKES Report</SectionHeading>
            <SpokesReport />
          </section>
          <section>
            <SectionHeading>Academic KPI Report</SectionHeading>
            <AcademicKpiReport />
          </section>
          <section>
            <SectionHeading>Grant KPI Report</SectionHeading>
            <GrantKpiReport />
          </section>
          {canViewAudit && (
            <section>
              <SectionHeading>Audit Trail</SectionHeading>
              <AuditTrail />
            </section>
          )}
        </div>
      )}

      {tab === "ai" && canViewAiConfig && (
        <div className="space-y-8">
          <section>
            <SectionHeading>AI Safety Audit</SectionHeading>
            <AiSafetyReportPanel />
          </section>
          <section>
            <SectionHeading>AI Provider</SectionHeading>
            <AiProviderPanel />
          </section>
          <section>
            <SectionHeading>AI Configuration</SectionHeading>
            <AiConfigPanel />
          </section>
        </div>
      )}
    </div>
  );
}
