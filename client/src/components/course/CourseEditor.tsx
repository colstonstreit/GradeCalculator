import { useEffect, useReducer, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Course } from "../../types";
import { MAX_DEPTH, MAX_TITLE_LENGTH } from "../../../../common/course";
import { errorMessage } from "../../lib/api";
import { editorReducer, initEditor } from "../../lib/courseEditor";
import { serializeCourse } from "../../lib/courseFormat";
import { calculateScore, displayScore, floor, gradedItems, requiredAverage, ungradedItems } from "../../lib/scoreUtil";
import { getAt, withoutScores, type Path } from "../../lib/treeUtil";
import useCourses from "../../hooks/useCourses";
import useAutosave from "../../hooks/useAutosave";
import Dialog from "../Dialog";
import { useToast } from "../Toast";
import { DownloadIcon, MoreIcon } from "../Icons";
import SummaryCards from "./SummaryCards";
import GoalPanel from "./GoalPanel";
import GradeTable from "./GradeTable";
import SettingsPanel from "./SettingsPanel";
import WhatIf from "./WhatIf";
import styles from "./CourseEditor.module.css";

/**
 * The page for one loaded course. Edits go through `editorReducer` (lib/courseEditor.ts);
 * this component holds what only matters on screen (open menus and dialogs, the title being typed).
 */
export default function CourseEditor({ initialCourse }: { initialCourse: Course }) {
  const { store, courses, replaceCourse } = useCourses();
  const toast = useToast();
  const navigate = useNavigate();

  const [state, dispatch] = useReducer(editorReducer, initialCourse, initEditor);
  const { course, selectedPath, collapsed, focusId } = state;
  const { root, target } = course;
  /** The title the course is saved under, which identifies it until a rename has saved. */
  const savedTitle = initialCourse.title;
  const { titleError, stop } = useAutosave(savedTitle, course);

  const [titleDraft, setTitleDraft] = useState(course.title);
  const [titleDraftError, setTitleDraftError] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the "⋯" menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menuOpen]);

  // Put the cursor in the name field of a newly added row
  useEffect(() => {
    if (focusId === null) return;
    const input = document.querySelector<HTMLInputElement>(`[data-row-id="${focusId}"] input[data-col="name"]`);
    input?.focus();
    input?.select();
    dispatch({ type: "focused" });
  }, [focusId]);

  // ---- Derived values ----
  const rawScore = calculateScore(root, false);
  const shownScore = displayScore(root);
  const scoreText = shownScore === null ? "N/A" : `${floor(shownScore)}%`;
  const graded = gradedItems(root).length;
  const total = graded + ungradedItems(root).length;
  const need = requiredAverage(root, target);
  const panelPath = selectedPath && getAt(root, selectedPath) ? selectedPath : [];

  /** Shows a row's settings: beside the table on wide screens, as a bottom sheet on phones. */
  function openSettings(path: Path) {
    dispatch({ type: "select", path });
    setSheetOpen(true);
  }

  function commitTitle() {
    const next = titleDraft.trim();
    if (!next) {
      setTitleDraft(course.title);
      setTitleDraftError("");
      return;
    }
    if (next !== savedTitle && courses.some((c) => c.title === next)) {
      setTitleDraftError("You already have a course with this name.");
      return;
    }
    setTitleDraftError("");
    setTitleDraft(next);
    dispatch({ type: "setTitle", title: next });
  }

  function exportCourse(keepScores: boolean) {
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
  }

  function deleteCourse() {
    store
      .remove(savedTitle)
      .then(() => {
        // Only now: if the delete fails, the course is still there and edits must keep saving
        stop();
        replaceCourse(savedTitle, null);
        toast(`Deleted "${course.title}".`);
        navigate("/courses", { replace: true });
      })
      .catch((error: unknown) => toast(errorMessage(error), "error"));
  }

  const shownTitleError = titleDraftError || titleError;

  return (
    <>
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
            <button className="btn" aria-label="More course actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
              <MoreIcon />
            </button>
            {menuOpen && (
              <div className={styles.menu} role="menu">
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    openSettings([]);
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
          onTargetChange={(value) => dispatch({ type: "setTarget", target: value })}
          graded={graded}
          total={total}
        />

        <GoalPanel root={root} target={target} need={need} graded={graded} total={total} />

        <div className={styles.workArea}>
          <div className={styles.tableCol}>
            <GradeTable
              root={root}
              collapsed={collapsed}
              selectedPath={selectedPath}
              need={need}
              dispatch={dispatch}
              onOpenSettings={openSettings}
            />
            <p className={styles.depthNote}>
              Categories can nest up to {MAX_DEPTH + 1} levels deep. Open a row's settings to add items or sub-categories.
            </p>
          </div>
          <SettingsPanel root={root} path={panelPath} dispatch={dispatch} sheetOpen={sheetOpen} onCloseSheet={() => setSheetOpen(false)} />
        </div>

        <WhatIf
          root={root}
          target={target}
          settings={course.whatIf}
          onSettingsChange={(whatIf) => dispatch({ type: "setWhatIf", whatIf })}
        />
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
        <p>
          Download "{course.title}" as a file you can import later or share. A template keeps the categories and weights but leaves out your
          scores.
        </p>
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
    </>
  );
}
