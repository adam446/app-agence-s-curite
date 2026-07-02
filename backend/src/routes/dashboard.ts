import { Router } from "express";
import { Role, type Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const dashboardRouter = Router();

dashboardRouter.get("/", requireAuth, requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const shiftWhere: Prisma.WorkShiftWhereInput = req.user!.role === Role.ADMIN
      ? {}
      : { members: { some: { userId: req.user!.id, role: Role.SUPERVISOR, status: "ACTIVE" } } };
    const complaintWhere: Prisma.ComplaintWhereInput = req.user!.role === Role.ADMIN
      ? { OR: [{ agentId: req.user!.id }, { targetUserId: { not: req.user!.id } }] }
      : { OR: [{ agentId: req.user!.id }, { scope: "STANDARD", targetUserId: { not: req.user!.id } }] };

    const [shifts, tasks, incidents, patrols, observations, complaints, reviewDepartures] = await Promise.all([
      prisma.workShift.findMany({ where: shiftWhere, include: { members: true } }),
      prisma.shiftTask.findMany({ where: { shift: shiftWhere } }),
      prisma.incident.findMany({ where: { shift: shiftWhere } }),
      prisma.patrol.findMany({ where: { shift: shiftWhere } }),
      prisma.observation.findMany({ where: { shift: shiftWhere } }),
      prisma.complaint.findMany({ where: complaintWhere, include: { targetUser: { select: { name: true } } } }),
      prisma.shiftMembership.findMany({ where: { departureReviewNeeded: true, shift: shiftWhere }, include: { user: { select: { name: true } }, shift: { select: { title: true } } } })
    ]);

    const alerts = [
      ...reviewDepartures.map((item) => ({ id: item.id, kind: "Départ à documenter", riskLevel: "HIGH", title: `${item.user.name} · ${item.shift.title}`, date: item.leftAt ?? item.joinedAt })),
      ...incidents.filter((item) => item.status !== "CLOSED").map((item) => ({ id: item.id, kind: "Incident", riskLevel: item.riskLevel, title: `${item.type} · ${item.location}`, date: item.occurredAt })),
      ...observations.filter((item) => item.followUpNeeded).map((item) => ({ id: item.id, kind: "Observation", riskLevel: item.riskLevel, title: `${item.category} · ${item.location}`, date: item.observedAt })),
      ...patrols.filter((item) => item.status === "ANOMALY").map((item) => ({ id: item.id, kind: "Ronde", riskLevel: item.riskLevel, title: `${item.site} · ${item.zone}`, date: item.startedAt })),
      ...complaints.filter((item) => item.status !== "RESOLVED").map((item) => ({ id: item.id, kind: "Plainte", riskLevel: item.riskLevel, title: `${item.subject} · ${item.targetUser?.name || "Cible inconnue"}`, date: item.createdAt }))
    ].sort((a, b) => riskRank(a.riskLevel) - riskRank(b.riskLevel) || new Date(a.date).getTime() - new Date(b.date).getTime());

    return res.json({
      statusCounts: {
        activeShifts: shifts.filter((item) => item.status === "ACTIVE").length,
        activeMembers: shifts.flatMap((item) => item.members).filter((item) => item.status === "ACTIVE" && (item.clockStatus === "CLOCKED_IN" || item.clockStatus === "ON_BREAK")).length,
        openTasks: tasks.filter((item) => item.status !== "DONE").length,
        openComplaints: complaints.filter((item) => item.status !== "RESOLVED").length,
        departureReviews: reviewDepartures.length
      },
      alerts: alerts.slice(0, 20)
    });
  } catch (error) {
    return next(error);
  }
});

function riskRank(risk: string) {
  return { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }[risk] ?? 4;
}
