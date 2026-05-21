const express = require("express");
const router = express.Router();

const controller = require("../controllers/friend.controller");
const authMiddleware = require("../middlewares/user.middleware");

router.post(
  "/request/:userId",
  authMiddleware.requireUser,
  controller.sendRequest,
);

router.delete(
  "/request/:userId",
  authMiddleware.requireUser,
  controller.cancelRequest,
);

router.post(
  "/accept/:userId",
  authMiddleware.requireUser,
  controller.acceptRequest,
);

router.delete(
  "/refuse/:userId",
  authMiddleware.requireUser,
  controller.refuseRequest,
);

router.get(
  "/status/:userId",
  authMiddleware.requireUser,
  controller.getRelationStatus,
);

// Thêm 2 route này
router.get("/list", authMiddleware.requireUser, controller.getListFriends);
router.get(
  "/list/:userId",
  authMiddleware.requireUser,
  controller.getListFriends,
);

router.get(
  "/requests/received",
  authMiddleware.requireUser,
  controller.getReceivedRequests,
);
module.exports = router;
