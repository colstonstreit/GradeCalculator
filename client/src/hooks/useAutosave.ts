import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import StorageAPI from "../lib/storageAPI";
import createDeepCopy from "../lib/createDeepCopy";
import { cleanUpBeforeSaving } from "../lib/scoreUtil";
import type { Course } from "../types";
import useCourses from "./useCourses";

const DEBOUNCE_MS = 900;

function snapshot(course: Course): Course {
  const copy = createDeepCopy(course);
  return { ...copy, title: copy.title.trim(), root: cleanUpBeforeSaving(copy.root) };
}

/**
 * Saves `course` shortly after it stops changing. Renames move the URL along with the course.
 * The caller must remount per course (key it by title) so a pending save never crosses courses.
 * Returns an error message for problems the user must fix (e.g. a bad course name).
 */
export default function useAutosave(originalTitle: string, course: Course | null): { titleError: string; flush: () => void; stop: () => void } {
  const { loggedIn, replaceCourse, setSaveStatus } = useCourses();
  const navigate = useNavigate();
  const [titleError, setTitleError] = useState("");

  const savedTitle = useRef(originalTitle);
  const savedKey = useRef<string | null>(null);
  const latest = useRef<Course | null>(course);
  const inFlight = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    latest.current = course;
  }, [course]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const current = latest.current;
    if (!current || inFlight.current || stopped.current) return;

    const data = snapshot(current);
    const key = JSON.stringify(data);
    if (key === savedKey.current) return;

    if (!data.title) {
      setTitleError("The course needs a name.");
      setSaveStatus("error");
      return;
    }

    inFlight.current = true;
    setSaveStatus("saving");
    try {
      await StorageAPI.updateCourse(savedTitle.current, data, loggedIn);
      const oldTitle = savedTitle.current;
      savedKey.current = key;
      setTitleError("");
      setSaveStatus("saved");
      replaceCourse(oldTitle, data);
      if (data.title !== oldTitle) {
        savedTitle.current = data.title;
        navigate(`/courses/${encodeURIComponent(data.title)}`, { replace: true });
      }
    } catch (err) {
      const message = (err as Error).message;
      setSaveStatus("error");
      if (/name|exists/i.test(message)) setTitleError("You already have a course with this name.");
      else setTitleError("");
    } finally {
      inFlight.current = false;
    }

    // Something changed while we were saving
    if (latest.current && JSON.stringify(snapshot(latest.current)) !== savedKey.current) {
      timer.current = setTimeout(save, DEBOUNCE_MS);
    }
  }, [loggedIn, navigate, replaceCourse, setSaveStatus]);

  // Debounce changes
  useEffect(() => {
    if (!course) return;
    const key = JSON.stringify(snapshot(course));
    if (savedKey.current === null) {
      // First render with loaded data: that's what's already stored
      savedKey.current = key;
      return;
    }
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

  /** Stop saving for good (e.g. the course was deleted). */
  const stop = useCallback(() => {
    stopped.current = true;
    clearTimeout(timer.current);
  }, []);

  return { titleError, flush: save, stop };
}
