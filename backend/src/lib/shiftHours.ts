type Punch = { type: "CLOCK_IN" | "BREAK_START" | "BREAK_END" | "CLOCK_OUT"; punchedAt: Date };

type ShiftForHours = {
  punches: Punch[];
  actualStart: Date | null;
  actualEnd: Date | null;
  scheduledEnd: Date;
  breakMinutes: number;
  status: string;
};

export function calculateShiftHours(shift: ShiftForHours) {
  let milliseconds = 0;
  let workStartedAt: Date | null = null;
  let hasExplicitBreak = false;
  for (const punch of shift.punches) {
    if (punch.type === "CLOCK_IN" && !workStartedAt) workStartedAt = punch.punchedAt;
    if (punch.type === "BREAK_START" && workStartedAt) {
      hasExplicitBreak = true;
      milliseconds += Math.max(0, punch.punchedAt.getTime() - workStartedAt.getTime());
      workStartedAt = null;
    }
    if (punch.type === "BREAK_END" && !workStartedAt) {
      hasExplicitBreak = true;
      workStartedAt = punch.punchedAt;
    }
    if (punch.type === "CLOCK_OUT" && workStartedAt) {
      milliseconds += Math.max(0, punch.punchedAt.getTime() - workStartedAt.getTime());
      workStartedAt = null;
    }
  }
  if (workStartedAt) milliseconds += Math.max(0, Date.now() - workStartedAt.getTime());

  if (!shift.punches.length && shift.actualStart) {
    const fallbackEnd = shift.actualEnd ?? (shift.status === "ACTIVE" ? new Date() : shift.scheduledEnd);
    milliseconds = Math.max(0, fallbackEnd.getTime() - shift.actualStart.getTime());
  }
  return Math.max(0, milliseconds / 3600000 - (hasExplicitBreak ? 0 : shift.breakMinutes / 60));
}
