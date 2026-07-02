import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent } from "react";
import { Check, CirclePlus, LoaderCircle, Plus, Trash2, Upload } from "lucide-react";
import { api } from "../../lib/api";
import { planAssigneeRoleOptions, planMarkerKindLabels, planMarkerKinds } from "../../lib/constants";
import type { Shift, ShiftPlan, ShiftPlanMarker } from "../../lib/types";

type MarkerDraft = {
  label: string;
  kind: string;
  x: number;
  y: number;
  notes: string;
};

const defaultMarkerDraft = (): MarkerDraft => ({ label: "", kind: "CHECKPOINT", x: 50, y: 50, notes: "" });
const PLAN_IMAGE_MAX_DIMENSION = 2200;
const PLAN_IMAGE_QUALITY = 0.82;
export function ShiftPlanPanel({
  shift,
  isSupervisor,
  isAdmin,
  onRefresh
}: {
  shift: Shift;
  isSupervisor: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}) {
  const canManage = isAdmin || isSupervisor;
  const [sitePlans, setSitePlans] = useState<ShiftPlan[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [markerDraft, setMarkerDraft] = useState<MarkerDraft>(defaultMarkerDraft());
  const [scheduleMarkerIds, setScheduleMarkerIds] = useState<string[]>([]);
  const [placeMode, setPlaceMode] = useState(false);
  const [dragMarker, setDragMarker] = useState<{ id: string; x: number; y: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const plan = shift.plan || null;
  const renderedMarkers = useMemo(() => {
    if (!plan) return [];
    return plan.markers.map((marker) => (dragMarker?.id === marker.id ? { ...marker, x: dragMarker.x, y: dragMarker.y } : marker));
  }, [plan, dragMarker]);
  const markerById = useMemo(() => new Map(renderedMarkers.map((marker) => [marker.id, marker])), [renderedMarkers]);

  useEffect(() => {
    setScheduleMarkerIds([]);
  }, [plan?.id]);

  useEffect(() => {
    if (!canManage) return;
    api<ShiftPlan[]>(`/plans?site=${encodeURIComponent(shift.site)}`).then(setSitePlans).catch((err) => setError(err instanceof Error ? err.message : "Chargement du plan impossible"));
  }, [canManage, shift.site]);

  useEffect(() => {
    if (!dragMarker) return;

    function updateDrag(event: globalThis.PointerEvent) {
      const point = pointFromClient(stageRef.current, event.clientX, event.clientY);
      if (!point) return;
      setDragMarker((current) => (current ? { ...current, ...point } : current));
    }

    async function endDrag() {
      const current = dragMarker;
      setDragMarker(null);
      if (current) void saveDraggedMarker(current);
    }

    window.addEventListener("pointermove", updateDrag);
    window.addEventListener("pointerup", endDrag, { once: true });
    window.addEventListener("pointercancel", endDrag, { once: true });
    return () => {
      window.removeEventListener("pointermove", updateDrag);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, [dragMarker]);

  async function attachExistingPlan(planId: string) {
    if (!planId) return;
    setBusy("attach");
    setError("");
    try {
      await api(`/shifts/${shift.id}/plan`, { method: "PATCH", body: JSON.stringify({ planId }) });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Association impossible");
    } finally {
      setBusy("");
    }
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const file = (form.elements.namedItem("imageFile") as HTMLInputElement | null)?.files?.[0] || null;
    let imageData = String(data.imageData || "");
    if (file) imageData = await fileToCompressedDataUrl(file);
    if (!imageData) {
      setError("L’image du plan est requise");
      return;
    }
    setBusy("create-plan");
    setError("");
    try {
      await api("/plans", {
        method: "POST",
        body: JSON.stringify({
          name: data.name,
          site: data.site || shift.site,
          floor: data.floor || null,
          notes: data.notes || null,
          imageData,
          shiftId: data.linkShift === "on" ? shift.id : null
        })
      });
      form.reset();
      setMarkerDraft(defaultMarkerDraft());
      await onRefresh();
      const refreshedPlans = await api<ShiftPlan[]>(`/plans?site=${encodeURIComponent(shift.site)}`);
      setSitePlans(refreshedPlans);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
    } finally {
      setBusy("");
    }
  }

  async function saveDraggedMarker(current: { id: string; x: number; y: number }) {
    try {
      await api(`/plans/markers/${current.id}`, {
        method: "PATCH",
        body: JSON.stringify({ x: current.x, y: current.y })
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Déplacement impossible");
    }
  }

  async function addMarker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!plan) return;
    setBusy("marker");
    setError("");
    try {
      await api(`/plans/${plan.id}/markers`, {
        method: "POST",
        body: JSON.stringify(markerDraft)
      });
      setMarkerDraft(defaultMarkerDraft());
      setPlaceMode(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Repère impossible");
    } finally {
      setBusy("");
    }
  }

  async function removeMarker(markerId: string) {
    setBusy(`delete-marker-${markerId}`);
    setError("");
    try {
      await api(`/plans/markers/${markerId}`, { method: "DELETE" });
      setScheduleMarkerIds((current) => current.filter((id) => id !== markerId));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    } finally {
      setBusy("");
    }
  }

  async function addSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!plan) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const checkpointMarkerIds = scheduleMarkerIds;
    setBusy("schedule");
    setError("");
    try {
      const created = await api<{ id: string }>(`/plans/${plan.id}/round-schedules`, {
        method: "POST",
        body: JSON.stringify({
          title: data.title,
          description: data.description || null,
          everyMinutes: Number(data.everyMinutes),
          startOffsetMinutes: Number(data.startOffsetMinutes || 0),
          endOffsetMinutes: data.endOffsetMinutes ? Number(data.endOffsetMinutes) : null,
          checkpointMarkerIds,
          defaultAssigneeRole: data.defaultAssigneeRole || null,
          active: data.active === "on"
        })
      });
      form.reset();
      setScheduleMarkerIds([]);
      await onRefresh();
      await generateScheduleTasks(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création de ronde impossible");
    } finally {
      setBusy("");
    }
  }

  async function removeSchedule(scheduleId: string) {
    setBusy(`delete-schedule-${scheduleId}`);
    setError("");
    try {
      await api(`/plans/round-schedules/${scheduleId}`, { method: "DELETE" });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    } finally {
      setBusy("");
    }
  }

  async function generateScheduleTasks(scheduleId?: string) {
    if (!plan) return;
    setBusy(scheduleId ? `generate-${scheduleId}` : "generate-all");
    setError("");
    try {
      await api(`/shifts/${shift.id}/plan-rounds/generate`, {
        method: "POST",
        body: JSON.stringify(scheduleId ? { scheduleId } : {})
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Génération impossible");
    } finally {
      setBusy("");
    }
  }

  function handlePlanClick(event: MouseEvent<HTMLDivElement>) {
    if (!plan || !canManage || !placeMode) return;
    const point = pointFromClient(stageRef.current, event.clientX, event.clientY);
    if (!point) return;
    const { x, y } = point;
    setMarkerDraft((current) => ({ ...current, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }));
  }

  function startMarkerDrag(markerId: string, event: PointerEvent<HTMLButtonElement>) {
    if (!canManage) return;
    event.preventDefault();
    event.stopPropagation();
    const marker = plan?.markers.find((item) => item.id === markerId);
    if (!marker) return;
    setDragMarker({ id: markerId, x: marker.x, y: marker.y });
  }

  if (!plan) {
    return (
      <div className="plan-tab">
        <section className="panel plan-create-panel">
          <div className="entry-history-head">
            <h3>Plan 2D</h3>
            <span className="hint">Image, repères et rondes récurrentes</span>
          </div>
          <p className="hint">Aucun plan n’est lié à ce quart.</p>
          {canManage && (
            <>
              <form className="mini-form plan-attach-form" onSubmit={(event) => { event.preventDefault(); const value = new FormData(event.currentTarget).get("planId"); if (typeof value === "string") attachExistingPlan(value); }}>
                <label>Plan existant
                  <select name="planId" defaultValue="">
                    <option value="" disabled>Sélectionner un plan du site</option>
                    {sitePlans.map((item) => <option key={item.id} value={item.id}>{item.name}{item.floor ? ` · ${item.floor}` : ""}</option>)}
                  </select>
                </label>
                <button className="primary inline" disabled={!sitePlans.length || busy === "attach"}>{busy === "attach" ? <LoaderCircle size={16} /> : <CirclePlus size={16} />} Lier au quart</button>
              </form>
              <form className="mini-form plan-create-form" onSubmit={createPlan}>
                <h4>Nouveau plan</h4>
                <label>Nom<input name="name" required defaultValue={`${shift.site} · Plan`} /></label>
                <label>Site<input name="site" required defaultValue={shift.site} /></label>
                <label>Étage / zone<input name="floor" defaultValue={shift.zone} /></label>
                <label>Image du plan<input name="imageFile" type="file" accept="image/*" /></label>
                <input name="imageData" placeholder="Ou coller une URL / data URL d’image" />
                <textarea name="notes" placeholder="Notes" />
                <label className="check"><input name="linkShift" type="checkbox" defaultChecked /> Lier ce plan au quart actuel</label>
                <button className="primary inline" disabled={busy === "create-plan"}>{busy === "create-plan" ? <LoaderCircle size={16} /> : <Upload size={16} />} Créer le plan</button>
              </form>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </section>
      </div>
    );
  }

  return (
    <div className="plan-tab">
      <section className="panel plan-map-panel">
        <div className="entry-history-head">
          <div>
            <h3>{plan.name}</h3>
            <p className="hint">{plan.site}{plan.floor ? ` · ${plan.floor}` : ""}</p>
          </div>
          {canManage && <button type="button" className="inline" onClick={() => setPlaceMode((value) => !value)}>{placeMode ? "Annuler placement" : "Ajouter un repère"}</button>}
        </div>
        <div className="plan-stage" ref={stageRef} onClick={handlePlanClick}>
          <img src={plan.imageData} alt={plan.name} className="plan-image" />
          <svg className="plan-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
            {plan.roundSchedules.filter((schedule) => schedule.active).map((schedule) => {
              const points = schedule.checkpointMarkerIds
                .map((id) => markerById.get(id))
                .filter((marker): marker is ShiftPlanMarker => Boolean(marker))
                .map((marker) => `${marker.x},${marker.y}`)
                .join(" ");
              return points ? <polyline key={schedule.id} points={points} fill="none" className="plan-route" /> : null;
            })}
          </svg>
          {renderedMarkers.map((marker) => (
            <button
              key={marker.id}
              type="button"
              className={`plan-marker ${marker.kind.toLowerCase()}`}
              style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
              title={`${marker.label} · ${planMarkerKindLabels[marker.kind] || marker.kind}`}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => startMarkerDrag(marker.id, event)}
            >
              <span />
            </button>
          ))}
          {canManage && placeMode && <div className="plan-cursor" style={{ left: `${markerDraft.x}%`, top: `${markerDraft.y}%` }} />}
        </div>
        <div className="plan-meta">
          <span><small>Repères</small>{plan.markers.length}</span>
          <span><small>Rondes</small>{plan.roundSchedules.filter((item) => item.active).length}</span>
          <span><small>Quart</small>{shift.title}</span>
        </div>
        {error && <p className="error">{error}</p>}
      </section>

      {canManage && (
        <section className="panel plan-editor-panel">
          <form className="mini-form plan-marker-form" onSubmit={addMarker}>
            <div className="entry-history-head">
              <h4>Repère</h4>
              <span className="hint">Clique sur l’image pour positionner</span>
            </div>
            <label>Nom<input value={markerDraft.label} onChange={(event) => setMarkerDraft((current) => ({ ...current, label: event.target.value }))} required /></label>
            <label>Type<select value={markerDraft.kind} onChange={(event) => setMarkerDraft((current) => ({ ...current, kind: event.target.value }))}>{planMarkerKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select></label>
            <div className="two-cols">
              <label>X (%)<input type="number" min="0" max="100" step="0.1" value={markerDraft.x} onChange={(event) => setMarkerDraft((current) => ({ ...current, x: Number(event.target.value) }))} /></label>
              <label>Y (%)<input type="number" min="0" max="100" step="0.1" value={markerDraft.y} onChange={(event) => setMarkerDraft((current) => ({ ...current, y: Number(event.target.value) }))} /></label>
            </div>
            <label>Note<textarea value={markerDraft.notes} onChange={(event) => setMarkerDraft((current) => ({ ...current, notes: event.target.value }))} /></label>
            <button className="primary inline" disabled={busy === "marker"}>{busy === "marker" ? <LoaderCircle size={16} /> : <Plus size={16} />} Ajouter le repère</button>
          </form>

          <form className="mini-form plan-schedule-form" onSubmit={addSchedule}>
            <div className="entry-history-head">
              <h4>Ronde récurrente</h4>
              <button type="button" className="inline" onClick={() => generateScheduleTasks()}>Auto-générer</button>
            </div>
            <label>Titre<input name="title" required placeholder="Ronde entrée" /></label>
            <label>Description<textarea name="description" placeholder="Consignes ou déroulé" /></label>
            <div className="two-cols">
              <label>Toutes les <input name="everyMinutes" type="number" min="1" defaultValue="30" /></label>
              <label>Début après <input name="startOffsetMinutes" type="number" min="0" defaultValue="0" /></label>
            </div>
            <label>Fin après le début du quart <input name="endOffsetMinutes" type="number" min="1" placeholder="Laisser vide pour la fin du quart" /></label>
            <label>Assignation par défaut
              <select name="defaultAssigneeRole" defaultValue="">
                <option value="">Aucune préférence</option>
                {planAssigneeRoleOptions.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
              </select>
            </label>
            <fieldset className="round-route-builder">
              <legend>Repères de la ronde</legend>
              {scheduleMarkerIds.length > 0 && (
                <ol className="round-route-order">
                  {scheduleMarkerIds.map((markerId) => (
                    <li key={markerId}>
                      <span>{markerById.get(markerId)?.label || markerId}</span>
                      <button type="button" className="icon-button" title="Retirer de la route" onClick={() => setScheduleMarkerIds((current) => current.filter((id) => id !== markerId))}>
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              <div className="round-route-options">
                {plan.markers.filter((marker) => !scheduleMarkerIds.includes(marker.id)).map((marker) => (
                  <button key={marker.id} type="button" className="round-route-add" onClick={() => setScheduleMarkerIds((current) => [...current, marker.id])}>
                    <Plus size={15} /> {marker.label}
                  </button>
                ))}
              </div>
              {!plan.markers.length && <p className="hint">Ajoute des repères pour tracer la ronde.</p>}
              {plan.markers.length > 0 && !scheduleMarkerIds.length && <p className="hint">Utilise + pour construire la route dans l’ordre de passage.</p>}
            </fieldset>
            <label className="check"><input name="active" type="checkbox" defaultChecked /> Active</label>
            <p className="hint">Les tâches de ronde se créent automatiquement à l’enregistrement.</p>
            <button className="primary inline" disabled={busy === "schedule"}>{busy === "schedule" ? <LoaderCircle size={16} /> : <Plus size={16} />} Ajouter la ronde</button>
          </form>

        </section>
      )}

      <section className="panel plan-list-panel">
        <div className="entry-history-head">
          <h4>Repères</h4>
          <span className="hint">{plan.markers.length} élément(s)</span>
        </div>
        <div className="plan-list">
          {plan.markers.map((marker) => (
            <article className="plan-list-row" key={marker.id}>
              <div>
                <strong>{marker.label}</strong>
                <span>{planMarkerKindLabels[marker.kind] || marker.kind} · {marker.x}% / {marker.y}%</span>
                <p>{marker.notes || "Aucune note"}</p>
              </div>
              {canManage && (
                <div className="icon-actions">
                  <button type="button" className="icon-button" onClick={() => removeMarker(marker.id)} title="Supprimer"><Trash2 size={16} /></button>
                </div>
              )}
            </article>
          ))}
          {!plan.markers.length && <p className="hint">Aucun repère défini.</p>}
        </div>

        <div className="entry-history-head plan-section-head">
          <h4>Rondes</h4>
          <span className="hint">{plan.roundSchedules.filter((item) => item.active).length} active(s)</span>
        </div>
        <div className="plan-list">
          {plan.roundSchedules.map((schedule) => (
            <article className="plan-list-row" key={schedule.id}>
              <div>
                <strong>{schedule.title}</strong>
                <span>Chaque {schedule.everyMinutes} min · départ +{schedule.startOffsetMinutes} min{schedule.endOffsetMinutes ? ` · fin +${schedule.endOffsetMinutes} min` : ""}</span>
                <p>{schedule.description || "Sans description"}</p>
                <p>{schedule.checkpointMarkerIds.length ? `Repères: ${schedule.checkpointMarkerIds.map((id) => markerById.get(id)?.label || id).join(" → ")}` : "Sans repère"}</p>
                <p>{schedule.defaultAssigneeRole ? `Assignée à: ${schedule.defaultAssigneeRole === "AGENT" ? "Agent" : "Superviseur"}` : "Aucune préférence d’assignation"}</p>
              </div>
              <div className="icon-actions">
                <button type="button" className="icon-button" onClick={() => generateScheduleTasks(schedule.id)} title="Générer automatiquement"><Check size={16} /></button>
                {canManage && <button type="button" className="icon-button" onClick={() => removeSchedule(schedule.id)} title="Supprimer"><Trash2 size={16} /></button>}
              </div>
            </article>
          ))}
          {!plan.roundSchedules.length && <p className="hint">Aucune ronde récurrente définie.</p>}
        </div>
      </section>
    </div>
  );
}

function pointFromClient(stage: HTMLElement | null, clientX: number, clientY: number) {
  if (!stage) return null;
  const rect = stage.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
    y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))
  };
}

async function fileToCompressedDataUrl(file: File) {
  if (file.type === "image/svg+xml") return fileToDataUrl(file);
  const original = await fileToImage(file);
  const { width, height } = scaleToFit(original.width, original.height, PLAN_IMAGE_MAX_DIMENSION);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponible");
  ctx.drawImage(original, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", PLAN_IMAGE_QUALITY);
}

function fileToImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("Lecture du fichier impossible"));
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Image invalide"));
      image.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function scaleToFit(width: number, height: number, maxDimension: number) {
  if (width <= maxDimension && height <= maxDimension) return { width, height };
  const ratio = Math.min(maxDimension / width, maxDimension / height);
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Image invalide"));
    reader.readAsDataURL(file);
  });
}
