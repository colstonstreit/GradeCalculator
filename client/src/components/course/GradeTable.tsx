import { useRef, type KeyboardEvent } from "react";
import type { Category } from "../../types";
import { calculateScore, floor, markChildrenToBeDropped, type RequiredAverage } from "../../lib/scoreUtil";
import { WeightModes, isWeightLocked, samePath, setFields, setPointsDenom, type Path } from "../../lib/treeUtil";
import SmartInput, { nameRegex, numRegex } from "../SmartInput";
import { ChevronDownIcon, ChevronRightIcon, MoreIcon } from "../Icons";
import styles from "./GradeTable.module.css";

interface Row {
  node: Category;
  path: Path;
  depth: number;
  isDropped: boolean;
}

function buildRows(root: Category, collapsed: Set<number>): Row[] {
  const rows: Row[] = [];
  function walk(node: Category, path: Path, depth: number) {
    const children = node.children ?? [];
    const marked = node.dropCount && node.dropCount > 0 ? markChildrenToBeDropped(children, node.dropCount) : children;
    marked.forEach((child, idx) => {
      const childPath = [...path, idx];
      // Use the real child (marked copies lose nothing but keep identity simple)
      rows.push({ node: children[idx], path: childPath, depth, isDropped: !!child.isDropped });
      if (children[idx].children && !collapsed.has(children[idx].id!)) walk(children[idx], childPath, depth + 1);
    });
  }
  walk(root, [], 0);
  return rows;
}

export function scoreTextFor(node: Category): string {
  const raw = calculateScore(node, false);
  if (raw === null) return "—";
  if (node.children && raw > 100 && node.capped) return "100%";
  return `${floor(raw)}%`;
}

function subtitleFor(node: Category): string {
  const bits: string[] = [];
  const mode = node.childrenWeightMode ?? WeightModes.CUSTOMIZABLE;
  if (mode === WeightModes.FORCED_EQUAL) bits.push("equal");
  if (mode === WeightModes.POINT_BASED) bits.push("by points");
  if (node.dropCount) bits.push(`drop ${node.dropCount}`);
  if (node.capped) bits.push("capped");
  bits.push(`${node.children!.length} ${node.children!.length === 1 ? "item" : "items"}`);
  return bits.join(" · ");
}

interface GradeTableProps {
  root: Category;
  collapsed: Set<number>;
  onToggleCollapsed: (id: number) => void;
  onSetAllCollapsed: (collapse: boolean) => void;
  selectedPath: Path | null;
  onSelect: (path: Path, openSheet?: boolean) => void;
  onChange: (root: Category) => void;
  need: RequiredAverage | null;
  onAddItem: () => void;
  onAddCategory: () => void;
}

