import { useRef, type KeyboardEvent } from "react";
import type { GradeNode, Group } from "../../types";
import { displayScore, droppedIds, floor, formatNeeded, type RequiredAverage } from "../../lib/grading";
import { isWeightLocked, nameProblem, samePath, type Path } from "../../lib/gradeTree";
import type { EditorDispatch } from "../../lib/courseEditor";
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
function buildRows(root: Group, collapsed: ReadonlySet<number>): Row[] {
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
  collapsed: ReadonlySet<number>;
  selectedPath: Path | null;
  /** The id of a just-added row, whose name field should get the cursor. */
  focusId: number | null;
  need: RequiredAverage | null;
  dispatch: EditorDispatch;
  onOpenSettings: (path: Path) => void;
}

export function GradeTable({ root, collapsed, selectedPath, focusId, need, dispatch, onOpenSettings }: GradeTableProps) {
  // Put the cursor in the name field of a newly added row, once it's on the page
  const focusNewName = (input: HTMLInputElement | null) => {
    if (!input) return;
    input.focus();
    input.select();
    dispatch({ type: "focused" });
  };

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
    // Undefined on the first or last row
    const next = inputs[inputs.indexOf(target as HTMLInputElement) + (e.shiftKey ? -1 : 1)] as HTMLInputElement | undefined;
    if (next) {
      next.focus();
      next.select();
    }
  }

  return (
    <div className={`card ${styles.wrap}`}>
      <div className={styles.toolbar}>
        <button className="btn" onClick={() => dispatch({ type: "addItem" })}>
          + Item
        </button>
        <button className="btn" onClick={() => dispatch({ type: "addCategory" })}>
          + Category
        </button>
        <button className="btn" onClick={() => dispatch({ type: "setAllCollapsed", collapsed: !anyCollapsed })}>
          {anyCollapsed ? "Expand all" : "Collapse all"}
        </button>
        <span className={styles.hint}>
          <kbd>Tab</kbd> next field · <kbd>Enter</kbd> next row
        </span>
      </div>

      {/* Only listens for Enter pressed in the inputs inside it */}
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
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
                if (!selected) dispatch({ type: "select", path });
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
                    onClick={() => dispatch({ type: "toggleCollapsed", id: node.id })}
                  >
                    {isCollapsed ? <ChevronRightIcon size={16} /> : <ChevronDownIcon size={16} />}
                  </button>
                )}
                <div className={styles.nameStack}>
                  <TextInput
                    className={styles.nameInput}
                    regex={nameRegex}
                    problem={(name) => nameProblem(root, path, name)}
                    value={node.name}
                    placeholder={node.kind === "item" ? "Item name" : "Category name"}
                    aria-label="Name"
                    data-col="name"
                    ref={node.id === focusId ? focusNewName : undefined}
                    onChange={(name) => dispatch({ type: "rename", path, name })}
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
                    onChange={(weight) => dispatch({ type: "setWeight", path, weight })}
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
                      onChange={(earned) => dispatch({ type: "setEarned", path, earned })}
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
                      onChange={(possible) => dispatch({ type: "setPossible", path, possible })}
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
                <button className="iconBtn" aria-label={`Settings for ${label}`} onClick={() => onOpenSettings(path)}>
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
