import "server-only";
import nodemailer from "nodemailer";

/**
 * Business enquiries are emailed to the company mailbox (Zoho Mail for fadarus.ae).
 * Settings come from environment variables (set them in Vercel → Project → Settings →
 * Environment Variables, and in .env for local use). The password is never stored in code.
 *
 *   SMTP_PASS    required: the mailbox password, or a Zoho "application-specific password"
 *   SMTP_USER    the mailbox that sends (default contact@fadarus.ae)
 *   SMTP_HOST    default smtp.zoho.in  (paid Zoho Mail plans may need smtppro.zoho.in)
 *   SMTP_PORT    default 465 (SSL)
 *   ENQUIRY_TO   where enquiries are delivered (default contact@fadarus.ae)
 */
export const ENQUIRY_TO = process.env.ENQUIRY_TO || "contact@fadarus.ae";

export type Enquiry = { name: string; email: string; phone: string; company: string; interest: string; message: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mailConfigured() {
  return !!process.env.SMTP_PASS;
}

export async function sendEnquiryEmail(e: Enquiry, siteName: string): Promise<{ sent: boolean; error?: string }> {
  if (!mailConfigured()) return { sent: false, error: "SMTP_PASS is not set" };
  const user = process.env.SMTP_USER || "contact@fadarus.ae";
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.zoho.in",
    port,
    secure: port === 465,
    auth: { user, pass: process.env.SMTP_PASS },
  });

  const rows: [string, string][] = [
    ["Name", e.name],
    ["Email", e.email],
    ["Phone", e.phone],
    ["Company", e.company],
    ["Area of interest", e.interest],
  ];
  const text = `New business enquiry from the ${siteName} website\n\n${rows.map(([k, v]) => `${k}: ${v || "-"}`).join("\n")}\n\nMessage:\n${e.message}\n`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#253027">
<h2 style="font-family:Georgia,serif;font-weight:normal;color:#0b261b">New business enquiry</h2>
<p style="color:#56645a">Sent from the ${esc(siteName)} website.</p>
<table cellpadding="6" style="border-collapse:collapse">${rows
    .map(([k, v]) => `<tr><td style="color:#84632a;font-weight:bold;white-space:nowrap">${esc(k)}</td><td>${esc(v || "-")}</td></tr>`)
    .join("")}</table>
<p style="margin-top:18px;font-weight:bold;color:#84632a">Message</p>
<p style="white-space:pre-wrap">${esc(e.message)}</p></div>`;

  try {
    await transport.sendMail({
      from: { name: `${siteName} website`, address: user },
      to: ENQUIRY_TO,
      replyTo: { name: e.name, address: e.email },
      subject: `New business enquiry: ${e.name}${e.company ? ` (${e.company})` : ""}`,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}
