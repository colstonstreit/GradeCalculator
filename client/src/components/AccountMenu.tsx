import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCourses } from "../context/CoursesContext";
import { useSession } from "../context/SessionContext";
import { useDismiss } from "../hooks/useDismiss";
import { AccountIcon } from "./Icons";
import styles from "./AppHeader.module.css";

/** The round account button and its menu, for when the user is logged in. */
export function AccountMenu() {
  const { logOut } = useSession();
  const { saveAll } = useCourses();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useDismiss(wrapRef, open, () => setOpen(false));

  async function saveAndLogOut() {
    setOpen(false);
    void navigate("/login");
    // An open course's last edit must reach the server while the session is still valid. The course page
    // unmounts after this starts, so its saver is still registered, and any save it starts on the way out is waited for too.
    await saveAll({ leaving: true });
    await logOut();
  }

  return (
    <div className={styles.menuWrap} ref={wrapRef}>
      <button className={styles.avatar} aria-label="Account" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <AccountIcon />
      </button>
      {open && (
        <div className={`${styles.popover} ${styles.accountMenu}`}>
          <Link to="/courses" className={styles.item} onClick={() => setOpen(false)}>
            All courses
          </Link>
          <button className={styles.item} onClick={() => void saveAndLogOut()}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
