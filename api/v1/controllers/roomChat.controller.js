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

    members.push({
      user_id: member.user_id,
      role: member.role,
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
    status: room.status,
    theme: room.theme,
    members,
    messages: [],
    lastMessage: room.lastMessage || null,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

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
    }));

    users.push({
      user_id: meId,
      role: "superAdmin",
    });

    const roomChat = await RoomChat.create({
      title: title || "",
      typeRoom: "group",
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

    let room = await RoomChat.findOne({
      typeRoom: "friend",
      deleted: false,
      "users.user_id": {
        $all: [meId, userId],
      },
      $expr: {
        $eq: [{ $size: "$users" }, 2],
      },
    });

    if (!room) {
      room = await RoomChat.create({
        title: "",
        typeRoom: "friend",
        users: [
          {
            user_id: meId,
            role: "member",
          },
          {
            user_id: userId,
            role: "member",
          },
        ],
      });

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
    }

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
