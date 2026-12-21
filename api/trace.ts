import { serve, type Store } from '../src/trace/service.js';

async function redis(...command: string[]) {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('Missing room store');
  const response = await fetch(url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command), signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw new Error('Room store unavailable');
  const data = await response.json();
  if (data.error) throw new Error('Room store error');
  return data.result;
}

const swap = `
if (redis.call('GET',KEYS[1]) or '') ~= ARGV[1] then return 0 end
if ARGV[2] == '' then redis.call('DEL',KEYS[1])
else redis.call('SET',KEYS[1],ARGV[2],'EX',120) end
return 1`;

const store: Store = {
  read: key => redis('GET', key),
  swap: async (key, before, next) => await redis('EVAL', swap, '1', key, before ?? '', next ?? '') === 1,
};

export default { fetch: (request: Request) => serve(request, store) };
