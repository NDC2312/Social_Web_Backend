const Chat = require("../models/chat.model");
const RoomChat = require("../models/roomChat.model");
const User = require("../models/user.model");

const { redisClient } = require("../../../config/redis");

// [GET] /api/v1/chat
module.exports.getFriendsChatList = async (req, res) => {
  try {
    const userId = req.user._id;

    const rooms = await RoomChat.find({
      "users.user_id": userId,
      deleted: false,
    })
      .sort({
        "lastMessage.createdAt": -1,
        updatedAt: -1,
      })
      .lean();

    const results = [];

    for (const room of rooms) {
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
        const lastActiveAt = await redisClient.get(
          `user:${userInfo._id.toString()}:last_active_at`,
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
            lastActiveAt,
          },
        });
      }

      const messages = await Chat.find({
        room_chat_id: room._id,
        deleted: false,
      })
        .sort({ createdAt: 1 })
        .limit(50)
        .lean();

      results.push({
        roomId: room._id,
        _id: room._id,
        title: room.title,
        avatar: room.avatar,
        typeRoom: room.typeRoom,
        status: room.status,
        theme: room.theme,
        members,
        messages,
        lastMessage: room.lastMessage || null,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      });
    }

    return res.status(200).json(results);
  } catch (err) {
    console.error("getFriendsChatList error:", err);
    return res.status(500).json({
      message: "FAILED!",
    });
  }
};

// [GET] /api/v1/chat/:roomId/messages
module.exports.getMessagesByRoom = async (req, res) => {
  try {
    const userId = req.user._id;
    const { roomId } = req.params;

    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 30);
    const skip = (page - 1) * limit;

    const room = await RoomChat.findOne({
      _id: roomId,
      deleted: false,
      "users.user_id": userId,
    }).lean();

    if (!room) {
      return res.status(403).json({
        message: "Bạn không thuộc phòng chat này",
      });
    }

    const messages = await Chat.find({
      room_chat_id: roomId,
      deleted: false,
    })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    return res.status(200).json({
      messages: messages.reverse(),
      page,
      limit,
    });
  } catch (error) {
    console.error("getMessagesByRoom error:", error);
    return res.status(500).json({
      message: "FAILED!",
    });
  }
};
