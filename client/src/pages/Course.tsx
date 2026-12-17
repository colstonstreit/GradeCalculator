import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Course as CourseData } from "../types";
import { errorMessage } from "../lib/api";
import useCourses from "../hooks/useCourses";
import AuthenticatedPage from "../components/AuthenticatedPage";
import CourseEditor from "../components/course/CourseEditor";
import { useToast } from "../components/Toast";

/** Course page: loads the course, then hands it to the editor. Mounted once per course (keyed by title in App). */
export default function Course({ title }: { title: string }) {
  const { loggedIn, store } = useCourses();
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

  return <AuthenticatedPage initiallyLoggedIn={loggedIn}>{course && <CourseEditor initialCourse={course} />}</AuthenticatedPage>;
}
