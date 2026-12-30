import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCourses } from "../context/CoursesContext";
import { useDismiss } from "../hooks/useDismiss";
import { errorMessage } from "../lib/api";
import { toneChipClass, type CourseStats } from "../lib/courseStats";
import { coursePagePath } from "../lib/routes";
import type { Course } from "../types";
import { ChevronDownIcon, SearchIcon } from "./Icons";
import { useNewCourseDialog } from "./NewCourseDialog";
import { useToast } from "./Toast";
import styles from "./AppHeader.module.css";

export interface CourseTab {
  course: Course;
  stats: CourseStats;
}

interface CourseSwitcherProps {
  tabs: CourseTab[];
  /** The open course, if any. */
  active: CourseTab | undefined;
  /** How many courses don't fit as tabs. */
  hiddenCount: number;
}

/** The menu of every course, with search, "New course" and "Import file". On phones it replaces the course tabs. */
export function CourseSwitcher({ tabs, active, hiddenCount }: CourseSwitcherProps) {
  const { importCourse } = useCourses();
  const openNewCourse = useNewCourseDialog();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useDismiss(wrapRef, open, () => setOpen(false));

  function onImport(file: File | undefined) {
    if (!file) return;
    file
      .text()
      .then(importCourse)
      .then(({ id, title }) => {
        setOpen(false);
        toast(`Imported "${title}".`, "success");
        void navigate(coursePagePath(id));
      })
      .catch((error: unknown) => toast(errorMessage(error), "error"));
  }

  const matches = tabs.filter(({ course }) => course.title.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className={`${styles.menuWrap} ${styles.switcherWrap}`} ref={wrapRef}>
      {/* Desktop: "+N more" (or "All courses" when everything fits). Mobile: the open course. */}
      <button className={styles.moreBtn} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        <span className={styles.moreDesktop}>{hiddenCount > 0 ? `+${hiddenCount} more` : "All courses"}</span>
        <span className={styles.moreMobile}>
          {active ? (
            <>
              <span className={styles.switcherTitle}>{active.course.title}</span>
              <span className={toneChipClass[active.stats.tone]}>{active.stats.label}</span>
            </>
          ) : (
            <span className={styles.switcherTitle}>Courses</span>
          )}
        </span>
        <ChevronDownIcon size={16} />
      </button>

      {open && (
        <div className={styles.popover} role="dialog" aria-label="All courses">
          <label className={styles.search}>
            <SearchIcon size={16} />
            <input
              autoFocus
              placeholder="Find a course…"
              aria-label="Find a course"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <ul className={styles.list}>
            {matches.map(({ course, stats }) => (
              <li key={course.id}>
                <Link
                  to={coursePagePath(course.id)}
                  className={`${styles.item} ${course.id === active?.course.id ? styles.itemActive : ""}`}
                  onClick={() => setOpen(false)}
                >
                  <span className={styles.itemName}>{course.title}</span>
                  <span className={styles.itemGraded}>
                    {stats.graded}/{stats.total}
                  </span>
                  <span className={toneChipClass[stats.tone]}>{stats.label}</span>
                </Link>
              </li>
            ))}
            {matches.length === 0 && <li className={styles.empty}>No courses match.</li>}
          </ul>
          <div className={styles.popFooter}>
            <button
              className="btn btnPrimary"
              onClick={() => {
                setOpen(false);
                openNewCourse();
              }}
            >
              + New course
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              Import file
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.txt,application/json,text/plain"
              hidden
              onChange={(e) => {
                onImport(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
