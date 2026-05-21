const express = require("express");
const router = express.Router();

const userMiddleware = require("../middlewares/user.middleware");
const postCommentController = require("../controllers/postComment.controller");

// CREATE COMMENT
router.post(
  "/:postId",
  userMiddleware.requireUser,
  postCommentController.createComment,
);

// GET COMMENTS BY POST
router.get(
  "/:postId",
  userMiddleware.requireUser,
  postCommentController.getCommentsByPost,
);

// HIDE COMMENT
router.patch(
  "/hide/:commentId",
  userMiddleware.requireUser,
  postCommentController.hideComment,
);

// EDIT COMMENT
router.patch(
  "/edit/:commentId",
  userMiddleware.requireUser,
  postCommentController.editComment,
);

// DELETE COMMENT (PENDING DELETE)
router.patch(
  "/delete/:commentId",
  userMiddleware.requireUser,
  postCommentController.deleteComment,
);

// UNDO DELETE COMMENT
router.patch(
  "/undo-delete/:commentId",
  userMiddleware.requireUser,
  postCommentController.undoDeleteComment,
);

// GET EDIT HISTORY
router.get(
  "/history/:commentId",
  userMiddleware.requireUser,
  postCommentController.getCommentEditHistory,
);
router.patch(
  "/like/:commentId",
  userMiddleware.requireUser,
  postCommentController.toggleLikeComment,
);

router.patch(
  "/pin/:commentId",
  userMiddleware.requireUser,
  postCommentController.pinComment,
);

router.patch(
  "/unpin/:commentId",
  userMiddleware.requireUser,
  postCommentController.unpinComment,
);

router.get(
  "/replies/:commentId",
  userMiddleware.requireUser,
  postCommentController.getRepliesByComment,
);
router.patch(
  "/allow/:postId",
  userMiddleware.requireUser,
  postCommentController.toggleAllowComments,
);
router.patch(
  "/unhide/:commentId",
  userMiddleware.requireUser,
  postCommentController.unhideComment,
);
module.exports = router;
