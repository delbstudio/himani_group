/**
 * The company name as a two-line lockup: "HIMANI GROUP" with "INTERNATIONAL" spaced
 * out underneath to the same width, so the full name fits beside the menu on every screen.
 * Any name without a trailing "International" is shown on one line as before.
 */
export default function BrandName({ name }: { name: string }) {
  const m = /^(.*\S)\s+(International)$/i.exec(name.trim());
  if (!m) return <span className="brand-name">{name}</span>;
  return (
    <span className="brand-name two-line" aria-label={name}>
      <span aria-hidden>{m[1]}</span>
      <small aria-hidden>{m[2]}</small>
    </span>
  );
}
