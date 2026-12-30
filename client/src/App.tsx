import "./global.css";

import { Route, Routes, Navigate, useParams } from "react-router-dom";

import { AppHeader } from "./components/AppHeader";
import { ToastProvider } from "./components/Toast";
import { CoursesProvider } from "./context/CoursesContext";
import { NewCourseDialogProvider } from "./components/NewCourseDialog";
import { SessionProvider } from "./context/SessionContext";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { CourseList } from "./pages/CourseList";
import { Course } from "./pages/Course";

/** Remounts the course page per course, so no state (or pending save) leaks between courses. */
function CourseRoute() {
  const { title } = useParams() as { title: string };
  return <Course key={title} title={title} />;
}

export function App() {
  return (
    <ToastProvider>
      <SessionProvider>
        <CoursesProvider>
          <NewCourseDialogProvider>
            <AppHeader />
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/courses" element={<CourseList />} />
              <Route path="/courses/:title" element={<CourseRoute />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </NewCourseDialogProvider>
        </CoursesProvider>
      </SessionProvider>
    </ToastProvider>
  );
}
