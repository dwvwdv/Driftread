const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function client(fetchImpl) {
  const session = { apiUrl: 'https://example.test/api', accessToken: 'token-a', account: 'a', connectionId: 'c' };
  const context = vm.createContext({
    fetch: fetchImpl,
    chrome: {
      storage: { session: { get: async () => ({ ...session }) } },
      runtime: { sendMessage: async () => ({ ok: true }) },
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../offline-client.js'), 'utf8'), context);
  return (path) => vm.runInContext(`personalRequest(${JSON.stringify(path)}, { method: 'POST', body: '{}' })`, context);
}

test('a network failure is explained instead of fetch\'s own TypeError', async () => {
  const request = client(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(request('/discover/import'), { message: '無法連線到 Driftread，請確認網路與 API 網址' });
});

test('a failed request carries the API\'s short reason when it has one', async () => {
  const request = client(async () => ({ status: 400, ok: false, json: async () => ({ detail: '這是留言的 feed，不能匯入' }) }));
  await assert.rejects(request('/discover/import'), { message: '請求失敗 (400)：這是留言的 feed，不能匯入', status: 400 });
});

test('a proxy page or a validation array leaves just the status', async () => {
  const html = client(async () => ({ status: 502, ok: false, json: async () => { throw new SyntaxError('Unexpected token <'); } }));
  await assert.rejects(html('/discover/import'), { message: '請求失敗 (502)' });
  const invalid = client(async () => ({ status: 422, ok: false, json: async () => ({ detail: [{ msg: 'Field required' }] }) }));
  await assert.rejects(invalid('/discover/import'), { message: '請求失敗 (422)' });
});

test('a token from before the two-step code says so instead of a generic expiry', async () => {
  const mfa = client(async () => ({ status: 401, ok: false, json: async () => ({ detail: '這個帳號已開啟兩步驟驗證，請先完成驗證' }) }));
  await assert.rejects(mfa('/me/sync'), { message: /已開啟兩步驟驗證.*再複製一次 Access Token/ });
  const expired = client(async () => ({ status: 401, ok: false, json: async () => ({ detail: 'Invalid token: Signature has expired' }) }));
  await assert.rejects(expired('/me/sync'), { message: '登入已失效，請重新連線' });
  const noBody = client(async () => ({ status: 403, ok: false, json: async () => { throw new SyntaxError('x'); } }));
  await assert.rejects(noBody('/me/sync'), { message: '登入已失效，請重新連線' });
});
