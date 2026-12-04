/**
 * Checks for the Business Enquiries form, so test or fake details (123@gmail.com, abc@gmail.com,
 * test@test.com, "asdf", "0000000"...) are stopped with a clear message, while real customers
 * (Gmail, Outlook, Yahoo, iCloud or company addresses) always get through.
 *
 * Pure functions: used by the form in the browser (instant feedback) and again on the server
 * (the server's answer is the one that counts). The server additionally checks that the email's
 * domain can receive mail (see enquiry-mx.ts).
 *
 * Tests: npx tsx scripts/qa/enquiry-validation.test.ts
 */

export type Check = { ok: true } | { ok: false; message: string; suggestion?: string };
const ok: Check = { ok: true };
const no = (message: string, suggestion?: string): Check => ({ ok: false, message, suggestion });

/* ---------------- email ---------------- */

// Mailbox names people type when they do not want to give a real address
const PLACEHOLDER_LOCALS = new Set([
  "test", "tests", "testing", "tester", "test1", "test12", "test123", "testtest", "abc", "abcd", "abcde", "abcdef", "abc123",
  "xyz", "xyz123", "asdf", "asdfg", "asdfgh", "asdfghjkl", "qwerty", "qwert", "zxcv", "zxcvb", "sample", "demo", "dummy", "fake",
  "noemail", "no-email", "nomail", "none", "null", "nil", "na", "n.a", "example", "foo", "bar", "foobar", "temp", "temporary",
  "someone", "somebody", "anonymous", "anon", "nobody", "yourname", "yourmail", "youremail", "name", "email", "mail", "myemail", "mymail",
  "a", "aa", "aaa", "b", "x", "xx", "xxx", "xxxx",
]);

// Throwaway (disposable) inbox services
const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com", "10minutemail.com", "10minutemail.net", "tempmail.com",
  "temp-mail.org", "tempmail.net", "tempmailo.com", "yopmail.com", "yopmail.net", "trashmail.com", "trashmail.net", "dispostable.com",
  "getnada.com", "nada.email", "maildrop.cc", "throwawaymail.com", "fakeinbox.com", "mintemail.com", "mohmal.com", "emailondeck.com",
  "mailnesia.com", "spamgourmet.com", "spam4.me", "mytemp.email", "tempinbox.com", "burnermail.io", "inboxkitten.com", "moakt.com",
  "tmail.ws", "tmpmail.org", "tmpmail.net", "mail.tm", "1secmail.com", "1secmail.net", "minuteinbox.com", "discard.email", "mailpoof.com",
]);

// Domains reserved for examples and testing: they never receive mail
const RESERVED = /(^|\.)(example\.(com|net|org)|test|invalid|localhost|local|example)$/i;
const FAKE_DOMAINS = new Set(["test.com", "testing.com", "fake.com", "fakemail.com", "abc.com", "xyz.com", "asdf.com", "domain.com", "email.test", "mail.test", "sample.com", "demo.com", "dummy.com", "none.com", "noemail.com", "nomail.com"]);

// Well-known real mail providers (also used for "did you mean" suggestions)
const PROVIDERS = [
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "ymail.com", "hotmail.com", "outlook.com", "live.com", "msn.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "protonmail.com", "proton.me", "zoho.com", "zohomail.com", "gmx.com", "mail.com",
  "rediffmail.com", "yandex.com", "hotmail.co.uk", "outlook.in", "live.in",
];
// Typos that are the right distance from a provider but are themselves real providers: never "correct" them
const REAL_NEAR_PROVIDERS = new Set(["mail.com", "gmx.com", "me.com", "mac.com", "msn.com", "aol.com", "ymail.com", "live.com", "live.in", "zoho.com"]);

function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? d[i - 2][j - 2] + 1 : Infinity);
  return d[a.length][b.length];
}

/** "ravi@gmial.com" -> "ravi@gmail.com"; null when the domain looks fine. */
export function suggestDomain(domain: string): string | null {
  const d = domain.toLowerCase();
  if (PROVIDERS.includes(d) || REAL_NEAR_PROVIDERS.has(d)) return null;
  // common endings typed wrong: gmail.co / gmail.con / gmail.cm / gmail.om
  const fixedTld = d.replace(/\.(co|con|cm|om|comm|cmo|vom|xom|c)$/, ".com");
  if (fixedTld !== d && PROVIDERS.includes(fixedTld)) return fixedTld;
  let best: string | null = null;
  let bestD = 3;
  for (const p of PROVIDERS) {
    const dist = distance(d, p);
    if (dist < bestD) {
      bestD = dist;
      best = p;
    }
  }
  return best && bestD <= 2 ? best : null;
}

const onlySameChar = (s: string) => s.length > 1 && /^(.)\1+$/.test(s);

