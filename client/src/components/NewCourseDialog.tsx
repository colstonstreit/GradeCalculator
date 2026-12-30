import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog } from "./Dialog";
import { useCourses } from "../context/CoursesContext";
import { errorMessage } from "../lib/api";
import { coursePagePath } from "../lib/routes";
import { MAX_TITLE_LENGTH } from "../../../common/course";

/**
 * The app's one "New course" dialog. Any component can open it with `useNewCourseDialog()`,
 * so the header and the course list share it instead of each rendering their own.
 */
const OpenContext = createContext<(() => void) | null>(null);

export function NewCourseDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openDialog = useCallback(() => setOpen(true), []);

  return (
    <OpenContext.Provider value={openDialog}>
      {children}
      <NewCourseDialog open={open} onClose={() => setOpen(false)} />
    </OpenContext.Provider>
  );
}

/** A function that opens the "New course" dialog. */
export function useNewCourseDialog(): () => void {
  const open = useContext(OpenContext);
  if (!open) throw new Error("useNewCourseDialog must be used inside NewCourseDialogProvider");
  return open;
}

function NewCourseDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createCourse } = useCourses();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    setTitle("");
    setError("");
    onClose();
  }

  async function submit() {
    setBusy(true);
    try {
      const id = await createCourse(title);
      close();
      void navigate(coursePagePath(id));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      title="New course"
      onClose={close}
      onSubmit={() => void submit()}
      actions={
        <>
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn btnPrimary" disabled={busy}>
            Create course
          </button>
        </>
      }
    >
      <label>
        Course name
        <input
          className="input"
          autoFocus
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          placeholder="e.g. CS 2110"
          onChange={(e) => {
            setTitle(e.target.value);
            setError("");
          }}
        />
      </label>
      {error && <p className="fieldError">{error}</p>}
    </Dialog>
  );
}
