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
  /**
   * Goes up by one with each save. A save says which revision it was based on, and is refused if that's no longer
   * the current one, so two tabs or devices can't overwrite each other. Missing means 0: the course is new, or
   * hasn't been saved since revisions were added.
   */
  revision?: number;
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

/** A course as it's sent to the client: with its _id as a plain `id`, always with a revision, and without its owner. */
function toResponse({ _id, userID: _userID, revision = 0, ...course }: WithId<CourseDoc>) {
  return { id: _id.toHexString(), revision, ...course };
}

/** Matches the user's course with the id in the URL. If the id isn't an ObjectId, it matches nothing. */
function ownCourse(id: string, user: AuthUser): Filter<CourseDoc> {
  return { _id: /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : { $in: [] }, userID: user.id };
}

/** Matches courses at this revision. */
function atRevision(revision: number): Filter<CourseDoc> {
  return revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision };
}

const isRevision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const NOT_FOUND = "That course doesn't exist.";
const TITLE_TAKEN = "You already have a course with this name.";
const OUTDATED = "This course was changed in another tab or on another device.";

// List the user's courses
courseRouter.get("/", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const list = await courses().find({ userID: user.id }).toArray();
  res.json(list.map(toResponse));
});

// Add a new course from the template, answering with its id and revision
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
  res.status(201).json({ id: id.toHexString(), revision: 0 });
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

// Save a course, which may also rename it. The body is the course plus the `revision` the edits were based on. If that
// isn't the current one, nothing is saved, and the answer has the current course so the client can ask what to keep.
courseRouter.put("/:id", async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;

  const problem = courseBodyProblem(req.body);
  if (problem) {
    sendError(res, 400, problem);
    return;
  }

  const { revision, ...course } = req.body as StoredCourse & { revision: unknown }; // as courseBodyProblem just checked
  if (!isRevision(revision)) {
    sendError(res, 400, "Expected the course's revision.");
    return;
  }
  const { version, root, target, whatIf, title: rawTitle } = course;
  // Stored trimmed, as new courses are (validation only checks the trimmed title)
  const title = rawTitle.trim();

  // Checking the revision in the same step as saving means that of several saves at once, only one gets through.
  // Saving always writes the current format, so the old field goes.
  const own = ownCourse(req.params.id, user);
  let matchedCount: number;
  try {
    ({ matchedCount } = await courses().updateOne(
      { $and: [own, atRevision(revision)] },
      {
        $set: { version, title, root, target, whatIf },
        $inc: { revision: 1 },
        $unset: { desiredScore: "" },
      }
    ));
  } catch (err) {
    // A rename to a title the user already has
    if (!isDuplicateKeyError(err)) throw err;
    sendError(res, 409, TITLE_TAKEN);
    return;
  }
  if (matchedCount === 0) {
    const current = await courses().findOne(own);
    if (current) sendError(res, 409, OUTDATED, { code: "outdated", course: toResponse(current) });
    else sendError(res, 404, NOT_FOUND);
    return;
  }
  res.json({ revision: revision + 1 });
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
