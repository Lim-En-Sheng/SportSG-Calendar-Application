// Head Coach accounts available in the demo login.
export const HEAD_COACH_NAMES = ["Maya Chen"] as const;
export const CURRENT_HEAD_COACH = HEAD_COACH_NAMES[0];
export const isCurrentHeadCoach = (name?: string) =>
  name?.trim().toLowerCase() === CURRENT_HEAD_COACH.toLowerCase();
