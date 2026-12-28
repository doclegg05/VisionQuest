import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import spokesPalette from "./eslint-rules/spokes-palette.mjs";

// Selectors that apply to every linted file. ESLint flat config replaces a
// rule's options wholesale when a later block sets the same rule, so any
// files-scoped block that adds a selector must spread these too, or it would
// silently drop them for the files it matches.
const restrictedSyntaxEverywhere = [
  // Guard against hardcoded light-mode navy RGBA values that become invisible
  // in dark mode. Use theme tokens from globals.css (var(--border),
  // var(--surface-muted), var(--shadow-card), etc.). Decorative gradients on
  // always-dark surfaces may disable with a targeted eslint-disable-next-line.
  {
    selector: "Literal[value=/rgba\\(\\s*(?:18\\s*,\\s*38\\s*,\\s*63|16\\s*,\\s*37\\s*,\\s*62)\\s*,/]",
    message:
      "Hardcoded navy rgba() is not dark-mode safe. Use theme tokens (var(--border), var(--surface-muted), var(--shadow-card), etc.) from globals.css.",
  },
  {
    selector: "TemplateElement[value.raw=/rgba\\(\\s*(?:18\\s*,\\s*38\\s*,\\s*63|16\\s*,\\s*37\\s*,\\s*62)\\s*,/]",
    message:
      "Hardcoded navy rgba() is not dark-mode safe. Use theme tokens from globals.css.",
  },
  // Students are TANF/SNAP recipients; server logs carry no student
  // identifier at any level (.claude/rules/security.md, Data Privacy).
  // Log studentLogKey(id) from src/lib/log-keys.ts when a failure needs to
  // be correlated, and redactContactInfo() for provider error text.
  //
  // homeZip / childcareHours / workProfile joined the list with
  // StudentWorkProfile (Match & Connect Phase 2): a home ZIP beside a class
  // roster is close to an address, and a childcare note is the student's own
  // words about their household.
  //
  // Phase 4 adds the Connection identifiers. `connectionId` resolves to one
  // student's disclosure record; `token` and `employerTokenHash` are a live
  // capability URL for a stranger and its lookup key; `contactEmail` is a
  // third party's address (which SMTP errors quote back — see
  // redactContactInfo); `candidateName` is the student's own name, abbreviated
  // but still theirs.
  //
  // destination / toNumber / fromNumber / smsTo / phone joined with the SMS
  // layer (Phase 5). `destination` is the name the NotificationPreference
  // column uses, so it is what a log line would naturally be called — and a
  // phone number is the one identifier in this system that reaches a person
  // directly, without anyone needing database access first.
  {
    selector:
      "CallExpression[callee.object.name='logger'] Property[key.name=/^(studentId|targetStudentId|subjectId|userId|studentEmail|phoneNumber|homeZip|childcareHours|workProfile|connectionId|token|employerTokenHash|contactEmail|candidateName|destination|toNumber|fromNumber|smsTo|phone)$/]",
    message:
      "No student identifier in server logs. Use studentLogKey(studentId) from @/lib/log-keys for a correlation key, or drop the field.",
  },
  {
    selector:
      "CallExpression[callee.object.name='logger'] Property[shorthand=false][value.name=/^(studentId|targetStudentId|subjectId)$/]",
    message:
      "No student identifier in server logs, even under a different key. Use studentLogKey(studentId) from @/lib/log-keys.",
  },
  // Every storage key starts with the student's id (generateStorageKey), and an
  // archive's holds it too.
  {
    selector:
      "CallExpression[callee.object.name='logger'] Property:matches([key.name='storageKey'], [value.name='storageKey'], [value.property.name='storageKey'])",
    message:
      "No storage key in server logs: it holds the student's id. Log the file's own id, or path.basename(storageKey) when no row is left to look up.",
  },
  // An Error message or an `error:` field interpolating a student id reaches
  // BackgroundJob.error and the job runner's log line, outside the logger
  // selectors above (review F59, 2026-09-01). Both the bare identifier and
  // the `x.studentId` member form are matched.
  {
    selector:
      "NewExpression[callee.name='Error'] > TemplateLiteral > :matches(Identifier[name=/^(studentId|targetStudentId)$/], MemberExpression[property.name=/^(studentId|targetStudentId)$/])",
    message:
      "No student identifier in an Error message; it reaches logs and BackgroundJob.error. Use studentLogKey(studentId) from @/lib/log-keys.",
  },
  {
    selector:
      "Property[key.name='error'] > TemplateLiteral > :matches(Identifier[name=/^(studentId|targetStudentId)$/], MemberExpression[property.name=/^(studentId|targetStudentId)$/])",
    message:
      "No student identifier in an error string; it reaches logs and BackgroundJob.error. Use studentLogKey(studentId) from @/lib/log-keys.",
  },
];

