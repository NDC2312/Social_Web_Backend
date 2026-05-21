const RoomChat = require("../models/roomChat.model");
const Chat = require("../models/chat.model");

module.exports = (socket) => {
  const myUserId = socket.user._id.toString();

  // CLIENT JOIN ROOM CHAT
  socket.on("CLIENT_JOIN_ROOM", async (roomId) => {
    try {
      const myUserId = socket.user._id.toString();

      console.log("📌 CLIENT_JOIN_ROOM received");
      console.log("user:", myUserId);
      console.log("roomId:", roomId);

      const room = await RoomChat.findOne({
        _id: roomId,
        deleted: false,
        "users.user_id": myUserId,
      });

      if (!room) {
        console.log("❌ JOIN FAIL: user không thuộc room");
        return socket.emit("SERVER_CHAT_ERROR", {
          message: "Bạn không thuộc phòng chat này",
        });
      }

      socket.join(roomId);

      console.log("✅ JOIN ROOM SUCCESS:", roomId);
    } catch (error) {
      console.log("❌ JOIN ROOM ERROR:", error);
      socket.emit("SERVER_CHAT_ERROR", {
        message: "Join room thất bại",
      });
    }
  });

  // CLIENT TYPING START
  socket.on("CLIENT_TYPING_START", async (data) => {
    try {
      const myUserId = socket.user._id.toString();
      const { room_chat_id } = data;

      console.log("⌨️ CLIENT_TYPING_START received");
      console.log("user:", myUserId);
      console.log("room_chat_id:", room_chat_id);

      if (!room_chat_id) return;

      const room = await RoomChat.findOne({
        _id: room_chat_id,
        deleted: false,
        "users.user_id": myUserId,
      }).lean();

      if (!room) {
        console.log("❌ TYPING START FAIL: user không thuộc room");
        return socket.emit("SERVER_CHAT_ERROR", {
          message: "Bạn không thuộc phòng chat này",
        });
      }

      socket.to(room_chat_id).emit("SERVER_TYPING_START", {
        room_chat_id,
        user_id: myUserId,
        fullName: socket.user.fullName,
        avatar: socket.user.avatar,
      });

      console.log("📡 EMIT SERVER_TYPING_START TO ROOM:", room_chat_id);
    } catch (error) {
      console.log("❌ TYPING START ERROR:", error);
    }
  });

  // CLIENT TYPING STOP
  socket.on("CLIENT_TYPING_STOP", async (data) => {
    try {
      const myUserId = socket.user._id.toString();
      const { room_chat_id } = data;

      console.log("🛑 CLIENT_TYPING_STOP received");
      console.log("user:", myUserId);
      console.log("room_chat_id:", room_chat_id);

      if (!room_chat_id) return;

      const room = await RoomChat.findOne({
        _id: room_chat_id,
        deleted: false,
        "users.user_id": myUserId,
      }).lean();

      if (!room) {
        console.log("❌ TYPING STOP FAIL: user không thuộc room");
        return socket.emit("SERVER_CHAT_ERROR", {
          message: "Bạn không thuộc phòng chat này",
        });
      }

      socket.to(room_chat_id).emit("SERVER_TYPING_STOP", {
        room_chat_id,
        user_id: myUserId,
      });

      console.log("📡 EMIT SERVER_TYPING_STOP TO ROOM:", room_chat_id);
    } catch (error) {
      console.log("❌ TYPING STOP ERROR:", error);
    }
  });

  // CLIENT SEND MESSAGE
  socket.on("CLIENT_SEND_MESSAGE", async (data) => {
    try {
      const myUserId = socket.user._id.toString();
      const { roomChatId, content } = data;

      console.log("📤 CLIENT_SEND_MESSAGE received");
      console.log("sender:", myUserId);
      console.log("data:", data);

      if (!roomChatId) {
        console.log("❌ Missing roomChatId");
        return;
      }

      const room = await RoomChat.findOne({
        _id: roomChatId,
        deleted: false,
        "users.user_id": myUserId,
      });

      if (!room) {
        console.log("❌ SEND FAIL: user không thuộc room");
        return socket.emit("SERVER_CHAT_ERROR", {
          message: "Bạn không thuộc phòng chat này",
        });
      }

      const images = Array.isArray(data.images)
        ? data.images.map((img) => ({
            url: img.url,
            public_id: img.public_id,
          }))
        : [];

      const chat = await Chat.create({
        user_id: myUserId,
        room_chat_id: roomChatId,
        content: content || "",
        images,
      });

      const messageData = {
        _id: chat._id,
        user_id: myUserId,
        roomChatId,
        room_chat_id: roomChatId,
        content: chat.content,
        images,
        createdAt: chat.createdAt,
      };

      console.log("✅ MESSAGE SAVED:", chat._id);
      console.log("📡 EMIT SERVER_RETURN_MESSAGE TO ROOM:", roomChatId);

      // Khi gửi tin nhắn thì nên ép tắt typing luôn
      socket.to(roomChatId).emit("SERVER_TYPING_STOP", {
        roomChatId,
        room_chat_id: roomChatId,
        userId: myUserId,
        user_id: myUserId,
      });

      global._io.to(roomChatId).emit("SERVER_RETURN_MESSAGE", messageData);
    } catch (error) {
      console.log("❌ SEND MESSAGE ERROR:", error);
      socket.emit("SERVER_CHAT_ERROR", {
        message: "Gửi tin nhắn thất bại",
      });
    }
  });
};
