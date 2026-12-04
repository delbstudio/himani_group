import GoldenGlobe, { type GlobePlace } from "./GoldenGlobe";

type Stat = { value: string; label: string };

/** "Where we work" page: the interactive golden globe (with its place buttons) between the counters. */
export default function PresenceExplorer({
  locations,
  stats,
  hint,
  labels,
}: {
  locations: GlobePlace[];
  stats: Stat[];
  hint?: string;
  labels?: { hq?: string; office?: string; market?: string };
}) {
  const left = stats.slice(0, Math.ceil(stats.length / 2));
  const right = stats.slice(Math.ceil(stats.length / 2));
  return (
    <div className="explorer">
      <div className="explorer-stage">
        <div className="explorer-stats left">
          {left.map((s) => (
            <div key={s.label}>
              <b>{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
        <div className="explorer-globe" data-edit="hero.hint">
          <GoldenGlobe places={locations} labels={{ ...labels, hint }} />
        </div>
        <div className="explorer-stats right">
          {right.map((s) => (
            <div key={s.label}>
              <b>{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
