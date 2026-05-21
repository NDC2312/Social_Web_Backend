const User = require("../models/user.model");

module.exports = () => {
  global._io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const bearerToken = authHeader?.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : null;

      const tokenUser =
        socket.handshake.auth?.tokenUser ||
        socket.handshake.query?.tokenUser ||
        socket.handshake.headers?.tokenuser ||
        bearerToken;
      if (!tokenUser) {
        return next(new Error("NO_TOKEN"));
      }

      const user = await User.findOne({
        tokenUser,
        deleted: false,
        status: "active",
      });

      if (!user) {
        return next(new Error("USER_NOT_FOUND"));
      }

      socket.user = user;
      next();
    } catch (error) {
      next(new Error("AUTH_SOCKET_FAILED"));
    }
  });
};