// syncStudentAlerts rebuilds the instructor's queue: dozens of RLS-wrapped
// queries plus a transaction over every alert row the student has. A student
// waited ~45 s on "Submitting..." for it on 2026-09-07 because a route awaited
// it, then tapped 13 more times. Student-facing write routes hand it to
// deferPerStudent (src/lib/after-response.ts) instead. Awaiting a wrapper whose
// argument calls it (afterWrite, Promise.all) counts too. Staff routes are
// outside the block; a staff path inside a mixed route awaits it on purpose
// behind an eslint-disable line that says so.
const AWAITED_ALERT_SYNC_MESSAGE =
  "A student's response must not wait on the instructor's alert bookkeeping. Use deferPerStudent(studentId, { surface, effect: \"syncStudentAlerts\" }, () => syncStudentAlerts(studentId)) from @/lib/after-response.";
const SYNC_CALL = ":matches([callee.name='syncStudentAlerts'], [callee.property.name='syncStudentAlerts'])";
// A returned promise counts as awaited: the auth wrappers await what a
// handler returns, so the response waits on it just the same.
const awaitedAlertSync = [
  `AwaitExpression > CallExpression${SYNC_CALL}`,
  `AwaitExpression > CallExpression:has(CallExpression${SYNC_CALL})`,
  `ReturnStatement > CallExpression${SYNC_CALL}`,
  `ReturnStatement > CallExpression:has(CallExpression${SYNC_CALL})`,
].map((selector) => ({ selector, message: AWAITED_ALERT_SYNC_MESSAGE }));

// StudentAlert is the staff intervention queue, and the RLS policy admits a
// student's own rows, including the wellbeing crisis card (review finding F3,
// 2026-09-01). Student-facing code reads it only through
// src/lib/student-alerts.ts, which owns the type allowlist. Any object is
// matched, so an aliased client is caught as well as `prisma`. The relation
// form (select: { alerts: ... }) is deliberately not restricted: a key-name
// selector would false-positive on unrelated `alerts` properties.
const studentAlertDirectRead = {
  selector: "MemberExpression[property.name='studentAlert']",
  message:
    "Student-facing code must not read StudentAlert directly; the table is the staff queue and RLS admits the student's own rows. Use listStudentVisibleAlerts / countStudentVisibleAlerts from src/lib/student-alerts.ts, the only sanctioned reader for student surfaces.",
};

// OpenRouter is an eval-only provider. Its data agreement does not cover
// education records, so real student data must never reach it
// (docs/superpowers/specs/2026-10-13-openrouter-test-bench-design.md).
// The runtime check in OpenRouterProvider (assertNotAppServer) is the backstop;
// these rules catch the import early. The regexes are unanchored so suffixed
// specifiers (".js", "?raw", a trailing slash) still match, and the second
// pattern stops app code re-exporting the eval chokepoint or the Jev client.
// Flat config REPLACES a rule's options when two blocks set it for the same
// file, so every block that sets no-restricted-imports or no-restricted-syntax
// under src/ must include these too.
const OPENROUTER_EVAL_ONLY_MESSAGE =
  "OpenRouter is for evals and benchmarks on synthetic data only. Real student data must never reach OpenRouter. See docs/runbooks/openrouter-test-bench.md.";

const openRouterEvalOnlyPatterns = [
  { regex: "openrouter-(embedding-)?provider", message: OPENROUTER_EVAL_ONLY_MESSAGE },
  { regex: "(^|/)scripts/(lib/sage-eval-provider|bench/suites/)", message: OPENROUTER_EVAL_ONLY_MESSAGE },
];

