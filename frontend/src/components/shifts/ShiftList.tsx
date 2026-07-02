import { Plus } from "lucide-react";
import { formatDate } from "../../lib/date";
import { clockStatusLabels, shiftStatusLabels, shiftTypeLabel, shiftTypeOptions } from "../../lib/constants";
import type { Shift, ShiftStatus } from "../../lib/types";

type ShiftFilters = {
  search: string;
  status: string;
  type: string;
};

export function ShiftList({
  shifts,
  selectedId,
  filters,
  isSupervisor,
  isAdmin,
  onSelect,
  onFilter,
  onNewShift
}: {
  shifts: Shift[];
  selectedId: string;
  filters: ShiftFilters;
  isSupervisor: boolean;
  isAdmin: boolean;
  onSelect: (id: string) => void;
  onFilter: (filters: ShiftFilters) => void;
  onNewShift: () => void;
}) {
  const filtered = shifts.filter((shift) => {
    const text = `${shift.title} ${shift.site} ${shift.zone} ${shift.agent?.name || "Non assigné"}`.toLowerCase();
    return (
      (!filters.search || text.includes(filters.search.toLowerCase())) &&
      (!filters.status || shift.status === filters.status) &&
      (!filters.type || shift.shiftType === filters.type)
    );
  });

  return (
    <div className="shift-list-panel">
      <div className="section-head">
        <h2>Quarts</h2>
        {isAdmin && <button className="primary inline" onClick={onNewShift}><Plus size={16} /> Nouveau</button>}
      </div>
      <div className="shift-filters">
        <input value={filters.search} onChange={(event) => onFilter({ ...filters, search: event.target.value })} placeholder="Agent, site, zone" />
        <select value={filters.status} onChange={(event) => onFilter({ ...filters, status: event.target.value })}>
          <option value="">Tous statuts</option>
          {(Object.keys(shiftStatusLabels) as ShiftStatus[]).map((status) => <option key={status} value={status}>{shiftStatusLabels[status]}</option>)}
        </select>
        <select value={filters.type} onChange={(event) => onFilter({ ...filters, type: event.target.value })}>
          <option value="">Tous types</option>
          {shiftTypeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
      <div className="shift-list">
        {filtered.map((shift) => (
          <button key={shift.id} className={selectedId === shift.id ? "shift-row active" : "shift-row"} onClick={() => onSelect(shift.id)}>
            <strong>{shift.title}</strong>
            <span>{shiftTypeLabel(shift.shiftType)} · {shift.members.filter((member) => member.status === "ACTIVE").length} membre(s)</span>
            <span>{shift.site} / {shift.zone}</span>
            <span className="list-clock-status">{clockStatusLabels[shift.clockStatus]}</span>
            <span>{formatDate(shift.scheduledStart)} - {formatDate(shift.scheduledEnd)}</span>
            <span>{shift.hoursWorked.toFixed(2)} h · {shift.estimatedPay.toFixed(2)} $</span>
          </button>
        ))}
      </div>
    </div>
  );
}
