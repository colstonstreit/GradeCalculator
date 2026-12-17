import { useRef, type KeyboardEvent } from "react";
import type { GradeNode, Group } from "../../types";
import { displayScore, droppedIds, floor, formatNeeded, type RequiredAverage } from "../../lib/scoreUtil";
import { isWeightLocked, samePath, setEarned, setFields, setPossible, type Path } from "../../lib/treeUtil";
import { NumberInput, TextInput, nameRegex } from "../Inputs";
import { ChevronDownIcon, ChevronRightIcon, MoreIcon } from "../Icons";
import styles from "./GradeTable.module.css";

interface Row {
  node: GradeNode;
  path: Path;
  depth: number;
  isDropped: boolean;
}

/** Every visible row, depth first. Children of collapsed groups are skipped. */
function buildRows(root: Group, collapsed: Set<number>): Row[] {
  const rows: Row[] = [];
  function walk(group: Group, path: Path, depth: number) {
    const dropped = droppedIds(group);
    group.children.forEach((child, idx) => {
      const childPath = [...path, idx];
      rows.push({ node: child, path: childPath, depth, isDropped: dropped.has(child.id) });
      if (child.kind === "group" && !collapsed.has(child.id)) walk(child, childPath, depth + 1);
    });
  }
  walk(root, [], 0);
  return rows;
}

function scoreTextFor(node: GradeNode): string {
  const score = displayScore(node);
  return score === null ? "—" : `${floor(score)}%`;
}

function subtitleFor(group: Group): string {
  const bits: string[] = [];
  if (group.weightMode === "equal") bits.push("equal");
  if (group.weightMode === "points") bits.push("by points");
  if (group.dropCount > 0) bits.push(`drop ${group.dropCount}`);
  if (group.capped) bits.push("capped");
  bits.push(`${group.children.length} ${group.children.length === 1 ? "item" : "items"}`);
  return bits.join(" · ");
}

interface GradeTableProps {
  root: Group;
  collapsed: Set<number>;
  onToggleCollapsed: (id: number) => void;
  onSetAllCollapsed: (collapse: boolean) => void;
  selectedPath: Path | null;
  onSelect: (path: Path, openSheet?: boolean) => void;
  onChange: (root: Group) => void;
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
  const needText = need?.status === "needed" ? `need ${formatNeeded(need.value)}%` : null;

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
          const selected = samePath(selectedPath, path);
          const locked = isWeightLocked(root, path);
          const isCollapsed = node.kind === "group" && collapsed.has(node.id);
          const ungraded = node.kind === "item" && node.earned === null;
          const score = scoreTextFor(node);
          const label = node.name || "Untitled";

          return (
            <div
              key={node.id}
              data-row-id={node.id}
              role="row"
              className={[
                styles.row,
                node.kind === "item" ? styles.item : styles.category,
                selected ? styles.selected : "",
                isDropped ? styles.dropped : "",
              ].join(" ")}
              style={{ ["--depth" as string]: depth }}
              onFocus={() => {
                if (!selected) onSelect(path);
              }}
            >
              <div role="cell" className={styles.nameCell}>
                {node.kind === "item" ? (
                  <span className={styles.chevronSpacer} />
                ) : (
                  <button
                    className={styles.chevron}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${label}`}
                    aria-expanded={!isCollapsed}
                    onClick={() => onToggleCollapsed(node.id)}
                  >
                    {isCollapsed ? <ChevronRightIcon size={16} /> : <ChevronDownIcon size={16} />}
                  </button>
                )}
                <div className={styles.nameStack}>
                  <TextInput
                    className={styles.nameInput}
                    regex={nameRegex}
                    value={node.name}
                    placeholder={node.kind === "item" ? "Item name" : "Category name"}
                    aria-label="Name"
                    data-col="name"
                    onChange={(name) => onChange(setFields(root, path, { name }))}
                  />
                  <span className={styles.meta}>
                    {node.kind === "group" && <span className={styles.desktopMeta}>{subtitleFor(node)}</span>}
                    <span className={styles.mobileMeta}>
                      {node.kind === "group" ? `${score} · weight ${node.weight}` : ungraded ? (needText ?? "not graded") : score}
                    </span>
                    {isDropped && <span className={styles.tag}>dropped</span>}
                    {node.isBonus && <span className={`${styles.tag} ${styles.bonusTag}`}>bonus</span>}
                  </span>
                </div>
              </div>

              <div role="cell" className={`${styles.num} ${styles.weightCell}`}>
                {locked ? (
                  <span className={styles.lockedWeight} title="Set by the category's weighting">
                    {node.weight}
                  </span>
                ) : (
                  <NumberInput
                    className={styles.numInput}
                    value={node.weight}
                    aria-label={`Weight of ${label}`}
                    data-col="weight"
                    onChange={(weight) => onChange(setFields(root, path, { weight }))}
                  />
                )}
              </div>

              {node.kind === "item" ? (
                <>
                  <div role="cell" className={`${styles.num} ${styles.earnedCell}`}>
                    <NumberInput
                      allowEmpty
                      className={styles.numInput}
                      value={node.earned}
                      placeholder="—"
                      aria-label={`Points earned on ${label}`}
                      data-col="earned"
                      onChange={(earned) => onChange(setEarned(root, path, earned))}
                    />
                  </div>
                  <div role="cell" className={`${styles.num} ${styles.outOfCell}`}>
                    <span className={styles.slash} aria-hidden="true">
                      /
                    </span>
                    <NumberInput
                      className={styles.numInput}
                      value={node.possible}
                      placeholder="100"
                      aria-label={`Points possible on ${label}`}
                      data-col="outOf"
                      onChange={(possible) => onChange(setPossible(root, path, possible))}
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
