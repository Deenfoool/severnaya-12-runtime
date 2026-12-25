const $ = id => document.getElementById(id);
let toastTimeout = 0;

export function toast(message) {
  const box = $('toast');
  box.textContent = message;
  box.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => box.classList.remove('visible'), 3500);
}
export function setStatus(message, ready = false) {
  $('status').textContent = message;
  $('statusDot').classList.toggle('ready', ready);
}
export function setLoading(value, message = '') {
  $('loading').hidden = !value;
  if (message) $('loadingDetail').textContent = message;
}
