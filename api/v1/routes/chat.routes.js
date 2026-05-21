const express = require("express");
const router = express.Router();

const controller = require("../controllers/chat.controller");
const userMiddleware = require("../middlewares/user.middleware");

router.get("/", userMiddleware.requireUser, controller.getFriendsChatList);

router.get(
  "/:roomId/messages",
  userMiddleware.requireUser,
  controller.getMessagesByRoom,
);

module.exports = router;