// no-restricted-imports never sees `import()`, so dynamic imports need a
// syntax rule of their own.
const openRouterDynamicImport = {
  selector: "ImportExpression[source.value=/openrouter-(embedding-)?provider|scripts\\/(lib\\/sage-eval-provider|bench\\/suites\\/)/]",
  message: OPENROUTER_EVAL_ONLY_MESSAGE,
};

// require() is a call, not an import, so it needs its own selector.
const openRouterRequire = {
  selector: "CallExpression[callee.name='require'][arguments.0.value=/openrouter-(embedding-)?provider|scripts\\/(lib\\/sage-eval-provider|bench\\/suites\\/)/]",
  message: OPENROUTER_EVAL_ONLY_MESSAGE,
};

const openRouterSyntax = [openRouterDynamicImport, openRouterRequire];

// A caught error's text is not safe to log. Prisma messages echo the failed
// call's arguments, so an alertKey or a where clause puts a student id in the
// log line, and the key-name selectors above cannot see inside a message. Log
// errorForLog(error) from src/lib/log-error.ts, which keeps the error's name
// and code (security audit on PR #240, 2026-10-15; all of src/ since the
// follow-up). A catch whose try block calls only a mail or SMS provider may
// add providerErrorText(error) from src/lib/log-redaction.ts.
const RAW_ERROR_TEXT_MESSAGE =
  "No raw error text in server logs: Prisma messages quote query arguments, including student ids. Log { error: errorForLog(error) } from @/lib/log-error.";
// The raw error object is no better than its message: the logger runs
// JSON.stringify on the entry, which drops `message` but keeps Prisma's
// enumerable `meta`. A selector cannot tell which identifier a catch clause
// bound, so the raw-object, template-literal and `+` forms go by the usual
// names (`msg` and `message` too, in a template). Any identifier under an
// error/err/cause key counts, since that is where a saved message lands;
// under other keys only an error-named one does, because `reason` and the
// like are ordinary enum fields. `+` is the only binary operator that builds
// text (`err instanceof Error` is a BinaryExpression too). A helper that
// returns the message, like scrape-engine's errorMessage(), goes by name.
// src/lib/error-log-guard.test.ts lints a probe of every form.
const IN_LOGGER = "CallExpression[callee.object.name='logger']";
const ERROR_NAME = "/^(e|err|error)$|(Err|Error)$/";
const TEXT_NAME = "/^(e|err|error|msg|errMsg|errorMsg|message)$|(Err|Error)$/";
const rawErrorTextInLogs = [
  `${IN_LOGGER} MemberExpression[property.name=/^(message|stack)$/]`,
  `${IN_LOGGER} MemberExpression[property.value=/^(message|stack)$/]`,
  `${IN_LOGGER} CallExpression[callee.name='String']`,
  `${IN_LOGGER} CallExpression[callee.property.name='toString']`,
  `${IN_LOGGER} CallExpression[callee.object.name='JSON'][callee.property.name='stringify']`,
  `${IN_LOGGER} CallExpression:matches([callee.name='inspect'], [callee.object.name='util'])`,
  `${IN_LOGGER} CallExpression:matches([callee.name=/[eE]rrorMessage$|^messageOf$/], [callee.property.name=/[eE]rrorMessage$|^messageOf$/])`,
  `${IN_LOGGER} Property[key.name=/^(error|err|cause)$/] > :matches(Identifier, TSAsExpression, TSNonNullExpression).value`,
  `${IN_LOGGER} Property > Identifier.value[name=${ERROR_NAME}]`,
  `${IN_LOGGER} :matches(TemplateLiteral, BinaryExpression[operator='+']) > Identifier[name=${TEXT_NAME}]`,
].map((selector) => ({ selector, message: RAW_ERROR_TEXT_MESSAGE }));

// These hide a log call or its fields from every selector above: a context
// object built before the call, and a logger method held in a variable or
// passed along. Spread fields stay allowed (counts objects use them); the
// LogContext type in src/lib/logger.ts refuses a raw student id in a spread.
const HIDDEN_LOG_CALL_MESSAGE =
  "Call logger.<level>() directly with an inline context object, so the no-PII log rules can see the fields. Log { error: errorForLog(error) } from @/lib/log-error.";
