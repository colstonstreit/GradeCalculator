import { useState } from "react";
import { Link } from "react-router-dom";
import useCourses from "../hooks/useCourses";
import { courseStats, toneChipClass } from "../lib/courseStats";
import { BreakdownBar } from "../components/course/GoalPanel";
import NewCourseDialog from "../components/NewCourseDialog";
import AuthenticatedPage from "../components/AuthenticatedPage";
import styles from "./CourseList.module.css";

export default function CourseList() {
  const { loggedIn, courses, loaded } = useCourses();
  const [newOpen, setNewOpen] = useState(false);

  if (!loaded) return null;

  return (
    <AuthenticatedPage initiallyLoggedIn={loggedIn}>
      <main className="pageMain">
        <div className={styles.head}>
          <h1>Your courses</h1>
          <span className={styles.where}>{loggedIn ? "Saved to your account" : "Saved on this device"}</span>
        </div>

        <div className={styles.grid}>
          {courses.map((course) => {
            const s = courseStats(course);
            return (
              <Link key={course.title} to={`/courses/${encodeURIComponent(course.title)}`} className={`card ${styles.card}`}>
                <div className={styles.cardTop}>
                  <h2>{course.title}</h2>
                  <span className={toneChipClass[s.tone]}>{s.label}</span>
                </div>
                <div className={styles.meta}>
                  {s.graded} of {s.total} graded
                  {course.desiredScore !== null && <> · target {course.desiredScore}%</>}
                </div>
                <BreakdownBar root={course.root} target={course.desiredScore} compact />
              </Link>
            );
          })}
          <button className={`${styles.card} ${styles.newCard}`} onClick={() => setNewOpen(true)}>
            + New course
          </button>
        </div>

        {courses.length === 0 && (
          <p className={styles.empty}>No courses yet. Create one to start tracking your grade.</p>
        )}
      </main>
      <NewCourseDialog open={newOpen} onClose={() => setNewOpen(false)} />
    </AuthenticatedPage>
  );
}
