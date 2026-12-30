import express, { type Request, type Response } from "express";
import { ObjectId, type Filter, type WithId } from "mongodb";
import { getDb, isDuplicateKeyError } from "../db/conn";
import { sendError, sendMessage } from "../respond";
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
  await courses().createIndex({ userID: 1, title: 1 }, { unique: true }, undefined);
}

/** The logged-in user, or null after answering 401. */
function requireUser(req: Request, res: Response): AuthUser | null {
  if (!req.user) sendError(res, 401, "You are not logged in.");
  return req.user ?? null;
}

/** A course as it's sent to the client: with its _id as a plain `id`, and without its owner. */
function toResponse({ _id, userID: _userID, ...course }: WithId<CourseDoc>) {
  return { id: _id.toHexString(), ...course };
}

/** Matches the user's course with the id in the URL. If the id isn't an ObjectId, it matches nothing. */
function ownCourse(id: string, user: AuthUser): Filter<CourseDoc> {
  return { _id: /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : { $in: [] }, userID: user.id };
}

const NOT_FOUND = "That course doesn't exist.";
const TITLE_TAKEN = "You already have a course with this name.";

// List the user's courses
courseRouter.get("/", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const list = await courses().find({ userID: user.id }).toArray();
  res.json(list.map(toResponse));
});

// Add a new course from the template, answering with its id
courseRouter.post("/", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const body = req.body as { title?: unknown } | undefined;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const problem = titleProblem(title);
  if (problem) {
    sendError(res, 400, problem);
    return;
  }
  let id: ObjectId;
  try {
    ({ insertedId: id } = await courses().insertOne({ ...templateCourse(title), userID: user.id }));
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
    sendError(res, 409, TITLE_TAKEN);
    return;
  }
  res.status(201).json({ id: id.toHexString() });
});

// Get one course. Courses saved in an older format are sent as they are; the client converts them.
courseRouter.get("/:id", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const course = await courses().findOne(ownCourse(req.params.id, user));
  if (!course) {
    sendError(res, 404, NOT_FOUND);
    return;
  }
  res.json(toResponse(course));
});

// Save a course, which may also rename it
courseRouter.put("/:id", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const problem = courseBodyProblem(req.body);
  if (problem) {
    sendError(res, 400, problem);
    return;
  }

  const { version, root, target, whatIf, title: rawTitle } = req.body as StoredCourse; // as courseBodyProblem just checked
  // Stored trimmed, as new courses are (validation only checks the trimmed title)
  const title = rawTitle.trim();

  // Saving always writes the current format, so the old field goes
  let matchedCount: number;
  try {
    ({ matchedCount } = await courses().updateOne(ownCourse(req.params.id, user), {
      $set: { version, title, root, target, whatIf },
      $unset: { desiredScore: "" },
    }));
  } catch (err) {
    // A rename to a title the user already has
    if (!isDuplicateKeyError(err)) throw err;
    sendError(res, 409, TITLE_TAKEN);
    return;
  }
  if (matchedCount === 0) {
    sendError(res, 404, NOT_FOUND);
    return;
  }
  sendMessage(res, "Course saved.");
});

// Delete a course
courseRouter.delete("/:id", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const { deletedCount } = await courses().deleteOne(ownCourse(req.params.id, user));
  if (deletedCount === 0) {
    sendError(res, 404, NOT_FOUND);
    return;
  }
  sendMessage(res, "Course deleted.");
});

export const router = courseRouter;
