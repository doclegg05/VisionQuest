import { getFormById, hasDownloadableFormDocument, type SpokesForm } from "@/lib/spokes/forms";

interface OrientationStepDefinition {
  aliases: string[];
  formIds?: string[];
  note?: string;
}

export interface OrientationStepDetail {
  forms: SpokesForm[];
  note: string | null;
}

function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(label: string): string[] {
  return normalizeLabel(label)
    .split(" ")
    .filter(Boolean);
}

function includesAllWords(label: string, requiredWords: string[]): boolean {
  const normalized = normalizeLabel(label);
  return requiredWords.every((word) => normalized.includes(word));
}

const STEP_DEFINITIONS: OrientationStepDefinition[] = [
  {
    aliases: [
      "program overview and facility tour",
      "program overview",
      "facility tour",
      "welcome activity",
      "orientation overview",
    ],
    formIds: ["orientation-guide", "welcome-letter"],
    note: "Use the orientation checklist and welcome letter as the guide for the walkthrough.",
  },
  {
    aliases: [
      "review rights and responsibilities",
      "rights and responsibilities",
      "student rights and responsibilities",
    ],
    // The Non-Discrimination Notice is signed in this step too (owner call,
    // 2026-10-19). The seeded checklist has no item of its own for it, so
    // without this mapping no wizard step asks for its signature.
    formIds: ["rights-responsibilities", "non-discrimination"],
  },
  {
    aliases: [
      "review code of conduct and dress code",
      "dress code",
      "code of conduct",
      "dress code policy",
    ],
    formIds: ["dress-code"],
  },
  {
    aliases: [
      "review attendance class closing policy",
      "attendance policy",
      "attendance and closing policy",
      "class closing policy",
      "attendance contract",
    ],
    formIds: ["attendance-contract"],
  },
  {
    aliases: [
      "review daily sign in sheet",
      "daily sign in sheet",
      "sign in sheet",
      "attendance sign in",
    ],
    formIds: ["sign-in-sheet"],
    note: "This is usually reviewed with your instructor and tracked by the class rather than uploaded by students.",
  },
  {
    aliases: [
      "review class schedule holidays observed",
      "class schedule",
      "holidays observed",
      "holiday schedule",
    ],
    note: "Review the class schedule and holiday calendar provided by your instructor. There is no standard program PDF attached to this step.",
  },
  {
    aliases: [
      "complete spokes student profile",
      "student profile",
      "complete student profile",
    ],
    formIds: ["student-profile"],
  },
  {
    aliases: [
      "sign personal attendance contract",
      "personal attendance contract",
    ],
    formIds: ["attendance-contract"],
  },
  {
    aliases: [
      "sign authorization for release of information",
      "authorization for release of information",
      "release of information",
      "sign release information",
      "release information",
    ],
    formIds: ["auth-release", "dohs-release", "ai-data-consent"],
    note: "Collect the general release, DoHS release, and AI data consent together during intake.",
  },
  {
    aliases: [
      "complete media release form",
      "media release form",
      "media release",
    ],
    formIds: ["media-release"],
  },
  {
    aliases: [
      "sign technology acceptable use policy",
      "technology acceptable use policy",
      "acceptable use policy",
      "technology use policy",
    ],
    formIds: ["tech-acceptable-use"],
  },
  {
    aliases: [
      "complete dohs participant time sheet",
      "participant time sheet",
      "time sheet",
      "timesheet",
      "dfa ts 12",
    ],
    formIds: ["dfa-ts-12"],
  },
  {
    aliases: [
      "complete learning needs screening",
      "learning needs screening",
      "learning needs screener",
      "learning needs",
    ],
    formIds: ["learning-needs"],
    note: "If your class uses a paper screener, upload the completed copy here after it is signed or reviewed.",
  },
  {
    aliases: [
      "document disability accommodations",
      "disability accommodations",
      "accommodations",
    ],
    note: "Complete this with your instructor and case manager if accommodations are needed. Upload signed accommodation paperwork only if your program requires it.",
  },
  {
    aliases: [
      "complete tabe locator assessment",
      "tabe locator",
      "locator assessment",
    ],
    note: "The TABE Locator is completed in the assessment system with your instructor. No standard PDF is attached.",
  },
  {
    aliases: [
      "complete tabe entry assessment",
      "tabe entry assessment",
      "tabe assessment",
    ],
    note: "The TABE entry assessment is completed in the assessment system with your instructor. No standard PDF is attached.",
  },
  {
    aliases: [
      "complete education and career plan",
      "education and career plan",
      "career plan",
    ],
    formIds: ["education-career-plan"],
  },
  {
    aliases: [
      "complete career interest assessment",
      "career interest assessment",
      "career assessment",
      "interest assessment",
    ],
    note: "This is usually completed in an assessment platform or instructor-led activity. No standard PDF is attached.",
  },
  {
    aliases: [
      "private student interview",
      "student interview",
      "private interview",
    ],
    note: "Meet one-on-one with your instructor to review results, barriers, and next steps. No PDF is required for this conversation.",
  },
  {
    aliases: [
      "confirm attendance schedule",
      "attendance schedule",
      "confirm schedule",
    ],
    formIds: ["attendance-contract"],
    note: "Use the attendance contract to confirm the agreed schedule and commitment.",
  },
  {
    aliases: [
      "review employment portfolio checklist",
      "employment portfolio checklist",
      "portfolio checklist",
    ],
    formIds: ["portfolio-checklist"],
  },
  {
    aliases: [
      "review spokes module record",
      "spokes module record",
      "module record",
      "rubric record",
    ],
    formIds: ["spokes-module-record"],
    note: "This is a tracking document that students usually review rather than upload.",
  },
  {
    aliases: [
      "review ready to work attendance verification",
      "ready to work attendance verification",
      "ready to work",
      "attendance verification",
    ],
    formIds: ["rtw-attendance"],
    note: "This is a certification tracking form that is usually maintained by staff.",
  },
  {
    aliases: [
      "set up your sage profile",
      "sage profile",
      "set up sage",
    ],
    note: "Complete this step directly in VisionQuest with your instructor. No PDF is attached.",
  },
];

