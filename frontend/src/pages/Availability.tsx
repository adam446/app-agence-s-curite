import { FormEvent, useEffect, useMemo, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { api, type User } from "../lib/api";
import type { AvailabilityOccurrence, AvailabilityKind } from "../lib/types";

type SlotForm = {
  mode: "ONCE" | "RECURRING";
  date: string;
  startDate: string;
  endMode: "NONE" | "DATE" | "WEEKS";
  until: string;
  endWeeks: string;
  frequencyWeeks: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  kind: AvailabilityKind;
  notes: string;
  userId: string;
};

const emptyForm = (userId = ""): SlotForm => ({
  mode: "ONCE",
  date: todayLocal(),
  startDate: todayLocal(),
  endMode: "NONE",
  until: "",
  endWeeks: "1",
  frequencyWeeks: "1",
  weekdays: [],
  startTime: "09:00",
  endTime: "17:00",
  kind: "AVAILABLE",
  notes: "",
  userId
});

export function Availability({ currentUser, isSupervisor }: { currentUser: User; isSupervisor: boolean }) {
  const [slots, setSlots] = useState<AvailabilityOccurrence[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState(isSupervisor ? "" : currentUser.id);
  const [monthShift, setMonthShift] = useState(0);
  const [editing, setEditing] = useState<AvailabilityOccurrence | null>(null);
  const [form, setForm] = useState<SlotForm>(emptyForm(isSupervisor ? "" : currentUser.id));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const monthDate = useMemo(() => addMonths(new Date(), monthShift), [monthShift]);
  const monthStart = useMemo(() => startOfMonth(monthDate), [monthDate]);
  const monthEnd = useMemo(() => endOfMonth(monthDate), [monthDate]);
  const monthLabel = useMemo(() => formatMonthLabel(monthDate), [monthDate]);
  const gridStart = useMemo(() => startOfWeek(monthStart), [monthStart]);
  const cells = useMemo(() => Array.from({ length: 42 }, (_, index) => addDays(gridStart, index)), [gridStart]);

  async function load() {
    const params = new URLSearchParams();
    params.set("from", monthStart.toISOString());
    params.set("to", monthEnd.toISOString());
    if (isSupervisor && selectedUserId) params.set("agentId", selectedUserId);
    const [slotData, userData] = await Promise.all([
      api<AvailabilityOccurrence[]>(`/availability?${params}`),
      isSupervisor ? api<User[]>("/users") : Promise.resolve([])
    ]);
    setSlots(slotData);
    setUsers(userData.filter((user) => user.role === "AGENT" || user.role === "SUPERVISOR"));
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "Chargement impossible"));
  }, [selectedUserId, isSupervisor, monthShift]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (form.mode === "RECURRING" && !form.weekdays.length) {
        setError("Sélectionne au moins un jour.");
        return;
      }
      const until = form.endMode === "DATE"
        ? form.until || null
        : form.endMode === "WEEKS"
          ? addDaysToInput(form.startDate, Math.max(1, Number(form.endWeeks || 1)) * 7 - 1)
          : null;
      const body = form.mode === "ONCE"
        ? {
            mode: "CUSTOM" as const,
            date: form.date,
            startTime: form.startTime,
            endTime: form.endTime,
            kind: form.kind,
            notes: form.notes || null,
            userId: isSupervisor ? form.userId : undefined
          }
        : {
            mode: "RECURRING" as const,
            startDate: form.startDate,
            until,
            frequencyWeeks: Number(form.frequencyWeeks || 1),
            weekdays: form.weekdays,
            startTime: form.startTime,
            endTime: form.endTime,
            kind: form.kind,
            notes: form.notes || null,
            userId: isSupervisor ? form.userId : undefined
          };
      const endpoint = editing ? `/availability/${editing.ruleId}` : "/availability";
      await api(endpoint, {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(body)
      });
      setEditing(null);
      setForm(emptyForm(isSupervisor ? "" : currentUser.id));
      setMessage(editing ? "Disponibilité mise à jour." : "Disponibilité ajoutée.");
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible");
    }
  }

  async function remove(slot: AvailabilityOccurrence) {
    try {
      await api(`/availability/${slot.ruleId}`, { method: "DELETE" });
      setEditing(null);
      setMessage("Disponibilité supprimée.");
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    }
  }

  function beginCreate(day: Date) {
    setEditing(null);
    setForm((current) => ({
      ...current,
      mode: "ONCE",
      date: toDateInput(day),
      startDate: toDateInput(day),
      weekdays: []
    }));
  }

  function beginEdit(slot: AvailabilityOccurrence) {
    setEditing(slot);
    setForm(slot.mode === "CUSTOM" ? {
      mode: "ONCE",
      date: dateInputValue(slot.date || slot.occurrenceDate),
      startTime: slot.startTime,
      endTime: slot.endTime,
      kind: slot.kind,
      notes: slot.notes || "",
      userId: slot.user.id,
      startDate: dateInputValue(slot.date || slot.occurrenceDate),
      endMode: "NONE",
      until: "",
      endWeeks: "1",
      frequencyWeeks: "1",
      weekdays: []
    } : {
      mode: "RECURRING",
      date: dateInputValue(slot.occurrenceDate),
      startDate: dateInputValue(slot.startDate || slot.occurrenceDate),
      endMode: slot.until ? "DATE" : "NONE",
      until: slot.until ? dateInputValue(slot.until) : "",
      endWeeks: "1",
      frequencyWeeks: String(slot.frequencyWeeks || 1),
      weekdays: slot.weekdays?.length ? slot.weekdays : [weekdayFromDate(new Date(slot.occurrenceDate))],
      startTime: slot.startTime,
      endTime: slot.endTime,
      kind: slot.kind,
      notes: slot.notes || "",
      userId: slot.user.id
    });
  }

  return (
    <section className="availability-page">
      <header className="registry-header">
        <div>
          <h2>Disponibilités</h2>
          <p className="hint">Créneaux récurrents ou ponctuels, affichés dans un calendrier mensuel.</p>
        </div>
        <div className="availability-controls">
          <button type="button" onClick={() => setMonthShift((value) => value - 1)}><ChevronLeft size={16} /></button>
          <strong>{monthLabel}</strong>
          <button type="button" onClick={() => setMonthShift((value) => value + 1)}><ChevronRight size={16} /></button>
        </div>
      </header>

      {isSupervisor && (
        <div className="registry-filters panel">
          <select value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)}>
            <option value="">Tous les agents</option>
            {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select>
        </div>
      )}

      <div className="availability-layout">
        <div className="availability-calendar panel">
          {cells.map((day) => {
            const dayKey = toDateInput(day);
            const daySlots = slots.filter((slot) => slot.occurrenceDate.slice(0, 10) === dayKey).sort((a, b) => a.startTime.localeCompare(b.startTime));
            const inMonth = day.getMonth() === monthDate.getMonth();
            return (
              <article key={day.toISOString()} className={`availability-day${inMonth ? "" : " muted"}`}>
                <header>
                  <div>
                    <strong>{dayLabel(day)}</strong>
                    <span>{day.getDate()} {monthShort(day)}</span>
                  </div>
                  <button type="button" className="icon-button" onClick={() => beginCreate(day)} title="Ajouter un créneau">
                    <Plus size={16} />
                  </button>
                </header>
                <div className="availability-day-list">
                  {daySlots.map((slot) => (
                    <button key={slot.id} type="button" className={`availability-slot ${slot.kind.toLowerCase()}`} onClick={() => beginEdit(slot)}>
                      <span>{slot.startTime} - {slot.endTime}</span>
                      <strong>{slot.user.name}</strong>
                      <small>{slot.mode === "RECURRING" ? "Récurrent" : "Ponctuel"}</small>
                      <small>{slot.kind === "AVAILABLE" ? "Disponible" : "Indisponible"}</small>
                      {slot.notes && <small>{slot.notes}</small>}
                    </button>
                  ))}
                  {!daySlots.length && <div className="empty-block"><CalendarClock size={18} /> Aucun créneau.</div>}
                </div>
              </article>
            );
          })}
        </div>

        <form className="panel mini-form availability-form" onSubmit={submit}>
          <h3>{editing ? "Modifier la disponibilité" : "Nouvelle disponibilité"}</h3>
          {isSupervisor && (
            <select value={form.userId} onChange={(event) => setForm({ ...form, userId: event.target.value })} required>
              <option value="">Choisir un agent</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
            </select>
          )}
          {!isSupervisor && <input value={currentUser.name} disabled />}
          <select value={form.mode} onChange={(event) => setForm(modeDefaults(event.target.value as SlotForm["mode"], form))}>
            <option value="ONCE">Une fois</option>
            <option value="RECURRING">Récurrent</option>
          </select>
          {form.mode === "ONCE" ? (
            <label className="full">
              Date
              <input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required />
            </label>
          ) : (
            <>
              <label className="full">
                Début de la série
                <input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} required />
              </label>
              <label>
                Fréquence
                <select value={form.frequencyWeeks} onChange={(event) => setForm({ ...form, frequencyWeeks: event.target.value })}>
                  <option value="1">Chaque semaine</option>
                  <option value="2">Toutes les 2 semaines</option>
                </select>
              </label>
              <label>
                Fin de série
                <select value={form.endMode} onChange={(event) => setForm({ ...form, endMode: event.target.value as SlotForm["endMode"] })}>
                  <option value="NONE">Sans fin</option>
                  <option value="DATE">Jusqu'à une date</option>
                  <option value="WEEKS">Pendant X semaines</option>
                </select>
              </label>
              {form.endMode === "DATE" && (
                <label className="full">
                  Date de fin
                  <input type="date" value={form.until} onChange={(event) => setForm({ ...form, until: event.target.value })} />
                </label>
              )}
              {form.endMode === "WEEKS" && (
                <label>
                  Nombre de semaines
                  <input type="number" min="1" value={form.endWeeks} onChange={(event) => setForm({ ...form, endWeeks: event.target.value })} />
                </label>
              )}
              <label className="full">
                Jours de semaine
                <div className="weekday-picker">
                  {weekdayOptions.map((option) => {
                    const active = form.weekdays.includes(option.value);
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={active ? "active" : ""}
                        onClick={() => setForm({ ...form, weekdays: active ? form.weekdays.filter((day) => day !== option.value) : [...form.weekdays, option.value].sort((a, b) => a - b) })}
                      >
                        {option.label.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </label>
            </>
          )}
          <input type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} required />
          <input type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} required />
          <select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as SlotForm["kind"] })}>
            <option value="AVAILABLE">Disponible</option>
            <option value="UNAVAILABLE">Indisponible</option>
          </select>
          <textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Notes" />
          <button className="primary" type="submit">{editing ? <><Pencil size={16} /> Enregistrer</> : <><Plus size={16} /> Ajouter</>}</button>
          {editing && editing.user.id === currentUser.id && <button type="button" onClick={() => remove(editing)}><Trash2 size={16} /> Supprimer</button>}
        </form>
      </div>

      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

