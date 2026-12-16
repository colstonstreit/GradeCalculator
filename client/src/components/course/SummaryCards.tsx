import SmartInput, { numRegex } from "../SmartInput";
import styles from "./SummaryCards.module.css";

interface SummaryCardsProps {
  /** Course grade as displayed (cap already applied), or null if nothing is graded */
  score: number | null;
  scoreText: string;
  cappedNote: boolean;
  desiredScore: number | null;
  onDesiredScoreChange: (value: number | null) => void;
  graded: number;
  total: number;
}

export default function SummaryCards({
  score,
  scoreText,
  cappedNote,
  desiredScore,
  onDesiredScoreChange,
  graded,
  total,
}: SummaryCardsProps) {
  const ring = Math.max(0, Math.min(100, score ?? 0));
  const onTrack = score !== null && desiredScore !== null ? score >= desiredScore : null;

  return (
    <div className={styles.grid}>
      <div className={`card ${styles.card} ${styles.scoreCard}`}>
        <svg className={styles.ring} role="img" aria-label={`${scoreText} course grade`} viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--border)" strokeWidth="3.5" />
          <circle
            cx="18"
            cy="18"
            r="15.9"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3.5"
            strokeDasharray={`${ring} 100`}
            strokeLinecap="round"
            transform="rotate(-90 18 18)"
          />
        </svg>
        <div>
          <div className={styles.label}>Current grade</div>
          <div className={styles.big}>
            {scoreText}
            {cappedNote && <span className={styles.note}> (capped)</span>}
          </div>
        </div>
      </div>

      <div className={`card ${styles.card}`}>
        <label htmlFor="targetGrade" className={styles.label}>
          Target grade
        </label>
        <div className={styles.targetRow}>
          <span className={styles.targetInputWrap}>
            <SmartInput
              id="targetGrade"
              className={`input ${styles.targetInput}`}
              regex={numRegex}
              numeric
              initValue={desiredScore}
              placeholder="—"
              handleUpdate={(v) => onDesiredScoreChange(v as number | null)}
            />
            %
          </span>
          {onTrack !== null && (
            <span className={`pill ${onTrack ? "chipGood" : "chipWarn"}`}>{onTrack ? "On track" : "Below target"}</span>
          )}
        </div>
      </div>

      <div className={`card ${styles.card}`}>
        <div className={styles.label}>Graded</div>
        <div className={styles.big}>
          {graded} <span className={styles.of}>of {total}</span>
        </div>
        <div
          className={styles.progress}
          role="progressbar"
          aria-label="Items graded"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={graded}
        >
          <div style={{ width: `${total ? (graded / total) * 100 : 0}%` }} />
        </div>
      </div>
    </div>
  );
}
