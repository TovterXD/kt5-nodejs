const { Server } = require('socket.io');
const { prisma } = require('../config');
const { verify, tokenConfig } = require('../config/tokens');

function attachChat(server) {
  const io = new Server(server, { maxHttpBufferSize: 64 * 1024 });
  const { accessSecret } = tokenConfig();
  const online = new Map();

  io.use(async (socket, next) => {
    try {
      const claims = verify(socket.handshake.auth.token, accessSecret, 'access');
      const user = await prisma.user.findUnique({
        where: { id: Number(claims.sub) }, select: { id: true, name: true },
      });
      if (!user) return next(new Error('Аккаунт недоступен'));
      socket.data.user = user;
      socket.data.expiresAt = claims.exp * 1000;
      next();
    } catch {
      next(new Error('Войдите с действующим access-токеном'));
    }
  });

  io.on('connection', socket => {
    const { user, expiresAt } = socket.data;
    const count = online.get(user.id)?.count || 0;
    online.set(user.id, { user, count: count + 1 });
    socket.emit('users:list', Array.from(online.values(), entry => entry.user));
    if (count === 0) socket.broadcast.emit('user:online', user);

    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()));
    function reply(callback, error) {
      if (typeof callback === 'function') callback(error ? { ok: false, error } : { ok: true });
    }
    function validRoom(room) {
      return typeof room === 'string' && /^[\p{L}\p{N}_-]{1,40}$/u.test(room);
    }
    function message(text) {
      if (typeof text !== 'string') return null;
      const clean = text.trim();
      if (!clean || clean.length > 2000) return null;
      return { user, text: clean, time: new Date().toISOString() };
    }

    socket.on('message:send', (input, ack) => {
      const data = message(input?.text);
      if (!data) return reply(ack, 'Введите от 1 до 2000 символов');
      io.emit('message:new', data);
      reply(ack);
    });

    socket.on('room:join', (input, ack) => {
      if (!validRoom(input?.room)) return reply(ack, 'Название комнаты: 1–40 букв, цифр, _ или -');
      socket.join('room:' + input.room);
      reply(ack);
    });
    socket.on('room:leave', (input, ack) => {
      if (!validRoom(input?.room)) return reply(ack, 'Проверьте название комнаты');
      socket.leave('room:' + input.room);
      reply(ack);
    });
    socket.on('room:message', (input, ack) => {
      if (!validRoom(input?.room) || !socket.rooms.has('room:' + input.room)) {
        return reply(ack, 'Сначала войдите в комнату');
      }
      const data = message(input.text);
      if (!data) return reply(ack, 'Введите от 1 до 2000 символов');
      io.to('room:' + input.room).emit('room:message', { ...data, room: input.room });
      reply(ack);
    });

    socket.on('disconnect', () => {
      clearTimeout(expiry);
      const entry = online.get(user.id);
      if (--entry.count === 0) {
        online.delete(user.id);
        socket.broadcast.emit('user:offline', user);
      }
    });
  });
  return io;
}
module.exports = attachChat;
