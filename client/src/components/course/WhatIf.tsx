import { useCallback, useMemo } from "react";
import type { Group, WhatIfSettings } from "../../types";
import { calculateScore, round, ungradedItems } from "../../lib/grading";
import { SwapIcon } from "../Icons";
import { ScoreChart } from "./ScoreChart";
import styles from "./WhatIf.module.css";

/** The score each ungraded item gets when it isn't on an axis and has no saved slider value. */
const DEFAULT_SLIDER = 80;

interface WhatIfProps {
  root: Group;
  target: number | null;
  settings: WhatIfSettings;
  onSettingsChange: (settings: WhatIfSettings) => void;
}

export function WhatIf({ root, target, settings, onSettingsChange }: WhatIfProps) {
  const items = useMemo(() => ungradedItems(root), [root]);
  const nameOf = (id: number | null) => items.find((item) => item.id === id)?.name;

  // Use the saved axes while those items are still ungraded, and fill any gap with the first other ungraded item
  const isUngraded = (id: number | null) => items.some((item) => item.id === id);
  const xAxis = isUngraded(settings.xAxis) ? settings.xAxis : (items.find((item) => item.id !== settings.yAxis)?.id ?? null);
  const yAxis =
    isUngraded(settings.yAxis) && settings.yAxis !== xAxis ? settings.yAxis : (items.find((item) => item.id !== xAxis)?.id ?? null);
  const others = items.filter((item) => item.id !== xAxis && item.id !== yAxis);
  const sliderValue = useCallback((id: number) => settings.sliders[id] ?? DEFAULT_SLIDER, [settings.sliders]);

  const computeScore = useCallback(
    (x: number, y: number) => {
      const env = new Map(items.map((item) => [item.id, sliderValue(item.id)]));
      if (xAxis !== null) env.set(xAxis, x);
      if (yAxis !== null) env.set(yAxis, y);
      return calculateScore(root, true, env);
    },
    [items, sliderValue, xAxis, yAxis, root]
  );

  function setSlider(id: number, value: number) {
    // Keep only items that are still ungraded, so old values don't pile up in the saved course
    const sliders = Object.fromEntries(
      others.filter((item) => item.id in settings.sliders).map((item) => [item.id, settings.sliders[item.id]])
    );
    onSettingsChange({ ...settings, sliders: { ...sliders, [id]: value } });
  }

  return (
    <section className={`card ${styles.section}`} aria-labelledby="whatIfTitle">
      <div className={styles.chartCol}>
        <h2 id="whatIfTitle">What if?</h2>
        {items.length === 0 ? (
          <p className={styles.sub}>Every item is graded, so there's nothing left to try out.</p>
        ) : (
          <>
            <p className={styles.sub}>
              Pick ungraded items for each axis.{" "}
              {target === null ? (
                <>Set a target grade to shade the combinations that reach it. </>
              ) : (
                <>
                  <span className={styles.reachKey}>Blue</span> combinations reach your target;{" "}
                  <span className={styles.missKey}>orange</span> ones don't.{" "}
                </>
              )}
              <span className={styles.desktopHint}>Drag to pan, scroll to zoom.</span>
              <span className={styles.mobileHint}>Drag to explore, pinch to zoom.</span>
            </p>
            <ScoreChart computeScore={computeScore} target={target} xName={nameOf(xAxis)} yName={nameOf(yAxis)} />
          </>
        )}
      </div>

      {items.length > 0 && (
        <div className={styles.controls}>
          <div className={styles.axes}>
            <label>
              X axis
              <select
                className="input"
                value={xAxis ?? ""}
                onChange={(e) => onSettingsChange({ ...settings, xAxis: Number(e.target.value), yAxis })}
              >
                <option disabled value="">
                  None
                </option>
                {items
                  .filter((item) => item.id !== yAxis)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              className={`btn ${styles.swap}`}
              aria-label="Swap axes"
              onClick={() => onSettingsChange({ ...settings, xAxis: yAxis, yAxis: xAxis })}
            >
              <SwapIcon size={16} />
              <span className={styles.swapText}>Swap</span>
            </button>
            <label>
              Y axis
              <select
                className="input"
                value={yAxis ?? ""}
                onChange={(e) => onSettingsChange({ ...settings, xAxis, yAxis: Number(e.target.value) })}
              >
                <option disabled value="">
                  None
                </option>
                {items
                  .filter((item) => item.id !== xAxis)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {others.length > 0 && (
            <div className={styles.sliders}>
              <div className={styles.slidersTitle}>Other ungraded items</div>
              {others.map(({ id, name, possible }) => {
                const pct = sliderValue(id);
                return (
                  <label key={id} className={styles.slider}>
                    <span>{name}</span>
                    <span className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={possible}
                        step={possible >= 20 ? 1 : 0.5}
                        value={Math.min(possible, (pct / 100) * possible)}
                        onChange={(e) => setSlider(id, (parseFloat(e.target.value) / possible) * 100)}
                      />
                      <b className="mono">
                        {round((pct / 100) * possible)}/{possible}
                      </b>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
