import { useCallback, useReducer, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Course } from "../../types";
import { MAX_DEPTH, MAX_TITLE_LENGTH } from "../../../../common/course";
import { errorMessage } from "../../lib/api";
import { editorReducer, initEditor } from "../../lib/courseEditor";
import { exportFileName, serializeCourse } from "../../lib/courseFormat";
import { calculateScore, displayScore, floor, gradedItems, requiredAverage, ungradedItems } from "../../lib/grading";
import { getAt, withoutScores, type Path } from "../../lib/gradeTree";
import { useCourses } from "../../context/CoursesContext";
import { useAutosave } from "../../hooks/useAutosave";
import { useDismiss } from "../../hooks/useDismiss";
import { Dialog } from "../Dialog";
import { useToast } from "../Toast";
import { DownloadIcon, MoreIcon } from "../Icons";
import { coursePagePath } from "../../lib/routes";
import { ConflictDialog } from "./ConflictDialog";
import { SummaryCards } from "./SummaryCards";
import { GoalPanel } from "./GoalPanel";
import { GradeTable } from "./GradeTable";
import { SettingsPanel } from "./SettingsPanel";
import { WhatIf } from "./WhatIf";
import styles from "./CourseEditor.module.css";

/**
 * The page for one loaded course. Edits go through `editorReducer` (lib/courseEditor.ts);
 * this component holds what only matters on screen (open menus and dialogs, the title being typed).
 */
export function CourseEditor({ initialCourse }: { initialCourse: Course }) {
  const { store, courses, replaceCourse } = useCourses();
  const toast = useToast();
  const navigate = useNavigate();

  const [state, dispatch] = useReducer(editorReducer, initialCourse, initEditor);
  const { course, selectedPath, collapsed, focusId } = state;
  const { root, target } = course;

  /** Leaves the page after the course was deleted, here or somewhere else. */
  const leaveDeleted = useCallback(() => {
    replaceCourse(initialCourse.id, null);
    void navigate("/courses", { replace: true });
  }, [initialCourse.id, replaceCourse, navigate]);
  const { titleError, conflict, loadLatest, replaceLatest, saveCopy, stop } = useAutosave(course, {
    onLoad: useCallback((latest: Course) => dispatch({ type: "load", course: latest }), []),
    onDeleted: useCallback(() => {
      toast("This course was deleted in another tab or on another device.");
      leaveDeleted();
    }, [toast, leaveDeleted]),
  });

  const [titleDraft, setTitleDraft] = useState(course.title);
  const [titleDraftError, setTitleDraftError] = useState("");
  // Follow a rename made somewhere else, unless a new title is being typed here
  const [lastTitle, setLastTitle] = useState(course.title);
  if (course.title !== lastTitle) {
    setLastTitle(course.title);
    if (titleDraft === lastTitle) setTitleDraft(course.title);
  }
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useDismiss(menuRef, menuOpen, () => setMenuOpen(false));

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
    if (courses.some((c) => c.id !== course.id && c.title === next)) {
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
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, undefined, 4)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${exportFileName(course.title)}${keepScores ? "" : ".template"}.json`;
    a.click();
    // Give the browser a moment to start the download before letting go of the file
    setTimeout(() => URL.revokeObjectURL(url));
    setExportOpen(false);
  }

  function deleteCourse() {
    store
      .remove(course.id)
      .then(() => {
        // Only now: if the delete fails, the course is still there and edits must keep saving
        stop();
        toast(`Deleted "${course.title}".`);
        leaveDeleted();
      })
      .catch((error: unknown) => toast(errorMessage(error), "error"));
  }

  function discardEdits() {
    if (conflict?.latest) {
      loadLatest();
      return;
    }
    stop();
    leaveDeleted();
  }

  async function keepCopy() {
    const deleted = conflict?.latest === null;
    const added = await saveCopy();
    if (deleted) void navigate(coursePagePath(added.id), { replace: true });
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
              focusId={focusId}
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

      <ConflictDialog conflict={conflict} title={course.title} onDiscard={discardEdits} onReplace={replaceLatest} onSaveCopy={keepCopy} />
    </>
  );
}
