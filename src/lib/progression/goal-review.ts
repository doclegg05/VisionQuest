/**
 * How the app talks about a goal Sage wrote down and an instructor has not
 * checked yet. No server imports, so the next-step reader and the chat both
 * use it: one change here changes the home page, the Goals page and the chat.
 */

/** Where a goal sits on the Goals page. */
export type GoalSection = "bigVision" | "roadmap";

/**
 * What the instructor does with a goal Sage wrote down. One constant, so every
 * surface uses the same verb (the owner may change "check" to "look over").
 */
export const INSTRUCTOR_GOAL_REVIEW = "Your instructor will check";

/** The waiting state's badge words, on the home page's next step and the chat's goal receipt. */
export const WAITING_ON_INSTRUCTOR = "Waiting on your instructor";

/** What a goal Sage wrote down says: in the chat's receipt and on the goal on the Goals page. */
export const GOAL_RECEIPT_TEXT = `Sage wrote down your goal. ${INSTRUCTOR_GOAL_REVIEW} it.`;

/** Said wherever a goal waits on the instructor, so the student knows it is not their move. */
export const NOTHING_TO_DO_NOW = "You don't need to do anything now.";

/** The chat's quieter receipt once the goal counts toward the plan (the owner may reword it). */
export const INSTRUCTOR_CONFIRMED_GOAL = "Your instructor said yes to this goal.";

/** Each section's anchor on the Goals page (ids in GoalsPageClient). */
export const GOAL_SECTION_LINKS: Readonly<Record<GoalSection, string>> = {
  bigVision: "/goals#big-vision",
  roadmap: "/goals#goal-roadmap",
};

const BIG_VISION_LEVEL = "bhag";

/** A Big Vision lands on its own block; every other level, or none, on the goal list. */
export function goalSectionForLevel(level: string | null | undefined): GoalSection {
  return level === BIG_VISION_LEVEL ? "bigVision" : "roadmap";
}
