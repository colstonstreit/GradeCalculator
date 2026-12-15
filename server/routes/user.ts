import express from "express";

const userRouter = express.Router();

userRouter.get("/loginStatus", (req, res) => {
  res.json({
    loggedIn: !!req.user,
  });
});

export const router = userRouter;
