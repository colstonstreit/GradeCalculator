import { useEffect, useState } from "react";
import type { Category, ChildrenWeightMode } from "../../types";
import {
  MAX_DEPTH,
  WeightModes,
  addChildren,
  getAt,
  isWeightLocked,
  modeOf,
  moveNode,
  setFields,
  setWeightMode,
  toggleBonus,
  type Path,
} from "../../lib/treeUtil";
import { newCategory } from "../../lib/scoreUtil";
import SmartInput, { nameRegex, numRegex } from "../SmartInput";
import { ArrowDownIcon, ArrowUpIcon, TrashIcon } from "../Icons";
import styles from "./SettingsPanel.module.css";

interface SettingsPanelProps {
  root: Category;
  path: Path;
  onChange: (root: Category, select?: Path) => void;
  onDelete: (path: Path) => void;
  /** Phones: whether the bottom sheet is showing */
  sheetOpen: boolean;
  onCloseSheet: () => void;
}

const MODE_OPTIONS: { value: ChildrenWeightMode; label: string }[] = [
  { value: WeightModes.FORCED_EQUAL, label: "Equally" },
  { value: WeightModes.CUSTOMIZABLE, label: "Custom" },
  { value: WeightModes.POINT_BASED, label: "By points" },
];

export default function SettingsPanel({ root, path, onChange, onDelete, sheetOpen, onCloseSheet }: SettingsPanelProps) {
  const node = getAt(root, path);
  const [addOpen, setAddOpen] = useState(false);
  const [addCount, setAddCount] = useState("3");
  const [addPrefix, setAddPrefix] = useState("");

  useEffect(() => {
    setAddOpen(false);
  }, [path]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseSheet();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen, onCloseSheet]);

  if (!node) return null;

  const isRoot = path.length === 0;
  const isLeaf = node.children === undefined;
  const parent = isRoot ? undefined : getAt(root, path.slice(0, -1));
  const parentName = parent && path.length > 1 ? parent.name || "Untitled" : "the course";
  const canHaveChildren = path.length <= MAX_DEPTH;
  const canHaveSubcategory = path.length < MAX_DEPTH;
  const mode = node.childrenWeightMode ?? WeightModes.CUSTOMIZABLE;
  const siblings = parent?.children ?? [];
  const idx = path[path.length - 1];
  const title = isRoot ? "Course settings" : node.name || "Untitled";

  const crumbs = path.slice(0, -1).map((_, i) => getAt(root, path.slice(0, i + 1))?.name || "Untitled");

  function addItems() {
    const count = Math.floor(Number(addCount));
    if (!count || count < 1 || count > 50) return;
    const prefix = addPrefix.trim() || "Item";
    const start = (node!.children?.length ?? 0) + 1;
    const names = Array.from({ length: count }, (_, i) => `${prefix} ${start + i}`);
    const result = addChildren(root, path, names);
    onChange(result.root);
    setAddOpen(false);
    setAddPrefix("");
  }

  function addSubcategory() {
    const category = { ...newCategory(), name: "New category", children: [{ ...newCategory(), name: "Item 1" }] };
    if (mode === WeightModes.POINT_BASED) category.weight = 100;
    const existing = node!.children ?? [];
    onChange(setFields(root, path, { score: undefined, children: [...existing, category] }), [...path, existing.length]);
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
            <SmartInput
              className={`input ${styles.nameInput}`}
              regex={nameRegex}
              initValue={node.name}
              handleUpdate={(v) => onChange(setFields(root, path, { name: v as string }))}
            />
          </label>
        )}

        {!isRoot && (
          <label className={styles.field}>
            <span>Weight within {parentName}</span>
            {isWeightLocked(root, path) ? (
              <span className={styles.locked}>
                {node.weight ?? 0}{" "}
                <small>({modeOf(root, path) === WeightModes.POINT_BASED ? "= points possible" : "equal weights"})</small>
              </span>
            ) : (
              <SmartInput
                className={`input ${styles.numInput}`}
                regex={numRegex}
                numeric
                initValue={node.weight}
                handleUpdate={(v) => onChange(setFields(root, path, { weight: v as number | null }))}
              />
            )}
          </label>
        )}

        {!isLeaf && (
          <>
            <fieldset className={styles.fieldset}>
              <legend>Items inside are weighted</legend>
              <div className={styles.segmented}>
                {MODE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={mode === o.value}
                    onClick={() => onChange(setWeightMode(root, path, o.value))}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className={styles.field}>
              <span>
                Drop lowest
                {mode !== WeightModes.FORCED_EQUAL && <small className={styles.hint}>Needs equal weighting</small>}
              </span>
              <SmartInput
                className={`input ${styles.numInput}`}
                regex={/^[0-9]{0,2}$/}
                numeric
                disabled={mode !== WeightModes.FORCED_EQUAL}
                initValue={node.dropCount ?? 0}
                handleUpdate={(v) => {
                  const count = v === null ? undefined : Math.ceil(v as number);
                  onChange(setFields(root, path, { dropCount: count && count > 0 ? count : undefined }));
                }}
              />
            </label>

            <label className={styles.field}>
              <span>Cap at 100%</span>
              <input
                type="checkbox"
                className={styles.check}
                checked={!!node.capped}
                onChange={() => onChange(setFields(root, path, { capped: !node.capped }))}
              />
            </label>
          </>
        )}

        {!isRoot && (
          <label className={styles.field}>
            <span>
              Bonus <small className={styles.hint}>Adds on top without raising the total</small>
            </span>
            <input type="checkbox" className={styles.check} checked={!!node.isBonus} onChange={() => onChange(toggleBonus(root, path))} />
          </label>
        )}

        <div className={styles.actions}>
          {canHaveChildren &&
            (addOpen ? (
              <form
                className={styles.addForm}
                onSubmit={(e) => {
                  e.preventDefault();
                  addItems();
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
                  Adds “{addPrefix.trim() || "Item"} {(node.children?.length ?? 0) + 1}”
                  {Number(addCount) > 1 ? ` … “${addPrefix.trim() || "Item"} ${(node.children?.length ?? 0) + Number(addCount)}”` : ""}
                  {isLeaf ? ` inside ${title}, turning it into a category.` : ""}
                </p>
                <div className={styles.row2}>
                  <button type="button" className="btn" onClick={() => setAddOpen(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btnPrimary">
                    Add
                  </button>
                </div>
              </form>
            ) : (
              <button className="btn" onClick={() => setAddOpen(true)}>
                + Add items…
              </button>
            ))}
          {canHaveSubcategory && (
            <button className="btn" onClick={addSubcategory}>
              + Add sub-category
            </button>
          )}
          {!isRoot && (
            <div className={styles.row2}>
              <button
                className="btn"
                disabled={idx === 0}
                onClick={() => {
                  const r = moveNode(root, path, -1);
                  if (r) onChange(r.root, r.path);
                }}
              >
                <ArrowUpIcon size={16} /> Move up
              </button>
              <button
                className="btn"
                disabled={idx === siblings.length - 1}
                onClick={() => {
                  const r = moveNode(root, path, 1);
                  if (r) onChange(r.root, r.path);
                }}
              >
                <ArrowDownIcon size={16} /> Move down
              </button>
            </div>
          )}
          {!isRoot && (
            <button className="btn btnDanger" onClick={() => onDelete(path)}>
              <TrashIcon size={16} /> Delete {node.name || (isLeaf ? "item" : "category")}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
