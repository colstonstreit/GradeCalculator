// Bring in environment variables (must come before anything that reads them)
import "./env";

import path from "path";
import express from "express";
import cookieParser from "cookie-parser";
import type { Document, WithoutId } from "mongodb";

import * as auth from "./routes/auth";
import * as user from "./routes/user";
import * as course from "./routes/courses";
import dbo from "./db/conn";

const app = express();

// Allow sending JSON, reading request body
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Read Cookies
app.use(cookieParser());

// Add Auth Status
app.use((req, res, next) => {
  const authToken = req.cookies["AuthToken"];
  req.user = auth.authTokenMap[authToken];
  req.authToken = authToken;
  next();
});

// Log
app.use((req, res, next) => {
  if (req.originalUrl.startsWith("/api")) console.log(req.method, req.originalUrl, req.body);
  next();
});

// Use Routers
app.use("/api/auth", auth.router);
app.use("/api/user", user.router);
app.use("/api/courses", course.router);

// Default to React App for other routing
app.use(express.static("../client/build"));
app.get("/{*splat}", (req, res) => res.sendFile(path.resolve("..", "client", "build", "index.html")));

// Functions to Update Database Objects
function updateCourses(transformCB: (course: Document) => Document) {
  const db = dbo.getDb();
  const courses = db
    .collection("Courses")
    .find({})
    .forEach((course) => {
      const _id = course._id;
      const newCourse = transformCB(course);
      db.collection("Courses").replaceOne({ _id: _id }, newCourse as WithoutId<Document>);
    });
}

// Connect to database before listening for incoming requests
const port = process.env.PORT || 5000;
app.listen(port, () => {
  dbo.connectToServer((err) => {
    if (err) console.error(err);
  });
  console.log(`Server is running on port: ${port}`);
});
