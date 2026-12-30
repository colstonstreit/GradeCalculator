import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TitleTakenError } from "../lib/courseStore";
import { serializeCourse } from "../lib/courseFormat";
import type { Course } from "../types";
import { useCourses } from "../context/CoursesContext";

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
 * Saves `course` shortly after it stops changing. Renames move the URL along with the course.
 * The caller must remount per course (key it by title) so a pending save never crosses courses.
 * Returns an error message for problems the user must fix (e.g. a bad course name).
 */
export function useAutosave(originalTitle: string, course: Course): { titleError: string; flush: () => void; stop: () => void } {
  const { store, replaceCourse, setSaveStatus, whenSaved, addSaver } = useCourses();
  const navigate = useNavigate();
  const [titleError, setTitleError] = useState("");

  const savedTitle = useRef(originalTitle);
  /** What's stored now, to compare edits against. The course starts out exactly as loaded. */
  const savedKey = useRef(saveKey(snapshot(course)));
  const latest = useRef(course);
  const inFlight = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    latest.current = course;
  }, [course]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current || stopped.current) return;

    const data = snapshot(latest.current);
    const key = saveKey(data);
    if (key === savedKey.current) return;

    if (!data.title) {
      setTitleError("The course needs a name.");
      setSaveStatus("error");
      return;
    }

    inFlight.current = true;
    setSaveStatus("saving");
    try {
      await store.update(savedTitle.current, data);
      const oldTitle = savedTitle.current;
      savedKey.current = key;
      setTitleError("");
      setSaveStatus("saved");
      replaceCourse(oldTitle, data);
      if (data.title !== oldTitle) {
        savedTitle.current = data.title;
        navigate(`/courses/${encodeURIComponent(data.title)}`, { replace: true });
      }
    } catch (error) {
      setSaveStatus("error");
      // A taken title is the user's to fix; anything else (e.g. offline) is retried on the next change
      setTitleError(error instanceof TitleTakenError ? error.message : "");
    } finally {
      inFlight.current = false;
    }

    // Something changed while we were saving
    if (saveKey(snapshot(latest.current)) !== savedKey.current) {
      timer.current = setTimeout(save, DEBOUNCE_MS);
    }
  }, [store, navigate, replaceCourse, setSaveStatus]);

  // Debounce changes
  useEffect(() => {
    const key = saveKey(snapshot(course));
    if (key === savedKey.current || stopped.current) return;
    setSaveStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, DEBOUNCE_MS);
  }, [course, save, setSaveStatus]);

  // Save right away when the tab is hidden or closed, and when leaving the page
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [save]);

  // Let saveAll (e.g. logging out) save the last edit now instead of after the delay. A save already
  // in progress is waited for first, since this one would otherwise be skipped while it runs.
  useEffect(
    () =>
      addSaver(async () => {
        await whenSaved();
        await save();
      }),
    [addSaver, whenSaved, save]
  );

  /** Stop saving for good (e.g. the course was deleted). */
  const stop = useCallback(() => {
    stopped.current = true;
    clearTimeout(timer.current);
  }, []);

  return { titleError, flush: save, stop };
}