/** Provider-specific username rules: real Gmail / Yahoo / Outlook / iCloud names cannot be "abc" or "123". */
function providerRule(local: string, domain: string): Check {
  const base = local.split("+")[0];
  if (domain === "gmail.com" || domain === "googlemail.com") {
    const name = base.replace(/\./g, "");
    // Gmail: 6–30 letters, numbers and dots, and at least one letter
    if (!/^[a-z0-9.]+$/i.test(base) || name.length < 6 || name.length > 30 || !/[a-z]/i.test(name)) return no("This doesn't look like a real Gmail address. Please check it.");
  } else if (/^(yahoo\.|ymail\.com$)/.test(domain)) {
    if (base.length < 4 || !/^[a-z]/i.test(base)) return no("This doesn't look like a real Yahoo address. Please check it.");
  } else if (/^(hotmail|outlook|live|msn)\./.test(domain)) {
    if (base.length < 3 || !/^[a-z]/i.test(base)) return no("This doesn't look like a real Outlook / Hotmail address. Please check it.");
  } else if (/^(icloud|me|mac)\.com$/.test(domain)) {
    if (base.length < 3 || !/^[a-z]/i.test(base)) return no("This doesn't look like a real iCloud address. Please check it.");
  }
  return ok;
}

export function checkEmail(raw: string): Check {
  const email = raw.trim().toLowerCase();
  if (!email) return no("Please enter your email address.");
  if (email.length > 160) return no("This email address is too long.");
  // basic shape: one @, a name, a domain with a dot and a 2+ letter ending, no spaces or double dots
  const m = /^([a-z0-9!#$%&'*+/=?^_`{|}~.-]+)@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24})$/.exec(email);
  if (!m || email.includes("..") || /^\.|\.@|@-|-\./.test(email)) return no("Please enter a valid email address, for example name@company.com.");
  const [, local, domain] = m;

  const sug = suggestDomain(domain);
  if (sug) return no(`Did you mean ${local}@${sug}?`, `${local}@${sug}`);
  if (RESERVED.test(domain) || FAKE_DOMAINS.has(domain)) return no("Please use your real email address so we can reply to you.");
  if (DISPOSABLE.has(domain) || [...DISPOSABLE].some((d) => domain.endsWith("." + d))) return no("Temporary email addresses can't be used. Please use your regular email address.");

  const base = local.split("+")[0];
  if (PLACEHOLDER_LOCALS.has(base) || onlySameChar(base.replace(/[._-]/g, "")) || /^\d{1,7}$/.test(base))
    return no("Please use your real email address so we can reply to you.");
  return providerRule(local, domain);
}

/* ---------------- name ---------------- */

const PLACEHOLDER_NAMES = new Set([
  "test", "testing", "tester", "abc", "abcd", "xyz", "asdf", "qwerty", "name", "your name", "yourname", "full name", "fullname", "first last",
  "sample", "demo", "dummy", "fake", "none", "null", "na", "n/a", "anonymous", "anon", "user", "admin", "aaa", "xxx", "no name", "noname",
]);

export function checkName(raw: string): Check {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2) return no("Please enter your name.");
  if (name.length > 120) return no("This name is too long.");
  if (!/\p{L}/u.test(name)) return no("Please enter your name using letters.");
  if (/https?:|www\.|@|\.(com|net|org|ru|xyz)\b/i.test(name)) return no("Please enter just your name.");
  const letters = name.toLowerCase().replace(/[^\p{L}]/gu, "");
  if (PLACEHOLDER_NAMES.has(name.toLowerCase()) || onlySameChar(letters) || (/\d/.test(name) && (name.match(/\d/g) || []).length > letters.length))
    return no("Please enter your real name.");
  return ok;
}

/* ---------------- phone (optional) ---------------- */

export function checkPhone(raw: string): Check {
  const phone = raw.trim();
  if (!phone) return ok; // optional
  if (!/^\+?[\d\s().-]+$/.test(phone)) return no("Please enter a phone number using digits only, for example +971 50 123 4567.");
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return no("Please check your phone number: it should have 7 to 15 digits.");
  if (onlySameChar(digits) || "01234567890123456789".includes(digits) || "98765432109876543210".includes(digits))
    return no("Please enter your real phone number.");
  return ok;
}

/* ---------------- message ---------------- */

export function checkMessage(raw: string): Check {
  const msg = raw.trim();
  if (msg.length < 10) return no("Please write a short message (at least 10 characters).");
  if (msg.length > 4000) return no("Your message is too long (4,000 characters at most).");
  const words = msg.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
  const letters = msg.replace(/[^\p{L}]/gu, "");
  const latin = msg.replace(/[^a-z]/gi, "");
  // keyboard mashing: no spaces in a long string, no vowels, or one character repeated
  const noVowels = latin.length >= 8 && !/[aeiouy]/i.test(latin);
  if (words.length < 2 || noVowels || onlySameChar(letters.toLowerCase()) || /(.)\1{6,}/.test(msg))
    return no("Please describe your enquiry in a few words.");
  if ((msg.match(/https?:\/\//gi) || []).length > 3) return no("Please remove the links from your message.");
  if (PLACEHOLDER_LOCALS.has(msg.toLowerCase()) || /^(test|testing|hello|hi|asdf)[\s.!]*$/i.test(msg)) return no("Please describe your enquiry in a few words.");
  return ok;
}

/** Runs every check; returns field -> message for the ones that fail. */
export function checkEnquiry(d: { name: string; email: string; phone?: string; message: string }) {
  const errors: Record<string, string> = {};
  const suggestions: Record<string, string> = {};
  const add = (k: string, c: Check) => {
    if (!c.ok) {
      errors[k] = c.message;
      if (c.suggestion) suggestions[k] = c.suggestion;
    }
  };
  add("name", checkName(d.name));
  add("email", checkEmail(d.email));
  add("phone", checkPhone(d.phone || ""));
  add("message", checkMessage(d.message));
  return { errors, suggestions };
}
