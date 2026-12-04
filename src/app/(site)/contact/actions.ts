"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { getSettings, getVerticals } from "@/lib/content";
import { ENQUIRY_TO, sendEnquiryEmail } from "@/lib/mailer";
import { db } from "@/lib/db";
import { checkEnquiry } from "@/lib/enquiry-validation";
import { domainAcceptsMail } from "@/lib/enquiry-mx";

const schema = z.object({
  name: z.string().trim().min(2, "name").max(120, "name"),
  email: z.string().trim().email("email").max(160, "email"),
  phone: z.string().trim().max(40).optional().default(""),
  company: z.string().trim().max(160).optional().default(""),
  interest: z.string().trim().max(160).optional().default(""),
  message: z.string().trim().min(10, "message").max(4000, "message"),
});

export type EnquiryState = { ok: boolean; errors?: Record<string, string>; suggestions?: Record<string, string>; error?: string };

const hits = new Map<string, number[]>();

export async function submitEnquiry(_: EnquiryState, form: FormData): Promise<EnquiryState> {
  // Honeypot: bots fill hidden fields
  if (String(form.get("website") || "")) return { ok: true };

  const L = (await getSettings()).labels;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 5) return { ok: false, error: L.errTooMany };

  const raw = Object.fromEntries(form);
  const text = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");

  // Every check runs together so all problems show at once, each with its own message.
  // 1) Stop test or fake details (123@gmail.com, test@test.com, "asdf", 0000000...)
  const { errors, suggestions } = checkEnquiry({ name: text("name"), email: text("email"), phone: text("phone"), message: text("message") });
  // 2) Basic shape and length limits
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const msg: Record<string, string> = { name: L.errName, email: L.errEmail, message: L.errMessage };
    for (const i of parsed.error.issues) {
      const k = String(i.path[0]);
      errors[k] ??= msg[k] || L.errFix;
    }
  }
  // 3) The email's domain must be able to receive mail
  if (parsed.success && !errors.email && !(await domainAcceptsMail(parsed.data.email))) errors.email = "This email address can't receive messages. Please check it.";
  if (!parsed.success || Object.keys(errors).length) return { ok: false, errors, suggestions, error: L.errFix };
  const data = parsed.data;

  const s = await getSettings();
  const interest = (await getVerticals()).find((v) => v.slug === data.interest)?.title || data.interest;

  // 1) Email it to the company mailbox (contact@fadarus.ae). This is the delivery that matters on the live site.
  const mail = await sendEnquiryEmail({ ...data, interest }, s.brand.fullName || s.brand.name);
  if (!mail.sent) console.error("[enquiry] email not sent:", mail.error);

  // 2) Also keep a copy in the database where it can be written (local / server with a disk; not on Vercel).
  let saved = false;
  try {
    await db.enquiry.create({ data });
    saved = true;
  } catch (err) {
    console.error("[enquiry] not saved to database:", err instanceof Error ? err.message : err);
  }

  if (!mail.sent && !saved) return { ok: false, error: (L.errSend || "Your message could not be sent. Please email us at {email}.").replace("{email}", ENQUIRY_TO) };
  hits.set(ip, [...recent, now]);
  return { ok: true };
}
