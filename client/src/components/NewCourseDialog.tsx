import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Dialog from "./Dialog";
import useCourses from "../hooks/useCourses";
import { MAX_TITLE_LENGTH } from "../../../common/course";

export default function NewCourseDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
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
      const created = await createCourse(title);
      close();
      navigate(`/courses/${encodeURIComponent(created)}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      title="New course"
      onClose={close}
      onSubmit={submit}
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
