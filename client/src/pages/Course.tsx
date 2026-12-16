import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Category, Course as CourseData, WhatIfData } from "../types";
import StorageAPI from "../lib/storageAPI";
import { addIDs, calculateScore, cleanUpBeforeSaving, extractKnowns, extractUnknowns, floor, newCategory, requiredAverage } from "../lib/scoreUtil";
import { WeightModes, addChildren, deleteNode, getAt, insertAfter, MAX_DEPTH, setFields, type Path } from "../lib/treeUtil";
import createDeepCopy from "../lib/createDeepCopy";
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

type MaybeWhatIfData = WhatIfData | null | undefined;

/** Course page. Mounted once per course (keyed by title in App). */
export default function Course({ title }: { title: string }) {
  const { loggedIn, courses, replaceCourse } = useCourses();
  const toast = useToast();
  const navigate = useNavigate();

  const [loaded, setLoaded] = useState(false);
  const [gradeData, setGradeData] = useState<Category>({} as Category);
  const [whatIfData, setWhatIfData] = useState<MaybeWhatIfData>(null);
  const [desiredScore, setDesiredScore] = useState<number | null>(null);
  const [courseTitle, setCourseTitle] = useState(title);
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
      .then((course) => {
        setCourseTitle(course.title);
        setTitleDraft(course.title);
        setGradeData(addIDs(course.root));
        setWhatIfData(course.whatIfData);
        setDesiredScore(course.desiredScore);
        setLoaded(true);
      })
      .catch((err: Error) => {
        toast(err.message, "error");
        navigate("/courses", { replace: true });
      });
  }, [title, loggedIn, navigate, toast]);

  const course: CourseData | null = useMemo(
    () => (loaded ? { title: courseTitle, root: gradeData, whatIfData, desiredScore } : null),
    [loaded, courseTitle, gradeData, whatIfData, desiredScore]
  );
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
  }, [focusId, gradeData]);

  const select = useCallback((path: Path, openSheet = false) => {
    setSelectedPath(path);
    if (openSheet) setSheetOpen(true);
  }, []);

  const closeSheet = useCallback(() => setSheetOpen(false), []);

  if (!loaded) return null;

  // ---- Derived values ----
  const rawScore = calculateScore(gradeData, false);
  const shownScore = rawScore === null ? null : rawScore > 100 && gradeData.capped ? 100 : rawScore;
  const scoreText = shownScore === null ? "N/A" : `${floor(shownScore)}%`;
  const graded = extractKnowns(gradeData).length;
  const total = graded + extractUnknowns(gradeData).length;
  const need = requiredAverage(gradeData, desiredScore);
  const panelPath = selectedPath && getAt(gradeData, selectedPath) ? selectedPath : [];

  // ---- Edits ----
  function change(root: Category, nextSelection?: Path) {
    setGradeData(root);
    if (nextSelection) setSelectedPath(nextSelection);
  }

  function addItem() {
    const sel = selectedPath && getAt(gradeData, selectedPath) ? selectedPath : null;
    const selNode = sel ? getAt(gradeData, sel) : undefined;
    let result: { root: Category; path: Path };
    if (sel && selNode?.children) result = addChildren(gradeData, sel, [""]);
    else if (sel && sel.length > 0) result = insertAfter(gradeData, sel);
    else result = addChildren(gradeData, [], [""]);
    change(result.root, result.path);
    if (sel && selNode?.children && selNode.id !== undefined) {
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(selNode.id!);
        return next;
      });
    }
    setFocusId(getAt(result.root, result.path)?.id ?? null);
  }

  function addCategory() {
    const mode = gradeData.childrenWeightMode ?? WeightModes.CUSTOMIZABLE;
    const weight = mode === WeightModes.POINT_BASED ? 100 : mode === WeightModes.FORCED_EQUAL ? 1 : 10;
    const category = { ...newCategory(), name: "", weight, children: [{ ...newCategory(), name: "Item 1" }] };
    const children = gradeData.children ?? [];
    const root = setFields(gradeData, [], { children: [...children, category] });
    change(root, [children.length]);
    setFocusId(category.id!);
  }

  function removeNode(path: Path) {
    const result = deleteNode(gradeData, path);
    if (result.error) {
      toast(result.error, "error");
      return;
    }
    setGradeData(result.root!);
    setSelectedPath(path.length > 1 ? path.slice(0, -1) : null);
    setSheetOpen(false);
  }

  function commitTitle() {
    const next = titleDraft.trim();
    if (!next) {
      setTitleDraft(courseTitle);
      setTitleDraftError("");
      return;
    }
    if (next !== title && courses.some((c) => c.title === next)) {
      setTitleDraftError("You already have a course with this name.");
      return;
    }
    setTitleDraftError("");
    setTitleDraft(next);
    setCourseTitle(next);
  }

  function exportCourse(keepScores: boolean) {
    const data: CourseData = createDeepCopy({
      title: courseTitle,
      root: cleanUpBeforeSaving(createDeepCopy(gradeData)),
      whatIfData,
      desiredScore,
    });
    let json: string;
    if (keepScores) {
      json = JSON.stringify(data, undefined, 4);
    } else {
      const clear = (node: Category) => {
        if (node.children === undefined) node.pointsNum = null;
        else node.children.forEach(clear);
      };
      clear(data.root);
      json = JSON.stringify({ ...data, whatIfData: undefined, desiredScore: undefined }, undefined, 4);
    }
    const a = document.createElement("a");
    a.href = "data:application/octet-stream," + encodeURIComponent(json);
    a.download = keepScores ? `${courseTitle}.txt` : `${courseTitle}.template.txt`;
    a.click();
    setExportOpen(false);
  }

  function deleteCourse() {
    stop();
    StorageAPI.deleteCourse(title, loggedIn)
      .then(() => {
        replaceCourse(title, null);
        toast(`Deleted "${courseTitle}".`);
        navigate("/courses", { replace: true });
      })
      .catch((err: Error) => toast(err.message, "error"));
  }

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
                maxLength={60}
                size={Math.max(4, titleDraft.length + 1)}
                onChange={(e) => {
                  setTitleDraft(e.target.value);
                  setTitleDraftError("");
                }}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setTitleDraft(courseTitle);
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
          cappedNote={rawScore !== null && rawScore > 100 && !!gradeData.capped}
          desiredScore={desiredScore}
          onDesiredScoreChange={setDesiredScore}
          graded={graded}
          total={total}
        />

        <GoalPanel root={gradeData} target={desiredScore} graded={graded} total={total} />

        <div className={styles.workArea}>
          <div className={styles.tableCol}>
            <GradeTable
              root={gradeData}
              collapsed={collapsed}
              onToggleCollapsed={(id) =>
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onSetAllCollapsed={(collapse) => {
                if (!collapse) return setCollapsed(new Set());
                const ids = new Set<number>();
                (gradeData.children ?? []).forEach((c) => c.children && c.id !== undefined && ids.add(c.id));
                setCollapsed(ids);
              }}
              selectedPath={selectedPath}
              onSelect={select}
              onChange={(root) => setGradeData(root)}
              need={need}
              onAddItem={addItem}
              onAddCategory={addCategory}
            />
            <p className={styles.depthNote}>
              Categories can nest up to {MAX_DEPTH + 1} levels deep. Open a row's settings to add items or sub-categories.
            </p>
          </div>
          <SettingsPanel
            root={gradeData}
            path={panelPath}
            onChange={change}
            onDelete={removeNode}
            sheetOpen={sheetOpen}
            onCloseSheet={closeSheet}
          />
        </div>

        <WhatIf desiredScore={desiredScore} gradeData={gradeData} whatIfData={whatIfData} setWhatIfData={setWhatIfData} />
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
        <p>Download "{courseTitle}" as a file you can import later or share. A template keeps the categories and weights but leaves out your scores.</p>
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
              Delete "{courseTitle}"
            </button>
          </>
        }
      >
        <p>This permanently removes the course and all of its scores. Export it first if you might want it back.</p>
      </Dialog>
    </AuthenticatedPage>
  );
}
