// google.script.run 호환: GAS 시절 Vue 코드를 고치지 않고 POST /api/rpc/<이름> 으로 연결한다.
// 서버는 GAS 와 같은 { success, data, message } 를 돌려준다. 세션이 없으면(401) 로그인 화면으로 보낸다.
const call = (name, args, ok, fail) =>
  fetch('/api/rpc/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ args }),
  })
    .then((r) => {
      if (r.status === 401) location.href = '/login';
      return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status));
    })
    .then(ok, fail);

const runner = (ok = () => {}, fail = () => {}) =>
  new Proxy({}, {
    get: (_, name) =>
      name === 'withSuccessHandler' ? (fn) => runner(fn, fail)
      : name === 'withFailureHandler' ? (fn) => runner(ok, fn)
      : (...args) => call(name, args, ok, fail),
  });

window.google = { script: { get run() { return runner(); } } };
