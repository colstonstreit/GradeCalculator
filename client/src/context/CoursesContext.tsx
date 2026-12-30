import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LocalCourseStore, RemoteCourseStore, TrackedCourseStore, type CourseStore } from "../lib/courseStore";
import { normalizeCourse } from "../lib/courseFormat";
import { errorMessage } from "../lib/api";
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
  /** Registers a way to save an open course's unsaved edits right away, for `saveAll`. Returns a function that removes it. */
  addSaver: (saveNow: () => Promise<void>) => () => void;
  /** Saves every open course's unsaved edits and waits until they're stored (e.g. before logging out). */
  saveAll: () => Promise<void>;
}

const CoursesContext = createContext<CoursesContextValue | null>(null);

const NO_COURSES: Course[] = [];

export function CoursesProvider({ children }: { children: ReactNode }) {
  const { loggedIn } = useSession();
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const toast = useToast();
  const store = useMemo(() => new TrackedCourseStore(loggedIn ? new RemoteCourseStore() : new LocalCourseStore()), [loggedIn]);
  const whenSaved = useCallback(() => store.settled(), [store]);

  const savers = useRef(new Set<() => Promise<void>>());
  const addSaver = useCallback((saveNow: () => Promise<void>) => {
    savers.current.add(saveNow);
    return () => {
      savers.current.delete(saveNow);
    };
  }, []);
  const saveAll = useCallback(async () => {
    await Promise.allSettled([...savers.current].map((saveNow) => saveNow()));
    await store.settled();
  }, [store]);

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

  useEffect(() => {
    refresh().catch((error: unknown) => {
      setList({ store, courses: [] });
      toast(`Couldn't load your courses (${errorMessage(error)}).`, "error");
    });
  }, [store, refresh, toast]);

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
