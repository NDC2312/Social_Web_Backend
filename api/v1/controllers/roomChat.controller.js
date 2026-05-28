const mongoose = require("mongoose");

const RoomChat = require("../models/roomChat.model");
const User = require("../models/user.model");

const { redisClient } = require("../../../config/redis");

async function buildRoomResponse(roomId) {
  const room = await RoomChat.findById(roomId).lean();

  if (!room) return null;

  const members = [];

  for (const member of room.users) {
    const userInfo = await User.findById(member.user_id)
      .select("_id fullName username avatar isVerified status")
      .lean();

    if (!userInfo) continue;

    const isOnline = await redisClient.sIsMember(
      "online_users",
      userInfo._id.toString(),
    );

    if (member.isActive === false) continue;

    members.push({
      user_id: member.user_id,
      role: member.role,
      nickname: member.nickname,
      joinedAt: member.joinedAt,
      isActive: member.isActive,
      lastReadMessage: member.lastReadMessage,
      lastReadAt: member.lastReadAt,
      unreadCount: member.unreadCount || 0,
      muted: member.muted || false,
      pinned: member.pinned || false,
      archived: member.archived || false,
      deletedAt: member.deletedAt,
      user: {
        _id: userInfo._id,
        fullName: userInfo.fullName,
        username: userInfo.username,
        avatar: userInfo.avatar,
        isVerified: userInfo.isVerified,
        status: userInfo.status,
        isOnline,
      },
    });
  }

  return {
    _id: room._id,
    roomId: room._id,
    title: room.title,
    avatar: room.avatar,
    typeRoom: room.typeRoom,
    createdBy: room.createdBy,
    friendKey: room.friendKey,
    status: room.status,
    themeConfig: room.themeConfig,
    groupSettings: room.groupSettings,
    members,
    messages: [],
    lastMessage: room.lastMessage || null,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

const isValidObjectId = (id) => {
  return mongoose.Types.ObjectId.isValid(id);
};

const getRoomMember = (room, userId) => {
  return room.users.find(
    (member) =>
      member.user_id.toString() === userId.toString() &&
      member.isActive !== false,
  );
};
// const isValidObjectId = (id) => {
//   return mongoose.Types.ObjectId.isValid(id);
// };

// const getRoomMember = (room, userId) => {
//   return room.users.find(
//     (member) =>
//       member.user_id.toString() === userId.toString() &&
//       member.isActive !== false,
//   );
// };

const isAdminOrSuperAdmin = (member) => {
  return ["admin", "superAdmin"].includes(member?.role);
};
const isSuperAdmin = (member) => {
  return member?.role === "superAdmin";
};
// [POST] /api/v1/room-chat/create
module.exports.create = async (req, res) => {
  try {
    const meId = req.user._id;
    const { title, usersId } = req.body;

    if (!Array.isArray(usersId) || usersId.length === 0) {
      return res.status(400).json({
        message: "Danh sách thành viên không hợp lệ",
      });
    }

    const uniqueUserIds = [...new Set(usersId.map((id) => id.toString()))]
      .filter((id) => id !== meId.toString())
      .filter((id) => mongoose.Types.ObjectId.isValid(id));

    if (uniqueUserIds.length === 0) {
      return res.status(400).json({
        message: "Nhóm cần ít nhất 1 thành viên khác",
      });
    }

    const users = uniqueUserIds.map((id) => ({
      user_id: id,
      role: "member",
      joinedAt: new Date(),
      isActive: true,
      unreadCount: 0,
    }));

    users.push({
      user_id: meId,
      role: "superAdmin",
      joinedAt: new Date(),
      isActive: true,
      unreadCount: 0,
    });

    const roomChat = await RoomChat.create({
      title: title?.trim() || "Nhóm mới",
      avatar: "",
      typeRoom: "group",
      createdBy: meId,
      friendKey: null,
      status: "active",
      users,
    });

    const responseRoom = await buildRoomResponse(roomChat._id);

    return res.status(201).json({
      message: "Room created successfully",
      ...responseRoom,
    });
  } catch (error) {
    console.error("create group room error:", error);
    return res.status(500).json({
      message: "FAILED!",
    });
  }
};

// [POST] /api/v1/room-chat/get-or-create-friend
module.exports.getOrCreateFriend = async (req, res) => {
  try {
    const meId = req.user._id;
    const { userId } = req.body;

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Missing or invalid userId",
      });
    }

    if (meId.toString() === userId.toString()) {
      return res.status(400).json({
        message: "Cannot chat with yourself",
      });
    }
    const me = await User.findById(meId).select("friendList").lean();

    const isFriend = me.friendList.some(
      (item) => item.user_id.toString() === userId.toString(),
    );

    if (!isFriend) {
      return res.status(403).json({
        code: 403,
        message: "Chỉ có thể nhắn tin với bạn bè",
      });
    }
    const targetUser = await User.findOne({
      _id: userId,
      deleted: false,
      status: "active",
    });

    if (!targetUser) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const friendKey = [meId.toString(), userId.toString()].sort().join("_");

    let room = await RoomChat.findOne({
      typeRoom: "friend",
      friendKey,
      deleted: false,
    });

    if (!room) {
      try {
        room = await RoomChat.create({
          title: "",
          avatar: "",
          typeRoom: "friend",
          createdBy: meId,
          friendKey,
          status: "active",
          users: [
            {
              user_id: meId,
              role: "member",
              joinedAt: new Date(),
              isActive: true,
              unreadCount: 0,
            },
            {
              user_id: userId,
              role: "member",
              joinedAt: new Date(),
              isActive: true,
              unreadCount: 0,
            },
          ],
        });
      } catch (error) {
        if (error.code === 11000) {
          room = await RoomChat.findOne({
            typeRoom: "friend",
            friendKey,
            deleted: false,
          });
        } else {
          throw error;
        }
      }
    }

    await User.updateOne(
      {
        _id: meId,
        "friendList.user_id": userId,
      },
      {
        $set: {
          "friendList.$.room_chat_id": room._id,
        },
      },
    );

    await User.updateOne(
      {
        _id: userId,
        "friendList.user_id": meId,
      },
      {
        $set: {
          "friendList.$.room_chat_id": room._id,
        },
      },
    );
    const responseRoom = await buildRoomResponse(room._id);

    return res.status(200).json({
      message: "OK",
      ...responseRoom,
    });
  } catch (error) {
    console.error("getOrCreateFriend error:", error);
    return res.status(500).json({
      message: "FAILED!",
    });
  }
};

