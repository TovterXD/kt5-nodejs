const el = id => document.getElementById(id);
const users = new Map();
let socket;

function status(text) { el('status').textContent = text; }

function line(text) {
  const item = document.createElement('li');
  item.textContent = text;
  el('feed').append(item);
  item.scrollIntoView({ block: 'nearest' });
}

function renderUsers() {
  const items = Array.from(users.values(), user => {
    const item = document.createElement('li');
    item.textContent = user.name;
    return item;
  });
  el('users').replaceChildren(...items);
}

function setRoom(room) {
  const target = el('target');
  while (target.options.length > 1) target.remove(1);
  if (room) target.add(new Option('Комната · ' + room, room, false, true));
  el('leave').disabled = !room;
}

function connect(token) {
  socket = io({ auth: { token }, transports: ['websocket'], reconnection: false });
  socket.on('connect', () => {
    el('heading').textContent = 'Чат';
    el('auth').hidden = true;
    el('chat').hidden = false;
    el('feed').replaceChildren();
    setRoom('');
    status('Вы подключены к чату.');
  });
  socket.on('connect_error', err => status(err.message));
  socket.on('disconnect', () => {
    el('chat').hidden = true;
    el('heading').textContent = 'Вход в чат';
    el('auth').hidden = false;
    status('Соединение закрыто. Для подключения войдите снова.');
  });
  socket.on('users:list', list => {
    users.clear();
    list.forEach(user => users.set(user.id, user));
    renderUsers();
  });
  socket.on('user:online', user => { users.set(user.id, user); renderUsers(); line(user.name + ' в сети'); });
  socket.on('user:offline', user => { users.delete(user.id); renderUsers(); line(user.name + ' вышел из сети'); });
  function showMessage(data) {
    line('[' + (data.room || 'Общий чат') + '] ' + data.user.name + ': ' + data.text);
  }
  socket.on('message:new', showMessage);
  socket.on('room:message', showMessage);
}

if (location.hash === '#registered') {
  status('Аккаунт создан. Войдите с почтой и паролем.');
  history.replaceState(null, '', location.pathname);
}

el('auth').onsubmit = async event => {
  event.preventDefault();
  const data = { email: el('email').value.trim(), password: el('password').value };
  const button = el('auth').querySelector('button');
  button.disabled = true;
  try {
    const result = await auth('login', data);
    el('password').value = '';
    if (socket) socket.disconnect();
    connect(result.accessToken);
  } catch (err) { status(err.message); }
  finally { button.disabled = false; }
};

function send(event, payload, success) {
  if (!socket?.connected) return status('Соединение закрыто.');
  socket.timeout(5000).emit(event, payload, (err, result) => {
    if (err || !result?.ok) return status(result?.error || 'Нет ответа от сервера');
    success();
  });
}
el('rooms').onsubmit = event => {
  event.preventDefault();
  const room = el('room').value.trim();
  if (el('target').options.length > 1) return status('Сначала покиньте текущую комнату.');
  send('room:join', { room }, () => { setRoom(room); status('Вы в комнате «' + room + '».'); });
};
el('leave').onclick = () => {
  const room = el('target').options[1]?.value;
  send('room:leave', { room }, () => { setRoom(''); status('Вы вышли из комнаты.'); });
};
el('compose').onsubmit = event => {
  event.preventDefault();
  const text = el('message').value;
  const room = el('target').value;
  send(room ? 'room:message' : 'message:send', { room, text }, () => { el('message').value = ''; });
};
el('exit').onclick = async () => {
  socket.disconnect();
  try { await auth('logout'); } catch (err) { status(err.message); }
};
