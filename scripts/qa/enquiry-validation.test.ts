/**
 * Test cases for the Business Enquiries form checks.
 * Run: npx tsx scripts/qa/enquiry-validation.test.ts
 * Every "pass" case must be accepted (real customers) and every "fail" case rejected (test / fake details).
 */
import { checkEmail, checkMessage, checkName, checkPhone } from "../../src/lib/enquiry-validation";
import { domainAcceptsMail } from "../../src/lib/enquiry-mx";

type Case = [string, boolean, string?]; // value, should pass, expected suggestion
let failed = 0;
let total = 0;

function run(title: string, fn: (v: string) => { ok: boolean; message?: string; suggestion?: string }, cases: Case[]) {
  console.log(`\n${title}`);
  for (const [value, shouldPass, suggestion] of cases) {
    total++;
    const r = fn(value) as any;
    let good = r.ok === shouldPass;
    if (good && suggestion) good = r.suggestion === suggestion;
    if (!good) failed++;
    const shown = JSON.stringify(value).padEnd(44);
    console.log(`  ${good ? "PASS" : "FAIL"}  ${shown} expected ${shouldPass ? "accept" : "reject"}${suggestion ? ` (suggest ${suggestion})` : ""} -> ${r.ok ? "accepted" : `rejected: ${r.message}`}`);
  }
}

run("EMAIL", checkEmail, [
  // real customers: must be accepted
  ["ravi.kumar@gmail.com", true],
  ["Priya.Sharma92@gmail.com", true],
  ["john.doe+enquiry@gmail.com", true],
  ["ahmed_ali@yahoo.com", true],
  ["fatima.k@outlook.com", true],
  ["s.menon@hotmail.co.uk", true],
  ["anand@icloud.com", true],
  ["info@fadarus.ae", true],
  ["sales@al-futtaim.ae", true],
  ["procurement@company.co.in", true],
  ["contact@mail.com", true],
  // test / fake details: must be rejected
  ["123@gmail.com", false],
  ["abc@gmail.com", false],
  ["test@gmail.com", false],
  ["asdf@gmail.com", false],
  ["aaaaaa@gmail.com", false],
  ["12345678@gmail.com", false],
  ["test@test.com", false],
  ["user@example.com", false],
  ["someone@example.org", false],
  ["me@localhost", false],
  ["x@mailinator.com", false],
  ["ravi@yopmail.com", false],
  ["temp@10minutemail.com", false],
  ["dummy@company.com", false],
  ["fake@fake.com", false],
  ["ab@yahoo.com", false],
  ["1john@outlook.com", false],
  // typing mistakes: rejected with a "did you mean" suggestion
  ["ravi@gmial.com", false, "ravi@gmail.com"],
  ["ravi@gmal.com", false, "ravi@gmail.com"],
  ["ravi@gamil.com", false, "ravi@gmail.com"],
  ["ravi@gmail.con", false, "ravi@gmail.com"],
  ["ravi@gmail.co", false, "ravi@gmail.com"],
  ["ravi@hotmial.com", false, "ravi@hotmail.com"],
  ["ravi@outlok.com", false, "ravi@outlook.com"],
  ["ravi@yaho.com", false, "ravi@yahoo.com"],
  // broken format
  ["ravi.gmail.com", false],
  ["ravi@", false],
  ["ravi@gmail", false],
  ["ravi@@gmail.com", false],
  ["ravi kumar@gmail.com", false],
  ["ravi..kumar@gmail.com", false],
  ["", false],
]);

run("NAME", checkName, [
  ["Ravi Kumar", true],
  ["Fatima Al Mansoori", true],
  ["J. Smith", true],
  ["Anne-Marie O'Neil", true],
  ["محمد علي", true],
  ["रवि कुमार", true],
  ["test", false],
  ["abc", false],
  ["name", false],
  ["asdf", false],
  ["aaaa", false],
  ["12345", false],
  ["x", false],
  ["Ravi 98765 43210", false],
  ["www.cheap-seo.com", false],
  ["ravi@gmail.com", false],
]);

run("PHONE (optional)", checkPhone, [
  ["", true],
  ["+971 50 123 4567", true],
  ["050-123-4567", true],
  ["(04) 123 4567", true],
  ["+91 98765 43210", true],
  ["123", false],
  ["0000000000", false],
  ["1234567890", false],
  ["9876543210", false],
  ["phone number", false],
  ["+971 50 abc 4567", false],
  ["12345678901234567", false],
]);

run("MESSAGE", checkMessage, [
  ["We would like a quote for renting two excavators in Dubai for three months.", true],
  ["Please share your catalogue of bespoke tiles.", true],
  ["Looking to supply construction materials. Kindly contact me.", true],
  ["test", false],
  ["testing 123", false],
  ["asdfghjkl", false],
  ["edfghjkmnbvcx", false],
  ["aaaaaaaaaaaaaaaa", false],
  ["hello", false],
  ["short", false],
  ["buy now http://a.com http://b.com http://c.com http://d.com cheap", false],
]);

async function mx() {
  console.log("\nEMAIL DOMAIN CAN RECEIVE MAIL (live DNS lookup)");
  const cases: [string, boolean][] = [
    ["someone@fadarus.ae", true],
    ["someone@gmail.com", true],
    ["someone@outlook.com", true],
    ["someone@microsoft.com", true],
    ["someone@this-domain-does-not-exist-himani-qa-7731.com", false],
    ["someone@no-such-company-xyz-998877.ae", false],
  ];
  for (const [email, expected] of cases) {
    total++;
    const r = await domainAcceptsMail(email);
    const good = r === expected;
    if (!good) failed++;
    console.log(`  ${good ? "PASS" : "FAIL"}  ${email.padEnd(56)} expected ${expected ? "accepts mail" : "no mail"} -> ${r ? "accepts mail" : "no mail"}`);
  }
}

mx().then(() => {
  console.log(`\n${total - failed} of ${total} cases passed${failed ? `, ${failed} FAILED` : ""}.`);
  process.exit(failed ? 1 : 0);
});