// [GET] /api/v1/room-chat
module.exports.getMyRooms = async (req, res) => {
  try {
    const userId = req.user._id;
    const archived = req.query.archived === "true";

    const rooms = await RoomChat.find({
      deleted: false,
      users: {
        $elemMatch: {
          user_id: userId,
          isActive: true,
          deletedAt: null,
          archived,
        },
      },
    })
      .sort({
        "users.pinned": -1,
        "lastMessage.createdAt": -1,
        updatedAt: -1,
      })
      .lean();

    const results = [];

    for (const room of rooms) {
      const currentMember = room.users.find(
        (member) => member.user_id.toString() === userId.toString(),
      );

      if (!currentMember || currentMember.deletedAt) continue;

      const members = [];

      for (const member of room.users) {
        if (member.isActive === false) continue;

        const userInfo = await User.findById(member.user_id)
          .select("_id fullName username avatar isVerified status")
          .lean();

        if (!userInfo) continue;

        const isOnline = await redisClient.sIsMember(
          "online_users",
          userInfo._id.toString(),
        );

        const lastActiveAt = await redisClient.get(
          `user:${userInfo._id.toString()}:last_active_at`,
        );

        members.push({
          user_id: member.user_id,
          role: member.role,
          nickname: member.nickname,
          joinedAt: member.joinedAt,
          isActive: member.isActive,
          user: {
            _id: userInfo._id,
            fullName: userInfo.fullName,
            username: userInfo.username,
            avatar: userInfo.avatar,
            isVerified: userInfo.isVerified,
            status: userInfo.status,
            isOnline,
            lastActiveAt,
          },
        });
      }

      results.push({
        roomId: room._id,
        _id: room._id,
        title: room.title,
        avatar: room.avatar,
        typeRoom: room.typeRoom,
        createdBy: room.createdBy,
        friendKey: room.friendKey,
        status: room.status,
        themeConfig: room.themeConfig,
        groupSettings: room.groupSettings,

        members,
        messages: [],

        lastMessage: room.lastMessage || null,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,

        currentUserRoomState: {
          role: currentMember.role,
          nickname: currentMember.nickname,
          lastReadMessage: currentMember.lastReadMessage,
          lastReadAt: currentMember.lastReadAt,
          unreadCount: currentMember.unreadCount || 0,
          muted: currentMember.muted || false,
          pinned: currentMember.pinned || false,
          archived: currentMember.archived || false,
          deletedAt: currentMember.deletedAt || null,
        },
      });
    }

    results.sort((a, b) => {
      const aPinned = a.currentUserRoomState.pinned ? 1 : 0;
      const bPinned = b.currentUserRoomState.pinned ? 1 : 0;

      if (aPinned !== bPinned) return bPinned - aPinned;

      const aTime = a.lastMessage?.createdAt
        ? new Date(a.lastMessage.createdAt).getTime()
        : new Date(a.updatedAt).getTime();

      const bTime = b.lastMessage?.createdAt
        ? new Date(b.lastMessage.createdAt).getTime()
        : new Date(b.updatedAt).getTime();

      return bTime - aTime;
    });

    return res.status(200).json({
      code: 200,
      message: "Lấy danh sách phòng chat thành công",
      data: results,
    });
  } catch (error) {
    console.error("getMyRooms error:", error);
    return res.status(500).json({
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/mute
module.exports.muteRoom = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { muted } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (typeof muted !== "boolean") {
      return res.status(400).json({
        code: 400,
        message: "muted phải là true hoặc false",
      });
    }

    const room = await RoomChat.findOneAndUpdate(
      {
        _id: roomId,
        deleted: false,
        users: {
          $elemMatch: {
            user_id: meId,
            isActive: true,
            deletedAt: null,
          },
        },
      },
      {
        $set: {
          "users.$.muted": muted,
        },
      },
      {
        new: true,
      },
    );

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy phòng chat",
      });
    }

    return res.status(200).json({
      code: 200,
      message: muted
        ? "Đã tắt thông báo phòng chat"
        : "Đã bật thông báo phòng chat",
      data: {
        roomId: room._id,
        muted,
      },
    });
  } catch (error) {
    console.error("muteRoom error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/pin
module.exports.pinRoom = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { pinned } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (typeof pinned !== "boolean") {
      return res.status(400).json({
        code: 400,
        message: "pinned phải là true hoặc false",
      });
    }

    const room = await RoomChat.findOneAndUpdate(
      {
        _id: roomId,
        deleted: false,
        users: {
          $elemMatch: {
            user_id: meId,
            isActive: true,
            deletedAt: null,
          },
        },
      },
      {
        $set: {
          "users.$.pinned": pinned,
        },
      },
      {
        new: true,
      },
    );

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy phòng chat",
      });
    }

    return res.status(200).json({
      code: 200,
      message: pinned ? "Đã ghim phòng chat" : "Đã bỏ ghim phòng chat",
      data: {
        roomId: room._id,
        pinned,
      },
    });
  } catch (error) {
    console.error("pinRoom error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/archive
module.exports.archiveRoom = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { archived } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (typeof archived !== "boolean") {
      return res.status(400).json({
        code: 400,
        message: "archived phải là true hoặc false",
      });
    }

    const updateData = {
      "users.$.archived": archived,
    };

    if (archived) {
      updateData["users.$.pinned"] = false;
    }

    const room = await RoomChat.findOneAndUpdate(
      {
        _id: roomId,
        deleted: false,
        users: {
          $elemMatch: {
            user_id: meId,
            isActive: true,
            deletedAt: null,
          },
        },
      },
      {
        $set: updateData,
      },
      {
        new: true,
      },
    );

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy phòng chat",
      });
    }

    return res.status(200).json({
      code: 200,
      message: archived ? "Đã lưu trữ phòng chat" : "Đã bỏ lưu trữ phòng chat",
      data: {
        roomId: room._id,
        archived,
        pinned: archived ? false : undefined,
      },
    });
  } catch (error) {
    console.error("archiveRoom error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/delete-for-me
module.exports.deleteRoomForMe = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    const room = await RoomChat.findOneAndUpdate(
      {
        _id: roomId,
        deleted: false,
        users: {
          $elemMatch: {
            user_id: meId,
            isActive: true,
            deletedAt: null,
          },
        },
      },
      {
        $set: {
          "users.$.deletedAt": new Date(),
          "users.$.archived": false,
          "users.$.pinned": false,
          "users.$.unreadCount": 0,
        },
      },
      {
        new: true,
      },
    );

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy phòng chat hoặc phòng chat đã bị xóa",
      });
    }

    return res.status(200).json({
      code: 200,
      message: "Đã xóa phòng chat phía bạn",
      data: {
        roomId: room._id,
        deletedAt: new Date(),
      },
    });
  } catch (error) {
    console.error("deleteRoomForMe error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/title
module.exports.updateGroupTitle = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { title } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (!title || !title.trim()) {
      return res.status(400).json({
        code: 400,
        message: "Tên nhóm không được để trống",
      });
    }

    if (title.trim().length > 100) {
      return res.status(400).json({
        code: 400,
        message: "Tên nhóm tối đa 100 ký tự",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    if (
      room.groupSettings?.onlyAdminCanChangeInfo &&
      !isAdminOrSuperAdmin(myMember)
    ) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không có quyền đổi tên nhóm",
      });
    }

    room.title = title.trim();
    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "CHANGE_GROUP_TITLE",
      room: responseRoom,
    });

    return res.status(200).json({
      code: 200,
      message: "Đổi tên nhóm thành công",
      data: responseRoom,
    });
  } catch (error) {
    console.error("updateGroupTitle error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/avatar
module.exports.updateGroupAvatar = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { avatar } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (typeof avatar !== "string") {
      return res.status(400).json({
        code: 400,
        message: "avatar không hợp lệ",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    if (
      room.groupSettings?.onlyAdminCanChangeInfo &&
      !isAdminOrSuperAdmin(myMember)
    ) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không có quyền đổi avatar nhóm",
      });
    }

    room.avatar = avatar.trim();
    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "CHANGE_GROUP_AVATAR",
      room: responseRoom,
    });

    return res.status(200).json({
      code: 200,
      message: "Đổi avatar nhóm thành công",
      data: responseRoom,
    });
  } catch (error) {
    console.error("updateGroupAvatar error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/theme
module.exports.updateRoomTheme = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { themeConfig } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (!themeConfig || typeof themeConfig !== "object") {
      return res.status(400).json({
        code: 400,
        message: "themeConfig không hợp lệ",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy phòng chat",
      });
    }

    const myMember = getRoomMember(room, meId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc phòng chat này",
      });
    }

    if (
      room.typeRoom === "group" &&
      room.groupSettings?.onlyAdminCanChangeTheme &&
      !isAdminOrSuperAdmin(myMember)
    ) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không có quyền đổi theme nhóm",
      });
    }

    const allowedFields = [
      "name",
      "primary",
      "background",
      "headerBackground",
      "bubbleMe",
      "bubbleOther",
      "textMe",
      "textOther",
      "coverImage",
      "generatedByAI",
      "prompt",
    ];

    for (const field of allowedFields) {
      if (themeConfig[field] !== undefined) {
        room.themeConfig[field] = themeConfig[field];
      }
    }

    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "CHANGE_THEME",
      room: responseRoom,
    });

    return res.status(200).json({
      code: 200,
      message: "Đổi theme thành công",
      data: responseRoom,
    });
  } catch (error) {
    console.error("updateRoomTheme error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/nickname
module.exports.updateMyNickname = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { nickname } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (typeof nickname !== "string") {
      return res.status(400).json({
        code: 400,
        message: "nickname không hợp lệ",
      });
    }

    if (nickname.trim().length > 50) {
      return res.status(400).json({
        code: 400,
        message: "Nickname tối đa 50 ký tự",
      });
    }

    const room = await RoomChat.findOneAndUpdate(
      {
        _id: roomId,
        deleted: false,
        status: "active",
        users: {
          $elemMatch: {
            user_id: meId,
            isActive: true,
          },
        },
      },
      {
        $set: {
          "users.$.nickname": nickname.trim(),
        },
      },
      {
        new: true,
      },
    );

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy phòng chat",
      });
    }

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "CHANGE_NICKNAME",
      userId: meId,
      nickname: nickname.trim(),
      room: responseRoom,
    });

    return res.status(200).json({
      code: 200,
      message: "Đổi nickname thành công",
      data: responseRoom,
    });
  } catch (error) {
    console.error("updateMyNickname error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/members/add
module.exports.addMembers = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { usersId } = req.body;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    if (!Array.isArray(usersId) || usersId.length === 0) {
      return res.status(400).json({
        code: 400,
        message: "Danh sách thành viên không hợp lệ",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    if (
      room.groupSettings?.onlyAdminCanAddMember &&
      !isAdminOrSuperAdmin(myMember)
    ) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không có quyền thêm thành viên",
      });
    }

    const uniqueUserIds = [...new Set(usersId.map((id) => id.toString()))]
      .filter((id) => isValidObjectId(id))
      .filter((id) => id !== meId.toString());

    if (uniqueUserIds.length === 0) {
      return res.status(400).json({
        code: 400,
        message: "Không có user hợp lệ để thêm",
      });
    }

    const validUsers = await User.find({
      _id: { $in: uniqueUserIds },
      status: "active",
      deleted: false,
    })
      .select("_id")
      .lean();

    const validUserIds = validUsers.map((user) => user._id.toString());

    const addedUsers = [];
    const reactivatedUsers = [];
    const skippedUsers = [];

    for (const userId of validUserIds) {
      const existingMember = room.users.find(
        (member) => member.user_id.toString() === userId,
      );

      if (existingMember && existingMember.isActive) {
        skippedUsers.push(userId);
        continue;
      }

      if (existingMember && existingMember.isActive === false) {
        existingMember.isActive = true;
        existingMember.leftAt = null;
        existingMember.leftReason = null;
        existingMember.removedBy = null;
        existingMember.joinedAt = new Date();
        existingMember.role = "member";
        existingMember.unreadCount = 0;
        existingMember.deletedAt = null;
        existingMember.archived = false;
        existingMember.pinned = false;

        reactivatedUsers.push(userId);
        continue;
      }

      room.users.push({
        user_id: userId,
        role: "member",
        nickname: "",
        joinedAt: new Date(),
        isActive: true,
        unreadCount: 0,
        muted: false,
        pinned: false,
        archived: false,
        deletedAt: null,
      });

      addedUsers.push(userId);
    }

    if (addedUsers.length === 0 && reactivatedUsers.length === 0) {
      return res.status(400).json({
        code: 400,
        message: "Không có thành viên mới nào được thêm",
        data: {
          skippedUsers,
        },
      });
    }

    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "ADD_MEMBERS",
      addedUsers,
      reactivatedUsers,
      room: responseRoom,
    });

    for (const userId of [...addedUsers, ...reactivatedUsers]) {
      global._io?.to(userId.toString()).emit("SERVER_ADDED_TO_ROOM", {
        roomId: room._id,
        room: responseRoom,
      });
    }

    return res.status(200).json({
      code: 200,
      message: "Thêm thành viên thành công",
      data: {
        room: responseRoom,
        addedUsers,
        reactivatedUsers,
        skippedUsers,
      },
    });
  } catch (error) {
    console.error("addMembers error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/leave
module.exports.leaveGroup = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;

    if (!isValidObjectId(roomId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId không hợp lệ",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    const activeMembers = room.users.filter((member) => member.isActive);

    if (myMember.role === "superAdmin" && activeMembers.length > 1) {
      return res.status(400).json({
        code: 400,
        message: "Trưởng nhóm cần chuyển quyền trước khi rời nhóm",
      });
    }

    myMember.isActive = false;
    myMember.leftAt = new Date();
    myMember.leftReason = "leave";
    myMember.removedBy = null;
    myMember.role = "member";
    myMember.unreadCount = 0;
    myMember.pinned = false;
    myMember.archived = false;
    myMember.deletedAt = new Date();

    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "LEAVE_GROUP",
      userId: meId,
      room: responseRoom,
    });

    global._io?.to(meId.toString()).emit("SERVER_LEFT_ROOM", {
      roomId: room._id,
    });

    return res.status(200).json({
      code: 200,
      message: "Bạn đã rời nhóm",
      data: {
        roomId: room._id,
      },
    });
  } catch (error) {
    console.error("leaveGroup error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/members/:userId/kick
module.exports.kickMember = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId, userId } = req.params;

    if (!isValidObjectId(roomId) || !isValidObjectId(userId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId hoặc userId không hợp lệ",
      });
    }

    if (meId.toString() === userId.toString()) {
      return res.status(400).json({
        code: 400,
        message: "Không thể tự kick chính mình, hãy dùng chức năng rời nhóm",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);
    const targetMember = getRoomMember(room, userId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    if (!isAdminOrSuperAdmin(myMember)) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không có quyền kick thành viên",
      });
    }

    if (!targetMember) {
      return res.status(404).json({
        code: 404,
        message: "Thành viên cần kick không tồn tại trong nhóm",
      });
    }

    if (targetMember.role === "superAdmin") {
      return res.status(403).json({
        code: 403,
        message: "Không thể kick trưởng nhóm",
      });
    }

    if (myMember.role === "admin" && targetMember.role === "admin") {
      return res.status(403).json({
        code: 403,
        message: "Admin không thể kick admin khác",
      });
    }

    targetMember.isActive = false;
    targetMember.leftAt = new Date();
    targetMember.leftReason = "kick";
    targetMember.removedBy = meId;
    targetMember.role = "member";
    targetMember.unreadCount = 0;
    targetMember.pinned = false;
    targetMember.archived = false;
    targetMember.deletedAt = new Date();

    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "KICK_MEMBER",
      userId,
      removedBy: meId,
      room: responseRoom,
    });

    global._io?.to(userId.toString()).emit("SERVER_KICKED_FROM_ROOM", {
      roomId: room._id,
      removedBy: meId,
    });

    return res.status(200).json({
      code: 200,
      message: "Đã kick thành viên khỏi nhóm",
      data: {
        room: responseRoom,
        kickedUserId: userId,
      },
    });
  } catch (error) {
    console.error("kickMember error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/members/:userId/role
module.exports.updateMemberRole = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId, userId } = req.params;
    const { role } = req.body;

    if (!isValidObjectId(roomId) || !isValidObjectId(userId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId hoặc userId không hợp lệ",
      });
    }

    if (!["admin", "member"].includes(role)) {
      return res.status(400).json({
        code: 400,
        message: "role chỉ được là admin hoặc member",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);
    const targetMember = getRoomMember(room, userId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    if (!isSuperAdmin(myMember)) {
      return res.status(403).json({
        code: 403,
        message: "Chỉ trưởng nhóm mới có quyền đổi role",
      });
    }

    if (!targetMember) {
      return res.status(404).json({
        code: 404,
        message: "Thành viên không tồn tại trong nhóm",
      });
    }

    if (targetMember.role === "superAdmin") {
      return res.status(403).json({
        code: 403,
        message: "Không thể đổi role của trưởng nhóm bằng API này",
      });
    }

    targetMember.role = role;

    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "CHANGE_ROLE",
      userId,
      role,
      room: responseRoom,
    });

    return res.status(200).json({
      code: 200,
      message: "Đổi role thành công",
      data: {
        room: responseRoom,
        userId,
        role,
      },
    });
  } catch (error) {
    console.error("updateMemberRole error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};

// [PATCH] /api/v1/room-chat/:roomId/transfer-owner
module.exports.transferOwner = async (req, res) => {
  try {
    const meId = req.user._id;
    const { roomId } = req.params;
    const { userId } = req.body;

    if (!isValidObjectId(roomId) || !isValidObjectId(userId)) {
      return res.status(400).json({
        code: 400,
        message: "roomId hoặc userId không hợp lệ",
      });
    }

    if (meId.toString() === userId.toString()) {
      return res.status(400).json({
        code: 400,
        message: "Bạn đang là trưởng nhóm rồi",
      });
    }

    const room = await RoomChat.findOne({
      _id: roomId,
      typeRoom: "group",
      deleted: false,
      status: "active",
    });

    if (!room) {
      return res.status(404).json({
        code: 404,
        message: "Không tìm thấy nhóm",
      });
    }

    const myMember = getRoomMember(room, meId);
    const targetMember = getRoomMember(room, userId);

    if (!myMember) {
      return res.status(403).json({
        code: 403,
        message: "Bạn không thuộc nhóm này",
      });
    }

    if (!isSuperAdmin(myMember)) {
      return res.status(403).json({
        code: 403,
        message: "Chỉ trưởng nhóm mới có quyền chuyển quyền",
      });
    }

    if (!targetMember) {
      return res.status(404).json({
        code: 404,
        message: "Người nhận quyền không thuộc nhóm này",
      });
    }

    myMember.role = "admin";
    targetMember.role = "superAdmin";

    await room.save();

    const responseRoom = await buildRoomResponse(room._id);

    global._io?.to(room._id.toString()).emit("SERVER_ROOM_UPDATED", {
      roomId: room._id,
      type: "TRANSFER_OWNER",
      oldOwnerId: meId,
      newOwnerId: userId,
      room: responseRoom,
    });

    return res.status(200).json({
      code: 200,
      message: "Chuyển quyền trưởng nhóm thành công",
      data: {
        room: responseRoom,
        oldOwnerId: meId,
        newOwnerId: userId,
      },
    });
  } catch (error) {
    console.error("transferOwner error:", error);
    return res.status(500).json({
      code: 500,
      message: "FAILED!",
    });
  }
};
