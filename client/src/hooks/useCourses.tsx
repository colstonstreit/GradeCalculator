import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import StorageAPI from "../lib/storageAPI";
import { addIDs, cleanUpBeforeSaving } from "../lib/scoreUtil";
import type { Course } from "../types";
import { useToast } from "../components/Toast";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface CoursesContextValue {
  loggedIn: boolean;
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

  const refresh = useCallback(
    () =>
      StorageAPI.getCourses(loggedIn).then((list) => {
        setCourses(list);
        setLoaded(true);
      }),
    [loggedIn]
  );

  useEffect(() => {
    refresh().catch((err: Error) => {
      setLoaded(true);
      toast(`Couldn't load your courses (${err.message}).`, "error");
    });
  }, [refresh, toast]);

  const createCourse = useCallback(
    async (rawTitle: string) => {
      const title = rawTitle.trim();
      if (!title) throw new Error("Give the course a name.");
      await StorageAPI.createCourse(title, loggedIn);
      await refresh();
      return title;
    },
    [loggedIn, refresh]
  );

  const importCourse = useCallback(
    async (fileText: string) => {
      let parsed: Course;
      try {
        parsed = JSON.parse(fileText);
      } catch {
        throw new Error("That file isn't a course export.");
      }
      if (!parsed || typeof parsed.title !== "string" || !parsed.root) {
        throw new Error("That file isn't a course export.");
      }

      // Pick a free name, e.g. "CS 2110 (2)"
      const taken = new Set(courses.map((c) => c.title));
      let title = parsed.title.trim() || "Imported course";
      for (let n = 2; taken.has(title); n++) title = `${parsed.title.trim()} (${n})`;

      await StorageAPI.createCourse(title, loggedIn);
      await StorageAPI.updateCourse(
        title,
        {
          title,
          root: cleanUpBeforeSaving(addIDs(parsed.root)),
          desiredScore: parsed.desiredScore ?? 90,
          whatIfData: parsed.whatIfData ?? null,
        },
        loggedIn
      );
      await refresh();
      return title;
    },
    [courses, loggedIn, refresh]
  );

  const replaceCourse = useCallback((originalTitle: string, course: Course | null) => {
    setCourses((prev) =>
      course === null
        ? prev.filter((c) => c.title !== originalTitle)
        : prev.map((c) => (c.title === originalTitle ? course : c))
    );
  }, []);

  const value = useMemo(
    () => ({ loggedIn, courses, loaded, refresh, createCourse, importCourse, replaceCourse, saveStatus, setSaveStatus }),
    [loggedIn, courses, loaded, refresh, createCourse, importCourse, replaceCourse, saveStatus]
  );

  return <CoursesContext.Provider value={value}>{children}</CoursesContext.Provider>;
}

export default function useCourses(): CoursesContextValue {
  const ctx = useContext(CoursesContext);
  if (!ctx) throw new Error("useCourses must be used inside CoursesProvider");
  return ctx;
}
