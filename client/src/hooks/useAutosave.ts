import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/api";
import { TitleTakenError } from "../lib/courseStore";
import { serializeCourse } from "../lib/courseFormat";
import { retryDelay, saveFailure, type SaveFailure } from "../lib/saveRetry";
import type { Course } from "../types";
import { useCourses } from "../context/CoursesContext";
import { useToast } from "../components/Toast";

const DEBOUNCE_MS = 900;

/** The course as it will be saved, with the title trimmed. */
function snapshot(course: Course): Course {
  return { ...course, title: course.title.trim() };
}

/** Equal for two courses exactly when saving them would store the same thing. */
function saveKey(course: Course): string {
  return JSON.stringify(serializeCourse(course));
}

/**
 * Saves `course` shortly after it stops changing. What happens when that fails is decided in lib/saveRetry.ts;
 * an edit that can still be saved later is kept for that even after the page is left.
 * The caller must remount per course (key it by id) so a pending save never crosses courses.
 * Returns an error message for problems the user must fix (e.g. a bad course name).
 */
export function useAutosave(course: Course): { titleError: string; stop: () => void } {
  const { store, replaceCourse, setSaveStatus, whenSaved, addSaver } = useCourses();
  const toast = useToast();
  const [titleError, setTitleError] = useState("");

  /** What's stored now, to compare edits against. The course starts out exactly as loaded. */
  const savedKey = useRef(saveKey(snapshot(course)));
  const latest = useRef(course);
  const inFlight = useRef(false);
  const stopped = useRef(false);
  /** Whether an edit is being saved, or is waiting to be tried again. */
  const pending = useRef(false);
  /** Failed saves in a row that are worth retrying. */
  const failures = useRef(0);
  /** Whether the user has been told that saving isn't working. */
  const warned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    latest.current = course;
  }, [course]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current || stopped.current) return;

    const data = snapshot(latest.current);
    const key = saveKey(data);
    if (key === savedKey.current) {
      // An edit that was waiting for another try has been undone
      if (pending.current) setSaveStatus("saved");
      pending.current = false;
      return;
    }

    if (!data.title) {
      setTitleError("The course needs a name.");
      setSaveStatus("error");
      return;
    }

    inFlight.current = true;
    pending.current = true;
    setSaveStatus("saving");
    let failure: SaveFailure | null = null;
    try {
      await store.update(data.id, data);
      savedKey.current = key;
      setTitleError("");
      setSaveStatus("saved");
      replaceCourse(data.id, data);
      failures.current = 0;
      if (warned.current) toast("Back online. Changes are saving again.", "success");
      warned.current = false;
    } catch (error) {
      failure = saveFailure(error);
      if (failure === "retry") failures.current++;
      if (failure === "retry" && error instanceof ApiError && !warned.current) {
        warned.current = true;
        const noAnswer = error.serverMessage === null;
        toast(
          noAnswer
            ? "Lost connection to the server. Changes will save once it's back."
            : "The server couldn't save your changes. It'll be tried again shortly.",
          "error"
        );
      }
      setSaveStatus("error");
      setTitleError(error instanceof TitleTakenError ? error.message : "");
    } finally {
      inFlight.current = false;
    }

    // Something may have changed while we were saving, including `stopped`. TypeScript assumes it's still false.
    /* eslint-disable @typescript-eslint/no-unnecessary-condition */
    const changed = saveKey(snapshot(latest.current)) !== key;
    const again = !stopped.current && (failure === "retry" || (changed && failure !== "session"));
    if (again) timer.current = setTimeout(save, changed ? DEBOUNCE_MS : retryDelay(failures.current));
    // After an expired session, saveAll tries again once the user has logged in
    pending.current = again || (!stopped.current && failure === "session");
    /* eslint-enable @typescript-eslint/no-unnecessary-condition */
  }, [store, replaceCourse, setSaveStatus, toast]);

  // Debounce changes
  useEffect(() => {
    const key = saveKey(snapshot(course));
    if (key === savedKey.current || stopped.current) return;
    setSaveStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, DEBOUNCE_MS);
  }, [course, save, setSaveStatus]);

  // Save right away when the tab is hidden or closed
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void save();
    };
    const onPageHide = () => void save();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [save]);

  // Let saveAll (e.g. logging out) save the last edit now instead of after the delay. A save already
  // in progress is waited for first, since this one would otherwise be skipped while it runs.
  const { id } = course;
  useEffect(() => {
    let left = false;
    const removeSaver = addSaver(id, async () => {
      await whenSaved();
      await save();
      if (left && !pending.current) removeSaver();
    });
    return () => {
      // Save when leaving the page. The saver stays until that's done, so opening the course again waits for it.
      left = true;
      void save().then(() => {
        if (!pending.current) removeSaver();
      });
    };
  }, [id, addSaver, whenSaved, save]);

  /** Stop saving for good (e.g. the course was deleted). */
  const stop = useCallback(() => {
    stopped.current = true;
    pending.current = false;
    clearTimeout(timer.current);
  }, []);

  return { titleError, stop };
}
