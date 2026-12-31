import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/api";
import { CourseNotFoundError, CourseOutdatedError, TitleTakenError } from "../lib/courseStore";
import { normalizeCourse, serializeCourse } from "../lib/courseFormat";
import { retryDelay, saveFailure, type SaveFailure } from "../lib/saveRetry";
import type { Course } from "../types";
import { useCourses, type NewCourse } from "../context/CoursesContext";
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

/** Like `saveKey`, but also equal when one of the two has been through the store, which may order fields differently. */
function contentKey(course: Course): string {
  return saveKey({ ...course, ...normalizeCourse(serializeCourse(course)) });
}

/** An edit that can't be saved because the course was changed somewhere else, or deleted (then `latest` is null). */
export interface Conflict {
  latest: Course | null;
}

interface AutosaveOptions {
  /** Called with a newer version of the course from somewhere else, to show in place of the current one. */
  onLoad: (latest: Course) => void;
  /** Called when the course turns out to have been deleted somewhere else, and there are no unsaved edits. */
  onDeleted: () => void;
}

interface Autosave {
  /** A problem the user must fix (e.g. a bad course name), or "". */
  titleError: string;
  /** Set while the user has to choose which version to keep, with one of the three functions below. Nothing is saved meanwhile. */
  conflict: Conflict | null;
  /** Drops the edits made here and shows the latest version. */
  loadLatest: () => void;
  /** Saves the version here over the latest one. */
  replaceLatest: () => void;
  /** Saves the version here as a separate course, then shows the latest one. Rejects if that fails. */
  saveCopy: () => Promise<{ id: string; title: string }>;
  /** Stop saving for good (e.g. the course was deleted). */
  stop: () => void;
}

/**
 * Saves `course` shortly after it stops changing. What happens when that fails is decided in lib/saveRetry.ts;
 * an edit that can still be saved later is kept for that even after the page is left.
 * Also notices when the course is changed in another tab or on another device: at the next save, or on coming back to
 * this tab. With no unsaved edits here, the newer version is just shown.
 * The caller must remount per course (key it by id) so a pending save never crosses courses.
 */
