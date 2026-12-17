import express, { type Request, type Response } from "express";
import dbo from "../db/conn";
import type { AuthUser } from "../sessions";
import { templateCourse } from "../../common/course";
import { courseBodyProblem, titleProblem } from "../../common/validateCourse";

const courseRouter = express.Router();
const courses = () => dbo.getDb().collection("Courses");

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
  if (await courses().findOne({ title, userID: user.id })) {
    res.status(409).json(TITLE_TAKEN);
    return;
  }

  await courses().insertOne({ ...templateCourse(title), userID: user.id });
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
  const { version, title, root, target, whatIf } = req.body;
  if (title !== originalTitle && (await courses().findOne({ title, userID: user.id }))) {
    res.status(409).json(TITLE_TAKEN);
    return;
  }

  // Saving always writes the version 2 format, so the old field goes
  const { matchedCount } = await courses().updateOne(
    { title: originalTitle, userID: user.id },
    { $set: { version, title, root, target, whatIf }, $unset: { desiredScore: "" } }
  );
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
