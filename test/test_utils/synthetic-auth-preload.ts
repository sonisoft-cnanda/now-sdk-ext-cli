/** Serialize an isolated native credential store for browser command fixtures. */
export function syntheticOAuthStore(alias: string): string {
  return JSON.stringify({
    [alias]: {
      alias,
      creds: {
        access_token: 'synthetic-access',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        instanceUrl: 'https://example.service-now.com',
        refresh_token: 'synthetic-refresh',
        token_type: 'Bearer',
        type: 'oauth',
      },
      isDefault: true,
    },
  })
}

export function syntheticFetchPreload(passLoopback = false): string {
  return `
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input));
  ${passLoopback ? "if (url.hostname === '127.0.0.1') return realFetch(input, options);" : ''}
  if (url.pathname === '/angular.do') {
    return new Response(JSON.stringify({result: {user_id: 'fixture-user', user_name: 'tester'}}), {
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': 'JSESSIONID=synthetic-cookie; Path=/; Secure; HttpOnly; Max-Age=600',
      },
    });
  }
  return new Response(JSON.stringify({result: []}), {headers: {'Content-Type': 'application/json'}});
};
`
}