export function useAutosave(course: Course, { onLoad, onDeleted }: AutosaveOptions): Autosave {
  const { store, replaceCourse, addCourse, setSaveStatus, addSaver } = useCourses();
  const toast = useToast();
  const [titleError, setTitleError] = useState("");
  const [conflict, setConflict] = useState<Conflict | null>(null);

  /** What's stored now, to compare edits against. The course starts out exactly as loaded. */
  const savedKey = useRef(saveKey(snapshot(course)));
  const latest = useRef(course);
  /** The stored revision that `savedKey` goes with. */
  const revision = useRef(course.revision);
  /** What was sent in saves that never got an answer, as `contentKey`s. The server may have stored any of them. */
  const unanswered = useRef(new Set<string>());
  /** The same as the `conflict` state, for the code below that runs between renders. */
  const conflictRef = useRef<Conflict | null>(null);
  /** The separate course that edits are being saved to after a conflict, kept so a retry doesn't make another. */
  const copy = useRef<NewCourse>({ created: null });
  /** Whether the page has been left (or is about to be), so there's nobody to ask about a conflict. */
  const left = useRef(false);
  /** The save in progress, if any. */
  const running = useRef<Promise<unknown> | null>(null);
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

  const showConflict = useCallback((next: Conflict | null) => {
    conflictRef.current = next;
    setConflict(next);
  }, []);

  /** Whether there are edits that aren't stored yet. */
  const isDirty = useCallback(() => saveKey(snapshot(latest.current)) !== savedKey.current, []);

  /** Shows a version that's already stored, dropping any edits. */
  const load = useCallback(
    (stored: Course) => {
      clearTimeout(timer.current);
      latest.current = stored;
      savedKey.current = saveKey(snapshot(stored));
      revision.current = stored.revision;
      unanswered.current.clear();
      pending.current = false;
      failures.current = 0;
      showConflict(null);
      setTitleError("");
      replaceCourse(stored.id, stored);
      onLoad(stored);
    },
    [showConflict, replaceCourse, onLoad]
  );

  /** Stores `data` as the course's next revision. */
  const update = useCallback(
    async (data: Course) => {
      const key = contentKey(data);
      unanswered.current.add(key);
      try {
        revision.current = await store.update(data.id, data, revision.current);
      } catch (error) {
        if (!(error instanceof CourseOutdatedError)) throw error;
        // It may be our own earlier save that got there, with only its answer lost. Then there's no conflict.
        const storedKey = contentKey(error.latest);
        if (!unanswered.current.has(storedKey)) throw error;
        revision.current = error.latest.revision;
        if (storedKey !== key) revision.current = await store.update(data.id, data, revision.current);
      }
      unanswered.current.clear();
      replaceCourse(data.id, { ...data, revision: revision.current });
    },
    [store, replaceCourse]
  );

  /** Saves the edits as a separate course, since the course itself was changed or deleted somewhere else. */
  const addCopy = useCallback(
    async (data: Course) => {
      const { latest } = conflictRef.current ?? {};
      const added = await addCourse(data, copy.current);
      copy.current = { created: null };
      toast(
        latest
          ? `"${latest.title}" was changed somewhere else, so your edits were saved as "${added.title}".`
          : `The course was deleted somewhere else, so your edits were saved as "${added.title}".`
      );
      return added;
    },
    [addCourse, toast]
  );

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    // While there's a conflict, wait for the user's choice. If they've left the page, the edits go into a copy.
    if (running.current || stopped.current || (conflictRef.current && !left.current)) return;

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

    pending.current = true;
    setSaveStatus("saving");

    async function attempt(): Promise<SaveFailure | null> {
      try {
        if (conflictRef.current) {
          await addCopy(data);
          conflictRef.current = null;
        } else {
          await update(data);
        }
        savedKey.current = key;
        setTitleError("");
        setSaveStatus("saved");
        failures.current = 0;
        if (warned.current) toast("Back online. Changes are saving again.", "success");
        warned.current = false;
        return null;
      } catch (error) {
        const failure = saveFailure(error);
        if (failure === "conflict" && !conflictRef.current) {
          const next = { latest: error instanceof CourseOutdatedError ? error.latest : null };
          if (left.current) {
            conflictRef.current = next;
            return attempt();
          }
          showConflict(next);
        }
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
        return failure;
      }
    }

    const attempted = attempt();
    running.current = attempted;
    const failure = await attempted;
    running.current = null;

    // Something may have changed while we were saving, including `stopped`. TypeScript assumes it's still false.
    /* eslint-disable @typescript-eslint/no-unnecessary-condition */
    const changed = saveKey(snapshot(latest.current)) !== key;
    const waiting = failure === "session" || failure === "conflict";
    const again = !stopped.current && (failure === "retry" || (changed && !waiting));
    clearTimeout(timer.current);
    if (again) timer.current = setTimeout(save, changed ? DEBOUNCE_MS : retryDelay(failures.current));
    // After an expired session, saveAll tries again once the user has logged in
    pending.current = again || (!stopped.current && waiting);
    /* eslint-enable @typescript-eslint/no-unnecessary-condition */
  }, [update, addCopy, showConflict, setSaveStatus, toast]);

  // Debounce changes
  useEffect(() => {
    const key = saveKey(snapshot(course));
    if (key === savedKey.current || stopped.current || conflictRef.current) return;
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
    left.current = false;
    const removeSaver = addSaver(id, async (leaving) => {
      if (leaving) left.current = true;
      await running.current;
      await save();
      // Leaving the page may have started a save first, and then the line above did nothing
      await running.current;
      if (left.current && !pending.current) removeSaver();
    });
    return () => {
      // Save when leaving the page. The saver stays until that's done, so opening the course again waits for it.
      left.current = true;
      void save().then(() => {
        if (!pending.current) removeSaver();
      });
    };
  }, [id, addSaver, save]);

  const stop = useCallback(() => {
    stopped.current = true;
    pending.current = false;
    clearTimeout(timer.current);
  }, []);

  // On coming back to this tab or window, show what was saved elsewhere meanwhile. There's no timer for this,
  // so an idle page sends nothing (and doesn't keep its session alive).
  useEffect(() => {
    let checking = false;
    const canLoad = () => !left.current && !stopped.current && !running.current && !conflictRef.current && !isDirty();
    const check = async () => {
      // Coming back to a tab in another window fires both events
      if (document.visibilityState === "hidden" || checking || !canLoad()) return;
      checking = true;
      try {
        const stored = await store.get(id);
        // An edit may have been made while waiting. If it clashes, saving it will find out.
        if (canLoad() && stored.revision > revision.current) load(stored);
      } catch (error) {
        // Other failures don't matter here: nothing is waiting to be saved
        if (error instanceof CourseNotFoundError && canLoad()) {
          stop();
          onDeleted();
        }
      } finally {
        checking = false;
      }
    };
    const onReturn = () => void check();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [id, store, isDirty, load, stop, onDeleted]);

  const loadLatest = useCallback(() => {
    const stored = conflictRef.current?.latest;
    if (!stored) return;
    load(stored);
    setSaveStatus("saved");
  }, [load, setSaveStatus]);

  const replaceLatest = useCallback(() => {
    const stored = conflictRef.current?.latest;
    if (!stored) return;
    // From here on, the edits are to the latest version
    revision.current = stored.revision;
    savedKey.current = saveKey(snapshot(stored));
    showConflict(null);
    void save();
  }, [showConflict, save]);

  const saveCopy = useCallback(async () => {
    // Counts as a save in progress, so logging out waits for it and leaving the page doesn't start another
    const adding = addCopy(snapshot(latest.current));
    running.current = adding.catch(() => {});
    try {
      const added = await adding;
      const stored = conflictRef.current?.latest;
      if (stored) {
        load(stored);
        setSaveStatus("saved");
      } else {
        stop();
      }
      return added;
    } finally {
      running.current = null;
    }
  }, [addCopy, load, setSaveStatus, stop]);

  return { titleError, conflict, loadLatest, replaceLatest, saveCopy, stop };
}
