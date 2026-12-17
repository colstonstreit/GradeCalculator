import { useEffect, useId, useState } from "react";
import type { Group, WeightMode } from "../../types";
import { MAX_DEPTH } from "../../../../common/course";
import type { EditorDispatch } from "../../lib/courseEditor";
import { deleteProblem, getAt, getGroupAt, isWeightLocked, modeOf, type Path } from "../../lib/treeUtil";
import { NumberInput, TextInput, nameRegex } from "../Inputs";
import { ArrowDownIcon, ArrowUpIcon, TrashIcon } from "../Icons";
import styles from "./SettingsPanel.module.css";

interface SettingsPanelProps {
  root: Group;
  path: Path;
  dispatch: EditorDispatch;
  /** Phones: whether the bottom sheet is showing */
  sheetOpen: boolean;
  onCloseSheet: () => void;
}

const MODE_OPTIONS: { value: WeightMode; label: string }[] = [
  { value: "equal", label: "Equally" },
  { value: "custom", label: "Custom" },
  { value: "points", label: "By points" },
];

export default function SettingsPanel({ root, path, dispatch, sheetOpen, onCloseSheet }: SettingsPanelProps) {
  const node = getAt(root, path);
  const deleteReasonId = useId();
  // The "Add items" form belongs to one row: selecting another closes it
  const pathKey = path.join(".");
  const [addFormFor, setAddFormFor] = useState<string | null>(null);
  const addOpen = addFormFor === pathKey;
  const [addCount, setAddCount] = useState("3");
  const [addPrefix, setAddPrefix] = useState("");

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseSheet();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen, onCloseSheet]);

  if (!node) return null;

  const isRoot = path.length === 0;
  const isLeaf = node.kind === "item";
  const parent = isRoot ? undefined : getGroupAt(root, path.slice(0, -1));
  const parentName = parent && path.length > 1 ? parent.name || "Untitled" : "the course";
  const canHaveChildren = path.length <= MAX_DEPTH;
  const canHaveSubcategory = path.length < MAX_DEPTH;
  const mode = node.kind === "group" ? node.weightMode : "custom";
  const childCount = node.kind === "group" ? node.children.length : 0;
  const siblings = parent?.children ?? [];
  const idx = path[path.length - 1];
  const title = isRoot ? "Course settings" : node.name || "Untitled";
  const deleteReason = isRoot ? null : deleteProblem(root, path);

  const crumbs = path.slice(0, -1).map((_, i) => getAt(root, path.slice(0, i + 1))?.name || "Untitled");

  function addNamedItems() {
    const count = Math.floor(Number(addCount));
    if (!count || count < 1 || count > 50) return;
    const prefix = addPrefix.trim() || "Item";
    const names = Array.from({ length: count }, (_, i) => `${prefix} ${childCount + 1 + i}`);
    dispatch({ type: "addItems", path, names });
    setAddFormFor(null);
    setAddPrefix("");
  }

  return (
    <>
      {sheetOpen && <div className={styles.backdrop} onClick={onCloseSheet} />}
      <aside
        className={`${styles.panel} ${sheetOpen ? styles.open : ""}`}
        aria-label={`${title} settings`}
        role={sheetOpen ? "dialog" : undefined}
        aria-modal={sheetOpen || undefined}
      >
        <div className={styles.grabber} aria-hidden="true" />
        <div className={styles.topRow}>
          <div className={styles.crumbs}>
            {isRoot ? (
              <b>Course</b>
            ) : (
              <>
                {crumbs.map((c, i) => (
                  <span key={i}>{c} › </span>
                ))}
                <b>{node.name || "Untitled"}</b>
              </>
            )}
          </div>
          <button className={`btn btnPrimary ${styles.done}`} onClick={onCloseSheet}>
            Done
          </button>
        </div>

        {!isRoot && (
          <label className={styles.stack}>
            Name
            <TextInput
              className={`input ${styles.nameInput}`}
              regex={nameRegex}
              value={node.name}
              onChange={(name) => dispatch({ type: "rename", path, name })}
            />
          </label>
        )}

        {!isRoot && (
          <label className={styles.field}>
            <span>Weight within {parentName}</span>
            {isWeightLocked(root, path) ? (
              <span className={styles.locked}>
                {node.weight} <small>({modeOf(root, path) === "points" ? "= points possible" : "equal weights"})</small>
              </span>
            ) : (
              <NumberInput
                className={`input ${styles.numInput}`}
                value={node.weight}
                onChange={(weight) => dispatch({ type: "setWeight", path, weight })}
              />
            )}
          </label>
        )}

        {node.kind === "group" && (
          <>
            <fieldset className={styles.fieldset}>
              <legend>Items inside are weighted</legend>
              <div className={styles.segmented}>
                {MODE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={mode === o.value}
                    onClick={() => dispatch({ type: "setWeightMode", path, mode: o.value })}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className={styles.field}>
              <span>
                Drop lowest
                {mode !== "equal" && <small className={styles.hint}>Needs equal weighting</small>}
              </span>
              <NumberInput
                className={`input ${styles.numInput}`}
                regex={/^[0-9]{0,2}$/}
                inputMode="numeric"
                disabled={mode !== "equal"}
                value={node.dropCount}
                onChange={(dropCount) => dispatch({ type: "setDropCount", path, dropCount })}
              />
            </label>

            <label className={styles.field}>
              <span>Cap at 100%</span>
              <input
                type="checkbox"
                className={styles.check}
                checked={node.capped}
                onChange={() => dispatch({ type: "setCapped", path, capped: !node.capped })}
              />
            </label>
          </>
        )}

        {!isRoot && (
          <label className={styles.field}>
            <span>
              Bonus <small className={styles.hint}>Adds on top without raising the total</small>
            </span>
            <input type="checkbox" className={styles.check} checked={node.isBonus} onChange={() => dispatch({ type: "toggleBonus", path })} />
          </label>
        )}

        <div className={styles.actions}>
          {canHaveChildren &&
            (addOpen ? (
              <form
                className={styles.addForm}
                onSubmit={(e) => {
                  e.preventDefault();
                  addNamedItems();
                }}
              >
                <label>
                  How many
                  <input
                    className="input"
                    inputMode="numeric"
                    value={addCount}
                    onChange={(e) => /^[0-9]{0,2}$/.test(e.target.value) && setAddCount(e.target.value)}
                  />
                </label>
                <label>
                  Named
                  <input
                    className="input"
                    autoFocus
                    placeholder="e.g. Quiz"
                    value={addPrefix}
                    maxLength={30}
                    onChange={(e) => setAddPrefix(e.target.value)}
                  />
                </label>
                <p className={styles.preview}>
                  Adds “{addPrefix.trim() || "Item"} {childCount + 1}”
                  {Number(addCount) > 1 ? ` … “${addPrefix.trim() || "Item"} ${childCount + Number(addCount)}”` : ""}
                  {isLeaf ? ` inside ${title}, turning it into a category.` : ""}
                </p>
                <div className={styles.row2}>
                  <button type="button" className="btn" onClick={() => setAddFormFor(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btnPrimary">
                    Add
                  </button>
                </div>
              </form>
            ) : (
              <button className="btn" onClick={() => setAddFormFor(pathKey)}>
                + Add items…
              </button>
            ))}
          {canHaveSubcategory && (
            <button className="btn" onClick={() => dispatch({ type: "addSubcategory", path })}>
              + Add sub-category
            </button>
          )}
          {!isRoot && (
            <div className={styles.row2}>
              <button
                className="btn"
                disabled={idx === 0}
                onClick={() => dispatch({ type: "move", path, dir: -1 })}
              >
                <ArrowUpIcon size={16} /> Move up
              </button>
              <button
                className="btn"
                disabled={idx === siblings.length - 1}
                onClick={() => dispatch({ type: "move", path, dir: 1 })}
              >
                <ArrowDownIcon size={16} /> Move down
              </button>
            </div>
          )}
          {!isRoot && (
            <>
              <button
                className="btn btnDanger"
                disabled={deleteReason !== null}
                aria-describedby={deleteReason ? deleteReasonId : undefined}
                onClick={() => {
                  dispatch({ type: "delete", path });
                  onCloseSheet();
                }}
              >
                <TrashIcon size={16} /> Delete {node.name || (isLeaf ? "item" : "category")}
              </button>
              {deleteReason && (
                <p id={deleteReasonId} className={styles.preview}>
                  {deleteReason}
                </p>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
