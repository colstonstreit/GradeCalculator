import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Course as CourseData } from "../types";
import { errorMessage } from "../lib/api";
import { useCourses } from "../context/CoursesContext";
import { SessionGuard } from "../components/SessionGuard";
import { CourseEditor } from "../components/course/CourseEditor";
import { useToast } from "../components/Toast";

/** Course page: loads the course, then hands it to the editor. Mounted once per course (keyed by title in App). */
export function Course({ title }: { title: string }) {
  const { store } = useCourses();
  const toast = useToast();
  const navigate = useNavigate();
  const [course, setCourse] = useState<CourseData | null>(null);

  useEffect(() => {
    store
      .get(title)
      .then(setCourse)
      .catch((error: unknown) => {
        toast(errorMessage(error), "error");
        navigate("/courses", { replace: true });
      });
  }, [title, store, navigate, toast]);

  return <SessionGuard>{course && <CourseEditor initialCourse={course} />}</SessionGuard>;
}
