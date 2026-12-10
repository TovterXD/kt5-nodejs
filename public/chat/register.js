const form = document.getElementById('register');
form.onsubmit = async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const { name, email, password } = Object.fromEntries(new FormData(form));
    await auth('register', { name: name.trim(), email: email.trim(), password });
    location.replace('./#registered');
  } catch (error) {
    document.getElementById('status').textContent = error.message;
    button.disabled = false;
  }
};
