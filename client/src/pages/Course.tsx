import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Course as CourseData } from "../types";
import { errorMessage, isUnauthorized } from "../lib/api";
import { useCourses } from "../context/CoursesContext";
import { useSession } from "../context/SessionContext";
import { SessionGuard } from "../components/SessionGuard";
import { CourseEditor } from "../components/course/CourseEditor";
import { useToast } from "../components/Toast";

/** Course page: loads the course, then hands it to the editor. Mounted once per course (keyed by id in App). */
export function Course({ id }: { id: string }) {
  const { store, saveAll } = useCourses();
  const { expired } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [course, setCourse] = useState<CourseData | null>(null);

  const loaded = course !== null;
  useEffect(() => {
    // If the session has expired, this runs again once the user has logged back in
    if (loaded || expired) return;
    let cancelled = false;
    // An edit from the last time this course was open may still be waiting to save (e.g. after losing the connection)
    saveAll({ courseId: id })
      .then(() => store.get(id))
      .then((course) => {
        if (!cancelled) setCourse(course);
      })
      .catch((error: unknown) => {
        if (cancelled || isUnauthorized(error)) return;
        toast(errorMessage(error), "error");
        void navigate("/courses", { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [id, loaded, expired, store, saveAll, navigate, toast]);

  return <SessionGuard>{course && <CourseEditor initialCourse={course} />}</SessionGuard>;
}