const hiddenLogCalls = [
  `${IN_LOGGER}[arguments.1.type='Identifier']`,
  ":matches(VariableDeclarator, AssignmentExpression, ConditionalExpression, LogicalExpression, ArrayExpression, Property) > MemberExpression[object.name='logger']",
  "CallExpression > MemberExpression.arguments[object.name='logger']",
].map((selector) => ({ selector, message: HIDDEN_LOG_CALL_MESSAGE }));

// The app client's array form, prisma.$transaction([...]), sends each element
// through the RLS wrapper in src/lib/db.ts, which gives it a batch of its own
// on another pooled connection, so nothing rolls back together (review
// findings DB1, DB2). The callback form is one real transaction with the RLS
// context set once. db.ts calls the array form on the base client, named
// `client`, which this does not match; prismaAdmin has no wrapper.
// src/lib/error-log-guard.test.ts lints a probe of it at every block's path.
const appArrayTransaction = [
  {
    selector: "CallExpression[callee.object.name='prisma'][callee.property.name='$transaction'][arguments.0.type='ArrayExpression']",
    message:
      "The array form of prisma.$transaction is not one transaction on the app client: each element commits on its own. Use the callback form, prisma.$transaction(async (tx) => ...), and run every statement on tx.",
  },
];

// A completed certification is worth 100 XP however it was completed. Three
// writers each awarded it themselves and one forgot, so a sign-off paid nothing
// (PR #346). src/lib/certification-progress.ts is the one module that awards it.
const certEarnedAward = {
  selector:
    "CallExpression:matches([callee.name='awardEvent'], [callee.property.name='awardEvent']) Property[key.name='eventType'][value.value='cert_earned']",
  message:
    "Only src/lib/certification-progress.ts awards cert_earned. Complete a certification through that module, so every path pays the same XP once.",
};

const SRC_FILES = ["src/**/*.{ts,tsx,js,jsx,mjs,mts,cts,cjs}"];

// Every block under src/ that sets no-restricted-syntax builds its list here.
// Flat config replaces a rule's options when a later block sets the same rule,
// so a block that listed its selectors by hand silently dropped the groups it
// forgot (the OpenRouter block switched off the teacher raw-palette rule that
// way). src/lib/error-log-guard.test.ts lints a probe of each group at a path
// owned by each block.
function srcRestrictedSyntax(...extras) {
  return [...certProgressSyntax(...extras), certEarnedAward];
}

// The same list without the cert_earned rule, for the module that owns the award.
function certProgressSyntax(...extras) {
  return ["error", ...restrictedSyntaxEverywhere, ...rawErrorTextInLogs, ...hiddenLogCalls, ...appArrayTransaction, ...extras];
}

const openRouterEvalOnly = {
  files: SRC_FILES,
  // The eval-only OpenRouter family itself: the embedding provider reuses the
  // chat provider's transport helpers, and each has its own test.
  ignores: [
    "src/lib/ai/openrouter-provider.test.ts",
    "src/lib/ai/openrouter-embedding-provider.ts",
    "src/lib/ai/openrouter-embedding-provider.test.ts",
  ],
  rules: {
    "no-restricted-imports": ["error", { patterns: openRouterEvalOnlyPatterns }],
    "no-restricted-syntax": srcRestrictedSyntax(...openRouterSyntax),
  },
};

// Code with no request session: pg_cron reaches these routes with only a
// bearer secret, and job handlers run from the processor. Nothing seeds an
// RLS context, so the app client fails closed under vq_app (reads empty,
// writes rejected) and a per-student catch turns that into a silent "0 of
// N" (review F5/F62, 2026-09-01). Cross-student rows go through prismaAdmin;
// per-student lib helpers run inside withStudentRlsContext
// (src/lib/rls-context.ts). This catches the direct import only; a lib
// module that imports the app client is caught when a test exercises the
// path under RLS_CONTEXT_STRICT=true (CI).
//
// The globs cover PUBLIC and PRE-AUTH surfaces too, not just the scheduled
// ones. The rule was written for cron and job handlers, and the public intake
// and verification routes then landed OUTSIDE all three globs and repeated the
// same class silently — the second time a sessionless handler has walked
// around this guard. A route reachable without a session is exactly the case
// the rule exists for, so it is listed here when it is added, not after the
// next review finds it.
//
// Deliberately NOT listed: src/app/api/auth/**. Login has no session by
// definition and must read Student to create one; whether that read works
// under vq_app is a live question (see F7, "give dev a vq_app login"), and
// flipping it to an error before that is answered would break the gate
// without telling anyone anything true. Settle it, then add the glob.
const appPrismaPattern = {
  regex: "(^|/)db$",
  importNames: ["prisma"],
  message:
    "No request session here, so the app prisma client has no RLS context and fails closed under vq_app. Import prismaAdmin for cross-student rows, and run per-student lib helpers inside withStudentRlsContext from @/lib/rls-context.",
};

