const mongoose = require("mongoose");

const roomChatSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      default: "",
      trim: true,
    },

    avatar: {
      type: String,
      default: "",
    },

    typeRoom: {
      type: String,
      enum: ["friend", "group"],
      required: true,
    },

    status: {
      type: String,
      enum: ["active", "blocked", "archived"],
      default: "active",
    },

    theme: {
      type: String,
      default: "",
    },

    users: [
      {
        user_id: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "user",
          required: true,
        },
        role: {
          type: String,
          enum: ["member", "admin", "superAdmin"],
          default: "member",
        },
      },
    ],

    lastMessage: {
      message_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Chat",
      },
      sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
      },
      content: {
        type: String,
        default: "",
      },
      imagesCount: {
        type: Number,
        default: 0,
      },
      createdAt: Date,
    },

    deleted: {
      type: Boolean,
      default: false,
    },

    deletedAt: Date,
  },
  {
    timestamps: true,
  },
);

roomChatSchema.index({ "users.user_id": 1 });
roomChatSchema.index({ typeRoom: 1 });
roomChatSchema.index({ "lastMessage.createdAt": -1 });

const RoomChat = mongoose.model("RoomChat", roomChatSchema, "rooms-chat");

module.exports = RoomChat;

// const mongoose = require("mongoose");

// const roomChatSchema = new mongoose.Schema(
//   {
//     title: {
//       type: String,
//       default: "",
//       trim: true,
//     },

//     avatar: {
//       type: String,
//       default: "",
//     },

//     typeRoom: {
//       type: String,
//       enum: ["friend", "group"],
//       required: true,
//     },

//     // active: room bình thường
//     // blocked: room bị khóa/chặn
//     // archived giữ lại để không vỡ code cũ, nhưng archive cá nhân nên dùng users.archived
//     status: {
//       type: String,
//       enum: ["active", "blocked", "archived"],
//       default: "active",
//     },

//     theme: {
//       type: String,
//       default: "",
//     },

//     users: [
//       {
//         user_id: {
//           type: mongoose.Schema.Types.ObjectId,
//           ref: "user",
//           required: true,
//         },

//         role: {
//           type: String,
//           enum: ["member", "admin", "superAdmin"],
//           default: "member",
//         },

//         // Biệt danh trong room
//         nickname: {
//           type: String,
//           default: "",
//           trim: true,
//         },

//         // Thời điểm tham gia room/group
//         joinedAt: {
//           type: Date,
//           default: Date.now,
//         },

//         // Rời nhóm / bị kick thì không xóa khỏi users, chỉ set inactive
//         isActive: {
//           type: Boolean,
//           default: true,
//         },

//         leftAt: {
//           type: Date,
//           default: null,
//         },

//         // Đã xem tới tin nhắn nào
//         lastReadMessage: {
//           type: mongoose.Schema.Types.ObjectId,
//           ref: "Chat",
//           default: null,
//         },

//         lastReadAt: {
//           type: Date,
//           default: null,
//         },

//         // Số tin chưa đọc của user này trong room này
//         unreadCount: {
//           type: Number,
//           default: 0,
//           min: 0,
//         },

//         // Tắt thông báo riêng user này
//         muted: {
//           type: Boolean,
//           default: false,
//         },

//         // Ghim room riêng user này
//         pinned: {
//           type: Boolean,
//           default: false,
//         },

//         // Lưu trữ room riêng user này
//         archived: {
//           type: Boolean,
//           default: false,
//         },

//         // Xóa đoạn chat phía user này
//         deletedAt: {
//           type: Date,
//           default: null,
//         },
//       },
//     ],

//     lastMessage: {
//       message_id: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "Chat",
//         default: null,
//       },

//       sender: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "user",
//         default: null,
//       },

//       type: {
//         type: String,
//         enum: ["text", "image", "mixed", "system"],
//         default: "text",
//       },

//       content: {
//         type: String,
//         default: "",
//       },

//       imagesCount: {
//         type: Number,
//         default: 0,
//       },

//       createdAt: {
//         type: Date,
//         default: null,
//       },
//     },

//     deleted: {
//       type: Boolean,
//       default: false,
//     },

//     deletedAt: {
//       type: Date,
//       default: null,
//     },
//   },
//   {
//     timestamps: true,
//   },
// );

// roomChatSchema.index({ "users.user_id": 1 });
// roomChatSchema.index({ "users.user_id": 1, "users.isActive": 1 });
// roomChatSchema.index({ typeRoom: 1 });
// roomChatSchema.index({ "lastMessage.createdAt": -1 });
// roomChatSchema.index({
//   "users.user_id": 1,
//   "users.pinned": -1,
//   "lastMessage.createdAt": -1,
// });

// const RoomChat = mongoose.model("RoomChat", roomChatSchema, "rooms-chat");

// module.exports = RoomChat;
