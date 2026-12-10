# КТ №5 — Realtime-чат (направление А)

Чат подключён к HTTP-серверу блога из КТ №4. Для авторизации используются существующие аккаунты, JWT и база SQLite через Prisma. Docker не нужен.

## Быстрый запуск на Windows

Распакуйте ZIP, откройте PowerShell в папке с `package.json`. Для запуска подойдёт Node.js 22.12+ или 24.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run setup:env
npm.cmd run db:setup
npm.cmd start
```

Откройте [чат](http://localhost:3000/chat/). [Swagger для REST API](http://localhost:3000/api-docs/) работает на том же порту. Чтобы использовать данные своего экземпляра КТ №4, остановите старый сервер и перед первым запуском скопируйте его `.env` и SQLite-базу в те же места новой папки. Команда setup:env сохраняет существующие настройки.

## Как связаны части проекта

- `src/server.js` создаёт один HTTP-сервер для Express и Socket.IO.
- `src/chat/index.js` проверяет access-токен при подключении, ищет пользователя в SQLite, ведёт список подключений и рассылает сообщения.
- `public/chat/` содержит страницу, которая использует существующие маршруты регистрации и входа КТ №4. Клиент передаёт access-токен через `auth.token` при подключении. После истечения токена нужно войти снова.
- Онлайн-статусы и комнаты существуют в памяти одного процесса. История сообщений в БД не сохраняется.

| Событие | Назначение |
|---|---|
| `users:list` | При подключении сервер присылает список пользователей онлайн. |
| `user:online` / `user:offline` | Остальные узнают о первом подключении или последнем отключении аккаунта. |
| `message:send` / `message:new` | Клиент передаёт текст, сервер рассылает сообщение всем в общем чате. |
| `room:join` / `room:leave` | Клиент входит в комнату или выходит из неё. |
| `room:message` | Сервер проверяет членство и отправляет сообщение участникам комнаты. |

## REST API из КТ №4

## Проверка через Swagger

1. Выполните `POST /auth/register` с телом `{"email":"user@example.com","name":"Alex","password":"Demo-Password-42"}`. Сохраните `id` из ответа.
2. Выполните `POST /auth/login` с теми же email и паролем. Скопируйте поле `accessToken`, нажмите **Authorize** и вставьте его без префикса `Bearer`.
3. Выполните `GET /auth/me`, затем `POST /api/posts` с телом `{"title":"Первый пост","content":"Hello","published":true,"tags":["nodejs"]}`. Автор определяется по JWT. Список можно фильтровать через `GET /api/posts?search=первый&published=true&page=1&limit=5`.
4. Выполните `POST /auth/refresh` в том же браузере. Браузер отправит HttpOnly cookie. Новый access token можно вставить через **Authorize**. `POST /auth/logout` удаляет cookie и отзывает refresh-сессию. Ранее выданный access token действует до 15 минут, поэтому в Swagger его можно сбросить кнопкой **Logout** в меню **Authorize**.

## Первый администратор

Зарегистрируйте аккаунт, подставьте его ID в команду и введите тот же пароль, под которым хотите входить.

```powershell
$env:ACCOUNT_PASSWORD = Read-Host "Пароль администратора" -MaskInput
npm run user:password -- 1 ADMIN
Remove-Item Env:ACCOUNT_PASSWORD
```

Параметр `-MaskInput` доступен в PowerShell 7. В Windows PowerShell 5.1 можно использовать `$env:ACCOUNT_PASSWORD = Read-Host "Пароль администратора"`. Введённый текст в этом случае виден на экране.

Та же команда без роли задаёт пароль для существующего пользователя КТ №3 и сохраняет текущую роль. До установки пароля старый аккаунт не сможет войти. Администратор меняет роли через `PATCH /admin/users/{id}/role`, передавая, например, `{"role":"MODERATOR"}`.

| Маршрут | USER | MODERATOR | ADMIN |
|---|---|---|---|
| GET /api/posts | Да | Да | Да |
| POST /api/posts | Да | Да | Да |
| PATCH /api/posts/:id | Свои посты | Любые | Любые |
| DELETE /api/posts/:id | Свои посты | Любые | Любые |
| GET /api/users | — | Да | Да |
| PATCH /admin/users/:id/role | — | — | Да |

## Безопасность и тесты

- Helmet добавляет `X-Frame-Options` и `X-Content-Type-Options`.
- Вход ограничен десятью запросами на IP за 15 минут. JSON ограничен 10 КБ.
- Refresh JWT хранится в cookie с атрибутами `HttpOnly` и `SameSite=Strict`. В production включается `Secure`, поэтому для cookie нужен HTTPS. Refresh-токен заменяется при обновлении и отзывается при выходе.
- Стек ошибки скрыт в production. Хеши паролей исключены из ответов API.
- `src/app.js` создаёт приложение для Supertest. `src/server.js` подключает БД и запускает HTTP-сервер.

```powershell
npm test
```

Тесты используют отдельную временную SQLite-базу и применяют к ней обе миграции.
