import { PrismaClient, RiskLevel, Role } from "@prisma/client";
import { hashPassword } from "../src/lib/auth.js";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await hashPassword("password123");

  const admin = await prisma.user.upsert({
    where: { email: "admin@demo.local" },
    update: {},
    create: { name: "Admin Demo", email: "admin@demo.local", passwordHash, passwordSetAt: new Date(), role: Role.ADMIN }
  });
  const supervisor = await prisma.user.upsert({
    where: { email: "supervisor@demo.local" },
    update: {},
    create: { name: "Superviseur Demo", email: "supervisor@demo.local", passwordHash, passwordSetAt: new Date(), role: Role.SUPERVISOR }
  });
  const agent = await prisma.user.upsert({
    where: { email: "agent@demo.local" },
    update: {},
    create: { name: "Agent Demo", email: "agent@demo.local", passwordHash, passwordSetAt: new Date(), role: Role.AGENT }
  });

  if ((await prisma.incident.count()) === 0) {
    await prisma.incident.createMany({
      data: [
        {
          type: "Intrusion",
          description: "Porte de service forcee",
          location: "Entrepot nord",
          occurredAt: new Date(),
          riskLevel: RiskLevel.HIGH,
          status: "OPEN",
          agentId: agent.id
        },
        {
          type: "Alarme",
          description: "Declenchement detecteur quai 2",
          location: "Quai livraison",
          occurredAt: new Date(Date.now() - 86400000),
          riskLevel: RiskLevel.MEDIUM,
          status: "IN_PROGRESS",
          agentId: supervisor.id
        }
      ]
    });
  }

  if ((await prisma.patrol.count()) === 0) {
    await prisma.patrol.createMany({
      data: [
        {
          site: "Site principal",
          zone: "Perimetre exterieur",
          startedAt: new Date(Date.now() - 7200000),
          endedAt: new Date(Date.now() - 5400000),
          checkpoints: ["Barriere est", "Parking", "Quai 1"],
          anomalies: "Eclairage faible parking",
          riskLevel: RiskLevel.MEDIUM,
          status: "ANOMALY",
          agentId: agent.id
        },
        {
          site: "Site principal",
          zone: "Bureaux",
          startedAt: new Date(Date.now() - 3600000),
          endedAt: new Date(Date.now() - 1800000),
          checkpoints: ["Accueil", "Etage 1", "Salle serveur"],
          riskLevel: RiskLevel.LOW,
          status: "COMPLETED",
          agentId: admin.id
        }
      ]
    });
  }

  if ((await prisma.accessLog.count()) === 0) {
    await prisma.accessLog.create({
      data: {
        personName: "Camille Tremblay",
        company: "Maintenance ABC",
        reason: "Intervention climatisation",
        zone: "Salle technique",
        enteredAt: new Date(Date.now() - 10800000),
        validated: true,
        riskLevel: RiskLevel.LOW,
        agentId: agent.id
      }
    });
  }

  if ((await prisma.observation.count()) === 0) {
    await prisma.observation.create({
      data: {
        category: "Securite incendie",
        note: "Extincteur partiellement obstrue",
        location: "Couloir B",
        observedAt: new Date(Date.now() - 5400000),
        riskLevel: RiskLevel.MEDIUM,
        followUpNeeded: true,
        status: "OPEN",
        agentId: agent.id
      }
    });
  }

  if ((await prisma.workShift.count()) === 0) {
    const shift = await prisma.workShift.create({
      data: {
        title: "Quart soir - site principal",
        shiftType: "SURVEILLANCE",
        site: "Site principal",
        zone: "Entrepot et bureaux",
        scheduledStart: new Date(Date.now() - 4 * 3600000),
        scheduledEnd: new Date(Date.now() + 4 * 3600000),
        actualStart: new Date(Date.now() - 4 * 3600000),
        breakMinutes: 30,
        hourlyRate: 24.5,
        status: "ACTIVE",
        clockStatus: "CLOCKED_IN",
        notes: "Priorite sur les acces livraison.",
        agentId: agent.id,
        members: {
          create: { userId: agent.id, role: Role.AGENT, clockStatus: "CLOCKED_IN", actualStart: new Date(Date.now() - 4 * 3600000) }
        }
      }
    });

    await prisma.shiftPunch.create({
      data: { shiftId: shift.id, userId: agent.id, type: "CLOCK_IN", punchedAt: shift.actualStart! }
    });

    await prisma.shiftTask.createMany({
      data: [
        {
          title: "Verifier les quais",
          description: "Controle visuel des quais 1 a 4.",
          priority: RiskLevel.MEDIUM,
          status: "IN_PROGRESS",
          acceptedAt: new Date(Date.now() - 3 * 3600000),
          startedAt: new Date(Date.now() - 2 * 3600000),
          shiftId: shift.id,
          assignedToId: agent.id,
          createdById: supervisor.id
        },
        {
          title: "Valider registre visiteurs",
          description: "Fermer les acces encore ouverts.",
          priority: RiskLevel.HIGH,
          status: "TODO",
          shiftId: shift.id,
          assignedToId: agent.id,
          createdById: supervisor.id
        }
      ]
    });

    await prisma.shiftReport.create({
      data: {
        type: "DAILY",
        title: "Rapport mi-quart",
        content: "Activite normale. Une anomalie d'eclairage reste a suivre.",
        shiftId: shift.id,
        authorId: agent.id
      }
    });

    await prisma.complaint.create({
      data: {
        subject: "Bruit au quai 2",
        complainant: "Locataire bureau B",
        complainantContact: "locataire@example.local",
        category: "Nuisance",
        occurredAt: new Date(),
        location: "Quai 2",
        desiredOutcome: "Faire cesser le bruit tardif",
        targetUserId: agent.id,
        details: "Plainte recue concernant du bruit pendant une livraison tardive.",
        riskLevel: RiskLevel.LOW,
        status: "OPEN",
        agentId: agent.id
      }
    });
  }

  if ((await prisma.availability.count()) === 0) {
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    monday.setHours(0, 0, 0, 0);
    const nextThursday = new Date(monday);
    nextThursday.setDate(nextThursday.getDate() + 3);
    nextThursday.setHours(0, 0, 0, 0);

    await prisma.availability.createMany({
      data: [
        {
          userId: agent.id,
          mode: "RECURRING",
          startDate: monday,
          weekdays: [0, 2],
          frequencyWeeks: 1,
          startTime: "08:00",
          endTime: "16:00",
          kind: "AVAILABLE",
          notes: "Disponible lundi et mercredi"
        },
        {
          userId: supervisor.id,
          mode: "CUSTOM",
          date: nextThursday,
          startTime: "09:00",
          endTime: "17:00",
          kind: "UNAVAILABLE",
          notes: "Réunion"
        }
      ]
    });
  }

  await prisma.workShift.updateMany({
    where: { title: "Quart soir - site principal", shiftType: "REGULAR" },
    data: { shiftType: "SURVEILLANCE" }
  });
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
