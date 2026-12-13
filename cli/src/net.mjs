// GenLayer Bradbury Phase 3, as the CLI reaches it.
// The Phase 3 node answers reads only, so anything that sends goes to GenLayer Chain's own endpoint. The SDK quotes fees
// with an eth_call that has no sender, which the node refuses, so the signer is filled in. Reads that the public node
// drops or rate limits are asked again; a request that sends a transaction never is, so a write cannot go out twice.
import { createClient, createAccount } from 'genlayer-js';
import { testnetBradbury } from 'genlayer-js/chains';

export const RPC = process.env.ETHPQ_CHECK_RPC || 'https://rpc.bradbury.genlayer.com';
export const CHAIN = 'https://rpc.testnet-chain.genlayer.com';
export const EXPLORER = 'https://scan.bradbury.genlayer.com';

let caller = null;
const realFetch = globalThis.fetch;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function patient(url, init) {
  const sends = init && typeof init.body === 'string' && /eth_sendRawTransaction|eth_sendTransaction/.test(init.body);
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await realFetch(url, init);
      const html = (res.headers.get('content-type') || '').includes('text/html');
      const refused = !sends && res.status < 500 && !html && /rate limit|exceeds defined limit|"code":-32603/i.test(await res.clone().text());
      if (sends || attempt >= 8 || (res.status < 500 && !html && !refused)) return res;
    } catch (e) {
      if (sends || attempt >= 8) throw e;
    }
    await sleep(Math.min(2000 * attempt, 15000));
  }
}

globalThis.fetch = async (url, init) => {
  if (String(url).startsWith(RPC) && init && typeof init.body === 'string' && /"eth_send/.test(init.body)) url = CHAIN;
  if (caller && init && typeof init.body === 'string' && init.body.includes('"eth_call"')) {
    const body = JSON.parse(init.body);
    for (const req of Array.isArray(body) ? body : [body]) {
      if (req.method === 'eth_call' && req.params?.[0] && !req.params[0].from) req.params[0].from = caller;
    }
    return patient(url, { ...init, body: JSON.stringify(body) });
  }
  return patient(url, init);
};

export const reader = () => createClient({ chain: testnetBradbury, endpoint: RPC });

export function signer(privateKey) {
  const key = privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`;
  const account = createAccount(key);
  caller = account.address;
  return { client: createClient({ chain: testnetBradbury, endpoint: RPC, account }), address: account.address };
}
