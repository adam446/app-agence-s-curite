import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "mailpit",
  port: Number(process.env.SMTP_PORT || 1025),
  secure: process.env.SMTP_SECURE === "true",
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" }
    : undefined
});

export async function sendPasswordLink(email: string, name: string, token: string) {
  const appUrl = process.env.APP_URL || "http://localhost:5174";
  const link = `${appUrl}/?resetToken=${encodeURIComponent(token)}`;
  await transporter.sendMail({
    from: process.env.EMAIL_FROM || "Sécurité Terrain <no-reply@security.local>",
    to: email,
    subject: "Définir votre mot de passe - Sécurité Terrain",
    text: `Bonjour ${name},\n\nUtilisez ce lien dans la prochaine heure pour définir votre mot de passe:\n${link}\n\nSi vous n'avez pas demandé ce lien, ignorez ce courriel.`,
    html: `<p>Bonjour ${name},</p><p>Utilisez le lien suivant dans la prochaine heure pour définir votre mot de passe:</p><p><a href="${link}">Définir mon mot de passe</a></p><p>Si vous n'avez pas demandé ce lien, ignorez ce courriel.</p>`
  });
}