const weekdayOptions = [
  { value: 0, label: "Lundi" },
  { value: 1, label: "Mardi" },
  { value: 2, label: "Mercredi" },
  { value: 3, label: "Jeudi" },
  { value: 4, label: "Vendredi" },
  { value: 5, label: "Samedi" },
  { value: 6, label: "Dimanche" }
] as const;

function startOfWeek(date: Date) {
  const copy = new Date(date);
  const diff = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfMonth(date: Date) {
  const copy = new Date(date);
  copy.setDate(1);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addMonths(date: Date, months: number) {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + months);
  return copy;
}

function endOfMonth(date: Date) {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + 1, 0);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function formatMonthLabel(date: Date) {
  return date.toLocaleDateString("fr-CA", { month: "long", year: "numeric" });
}

function monthShort(date: Date) {
  return date.toLocaleDateString("fr-CA", { month: "short" });
}

function dayLabel(date: Date) {
  return date.toLocaleDateString("fr-CA", { weekday: "long" });
}

function todayLocal() {
  return localDateInput(new Date());
}

function toDateInput(date: Date) {
  return localDateInput(date);
}

function dateInputValue(value?: string | null) {
  if (!value) return todayLocal();
  const parsed = value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return localDateInput(parsed);
}

function weekdayFromDate(date: Date) {
  return (date.getDay() + 6) % 7;
}

function modeDefaults(mode: SlotForm["mode"], current: SlotForm): SlotForm {
  if (mode === "ONCE") {
    return {
      ...current,
      mode,
      date: current.date || current.startDate || todayLocal(),
      weekdays: []
    };
  }
  return {
    ...current,
    mode,
    startDate: current.startDate || todayLocal(),
    weekdays: current.weekdays.length ? current.weekdays : [0]
  };
}

function addDaysToInput(value: string, days: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDateInput(date);
}

function localDateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
