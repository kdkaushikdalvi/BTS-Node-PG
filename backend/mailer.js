import nodemailer from "nodemailer";

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;

/** False when SMTP is not set up: reset links are then written to the server log instead. */
export const mailConfigured = Boolean(SMTP_HOST);

const port = Number(SMTP_PORT) || 587;
const transport = mailConfigured
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465, // other ports upgrade with STARTTLS
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    })
  : null;

export async function sendPasswordReset({ name, email, link, minutes }) {
  if (!transport) {
    console.log(`Email is not configured (SMTP_HOST). Password reset link for ${email}:\n${link}`);
    return;
  }
  await transport.sendMail({
    from: MAIL_FROM || SMTP_USER,
    to: { name, address: email },
    subject: "Reset your Belding QA password",
    text: [
      `Hello ${name},`,
      "",
      "Use this link to choose a new password:",
      link,
      "",
      `It works once and expires in ${minutes} minutes. If you did not ask for it, ignore this email; your password stays the same.`,
    ].join("\n"),
  });
}