/**
 * FS10: every form some orientation step names. While orientation waits on an
 * instructor, the form routes serve these and no others
 * (src/lib/orientation-gate-forms.ts).
 */
export const ORIENTATION_STEP_FORM_IDS: ReadonlySet<string> = new Set(
  STEP_DEFINITIONS.flatMap((definition) => definition.formIds ?? []),
);

function buildDetail(definition: OrientationStepDefinition | undefined): OrientationStepDetail {
  const forms = (definition?.formIds ?? [])
    .map((formId) => getFormById(formId))
    .filter((form): form is SpokesForm => !!form);

  return {
    forms,
    note: definition?.note ?? null,
  };
}

function findByAlias(itemLabel: string): OrientationStepDefinition | undefined {
  const normalized = normalizeLabel(itemLabel);

  return STEP_DEFINITIONS.find((definition) =>
    definition.aliases.some((alias) => normalizeLabel(alias) === normalized || normalized.includes(normalizeLabel(alias))),
  );
}

function findByKeywordHeuristics(itemLabel: string): OrientationStepDefinition | undefined {
  if (includesAllWords(itemLabel, ["attendance"]) && (includesAllWords(itemLabel, ["policy"]) || includesAllWords(itemLabel, ["contract"]) || includesAllWords(itemLabel, ["closing"]))) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("attendance-contract"));
  }

  if (includesAllWords(itemLabel, ["release", "information"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("dohs-release"));
  }

  if (includesAllWords(itemLabel, ["rights", "responsibil"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("rights-responsibilities"));
  }

  if (includesAllWords(itemLabel, ["dress", "code"]) || (includesAllWords(itemLabel, ["conduct"]) && includesAllWords(itemLabel, ["dress"]))) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("dress-code"));
  }

  if (includesAllWords(itemLabel, ["student", "profile"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("student-profile"));
  }

  if (includesAllWords(itemLabel, ["media", "release"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("media-release"));
  }

  if ((includesAllWords(itemLabel, ["technology"]) || includesAllWords(itemLabel, ["tech"])) && (includesAllWords(itemLabel, ["acceptable"]) || includesAllWords(itemLabel, ["use"]))) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("tech-acceptable-use"));
  }

  if (includesAllWords(itemLabel, ["time", "sheet"]) || includesAllWords(itemLabel, ["timesheet"]) || includesAllWords(itemLabel, ["dfa", "ts", "12"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("dfa-ts-12"));
  }

  if (includesAllWords(itemLabel, ["sign", "in"]) && includesAllWords(itemLabel, ["sheet"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("sign-in-sheet"));
  }

  if (includesAllWords(itemLabel, ["learning", "needs"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("learning-needs"));
  }

  if (includesAllWords(itemLabel, ["career", "plan"]) || includesAllWords(itemLabel, ["education", "career", "plan"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("education-career-plan"));
  }

  if (includesAllWords(itemLabel, ["portfolio", "checklist"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("portfolio-checklist"));
  }

  if (includesAllWords(itemLabel, ["module", "record"])) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("spokes-module-record"));
  }

  if (includesAllWords(itemLabel, ["ready", "work"]) || (includesAllWords(itemLabel, ["attendance", "verification"]) && includesAllWords(itemLabel, ["certification"]))) {
    return STEP_DEFINITIONS.find((definition) => definition.formIds?.includes("rtw-attendance"));
  }

  return undefined;
}

/**
 * FS10: "Set up your Sage profile" cannot be done while orientation is locked,
 * because Sage and Goals open only after the instructor approves it. Until the
 * owner decides whether to move or drop the step, a locked student reads these
 * words in place of the seeded ones. Nothing stored changes, and the rule
 * keys on the seeded text: an instructor who writes their own description
 * gets their own words back.
 */
export const SAGE_PROFILE_SEEDED_DESCRIPTION =
  "Introduce yourself to Sage, your AI career coach, and set your initial goals.";
export const SAGE_PROFILE_LOCKED_DESCRIPTION =
  "You will meet Sage, your AI coach, after your instructor approves your orientation. Tap Mark done to say you read this.";

function isSageProfileStep(itemLabel: string): boolean {
  return findByAlias(itemLabel)?.aliases.includes("set up your sage profile") ?? false;
}

/** What a student reads above a step an instructor sent back. */
export const STEP_SENT_BACK_NOTE = "Your instructor asked you to redo this step.";

/** The same, for the Sage profile step while locked: it cannot be redone until approval. */
export const SAGE_PROFILE_LOCKED_SENT_BACK_NOTE =
  "Your instructor sent this back. Ask them what they need. You can meet Sage after your orientation is approved.";

/** The line above a sent-back step, given whether orientation is locked. */
export function studentSentBackNote(itemLabel: string, locked: boolean): string {
  return locked && isSageProfileStep(itemLabel) ? SAGE_PROFILE_LOCKED_SENT_BACK_NOTE : STEP_SENT_BACK_NOTE;
}

/** The description a student reads for an orientation step, given whether orientation is locked. */
export function studentStepDescription(itemLabel: string, description: string | null, locked: boolean): string | null {
  const seeded = description === null || description.trim() === "" || description.trim() === SAGE_PROFILE_SEEDED_DESCRIPTION;
  if (locked && seeded && isSageProfileStep(itemLabel)) return SAGE_PROFILE_LOCKED_DESCRIPTION;
  return description;
}

export function getOrientationStepDetail(itemLabel: string): OrientationStepDetail {
  const tokens = tokenize(itemLabel);
  if (tokens.length === 0) {
    return { forms: [], note: null };
  }

  const definition =
    findByAlias(itemLabel)
    ?? findByKeywordHeuristics(itemLabel);

  return buildDetail(definition);
}

// ---------------------------------------------------------------------------
// Signature-requirement classification
//
// Mirrors the orientation wizard's step typing (`classifyStep` in
// OrientationWizard.tsx): a form produces a `sign` step only when it is not
// the in-browser Student Profile, has a downloadable document, and is flagged
// `requiresSignature`. Forms that require a signature but have no digital
// document (e.g. ai-data-consent) surface in the wizard as paper "no-pdf"
// steps, so they do not count here.
//
// Used by the POST /api/orientation guard so students can never mark a
// signature-required item complete via a bare "I've read this"
// acknowledgement (P0-1 compliance fix).
// ---------------------------------------------------------------------------

/** True when this form is completed as a `sign` wizard step (SignaturePad → /api/forms/sign). */
export function formRequiresSignatureStep(form: SpokesForm): boolean {
  if (form.id === "student-profile") return false;
  if (!hasDownloadableFormDocument(form)) return false;
  return form.requiresSignature;
}

/** The subset of an orientation item's mapped forms that must be signed. */
export function getSignatureRequiredForms(itemLabel: string): SpokesForm[] {
  return getOrientationStepDetail(itemLabel).forms.filter(formRequiresSignatureStep);
}

/** True when completing this orientation item requires at least one signature. */
export function isSignatureRequiredItem(itemLabel: string): boolean {
  return getSignatureRequiredForms(itemLabel).length > 0;
}

// ---------------------------------------------------------------------------
// Verification-requirement classification (P1-1)
//
// Mirrors the wizard's step derivation (`deriveSteps` + `classifyStep` in
// OrientationWizard.tsx): an item with NO mapped forms renders as a single
// `instructor-led` step, and a mapped form without a downloadable document
// (other than the in-browser Student Profile) renders as a paper `no-pdf`
// step. Both are honor-system claims — real program milestones (TABE
// assessments, screenings, private interviews) completed away from the app —
// so a student marking them done only records a "pending" verification claim
// that the assigned instructor confirms or declines.
// ---------------------------------------------------------------------------

/** True when this item's wizard steps include an instructor-led or no-pdf step. */
export function isVerificationRequiredItem(itemLabel: string): boolean {
  const detail = getOrientationStepDetail(itemLabel);
  if (detail.forms.length === 0) return true;
  return detail.forms.some(
    (form) => form.id !== "student-profile" && !hasDownloadableFormDocument(form),
  );
}
