import { useState } from "react";
import type { Conflict } from "../../hooks/useAutosave";
import { errorMessage } from "../../lib/api";
import { Dialog } from "../Dialog";

interface ConflictDialogProps {
  /** Null while there's nothing to ask. */
  conflict: Conflict | null;
  /** The course's title, with this page's edits. */
  title: string;
  /** Drops this page's edits. */
  onDiscard: () => void;
  /** Saves this page's version over the other one. */
  onReplace: () => void;
  /** Saves this page's version as a separate course. Rejects if that fails. */
  onSaveCopy: () => Promise<void>;
}

/** Asks what to keep when an edit can't be saved because the course was changed or deleted somewhere else. */
export function ConflictDialog({ conflict, title, onDiscard, onReplace, onSaveCopy }: ConflictDialogProps) {
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState("");
  const deleted = conflict?.latest === null;

  async function saveCopy() {
    setCopying(true);
    setError("");
    try {
      await onSaveCopy();
    } catch (error) {
      setError(`Couldn't save a copy. ${errorMessage(error)}`);
    }
    setCopying(false);
  }

  return (
    <Dialog
      open={conflict !== null}
      title={deleted ? "Course deleted elsewhere" : "Course changed elsewhere"}
      onClose={() => {}}
      dismissable={false}
      actions={
        <>
          <button className={`btn ${deleted ? "btnDanger" : ""}`} disabled={copying} onClick={onDiscard}>
            {deleted ? "Discard my edits" : "Use the latest"}
          </button>
          {!deleted && (
            <button className="btn" disabled={copying} onClick={onReplace}>
              Replace with mine
            </button>
          )}
          <button className="btn btnPrimary" disabled={copying} onClick={() => void saveCopy()}>
            {deleted ? "Save as a new course" : "Save mine as a copy"}
          </button>
        </>
      }
    >
      {deleted ? (
        <p>"{title}" was deleted in another tab or on another device, so your latest edits couldn't be saved.</p>
      ) : (
        <p>
          "{title}" was changed in another tab or on another device, so your latest edits here aren't saved yet. Using the latest version
          drops them, and replacing it drops the other changes. Saving a copy keeps both.
        </p>
      )}
      {error && (
        <p role="alert" className="fieldError">
          {error}
        </p>
      )}
    </Dialog>
  );
}
