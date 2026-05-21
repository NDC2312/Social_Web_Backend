const express = require("express");
const router = express.Router();

const controller = require("../controllers/notification.controller");
const authMiddleware = require("../middlewares/user.middleware");

router.get("/", authMiddleware.requireUser, controller.index);

router.patch(
  "/read/:notificationId",
  authMiddleware.requireUser,
  controller.markAsRead,
);

router.patch("/read-all", authMiddleware.requireUser, controller.markAllAsRead);

router.delete(
  "/:notificationId",
  authMiddleware.requireUser,
  controller.deleteNotification,
);

module.exports = router;
