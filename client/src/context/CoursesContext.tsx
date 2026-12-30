import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LocalCourseStore, RemoteCourseStore, TrackedCourseStore, type CourseStore } from "../lib/courseStore";
import { normalizeCourse } from "../lib/courseFormat";
import { errorMessage, isUnauthorized } from "../lib/api";
import type { Course, CourseContent } from "../types";
import { useToast } from "../components/Toast";
import { useSession } from "./SessionContext";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface CoursesContextValue {
  /** Where courses are saved: the server when logged in, this browser otherwise. */
  store: CourseStore;
  courses: Course[];
  /** Whether `courses` has been loaded from the current store. */
  loaded: boolean;
  refresh: () => Promise<void>;
  /** Creates a course from the template and resolves with its id. */
  createCourse: (title: string) => Promise<string>;
  /** Creates a course from an exported file's contents. Its title gets a number if it's taken. */
  importCourse: (fileText: string) => Promise<{ id: string; title: string }>;
  /** Update the cached list after a save (or a delete, with null), without refetching. */
  replaceCourse: (id: string, course: Course | null) => void;
  saveStatus: SaveStatus;
  setSaveStatus: (status: SaveStatus) => void;
  /** Resolves once every save started so far has finished. */
  whenSaved: () => Promise<void>;
  /** Registers a way to save a course's unsaved edits right away, for `saveAll`. Returns a function that removes it. */
  addSaver: (courseId: string, saveNow: () => Promise<void>) => () => void;
  /**
   * Tries to save all unsaved edits now, or only one course's, and waits for the result (e.g. before logging out).
   * That includes edits to a course that's no longer open, if they couldn't be saved yet.
   */
  saveAll: (courseId?: string) => Promise<void>;
}

interface Saver {
  courseId: string;
  saveNow: () => Promise<void>;
}

const CoursesContext = createContext<CoursesContextValue | null>(null);

const NO_COURSES: Course[] = [];

export function CoursesProvider({ children }: { children: ReactNode }) {
  const { loggedIn, expired } = useSession();
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const toast = useToast();
  // The savers go with the store, so logging in or out never saves one account's edits to another
  const { store, savers } = useMemo(
    () => ({
      store: new TrackedCourseStore(loggedIn ? new RemoteCourseStore() : new LocalCourseStore()),
      savers: new Set<Saver>(),
    }),
    [loggedIn]
  );
  const whenSaved = useCallback(() => store.settled(), [store]);

  const addSaver = useCallback(
    (courseId: string, saveNow: () => Promise<void>) => {
      const saver = { courseId, saveNow };
      savers.add(saver);
      return () => {
        savers.delete(saver);
      };
    },
    [savers]
  );
  const saveAll = useCallback(
    async (courseId?: string) => {
      const chosen = [...savers].filter((saver) => courseId === undefined || saver.courseId === courseId);
      await Promise.allSettled(chosen.map((saver) => saver.saveNow()));
      if (courseId === undefined) await store.settled();
    },
    [store, savers]
  );

  // The list remembers which store it came from. Logging in or out switches stores, and until the new
  // store's list arrives the old one is ignored, so this browser's courses never show as the account's.
  const [list, setList] = useState<{ store: CourseStore; courses: Course[] } | null>(null);
  const current = list?.store === store ? list : null;
  const loaded = current !== null;
  const courses = current?.courses ?? NO_COURSES;

  const refresh = useCallback(async () => {
    const courses = await store.list();
    setList({ store, courses });
  }, [store]);

  const loadList = useCallback(
    () =>
      refresh().catch((error: unknown) => {
        // The user is asked to log in again, and the list loads after that
        if (isUnauthorized(error)) return;
        setList((prev) => (prev?.store === store ? prev : { store, courses: [] }));
        toast(`Couldn't load your courses (${errorMessage(error)}).`, "error");
      }),
    [store, refresh, toast]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // Once the user has logged in again, save what couldn't be saved. The list is loaded again too, since the
  // login may have been to a different account.
  const wasExpired = useRef(false);
  useEffect(() => {
    if (wasExpired.current && !expired && loggedIn) void saveAll().then(loadList);
    wasExpired.current = expired;
  }, [expired, loggedIn, saveAll, loadList]);

  // Don't wait for the next retry when the browser's connection comes back
  useEffect(() => {
    const onOnline = () => void saveAll();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [saveAll]);

  const createCourse = useCallback(
    async (rawTitle: string) => {
      const title = rawTitle.trim();
      if (!title) throw new Error("Give the course a name.");
      const id = await store.create(title);
      await refresh();
      return id;
    },
    [store, refresh]
  );

  const importCourse = useCallback(
    async (fileText: string) => {
      let imported: CourseContent;
      try {
        imported = normalizeCourse(JSON.parse(fileText));
      } catch {
        throw new Error("That file isn't a course export.");
      }

      // Pick a free name, e.g. "CS 2110 (2)"
      const taken = new Set(courses.map((c) => c.title));
      const base = imported.title.trim() || "Imported course";
      let title = base;
      for (let n = 2; taken.has(title); n++) title = `${base} (${n})`;

      const id = await store.create(title);
      await store.update(id, { ...imported, title });
      await refresh();
      return { id, title };
    },
    [courses, store, refresh]
  );

  const replaceCourse = useCallback((id: string, course: Course | null) => {
    setList(
      (prev) =>
        prev && {
          ...prev,
          courses: course === null ? prev.courses.filter((c) => c.id !== id) : prev.courses.map((c) => (c.id === id ? course : c)),
        }
    );
  }, []);

  const value = useMemo(
    () => ({
      store,
      courses,
      loaded,
      refresh,
      createCourse,
      importCourse,
      replaceCourse,
      saveStatus,
      setSaveStatus,
      whenSaved,
      addSaver,
      saveAll,
    }),
    [store, courses, loaded, refresh, createCourse, importCourse, replaceCourse, saveStatus, whenSaved, addSaver, saveAll]
  );

  return <CoursesContext.Provider value={value}>{children}</CoursesContext.Provider>;
}

export function useCourses(): CoursesContextValue {
  const ctx = useContext(CoursesContext);
  if (!ctx) throw new Error("useCourses must be used inside CoursesProvider");
  return ctx;
}
