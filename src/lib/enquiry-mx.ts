import { promises as dns } from "node:dns";

const KNOWN_OK = new Set(["gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "me.com", "aol.com", "fadarus.ae"]);

const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/**
 * Can this email's domain receive mail? Looks up the domain's mail servers (MX), or failing that
 * its address record, as mail standards allow. Returns false only when the domain clearly does not
 * exist or has no mail setup. If the lookup itself fails (timeout, network), returns true so a real
 * customer is never blocked by a temporary problem.
 */
export async function domainAcceptsMail(email: string): Promise<boolean> {
  const domain = email.split("@")[1]?.trim().toLowerCase();
  if (!domain) return false;
  if (KNOWN_OK.has(domain)) return true;
  try {
    const mx = await withTimeout(dns.resolveMx(domain), 3000);
    if (mx.some((r) => r.exchange && r.exchange !== ".")) return true;
    if (mx.length) return false; // "null MX": the domain says it accepts no mail
  } catch (err: any) {
    if (err?.message === "timeout") return true;
    if (err?.code !== "ENOTFOUND" && err?.code !== "ENODATA") return true; // temporary DNS trouble: do not block
  }
  try {
    const a = await withTimeout(dns.resolve4(domain), 3000);
    return a.length > 0;
  } catch (err: any) {
    if (err?.message === "timeout") return true;
    return !(err?.code === "ENOTFOUND" || err?.code === "ENODATA");
  }
}