// Browser-reachable code must not value-import plain "zod": Zod 4's JIT
// capability probe calls new Function, which logs CSP violations under the
// strict nonce-based CSP. @/lib/zod-csp re-exports z after jitless config.
// Flat config replaces a rule wholesale per file, so src/lib/intake/**, which
// also carries the appPrisma restriction above, gets its own block that
// merges both. Both blocks come after openRouterEvalOnly, so each repeats
// openRouterEvalOnlyPatterns or it would switch that guard off.
const zodCspPath = {
  name: "zod",
  message: "Import z from @/lib/zod-csp in browser-reachable code.",
  allowTypeImports: true,
};
const browserZodImports = {
  files: [
    "src/components/**",
    "src/app/**/*Client.tsx",
    "src/app/teacher-register/**",
    "src/lib/connect/*-shared.ts",
    "src/lib/dashboard/**",
    "src/lib/forms/schema.ts",
    "src/lib/resume.ts",
  ],
  ignores: ["src/lib/zod-csp.ts"],
  rules: {
    "no-restricted-imports": ["error", { paths: [zodCspPath], patterns: openRouterEvalOnlyPatterns }],
  },
};
const intakeZodImports = {
  files: ["src/lib/intake/**"],
  ignores: ["src/lib/zod-csp.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      { paths: [zodCspPath], patterns: [appPrismaPattern, ...openRouterEvalOnlyPatterns] },
    ],
  },
};

const appPrismaImportWithoutSession = {
  files: [
    "src/app/api/internal/**",
    "src/app/api/cron/**",
    "src/app/api/intake/**",
    "src/app/api/verify/**",
    "src/lib/intake/**",
    "src/lib/jobs-registry.ts",
  ],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          appPrismaPattern,
          ...openRouterEvalOnlyPatterns,
        ],
      },
    ],
  },
};

// The browser's own dialogs are not accessible, cannot be styled to the app,
// and block the page. Use useConfirm (confirm/alert/prompt) or useUndo
// (HIG review D-24, 2026-10-09). Scope-aware: a `confirm` destructured from
// useConfirm is a local binding, not the global.
const nativeDialogGlobals = ["confirm", "alert", "prompt"].map((name) => ({
  name,
  message: `Use useConfirm() from @/components/ui/useConfirm instead of the browser's ${name}().`,
}));
const nativeDialogProperties = ["confirm", "alert", "prompt"].map((property) => ({
  object: "window",
  property,
  message: `Use useConfirm() from @/components/ui/useConfirm instead of window.${property}().`,
}));

// Raw Tailwind palette colors ignore the theme: no dark values, no contrast
// guarantee (HIG review D-26: 348 lines, zero dark: utilities in teacher
// scope). Staff surfaces use the semantic tokens in globals.css instead.
const RAW_PALETTE =
  "(^|[\\s:])(bg|text|border|from|to|via|ring|divide|fill|stroke|outline|placeholder|decoration|accent|caret)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}([\\s/]|$)";
const rawPaletteSyntax = [
  {
    selector: `Literal[value=/${RAW_PALETTE}/]`,
    message: "Raw Tailwind palette color. Use a theme token from globals.css, e.g. text-[var(--badge-success-text)].",
  },
  {
    selector: `TemplateElement[value.raw=/${RAW_PALETTE}/]`,
    message: "Raw Tailwind palette color. Use a theme token from globals.css, e.g. text-[var(--badge-success-text)].",
  },
];

