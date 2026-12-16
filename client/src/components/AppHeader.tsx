import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useMatch, useNavigate } from "react-router-dom";
import NetworkAPI from "../lib/networkAPI";
import useCourses from "../hooks/useCourses";
import { courseStats, toneChipClass } from "../lib/courseStats";
import { ChevronDownIcon, LogoIcon, SearchIcon } from "./Icons";
import NewCourseDialog from "./NewCourseDialog";
import { useToast } from "./Toast";
import styles from "./AppHeader.module.css";

const MORE_BUTTON_WIDTH = 120;

export default function AppHeader() {
  const { loggedIn, courses, saveStatus, importCourse } = useCourses();
  const toast = useToast();
  const navigate = useNavigate();
  const match = useMatch("/courses/:title");
  const activeTitle = match?.params.title;

  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState<Set<number>>(new Set());

  const navRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => courses.map((c) => courseStats(c)), [courses]);
  const activeIdx = courses.findIndex((c) => c.title === activeTitle);
  const activeCourse = activeIdx >= 0 ? courses[activeIdx] : undefined;

  // Show as many tabs as fit (always including the open course); the rest go in "+N more"
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    function measure() {
      const widths = tabRefs.current.slice(0, courses.length).map((el) => el?.offsetWidth ?? 0);
      const total = widths.reduce((a, b) => a + b, 0);
      const avail = nav!.clientWidth - (total > nav!.clientWidth ? MORE_BUTTON_WIDTH : 0);
      let used = activeIdx >= 0 ? widths[activeIdx] : 0;
      const next = new Set<number>(activeIdx >= 0 ? [activeIdx] : []);
      for (let i = 0; i < widths.length; i++) {
        if (i === activeIdx) continue;
        if (used + widths[i] > avail) break;
        used += widths[i];
        next.add(i);
      }
      setVisible((prev) => (prev.size === next.size && [...next].every((i) => prev.has(i)) ? prev : next));
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [courses, stats, activeIdx]);

  // Close popovers on outside click
  useEffect(() => {
    if (!menuOpen && !accountOpen) return;
    function onDown(e: PointerEvent) {
      const target = e.target as Node;
      if (menuOpen && !menuRef.current?.contains(target)) setMenuOpen(false);
      if (accountOpen && !accountRef.current?.contains(target)) setAccountOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setAccountOpen(false);
      }
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, accountOpen]);

  function logout() {
    NetworkAPI.post("/api/auth/logout").finally(() => {
      navigate("/login");
      navigate(0);
    });
  }

  function onImport(file: File | undefined) {
    if (!file) return;
    file
      .text()
      .then(importCourse)
      .then((title) => {
        setMenuOpen(false);
        toast(`Imported "${title}".`, "success");
        navigate(`/courses/${encodeURIComponent(title)}`);
      })
      .catch((err: Error) => toast(err.message, "error"));
  }

  const hiddenCount = courses.length - visible.size;
  const filtered = courses
    .map((course, idx) => ({ course, s: stats[idx] }))
    .filter(({ course }) => course.title.toLowerCase().includes(query.trim().toLowerCase()));

  const statusText = match ? { idle: "", saving: "Saving…", saved: "Saved", error: "Not saved" }[saveStatus] : "";

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to={loggedIn || courses.length ? "/courses" : "/"} className={styles.brand}>
          <span className={styles.logo}>
            <LogoIcon size={16} strokeWidth={2.2} />
          </span>
          <span className={styles.brandText}>Grade Calculator</span>
        </Link>

        <nav aria-label="Courses" className={styles.tabs} ref={navRef}>
          {courses.map((course, idx) => (
            <NavLink
              key={course.title}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              to={`/courses/${encodeURIComponent(course.title)}`}
              className={({ isActive }) =>
                `${styles.tab} ${isActive ? styles.tabActive : ""} ${visible.has(idx) ? "" : styles.tabHidden}`
              }
              aria-hidden={!visible.has(idx)}
              tabIndex={visible.has(idx) ? undefined : -1}
            >
              {course.title} <span className={toneChipClass[stats[idx].tone]}>{stats[idx].label}</span>
            </NavLink>
          ))}
        </nav>

        <div className={`${styles.menuWrap} ${styles.switcherWrap}`} ref={menuRef}>
          {/* Desktop: "+N more" (or "+ New" when everything fits). Mobile: a full course switcher. */}
          <button
            className={styles.moreBtn}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className={styles.moreDesktop}>{hiddenCount > 0 ? `+${hiddenCount} more` : "All courses"}</span>
            <span className={styles.moreMobile}>
              {activeCourse ? (
                <>
                  <span className={styles.switcherTitle}>{activeCourse.title}</span>
                  <span className={toneChipClass[stats[activeIdx].tone]}>{stats[activeIdx].label}</span>
                </>
              ) : (
                <span className={styles.switcherTitle}>Courses</span>
              )}
            </span>
            <ChevronDownIcon size={16} />
          </button>

          {menuOpen && (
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
                {filtered.map(({ course, s }) => (
                  <li key={course.title}>
                    <Link
                      to={`/courses/${encodeURIComponent(course.title)}`}
                      className={`${styles.item} ${course.title === activeTitle ? styles.itemActive : ""}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span className={styles.itemName}>{course.title}</span>
                      <span className={styles.itemGraded}>
                        {s.graded}/{s.total}
                      </span>
                      <span className={toneChipClass[s.tone]}>{s.label}</span>
                    </Link>
                  </li>
                ))}
                {filtered.length === 0 && <li className={styles.empty}>No courses match.</li>}
              </ul>
              <div className={styles.popFooter}>
                <button
                  className="btn btnPrimary"
                  onClick={() => {
                    setMenuOpen(false);
                    setNewOpen(true);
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
                  accept=".txt,.json,application/json,text/plain"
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

        <div className={styles.right}>
          {statusText && (
            <span className={`${styles.status} ${saveStatus === "error" ? styles.statusError : ""}`}>{statusText}</span>
          )}
          {!loggedIn && (
            <span className={styles.offline} title="Courses are saved in this browser only">
              Offline
            </span>
          )}
          {loggedIn ? (
            <div className={styles.menuWrap} ref={accountRef}>
              <button
                className={styles.avatar}
                aria-label="Account"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((o) => !o)}
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
                </svg>
              </button>
              {accountOpen && (
                <div className={`${styles.popover} ${styles.accountMenu}`}>
                  <Link to="/courses" className={styles.item} onClick={() => setAccountOpen(false)}>
                    All courses
                  </Link>
                  <button className={styles.item} onClick={logout}>
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn">
              Log in
            </Link>
          )}
        </div>
      </div>
      <NewCourseDialog open={newOpen} onClose={() => setNewOpen(false)} />
    </header>
  );
}
