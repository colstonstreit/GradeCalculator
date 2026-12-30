import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useMatch } from "react-router-dom";
import { useCourses } from "../context/CoursesContext";
import { useSession } from "../context/SessionContext";
import { courseStats, toneChipClass } from "../lib/courseStats";
import { fitTabs } from "../lib/fitTabs";
import { coursePagePath } from "../lib/routes";
import { AccountMenu } from "./AccountMenu";
import { CourseSwitcher } from "./CourseSwitcher";
import { LogoIcon } from "./Icons";
import styles from "./AppHeader.module.css";

export function AppHeader() {
  const { loggedIn } = useSession();
  const { courses, saveStatus } = useCourses();
  const match = useMatch("/courses/:id");
  const [visible, setVisible] = useState<Set<number>>(new Set());
  const navRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  const tabs = useMemo(() => courses.map((course) => ({ course, stats: courseStats(course) })), [courses]);
  const activeIdx = courses.findIndex((c) => c.id === match?.params.id);

  // Show as many tabs as fit; the rest are only in the switcher
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const widths = tabRefs.current.slice(0, tabs.length).map((el) => el?.offsetWidth ?? 0);
      const next = fitTabs(widths, nav.clientWidth, activeIdx);
      setVisible((prev) => (prev.size === next.size && [...next].every((i) => prev.has(i)) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [tabs, activeIdx]);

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
          {tabs.map(({ course, stats }, idx) => (
            <NavLink
              key={course.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              to={coursePagePath(course.id)}
              className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""} ${visible.has(idx) ? "" : styles.tabHidden}`}
              aria-hidden={!visible.has(idx)}
              tabIndex={visible.has(idx) ? undefined : -1}
            >
              {course.title} <span className={toneChipClass[stats.tone]}>{stats.label}</span>
            </NavLink>
          ))}
        </nav>

        <CourseSwitcher tabs={tabs} active={tabs[activeIdx]} hiddenCount={tabs.length - visible.size} />

        <div className={styles.right}>
          {statusText && <span className={`${styles.status} ${saveStatus === "error" ? styles.statusError : ""}`}>{statusText}</span>}
          {loggedIn ? (
            <AccountMenu />
          ) : (
            <>
              <span className={styles.offline} title="Courses are saved in this browser only">
                Offline
              </span>
              <Link to="/login" className="btn">
                Log in
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
