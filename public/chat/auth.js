async function auth(path, data) {
  const res = await fetch('/auth/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const body = await res.json();
    if (res.status === 401) throw new Error('Проверьте почту и пароль.');
    if (res.status === 409) throw new Error('Эта почта уже зарегистрирована.');
    throw new Error(body.error || 'Не удалось выполнить запрос.');
  }
  if (res.status !== 204) return res.json();
}
