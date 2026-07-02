import { Router } from "express";
import PDFDocument from "pdfkit";
import { Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { filterSchema } from "../lib/validation.js";
import { calculateShiftHours } from "../lib/shiftHours.js";

export const reportsRouter = Router();

reportsRouter.get("/pdf", requireAuth, requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const dateWhere = (field: string) => ({
      ...(filters.from || filters.to
        ? {
            [field]: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {})
            }
          }
        : {}),
      ...(filters.riskLevel ? { riskLevel: filters.riskLevel } : {}),
      ...(filters.agentId ? { agentId: filters.agentId } : {})
    });

    const [incidents, patrols, accessLogs, observations, shifts, complaints] = await Promise.all([
      prisma.incident.findMany({ where: dateWhere("occurredAt"), include: { agent: true }, orderBy: { occurredAt: "desc" } }),
      prisma.patrol.findMany({ where: dateWhere("startedAt"), include: { agent: true }, orderBy: { startedAt: "desc" } }),
      prisma.accessLog.findMany({ where: dateWhere("enteredAt"), include: { agent: true }, orderBy: { enteredAt: "desc" } }),
      prisma.observation.findMany({ where: dateWhere("observedAt"), include: { agent: true }, orderBy: { observedAt: "desc" } }),
      prisma.workShift.findMany({
        where: {
          ...(filters.from || filters.to
            ? {
                scheduledStart: {
                  ...(filters.from ? { gte: filters.from } : {}),
                  ...(filters.to ? { lte: filters.to } : {})
                }
              }
            : {}),
          ...(filters.agentId ? { agentId: filters.agentId } : {})
        },
        include: { agent: true, tasks: true, reports: true, punches: { orderBy: { punchedAt: "asc" } } },
        orderBy: { scheduledStart: "desc" }
      }),
      prisma.complaint.findMany({
        where: {
          AND: [
            dateWhere("createdAt"),
            req.user!.role === Role.ADMIN
              ? { OR: [{ agentId: req.user!.id }, { targetUserId: { not: req.user!.id } }] }
              : { OR: [{ agentId: req.user!.id }, { scope: "STANDARD", targetUserId: { not: req.user!.id } }] }
          ]
        },
        include: { agent: true, targetUser: { select: { id: true, name: true, role: true, isActive: true } } },
        orderBy: { createdAt: "desc" }
      })
    ]);

    const shiftHours = shifts.reduce((total, shift) => total + calculateShiftHours(shift), 0);
    const payroll = shifts.reduce((total, shift) => {
      const hours = calculateShiftHours(shift);
      return total + hours * Number(shift.hourlyRate);
    }, 0);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "attachment; filename=rapport-securite-terrain.pdf");

    const doc = new PDFDocument({ margin: 42 });
    doc.pipe(res);

    doc.fontSize(20).text("Rapport securite terrain", { underline: true });
    doc.moveDown(0.5);
    doc.fontSize(10).text(`Genere le ${new Date().toLocaleString("fr-CA")}`);
    doc.text(`Periode: ${filters.from?.toLocaleDateString("fr-CA") || "debut"} au ${filters.to?.toLocaleDateString("fr-CA") || "aujourd'hui"}`);
    doc.moveDown();

    doc.fontSize(14).text("Synthese");
    doc.fontSize(11).text(`Incidents: ${incidents.length}`);
    doc.text(`Rondes: ${patrols.length}`);
    doc.text(`Acces: ${accessLogs.length}`);
    doc.text(`Observations: ${observations.length}`);
    doc.text(`Quarts: ${shifts.length}`);
    doc.text(`Heures: ${Math.round(shiftHours * 100) / 100}`);
    doc.text(`Paie estimee: ${Math.round(payroll * 100) / 100} $`);
    doc.text(`Plaintes: ${complaints.length}`);
    doc.moveDown();

    const section = (title: string, rows: string[]) => {
      doc.fontSize(14).text(title);
      if (!rows.length) doc.fontSize(10).text("Aucune entree.");
      for (const row of rows.slice(0, 30)) {
        doc.fontSize(9).text(`- ${row}`, { continued: false });
      }
      doc.moveDown();
    };

    section(
      "Incidents",
      incidents.map((item) => `${item.occurredAt.toISOString().slice(0, 10)} | ${item.riskLevel} | ${item.type} | ${item.location} | ${item.agent?.name || "Non assigné"}`)
    );
    section(
      "Rondes",
      patrols.map((item) => `${item.startedAt.toISOString().slice(0, 10)} | ${item.riskLevel} | ${item.site}/${item.zone} | ${item.status} | ${item.agent?.name || "Non assigné"}`)
    );
    section(
      "Acces",
      accessLogs.map((item) => `${item.enteredAt.toISOString().slice(0, 10)} | ${item.riskLevel} | ${item.personName} | ${item.zone} | ${item.agent?.name || "Non assigné"}`)
    );
    section(
      "Observations",
      observations.map((item) => `${item.observedAt.toISOString().slice(0, 10)} | ${item.riskLevel} | ${item.category} | ${item.location} | ${item.agent?.name || "Non assigné"}`)
    );
    section(
      "Quarts de travail",
      shifts.map((item) => {
        const hours = calculateShiftHours(item);
        return `${item.scheduledStart.toISOString().slice(0, 10)} | ${item.status} | ${item.site}/${item.zone} | ${item.agent?.name || "Non assigné"} | ${hours.toFixed(2)} h | ${(hours * Number(item.hourlyRate)).toFixed(2)} $ | taches ${item.tasks.length} | rapports ${item.reports.length}`;
      })
    );
    section(
      "Plaintes",
      complaints.map((item) => `${item.createdAt.toISOString().slice(0, 10)} | ${item.riskLevel} | ${item.status} | ${item.subject} | ${item.agent.name} | visée ${item.targetUser?.name || "N/A"} | urgence ${item.immediateRisk ? "oui" : "non"} | lien ${item.relationshipToTarget || "n/a"}`)
    );

    doc.end();
  } catch (error) {
    return next(error);
  }
});