export default function GradeTable({
  root,
  collapsed,
  onToggleCollapsed,
  onSetAllCollapsed,
  selectedPath,
  onSelect,
  onChange,
  need,
  onAddItem,
  onAddCategory,
}: GradeTableProps) {
  const tableRef = useRef<HTMLDivElement>(null);
  const rows = buildRows(root, collapsed);
  const anyCollapsed = collapsed.size > 0;
  const needText = need?.status === "needed" ? `need ${(Math.ceil(need.value * 10 - 1e-9) / 10).toFixed(1)}%` : null;

  // Enter moves to the same column in the next row (Tab keeps its normal order)
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    const col = target.dataset.col;
    if (e.key !== "Enter" || !col || !tableRef.current) return;
    e.preventDefault();
    const inputs = [...tableRef.current.querySelectorAll<HTMLInputElement>(`input[data-col="${col}"]:not(:disabled)`)];
    const next = inputs[inputs.indexOf(target as HTMLInputElement) + (e.shiftKey ? -1 : 1)];
    if (next) {
      next.focus();
      next.select();
    }
  }

  return (
    <div className={`card ${styles.wrap}`}>
      <div className={styles.toolbar}>
        <button className="btn" onClick={onAddItem}>
          + Item
        </button>
        <button className="btn" onClick={onAddCategory}>
          + Category
        </button>
        <button className="btn" onClick={() => onSetAllCollapsed(!anyCollapsed)}>
          {anyCollapsed ? "Expand all" : "Collapse all"}
        </button>
        <span className={styles.hint}>
          <kbd>Tab</kbd> next field · <kbd>Enter</kbd> next row
        </span>
      </div>

      <div className={styles.table} role="table" aria-label="Grades" ref={tableRef} onKeyDown={onKeyDown}>
        <div className={`${styles.row} ${styles.head}`} role="row">
          <span role="columnheader">Item</span>
          <span role="columnheader" className={styles.num}>
            Weight
          </span>
          <span role="columnheader" className={styles.num}>
            Earned
          </span>
          <span role="columnheader" className={styles.num}>
            Out of
          </span>
          <span role="columnheader" className={styles.num}>
            Score
          </span>
          <span role="columnheader">
            <span className="visuallyHidden">Actions</span>
          </span>
        </div>

        {rows.map(({ node, path, depth, isDropped }) => {
          const isLeaf = node.children === undefined;
          const selected = samePath(selectedPath, path);
          const locked = isWeightLocked(root, path);
          const isCollapsed = !isLeaf && collapsed.has(node.id!);
          const ungraded = isLeaf && calculateScore(node, false) === null;
          const score = scoreTextFor(node);
          const label = node.name || "Untitled";

          return (
            <div
              key={node.id}
              data-row-id={node.id}
              role="row"
              className={[
                styles.row,
                isLeaf ? styles.item : styles.category,
                selected ? styles.selected : "",
                isDropped ? styles.dropped : "",
              ].join(" ")}
              style={{ ["--depth" as string]: depth }}
              onFocus={() => {
                if (!selected) onSelect(path);
              }}
            >
              <div role="cell" className={styles.nameCell}>
                {isLeaf ? (
                  <span className={styles.chevronSpacer} />
                ) : (
                  <button
                    className={styles.chevron}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${label}`}
                    aria-expanded={!isCollapsed}
                    onClick={() => onToggleCollapsed(node.id!)}
                  >
                    {isCollapsed ? <ChevronRightIcon size={16} /> : <ChevronDownIcon size={16} />}
                  </button>
                )}
                <div className={styles.nameStack}>
                  <SmartInput
                    className={styles.nameInput}
                    regex={nameRegex}
                    initValue={node.name}
                    placeholder={isLeaf ? "Item name" : "Category name"}
                    aria-label="Name"
                    data-col="name"
                    handleUpdate={(v) => onChange(setFields(root, path, { name: v as string }))}
                  />
                  <span className={styles.meta}>
                    {!isLeaf && <span className={styles.desktopMeta}>{subtitleFor(node)}</span>}
                    <span className={styles.mobileMeta}>
                      {isLeaf
                        ? ungraded
                          ? needText ?? "not graded"
                          : score
                        : `${score} · weight ${node.weight ?? 0}`}
                    </span>
                    {isDropped && <span className={styles.tag}>dropped</span>}
                    {node.isBonus && <span className={`${styles.tag} ${styles.bonusTag}`}>bonus</span>}
                  </span>
                </div>
              </div>

              <div role="cell" className={`${styles.num} ${styles.weightCell}`}>
                {locked ? (
                  <span className={styles.lockedWeight} title="Set by the category's weighting">
                    {node.weight ?? 0}
                  </span>
                ) : (
                  <SmartInput
                    className={styles.numInput}
                    regex={numRegex}
                    numeric
                    initValue={node.weight}
                    aria-label={`Weight of ${label}`}
                    data-col="weight"
                    handleUpdate={(v) => onChange(setFields(root, path, { weight: v as number | null }))}
                  />
                )}
              </div>

              {isLeaf ? (
                <>
                  <div role="cell" className={`${styles.num} ${styles.earnedCell}`}>
                    <SmartInput
                      className={styles.numInput}
                      regex={numRegex}
                      numeric
                      initValue={node.pointsNum ?? node.score ?? null}
                      placeholder="—"
                      aria-label={`Points earned on ${label}`}
                      data-col="earned"
                      handleUpdate={(v) => onChange(setFields(root, path, { pointsNum: v as number | null }))}
                    />
                  </div>
                  <div role="cell" className={`${styles.num} ${styles.outOfCell}`}>
                    <span className={styles.slash} aria-hidden="true">
                      /
                    </span>
                    <SmartInput
                      className={styles.numInput}
                      regex={numRegex}
                      numeric
                      initValue={node.pointsDenom ?? 100}
                      placeholder="100"
                      aria-label={`Points possible on ${label}`}
                      data-col="outOf"
                      handleUpdate={(v) => onChange(setPointsDenom(root, path, v as number | null))}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div role="cell" className={`${styles.num} ${styles.earnedCell}`} />
                  <div role="cell" className={`${styles.num} ${styles.outOfCell}`} />
                </>
              )}

              <div role="cell" className={`${styles.num} ${styles.scoreCell} mono`}>
                {ungraded ? <span className={needText ? styles.needText : styles.muted}>{needText ?? "—"}</span> : score}
              </div>

              <div role="cell" className={styles.actionsCell}>
                <button className="iconBtn" aria-label={`Settings for ${label}`} onClick={() => onSelect(path, true)}>
                  <MoreIcon />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
