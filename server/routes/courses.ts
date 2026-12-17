import express from "express";
import dbo from "../db/conn";
import templateCourse from "../db/templateCourse";
import { courseBodyProblem, titleProblem } from "../validation";

const courseRouter = express.Router();

// Get list of courses
courseRouter.get("/", async (req, res) => {
  // Check for authentication
  if (!req.user) {
    res.status(401).json("You are not logged in!");
    return;
  }

  // Send back list of courses
  const db = dbo.getDb();
  const query = { userID: req.user.id };
  const result = await db.collection("Courses").find(query).toArray();
  res.send(result);
});

// Add a new course
courseRouter.post("/", async (req, res) => {
  // Check for authentication
  if (!req.user) {
    res.status(401).json("You are not logged in!");
    return;
  }

  const title: string = typeof req.body?.title === "string" ? req.body.title : "";
  const problem = titleProblem(title);
  if (problem) {
    res.status(400).json(problem);
    return;
  }

  // Check to make sure course doesn't already exist
  const db = dbo.getDb();
  const query = { title: title, userID: req.user.id };
  const result = await db.collection("Courses").findOne(query);
  if (result) {
    res.status(400).json("A course by this name already exists!");
    return;
  }

  // Add course
  const newCourse = { ...templateCourse, title: title, userID: req.user.id };

  await db.collection("Courses").insertOne(newCourse);
  res.status(200).send("Course created successfully.");
});

// Get specific course
courseRouter.get("/:title", async (req, res) => {
  // Check for authentication
  if (!req.user) {
    res.status(401).json("You are not logged in!");
    return;
  }

  // Check that course exists
  const title = req.params.title;
  const db = dbo.getDb();
  const query = { title: title, userID: req.user.id };
  const result = await db.collection("Courses").findOne(query);
  if (!result) {
    res.status(404).json("You don't have a course by that name!");
    return;
  }

  // Respond with the course as saved. Courses saved before version 2 still have the old fields
  // (e.g. desiredScore); the client converts them.
  const { _id, userID, ...course } = result;
  res.send(course);
});

// Update specific course
courseRouter.put("/:title", async (req, res) => {
  // Check for authentication
  if (!req.user) {
    res.status(401).json("You are not logged in!");
    return;
  }

  const problem = courseBodyProblem(req.body);
  if (problem) {
    res.status(400).json(problem);
    return;
  }

  // Make sure course with that title exists
  const originalTitle = req.params.title;
  const db = dbo.getDb();
  const query = { title: originalTitle, userID: req.user.id };
  const existingCourse = await db.collection("Courses").findOne(query);
  if (!existingCourse) {
    res.status(404).json("That course doesn't exist!");
    return;
  }

  // Check if another course already has this name
  const sameName = await db.collection("Courses").findOne({
    title: req.body.title,
    userID: req.user.id,
  });
  if (sameName && sameName.title !== originalTitle) {
    res.status(400).json("You already have a course with this name.");
    return;
  }

  // Finally, update course. Saving always writes the version 2 format, so the old field goes.
  const newData = {
    $set: {
      version: req.body.version,
      title: req.body.title,
      root: req.body.root,
      target: req.body.target,
      whatIf: req.body.whatIf,
    },
    $unset: { desiredScore: "" },
  };
  // Responds even if the update fails, as the old callback version did
  db.collection("Courses")
    .updateOne(query, newData)
    .then(
      (response) => res.json(response),
      () => res.json(undefined)
    );
});

// Delete specific course
courseRouter.delete("/:title", async (req, res) => {
  // Check for authentication
  if (!req.user) {
    res.status(401).json("You are not logged in!");
    return;
  }

  // Make sure course with that title exists
  const title = req.params.title;
  const db = dbo.getDb();
  const query = { title: title, userID: req.user.id };
  const existingCourse = await db.collection("Courses").findOne(query);
  if (!existingCourse) {
    res.status(404).json("That course doesn't exist!");
    return;
  }

  // Finally, delete course
  db.collection("Courses")
    .deleteOne(query)
    .then((obj) => res.json(obj));
});

export const router = courseRouter;
