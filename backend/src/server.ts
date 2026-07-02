import cors from "cors";
import express from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { authRouter } from "./routes/auth.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { recordsRouter } from "./routes/records.js";
import { reportsRouter } from "./routes/reports.js";
import { shiftsRouter } from "./routes/shifts.js";
import { availabilityRouter } from "./routes/availability.js";
import { usersRouter } from "./routes/users.js";

const app = express();
const port = Number(process.env.PORT || 4000);

app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api", recordsRouter);
app.use("/api", shiftsRouter);
app.use("/api", availabilityRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/reports", reportsRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    return res.status(400).json({ message: "Donnees invalides", issues: error.flatten() });
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(",") : String(error.meta?.target || "");
    return res.status(409).json({ message: target.includes("shiftId") ? "Cette personne fait déjà partie du quart" : "Cette valeur est déjà utilisée" });
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
    return res.status(409).json({ message: "Le quart a changé pendant l’affectation; réessayez" });
  }

  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    return res.status(error.status).json({ message: error.message });
  }

  console.error(error);
  return res.status(500).json({ message: "Erreur serveur" });
});

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
