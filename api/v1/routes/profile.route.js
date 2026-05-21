const express = require("express");
const router = express.Router();

const profileController = require("../controllers/profile.controller");
const userMiddleware = require("../middlewares/user.middleware");
const upload = require("../middlewares/upload.middleware");

router.get("/me", userMiddleware.requireUser, profileController.getMyProfile);

router.get(
  "/:userId",
  userMiddleware.requireUser,
  profileController.getProfileByUserId,
);

router.get(
  "/:userId/posts/grid",
  userMiddleware.requireUser,
  profileController.getUserPostGrid,
);

router.get(
  "/:userId/posts/feed",
  userMiddleware.requireUser,
  profileController.getUserPostFeed,
);

router.patch(
  "/update",
  userMiddleware.requireUser,
  upload.single("avatar"),
  profileController.updateProfile,
);

module.exports = router;
