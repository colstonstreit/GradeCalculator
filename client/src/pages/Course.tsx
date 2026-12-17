import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Course as CourseData, Group } from "../types";
import StorageAPI from "../lib/storageAPI";
import { serializeCourse } from "../lib/courseFormat";
import { newGroup, newItem } from "../lib/nodes";
import { calculateScore, displayScore, floor, gradedItems, requiredAverage, ungradedItems } from "../lib/scoreUtil";
import { MAX_DEPTH, MAX_TITLE_LENGTH } from "../../../common/course";
import { addItems, appendChildren, deleteNode, getAt, insertAfter, withoutScores, type Path } from "../lib/treeUtil";
import useCourses from "../hooks/useCourses";
import useAutosave from "../hooks/useAutosave";
import AuthenticatedPage from "../components/AuthenticatedPage";
import Dialog from "../components/Dialog";
import { useToast } from "../components/Toast";
import { DownloadIcon, MoreIcon } from "../components/Icons";
import SummaryCards from "../components/course/SummaryCards";
import GoalPanel from "../components/course/GoalPanel";
import GradeTable from "../components/course/GradeTable";
import SettingsPanel from "../components/course/SettingsPanel";
import WhatIf from "../components/course/WhatIf";
import styles from "./Course.module.css";

/** Course page. Mounted once per course (keyed by title in App). */
export default function Course({ title }: { title: string }) {
  const { loggedIn, courses, replaceCourse } = useCourses();
  const toast = useToast();
  const navigate = useNavigate();

  /** The course being edited; null until it has loaded. */
  const [course, setCourse] = useState<CourseData | null>(null);
  const [titleDraft, setTitleDraft] = useState(title);
  const [titleDraftError, setTitleDraftError] = useState("");

  const [selectedPath, setSelectedPath] = useState<Path | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    StorageAPI.getCourse(title, loggedIn)
      .then((loaded) => {
        setCourse(loaded);
        setTitleDraft(loaded.title);
      })
      .catch((err: Error) => {
        toast(err.message, "error");
        navigate("/courses", { replace: true });
      });
  }, [title, loggedIn, navigate, toast]);

  const { titleError, stop } = useAutosave(title, course);

  // Close the "⋯" menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menuOpen]);

  // Focus the name field of a newly added row
  useEffect(() => {
    if (focusId === null) return;
    const input = document.querySelector<HTMLInputElement>(`[data-row-id="${focusId}"] input[data-col="name"]`);
    input?.focus();
    input?.select();
    setFocusId(null);
  }, [focusId, course]);

  const select = useCallback((path: Path, openSheet = false) => {
    setSelectedPath(path);
    if (openSheet) setSheetOpen(true);
  }, []);

  const closeSheet = useCallback(() => setSheetOpen(false), []);

  if (!course) return null;
  const { root, target } = course;

  // ---- Derived values ----
  const rawScore = calculateScore(root, false);
  const shownScore = displayScore(root);
  const scoreText = shownScore === null ? "N/A" : `${floor(shownScore)}%`;
  const graded = gradedItems(root).length;
  const total = graded + ungradedItems(root).length;
  const need = requiredAverage(root, target);
  const panelPath = selectedPath && getAt(root, selectedPath) ? selectedPath : [];

  // ---- Edits ----
  // Arrow functions, not function declarations: those are hoisted, so TypeScript can't tell `course` isn't null in them
  function update(fields: Partial<CourseData>) {
    setCourse((prev) => (prev === null ? prev : { ...prev, ...fields }));
  }

  function change(newRoot: Group, nextSelection?: Path) {
    update({ root: newRoot });
    if (nextSelection) setSelectedPath(nextSelection);
  }

  /** Adds an item inside the selected category, or after the selected item, or at the end of the course. */
  function addItem() {
    const selected = selectedPath ? getAt(root, selectedPath) : undefined;
    let result: { root: Group; path: Path };
    if (selectedPath && selected?.kind === "group") result = addItems(root, selectedPath, [""]);
    else if (selectedPath && selected && selectedPath.length > 0) result = insertAfter(root, selectedPath);
    else result = addItems(root, [], [""]);
    change(result.root, result.path);
    if (selected?.kind === "group") {
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(selected.id);
        return next;
      });
    }
    setFocusId(getAt(result.root, result.path)?.id ?? null);
  }

  function addCategory() {
    const weight = root.weightMode === "points" ? 100 : root.weightMode === "equal" ? 1 : 10;
    const group = newGroup({ weight, children: [newItem({ name: "Item 1" })] });
    const result = appendChildren(root, [], [group]);
    change(result.root, result.path);
    setFocusId(group.id);
  }

  function removeNode(path: Path) {
    const result = deleteNode(root, path);
    if (!result.ok) {
      toast(result.error, "error");
      return;
    }
    update({ root: result.root });
    setSelectedPath(path.length > 1 ? path.slice(0, -1) : null);
    setSheetOpen(false);
  }

  const commitTitle = () => {
    const next = titleDraft.trim();
    if (!next) {
      setTitleDraft(course.title);
      setTitleDraftError("");
      return;
    }
    if (next !== title && courses.some((c) => c.title === next)) {
      setTitleDraftError("You already have a course with this name.");
      return;
    }
    setTitleDraftError("");
    setTitleDraft(next);
    update({ title: next });
  };

  const exportCourse = (keepScores: boolean) => {
    let data: object;
    if (keepScores) {
      data = serializeCourse(course);
    } else {
      // A template leaves out the target too, so importing it gives the usual default
      const { target: _target, whatIf: _whatIf, ...template } = serializeCourse({ ...course, root: withoutScores(root) });
      data = template;
    }
    const a = document.createElement("a");
    a.href = "data:application/octet-stream," + encodeURIComponent(JSON.stringify(data, undefined, 4));
    a.download = keepScores ? `${course.title}.txt` : `${course.title}.template.txt`;
    a.click();
    setExportOpen(false);
  };

  const deleteCourse = () => {
    stop();
    StorageAPI.deleteCourse(title, loggedIn)
      .then(() => {
        replaceCourse(title, null);
        toast(`Deleted "${course.title}".`);
        navigate("/courses", { replace: true });
      })
      .catch((err: Error) => toast(err.message, "error"));
  };

  const shownTitleError = titleDraftError || titleError;

  return (
    <AuthenticatedPage initiallyLoggedIn={loggedIn}>
      <main className={`pageMain ${styles.page}`}>
        <div className={styles.titleRow}>
          <div className={styles.titleBlock}>
            <div className={styles.kicker}>Course</div>
            <h1 className={styles.h1}>
              <input
                className={styles.titleInput}
                aria-label="Course name"
                value={titleDraft}
                maxLength={MAX_TITLE_LENGTH}
                size={Math.max(4, titleDraft.length + 1)}
                onChange={(e) => {
                  setTitleDraft(e.target.value);
                  setTitleDraftError("");
                }}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setTitleDraft(course.title);
                    setTitleDraftError("");
                  }
                }}
              />
            </h1>
            {shownTitleError && <p className="fieldError">{shownTitleError}</p>}
          </div>
          <button className="btn" onClick={() => setExportOpen(true)}>
            <DownloadIcon size={16} /> Export
          </button>
          <div className={styles.menuWrap} ref={menuRef}>
            <button
              className="btn"
              aria-label="More course actions"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <MoreIcon />
            </button>
            {menuOpen && (
              <div className={styles.menu} role="menu">
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    select([], true);
                  }}
                >
                  Course settings
                </button>
                <button
                  role="menuitem"
                  className={styles.dangerItem}
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteOpen(true);
                  }}
                >
                  Delete course
                </button>
              </div>
            )}
          </div>
        </div>

        <SummaryCards
          score={shownScore}
          scoreText={scoreText}
          cappedNote={rawScore !== null && rawScore > 100 && root.capped}
          target={target}
          onTargetChange={(value) => update({ target: value })}
          graded={graded}
          total={total}
        />

        <GoalPanel root={root} target={target} need={need} graded={graded} total={total} />

        <div className={styles.workArea}>
          <div className={styles.tableCol}>
            <GradeTable
              root={root}
              collapsed={collapsed}
              onToggleCollapsed={(id) =>
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onSetAllCollapsed={(collapse) =>
                setCollapsed(collapse ? new Set(root.children.filter((c) => c.kind === "group").map((c) => c.id)) : new Set())
              }
              selectedPath={selectedPath}
              onSelect={select}
              onChange={(newRoot) => update({ root: newRoot })}
              need={need}
              onAddItem={addItem}
              onAddCategory={addCategory}
            />
            <p className={styles.depthNote}>
              Categories can nest up to {MAX_DEPTH + 1} levels deep. Open a row's settings to add items or sub-categories.
            </p>
          </div>
          <SettingsPanel
            root={root}
            path={panelPath}
            onChange={change}
            onDelete={removeNode}
            sheetOpen={sheetOpen}
            onCloseSheet={closeSheet}
          />
        </div>

        <WhatIf root={root} target={target} settings={course.whatIf} onSettingsChange={(whatIf) => update({ whatIf })} />
      </main>

      <Dialog
        open={exportOpen}
        title="Export course"
        onClose={() => setExportOpen(false)}
        actions={
          <>
            <button className="btn" onClick={() => exportCourse(false)}>
              Template only
            </button>
            <button className="btn btnPrimary" onClick={() => exportCourse(true)}>
              With my scores
            </button>
          </>
        }
      >
        <p>Download "{course.title}" as a file you can import later or share. A template keeps the categories and weights but leaves out your scores.</p>
      </Dialog>

      <Dialog
        open={deleteOpen}
        title="Delete course?"
        onClose={() => setDeleteOpen(false)}
        actions={
          <>
            <button className="btn" onClick={() => setDeleteOpen(false)}>
              Cancel
            </button>
            <button className="btn btnDanger" onClick={deleteCourse}>
              Delete "{course.title}"
            </button>
          </>
        }
      >
        <p>This permanently removes the course and all of its scores. Export it first if you might want it back.</p>
      </Dialog>
    </AuthenticatedPage>
  );
}
