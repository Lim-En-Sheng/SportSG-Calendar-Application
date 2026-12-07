// Head Coach accounts available in the demo login.
export const HEAD_COACH_NAMES = ["Maya Chen", "Sengkang Centre HC"] as const;
export const CURRENT_HEAD_COACH = HEAD_COACH_NAMES[0];
export const isCurrentHeadCoach = (
  name?: string,
  currentName: string = CURRENT_HEAD_COACH,
) => name?.trim().toLowerCase() === currentName.trim().toLowerCase();
