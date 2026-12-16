import { Link } from "react-router-dom";
import useCourses from "../hooks/useCourses";
import styles from "./Auth.module.css";

export default function LandingPage() {
  const { loggedIn } = useCourses();

  return (
    <main className={styles.landing}>
      <h1 className={styles.hero}>Know where your grade stands, and what it'll take to get where you want.</h1>
      <p className={styles.lead}>
        Enter your scores as the semester goes, set a target grade, and see the average you need on everything that's
        left. Nested categories, dropped assignments, bonus work and point-based grading all count correctly.
      </p>
      <div className={styles.ctaRow}>
        {loggedIn ? (
          <Link to="/courses" className="btn btnPrimary">
            Go to your courses
          </Link>
        ) : (
          <>
            <Link to="/register" className="btn btnPrimary">
              Create an account
            </Link>
            <Link to="/login" className="btn">
              Log in
            </Link>
            <Link to="/courses" className={`btn btnGhost ${styles.offlineLink}`}>
              Use offline, no account →
            </Link>
          </>
        )}
      </div>
      {!loggedIn && (
        <p className={styles.footnote}>Offline courses are saved in this browser only.</p>
      )}
    </main>
  );
}
