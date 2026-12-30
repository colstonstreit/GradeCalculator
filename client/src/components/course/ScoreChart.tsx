import { useEffect, useRef } from "react";
import { usePanZoom } from "../../hooks/usePanZoom";
import { floor, round } from "../../lib/grading";
import { toWorld } from "../../lib/viewport";
import { ResetIcon } from "../Icons";
import { drawScoreChart, type ScoreChartData } from "./drawScoreChart";
import styles from "./WhatIf.module.css";

/** The What-if chart: shades which scores on the two axes reach the target, and can be panned and zoomed. */
export function ScoreChart({ computeScore, target, xName, yName }: ScoreChartData) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { view, size, hover, hoverIsMouse, resetView, handlers } = usePanZoom(canvasRef);

  useEffect(() => {
    if (!canvasRef.current) return;
    drawScoreChart(canvasRef.current, { computeScore, target, xName, yName, view, size, hover, showTooltip: hoverIsMouse });
  }, [computeScore, target, xName, yName, view, size, hover, hoverIsMouse]);

  // A finger would cover the tooltip, so touch gets a line of text below the chart instead
  const touched = !hoverIsMouse && hover && size.w ? toWorld(hover, view, size) : null;
  const touchedScore = touched && computeScore(touched.x, touched.y);

  return (
    <div className={styles.chartBlock}>
      <div className={styles.canvasWrap}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          aria-label="What-if chart. Blue areas reach your target grade; orange areas don't."
          role="img"
          {...handlers}
        />
        <button className={`btn ${styles.reset}`} onClick={resetView}>
          <ResetIcon size={14} /> Reset view
        </button>
      </div>
      <div className={styles.axisNames}>
        <span>↑ {yName ?? "—"}</span>
        <span>{xName ?? "—"} →</span>
      </div>
      {touched && (
        <p className={styles.readout}>
          <b>
            {xName} {round(touched.x)}%{yName ? `, ${yName} ${round(touched.y)}%` : ""}
          </b>{" "}
          → course grade <b className="mono">{touchedScore === null ? "N/A" : `${floor(touchedScore)}%`}</b>
        </p>
      )}
    </div>
  );
}
