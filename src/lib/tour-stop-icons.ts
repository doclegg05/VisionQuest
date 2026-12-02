import {
  Briefcase,
  ChatCircleDots,
  ClipboardText,
  Compass,
  GraduationCap,
  Handshake,
  type Icon,
} from "@phosphor-icons/react";
import type { TourStopId } from "./tour-stops";

/**
 * The drawn icon for each welcome tour stop, keyed by the stop's id. Kept out
 * of `tour-stops.ts` because e2e specs import that list and Playwright cannot
 * load this icon package. A `Record` over `TourStopId` makes a stop without an
 * icon a type error.
 */
export const TOUR_STOP_ICONS: Readonly<Record<TourStopId, Icon>> = {
  orientation: ClipboardText,
  career: Compass,
  sage: ChatCircleDots,
  learning: GraduationCap,
  portfolio: Briefcase,
  jobs: Handshake,
};
