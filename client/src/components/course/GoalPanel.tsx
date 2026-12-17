import type { Group } from "../../types";
import { categoryContributions, floor, formatNeeded, type RequiredAverage } from "../../lib/scoreUtil";
import styles from "./GoalPanel.module.css";

const SEGMENT_COLORS = [
  { bg: "#4F46E5", fg: "#fff" },
  { bg: "#312E81", fg: "#fff" },
  { bg: "#A5B4FC", fg: "#1E1B4B" },
  { bg: "#6366F1", fg: "#fff" },
  { bg: "#1E1B4B", fg: "#fff" },
  { bg: "#C7D2FE", fg: "#1E1B4B" },
];

function plural(n: number, word: string) {
  return `${n} ungraded ${word}${n === 1 ? "" : "s"}`;
}

export function GoalSentence({ need, target }: { need: RequiredAverage | null; target: number | null }) {
  if (!need || target === null) return <p className={styles.sentence}>Set a target grade to see what you need on the rest.</p>;
  const t = <b>{floor(target, 2)}%</b>;
  switch (need.status) {
    case "none-left":
      return <p className={styles.sentence}>Everything is graded. Nothing left to aim for.</p>;
    case "secured":
      return (
        <p className={styles.sentence}>
          You've already locked in {t}, even with zeros on the {plural(need.count, "item")}.
        </p>
      );
    case "unreachable":
      return (
        <p className={styles.sentence}>
          Even 100% on the {plural(need.count, "item")} won't reach {t}.
        </p>
      );
    case "needed":
      return (
        <p className={styles.sentence}>
          To hit {t}, you need an average of <b className={styles.need}>{formatNeeded(need.value)}%</b> on the{" "}
          <b>{need.count}</b> ungraded {need.count === 1 ? "item" : "items"}.
        </p>
      );
  }
}

export function BreakdownBar({ root, target, compact = false }: { root: Group; target: number | null; compact?: boolean }) {
  const { parts, total, lost } = categoryContributions(root);
  const scale = Math.max(100, total);
  const markerLeft = target !== null ? Math.min(100, (target / scale) * 100) : null;

  if (parts.length === 0) {
    return <p className={styles.empty}>The breakdown appears once something is graded.</p>;
  }

  return (
    <div className={styles.barWrap}>
      <div className={`${styles.bar} ${compact ? styles.barCompact : ""}`}>
        {parts.map((p, i) => {
          const color = SEGMENT_COLORS[i % SEGMENT_COLORS.length];
          const text = `${p.name} ${p.points.toFixed(1)}${p.isBonus ? " (bonus)" : ""}`;
          return (
            <div
              key={`${p.name}-${i}`}
              className={styles.seg}
              style={{ flexGrow: p.points, background: color.bg, color: color.fg }}
              title={text}
            >
              {!compact && <span>{text}</span>}
            </div>
          );
        })}
        {lost > 0 && (
          <div className={`${styles.seg} ${styles.lost}`} style={{ flexGrow: lost }} title={`Lost ${lost.toFixed(1)}`}>
            {!compact && <span>lost {lost.toFixed(1)}</span>}
          </div>
        )}
      </div>
      {markerLeft !== null && <div aria-hidden="true" className={styles.marker} style={{ left: `${markerLeft}%` }} />}
      <ul className={`${styles.legend} ${compact ? "" : styles.legendMobileOnly}`}>
        {parts.map((p, i) => (
          <li key={`${p.name}-${i}`}>
            <span className={styles.swatch} style={{ background: SEGMENT_COLORS[i % SEGMENT_COLORS.length].bg }} />
            {p.name} <span className="mono">{p.points.toFixed(1)}</span>
          </li>
        ))}
        {lost > 0 && (
          <li>
            <span className={`${styles.swatch} ${styles.lost}`} />
            lost <span className="mono">{lost.toFixed(1)}</span>
          </li>
        )}
      </ul>
      {target !== null && markerLeft !== null && !compact && (
        <div className={styles.scale}>
          <span>0</span>
          <span className={styles.targetLabel} style={{ left: `${markerLeft}%` }}>
            target {floor(target, 2)}
          </span>
          <span>{scale === 100 ? 100 : floor(scale, 1)}</span>
        </div>
      )}
    </div>
  );
}

interface GoalPanelProps {
  root: Group;
  target: number | null;
  /** From requiredAverage(root, target); the course page already has it. */
  need: RequiredAverage | null;
  graded: number;
  total: number;
}

export default function GoalPanel({ root, target, need, graded, total }: GoalPanelProps) {
  return (
    <section className={`card ${styles.panel}`} aria-label="Goal and grade breakdown">
      <GoalSentence need={need} target={target} />
      <div>
        <div className={styles.barHead}>
          <h2>Where your grade comes from</h2>
          <span className={styles.desktopOnly}>points out of 100</span>
          <span className={styles.mobileOnly}>
            {graded} of {total} graded
          </span>
        </div>
        <BreakdownBar root={root} target={target} />
      </div>
    </section>
  );
}
