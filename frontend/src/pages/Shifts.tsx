import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, type User } from "../lib/api";
import type { Shift, ShiftTask, TaskAction } from "../lib/types";
import { ShiftStats } from "../components/shifts/ShiftStats";
import { ShiftList } from "../components/shifts/ShiftList";
import { ShiftDetail } from "../components/shifts/ShiftDetail";
import { ShiftAssignModal, ShiftModal, TaskModal } from "../components/shifts/ShiftModals";

type Modal = "shift" | "task" | "assign" | null;
type ShiftFilters = { search: string; status: string; type: string };

const emptyFilters: ShiftFilters = { search: "", status: "", type: "" };

export function Shifts({ isSupervisor, isAdmin, user, onContextChange }: { isSupervisor: boolean; isAdmin: boolean; user: User; onContextChange?: () => void }) {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [editingTask, setEditingTask] = useState<ShiftTask | null>(null);
  const [filters, setFilters] = useState<ShiftFilters>(emptyFilters);

  const selected = useMemo(() => shifts.find((shift) => shift.id === selectedId) || shifts[0], [selectedId, shifts]);
  const taskAssignees = useMemo(() => {
    if (!selected) return [];
    const eligible = new Map<string, User>();
    selected.members.filter((member) => member.status === "ACTIVE").forEach((member) => eligible.set(member.user.id, member.user));
    return Array.from(eligible.values());
  }, [selected]);

  async function load() {
    const [shiftData, userData] = await Promise.all([
      api<Shift[]>("/shifts"),
      api<User[]>(isSupervisor ? "/users" : "/users/directory")
    ]);
    setShifts(shiftData);
    if (!selectedId && shiftData[0]) setSelectedId(shiftData[0].id);
    setUsers(userData.filter((user) => user.isActive && (user.role === "AGENT" || user.role === "SUPERVISOR")));
  }

  useEffect(() => {
    load();
  }, []);

  async function createShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    await api("/shifts", {
      method: "POST",
      body: JSON.stringify({
        title: data.title,
        shiftType: data.shiftType,
        site: data.site,
        zone: data.zone,
        scheduledStart: data.scheduledStart,
        scheduledEnd: data.scheduledEnd,
        breakMinutes: Number(data.breakMinutes || 0),
        hourlyRate: Number(data.hourlyRate || 0),
        clockInEnabled: data.clockInEnabled === "on",
        maxAgents: Number(data.maxAgents),
        maxSupervisors: Number(data.maxSupervisors),
        notes: data.notes || null
      })
    });
    setModal(null);
    setMessage("Quart créé.");
    await load();
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const planCheckpointMarkerIds = Array.from(new FormData(form).getAll("planCheckpointMarkerIds")).filter((value): value is string => typeof value === "string");
    const planScheduleId = typeof data.planScheduleId === "string" && data.planScheduleId ? data.planScheduleId : null;
    const commonData = {
      assignedToId: data.assignedToId,
      title: data.title,
      description: data.description || null,
      priority: data.priority,
      dueAt: data.dueAt || null
    };
    try {
      await api(editingTask ? `/shift-tasks/${editingTask.id}` : "/shift-tasks", {
        method: editingTask ? "PATCH" : "POST",
        body: JSON.stringify(editingTask ? commonData : {
          ...commonData,
          shiftId: selected.id,
          kind: planScheduleId ? "RONDE" : "POINT",
          planScheduleId,
          planCheckpointMarkerIds
        })
      });
      setModal(null);
      setEditingTask(null);
      setError("");
      setMessage(editingTask ? "Tâche modifiée." : "Tâche assignée.");
      await load();
    } catch (err) {
      setMessage("");
      setError(err instanceof Error ? err.message : "Enregistrement de la tâche impossible");
    }
  }

  async function saveReport(event: FormEvent<HTMLFormElement>, reportId?: string) {
    event.preventDefault();
    if (!selected) return false;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      await api(reportId ? `/shift-reports/${reportId}` : "/shift-reports", {
        method: reportId ? "PATCH" : "POST",
        body: JSON.stringify({ shiftId: selected.id, type: data.type, title: data.title, content: data.content })
      });
      form.reset();
      setError("");
      setMessage(reportId ? "Rapport mis à jour." : "Rapport ajouté.");
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rapport impossible");
      return false;
    }
  }

  async function applyToShift() {
    if (!selected) return;
    try {
      await api(`/shifts/${selected.id}/apply`, { method: "POST", body: JSON.stringify({ note: null }) });
      setMessage("Candidature envoyée.");
      setError("");
      await load();
      onContextChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Candidature impossible");
    }
  }

  async function decideApplication(applicationId: string, action: "approve" | "reject") {
    try {
      await api(`/shift-applications/${applicationId}/${action}`, { method: "POST", body: JSON.stringify({ note: null }) });
      setMessage(action === "approve" ? "Candidature acceptée." : "Candidature refusée.");
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Décision impossible");
    }
  }

  async function clock(action: "clock-in" | "break-start" | "break-end" | "clock-out" | "complete") {
    if (!selected) return;
    try {
      await api(`/shifts/${selected.id}/${action}`, { method: "POST" });
      setError("");
      const messages = { "clock-in": "Entrée enregistrée.", "break-start": "Pause commencée.", "break-end": "Travail repris.", "clock-out": "Sortie enregistrée.", complete: "Quart terminé." };
      setMessage(messages[action]);
      await load();
      onContextChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pointage impossible");
    }
  }

  async function taskAction(taskId: string, action: TaskAction) {
    try {
      await api(`/shift-tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ action }) });
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible");
    }
  }

  async function deleteTask(task: ShiftTask) {
    if (!window.confirm(`Supprimer la tâche « ${task.title} »?`)) return;
    try {
      await api(`/shift-tasks/${task.id}`, { method: "DELETE" });
      setError("");
      setMessage("Tâche supprimée.");
      await load();
    } catch (err) {
      setMessage("");
      setError(err instanceof Error ? err.message : "Suppression de la tâche impossible");
    }
  }

  async function assignShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    await api(`/shifts/${selected.id}/members`, {
      method: "POST",
      body: JSON.stringify({ userId: data.userId })
    });
    setModal(null);
    setMessage("Membre affecté.");
    await load();
  }

  async function joinShift() {
    if (!selected) return;
    await api(`/shifts/${selected.id}/join-supervisor`, { method: "POST" });
    setMessage("Vous coordonnez maintenant ce quart.");
    await load();
  }

  async function departMember(membershipId: string) {
    if (!selected) return;
    try {
      const membership = selected.members.find((member) => member.id === membershipId);
      if (membership && !membership.actualStart) {
        await api(`/shifts/${selected.id}/members/${membershipId}`, { method: "DELETE" });
        setError("");
        setMessage("Membre retiré du quart.");
        await load();
        return;
      }
      const reason = window.prompt("Motif du départ supervisé (minimum 3 caractères)")?.trim();
      if (!reason) return;
      if (reason.length < 3) {
        setMessage("");
        setError("Le motif du départ doit contenir au moins 3 caractères.");
        return;
      }
      await api(`/shifts/${selected.id}/members/${membershipId}/depart`, { method: "POST", body: JSON.stringify({ reason }) });
      setError("");
      setMessage("Départ enregistré et incident créé.");
      await load();
      onContextChange?.();
    } catch (err) {
      setMessage("");
      setError(err instanceof Error ? err.message : "Départ impossible");
    }
  }

  return (
    <div className="shifts-page">
      <ShiftStats shifts={shifts} />
      <section className="shifts-workspace">
        <ShiftList
          shifts={shifts}
          selectedId={selected?.id || ""}
          filters={filters}
          isSupervisor={isSupervisor}
          isAdmin={isAdmin}
          onSelect={setSelectedId}
          onFilter={setFilters}
          onNewShift={() => setModal("shift")}
        />
        {selected ? (
          <>
            <ShiftDetail
              key={selected.id}
              shift={selected}
              user={user}
              isSupervisor={isSupervisor}
              isAdmin={isAdmin}
              onClock={clock}
              onTaskAction={taskAction}
              onAssignTask={() => { setEditingTask(null); setModal("task"); }}
              onEditTask={(task) => { setEditingTask(task); setModal("task"); }}
              onDeleteTask={deleteTask}
              onAssignShift={() => setModal("assign")}
              onReport={saveReport}
              onEntrySaved={load}
              onApply={applyToShift}
              onApplicationDecision={decideApplication}
              onJoin={joinShift}
              onDepartMember={departMember}
            />
          </>
        ) : (
          <section className="panel empty-state">Aucun quart disponible.</section>
        )}
      </section>
      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}
      {modal === "shift" && isAdmin && <ShiftModal onClose={() => setModal(null)} onSubmit={createShift} />}
      {modal === "task" && selected && <TaskModal users={taskAssignees} selected={selected} task={editingTask} onClose={() => { setModal(null); setEditingTask(null); }} onSubmit={createTask} />}
      {modal === "assign" && selected && <ShiftAssignModal users={users.filter((candidate) => !selected.members.some((member) => member.status === "ACTIVE" && member.userId === candidate.id))} selected={selected} onClose={() => setModal(null)} onSubmit={assignShift} />}
    </div>
  );
}
