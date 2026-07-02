import type { ReactNode } from "react";
import { CheckCircle2, Clock, Users, WalletCards } from "lucide-react";
import type { Shift } from "../../lib/types";

export function ShiftStats({ shifts }: { shifts: Shift[] }) {
  return (
    <section className="stats-grid">
      <MiniStat icon={<Clock />} label="Heures" value={sum(shifts, "hoursWorked").toFixed(2)} />
      <MiniStat icon={<WalletCards />} label="Paie estimée" value={`${sum(shifts, "estimatedPay").toFixed(2)} $`} />
      <MiniStat icon={<CheckCircle2 />} label="Tâches ouvertes" value={String(shifts.flatMap((shift) => shift.tasks).filter((task) => task.status !== "DONE").length)} />
      <MiniStat icon={<Users />} label="Membres actifs" value={String(shifts.flatMap((shift) => shift.members).filter((member) => member.status === "ACTIVE").length)} />
    </section>
  );
}

function MiniStat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="stat">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function sum(shifts: Shift[], key: "hoursWorked" | "estimatedPay") {
  return shifts.reduce((total, shift) => total + shift[key], 0);
}
