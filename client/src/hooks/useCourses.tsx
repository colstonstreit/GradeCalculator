import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { LocalCourseStore, RemoteCourseStore, type CourseStore } from "../lib/courseStore";
import { normalizeCourse } from "../lib/courseFormat";
import { errorMessage } from "../lib/api";
import type { Course } from "../types";
import { useToast } from "../components/Toast";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface CoursesContextValue {
  loggedIn: boolean;
  /** Where courses are saved: the server when logged in, this browser otherwise. */
  store: CourseStore;
  courses: Course[];
  loaded: boolean;
  refresh: () => Promise<void>;
  /** Creates a course from the template and resolves with its title. */
  createCourse: (title: string) => Promise<string>;
  /** Creates a course from an exported file's contents and resolves with its title. */
  importCourse: (fileText: string) => Promise<string>;
  /** Update the cached list after a save, without refetching. */
  replaceCourse: (originalTitle: string, course: Course | null) => void;
  saveStatus: SaveStatus;
  setSaveStatus: (status: SaveStatus) => void;
}

const CoursesContext = createContext<CoursesContextValue | null>(null);

export function CoursesProvider({ loggedIn, children }: { loggedIn: boolean; children: ReactNode }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const toast = useToast();
  const store = useMemo(() => (loggedIn ? new RemoteCourseStore() : new LocalCourseStore()), [loggedIn]);

  const refresh = useCallback(async () => {
    setCourses(await store.list());
    setLoaded(true);
  }, [store]);

  useEffect(() => {
    refresh().catch((error: unknown) => {
      setLoaded(true);
      toast(`Couldn't load your courses (${errorMessage(error)}).`, "error");
    });
  }, [refresh, toast]);

  const createCourse = useCallback(
    async (rawTitle: string) => {
      const title = rawTitle.trim();
      if (!title) throw new Error("Give the course a name.");
      await store.create(title);
      await refresh();
      return title;
    },
    [store, refresh]
  );

  const importCourse = useCallback(
    async (fileText: string) => {
      let imported: Course;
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

      await store.create(title);
      await store.update(title, { ...imported, title });
      await refresh();
      return title;
    },
    [courses, store, refresh]
  );

  const replaceCourse = useCallback((originalTitle: string, course: Course | null) => {
    setCourses((prev) =>
      course === null
        ? prev.filter((c) => c.title !== originalTitle)
        : prev.map((c) => (c.title === originalTitle ? course : c))
    );
  }, []);

  const value = useMemo(
    () => ({ loggedIn, store, courses, loaded, refresh, createCourse, importCourse, replaceCourse, saveStatus, setSaveStatus }),
    [loggedIn, store, courses, loaded, refresh, createCourse, importCourse, replaceCourse, saveStatus]
  );

  return <CoursesContext.Provider value={value}>{children}</CoursesContext.Provider>;
}

export default function useCourses(): CoursesContextValue {
  const ctx = useContext(CoursesContext);
  if (!ctx) throw new Error("useCourses must be used inside CoursesProvider");
  return ctx;
}