// Document renderers outside the SPOKES spec (Design 9: PDFs, email, resume print).
const SPOKES_OUT_OF_SCOPE = [
  "src/lib/certificate-generator.ts",
  "src/lib/email-templates.ts",
  "src/lib/resume.ts",
  "src/lib/resume-layout.ts",
  "src/app/api/forms/orientation-packet/route.ts",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-restricted-syntax": ["error", ...restrictedSyntaxEverywhere],
      "no-restricted-globals": ["error", ...nativeDialogGlobals],
      "no-restricted-properties": ["error", ...nativeDialogProperties],
    },
  },
  // All of src/, the OpenRouter files that openRouterEvalOnly exempts included.
  {
    files: SRC_FILES,
    rules: {
      "no-restricted-syntax": srcRestrictedSyntax(),
    },
  },
  openRouterEvalOnly,
  // The one module that awards cert_earned.
  {
    files: ["src/lib/certification-progress.ts"],
    rules: {
      "no-restricted-syntax": certProgressSyntax(...openRouterSyntax),
    },
  },
  // Staff surfaces: no raw palette colors. Comes after openRouterEvalOnly,
  // which matches these files too and would otherwise replace this entry.
  {
    files: ["src/components/teacher/**", "src/app/(teacher)/**"],
    rules: {
      "no-restricted-syntax": srcRestrictedSyntax(...openRouterSyntax, ...rawPaletteSyntax),
    },
  },
  // Student-facing surfaces. Staff-only trees are excluded by name; the
  // staff readers (src/lib/teacher/**, src/lib/advising*.ts, src/lib/sage/**,
  // src/lib/reporting.ts, src/lib/inactivity.ts, src/lib/placement-bridge.ts)
  // sit outside these globs.
  {
    files: [
      "src/app/(student)/**",
      "src/components/**",
      "src/lib/progression/**",
      "src/app/api/**",
    ],
    ignores: [
      "src/components/teacher/**",
      "src/app/api/teacher/**",
      "src/app/api/internal/**",
      "src/app/api/admin/**",
      "src/app/api/coordinator/**",
    ],
    rules: {
      "no-restricted-syntax": srcRestrictedSyntax(studentAlertDirectRead, ...openRouterSyntax),
    },
  },
  // Student-facing API routes: the alert sync runs after the response. Comes
  // after the student-surfaces block, whose entry it repeats and would
  // otherwise be replaced by.
  {
    files: ["src/app/api/**/route.ts"],
    ignores: [
      "src/app/api/teacher/**",
      "src/app/api/internal/**",
      "src/app/api/admin/**",
      "src/app/api/coordinator/**",
      "src/app/api/cron/**",
    ],
    rules: {
      "no-restricted-syntax": srcRestrictedSyntax(studentAlertDirectRead, ...openRouterSyntax, ...awaitedAlertSync),
    },
  },
  // Student files already moved onto theme tokens: no raw palette colors, so
  // they stay clean. This block must come after the student-surfaces block,
  // whose no-restricted-syntax entry would otherwise replace it, and so it
  // repeats that block's rules. Add a file here once it is converted.
  {
    files: ["src/components/certifications/CertTracker.tsx"],
    rules: {
      "no-restricted-syntax": srcRestrictedSyntax(studentAlertDirectRead, ...openRouterSyntax, ...rawPaletteSyntax),
    },
  },
  {
    plugins: { spokes: { rules: { "no-off-palette-color": spokesPalette } } },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: ["src/**/*.test.ts", "src/**/*.test.tsx", ...SPOKES_OUT_OF_SCOPE],
    rules: { "spokes/no-off-palette-color": "error" },
  },
  appPrismaImportWithoutSession,
  browserZodImports,
  intakeZodImports,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent worktrees (harness-managed checkouts) — repo-wide lint must not
    // walk them; they appear and vanish mid-run.
    ".claude/**",
    // Generated developer-preview snapshot (contains a full .next build) and
    // throwaway design prototypes — neither is shipped source.
    ".developer-preview/**",
    "prototypes/**",
    // Third-party prebuilt bundles are not application source. Parsing these
    // multi-megabyte files slows lint and reports unfixable upstream rules.
    "prototypes/**/vendor/**",
  ]),
]);

export default eslintConfig;
