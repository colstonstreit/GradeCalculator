import express, { type Request, type Response } from "express";
import { getDb, isDuplicateKeyError } from "../db/conn";
import type { AuthUser } from "../sessions";
import { templateCourse, type StoredCourse } from "../../common/course";
import { courseBodyProblem, titleProblem } from "../../common/validateCourse";

const courseRouter = express.Router();
/** A course in the database: the saved course plus its owner. */
interface CourseDoc extends StoredCourse {
  /** The owner's user _id, as a string (see AuthUser). */
  userID: string;
  /** From the version 1 format; removed the next time the course is saved. */
  desiredScore?: number;
}

const courses = () => getDb().collection<CourseDoc>("Courses");

/**
 * Run once at startup: makes titles unique per user, even when two requests save the same title at once,
 * and lets a user's courses be found without scanning everyone's.
 */
export async function setUpCourses(): Promise<void> {
  await courses().createIndex({ userID: 1, title: 1 }, { unique: true });
}

/** The logged-in user, or null after answering 401. */
function requireUser(req: Request, res: Response): AuthUser | null {
  if (!req.user) res.status(401).json("You are not logged in.");
  return req.user ?? null;
}

const TITLE_TAKEN = "You already have a course with this name.";

// List the user's courses
courseRouter.get("/", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const list = await courses()
    .find({ userID: user.id }, { projection: { _id: 0, userID: 0 } })
    .toArray();
  res.json(list);
});

// Add a new course from the template
courseRouter.post("/", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const title: string = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const problem = titleProblem(title);
  if (problem) {
    res.status(400).json(problem);
    return;
  }
  try {
    await courses().insertOne({ ...templateCourse(title), userID: user.id });
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
    res.status(409).json(TITLE_TAKEN);
    return;
  }
  res.status(201).json("Course created.");
});

// Get one course. Courses saved before version 2 still have the old fields; the client converts them.
courseRouter.get("/:title", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const course = await courses().findOne({ title: req.params.title, userID: user.id }, { projection: { _id: 0, userID: 0 } });
  if (!course) {
    res.status(404).json("You don't have a course by that name.");
    return;
  }
  res.json(course);
});

// Save a course, which may also rename it
courseRouter.put("/:title", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const problem = courseBodyProblem(req.body);
  if (problem) {
    res.status(400).json(problem);
    return;
  }

  const originalTitle = req.params.title;
  const { version, root, target, whatIf } = req.body;
  // Stored trimmed, as new courses are (validation only checks the trimmed title)
  const title: string = req.body.title.trim();

  // Saving always writes the version 2 format, so the old field goes
  let matchedCount: number;
  try {
    ({ matchedCount } = await courses().updateOne(
      { title: originalTitle, userID: user.id },
      { $set: { version, title, root, target, whatIf }, $unset: { desiredScore: "" } }
    ));
  } catch (err) {
    // A rename to a title the user already has
    if (!isDuplicateKeyError(err)) throw err;
    res.status(409).json(TITLE_TAKEN);
    return;
  }
  if (matchedCount === 0) {
    res.status(404).json("That course doesn't exist.");
    return;
  }
  res.json("Course saved.");
});

// Delete a course
courseRouter.delete("/:title", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const { deletedCount } = await courses().deleteOne({ title: req.params.title, userID: user.id });
  if (deletedCount === 0) {
    res.status(404).json("That course doesn't exist.");
    return;
  }
  res.json("Course deleted.");
});

export const router = courseRouter;
