import { newCourse } from "./templateCourse";
import NetworkAPI, { type NetworkError } from "./networkAPI";
import { normalizeCourse, serializeCourse } from "./courseFormat";
import type { Course } from "../types";

// Courses are saved in localStorage when logged out, and on the server when logged in.
// Either way they're read through normalizeCourse and written through serializeCourse.

function readLocalCourses(): Course[] {
  const saved: unknown = JSON.parse(localStorage.getItem("courses") ?? "[]");
  return Array.isArray(saved) ? saved.map(normalizeCourse) : [];
}

function writeLocalCourses(courses: Course[]) {
  localStorage.setItem("courses", JSON.stringify(courses.map(serializeCourse)));
}

function createCourse(title: string, loggedIn: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!loggedIn) {
      const courses = readLocalCourses();
      const existingCourse = courses.find((course) => course.title === title);
      if (existingCourse) {
        reject(new Error("A course by this name already exists!"));
        return;
      }

      courses.push(newCourse(title));
      writeLocalCourses(courses);
      resolve("Course created successfully.");
    } else {
      NetworkAPI.post<string>(`/api/courses`, { title })
        .then(({ data: msg }) => resolve(msg))
        .catch(({ status, error }: NetworkError) => reject(new Error(`${status} error: ${error.message}`)));
    }
  });
}

// Get entire course object
function getCourse(title: string, loggedIn: boolean): Promise<Course> {
  return new Promise((resolve, reject) => {
    if (!loggedIn) {
      const courses = readLocalCourses();
      const course = courses.find((course) => course.title === title);
      if (!course) {
        reject(new Error("Course does not exist!"));
        return;
      }
      resolve(course);
    } else {
      NetworkAPI.get<unknown>(`/api/courses/${title}`)
        .then(({ data }) => resolve(normalizeCourse(data)))
        .catch(({ status, error }: NetworkError) => reject(new Error(`${status} error: ${error.message}`)));
    }
  });
}

function getCourses(loggedIn: boolean): Promise<Course[]> {
  return new Promise((resolve, reject) => {
    if (!loggedIn) {
      resolve(readLocalCourses());
    } else {
      NetworkAPI.get<unknown[]>(`/api/courses`)
        .then(({ data }) => resolve(data.map(normalizeCourse)))
        .catch(({ status, error }: NetworkError) => reject(new Error(`${status} error: ${error.message}`)));
    }
  });
}

function updateCourse(originalTitle: string, newCourse: Course, loggedIn: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!loggedIn) {
      const courses = readLocalCourses();
      const idx = courses.findIndex((course) => course.title === originalTitle);
      if (idx < 0) {
        reject(new Error("Course does not exist!"));
        return;
      }

      const existingIdx = courses.findIndex((course) => course.title === newCourse.title);
      if (existingIdx >= 0 && idx !== existingIdx) {
        reject(new Error("You already have a course with this name."));
        return;
      }

      courses[idx] = newCourse;
      writeLocalCourses(courses);
      resolve("Course updated successfully.");
    } else {
      NetworkAPI.put(`/api/courses/${originalTitle}`, serializeCourse(newCourse))
        .then(() => resolve("Course updated successfully."))
        .catch(({ status, error }: NetworkError) => reject(new Error(`${status} error: ${error.message}`)));
    }
  });
}

function deleteCourse(title: string, loggedIn: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!loggedIn) {
      const courses = readLocalCourses();
      const idx = courses.findIndex((course) => course.title === title);
      if (idx < 0) {
        reject(new Error("Course does not exist!"));
        return;
      }

      courses.splice(idx, 1);
      writeLocalCourses(courses);
      resolve("Course deleted successfully.");
    } else {
      NetworkAPI.delete(`/api/courses/${title}`)
        .then(() => resolve("Course deleted successfully."))
        .catch(({ status, error }: NetworkError) => reject(new Error(`${status} error: ${error.message}`)));
    }
  });
}

const StorageAPI = {
  createCourse,
  getCourse,
  getCourses,
  updateCourse,
  deleteCourse,
};

export default StorageAPI;
