import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite';
import { serve, type Store } from './src/trace/service.ts';

// Only for Vite dev/preview. Production runs api/trace.ts with shared storage.
function localRooms(server: ViteDevServer | PreviewServer) {
  const rooms = new Map<string, string>();
  const store: Store = {
    read: async key => rooms.get(key) ?? null,
    async swap(key, before, next) {
      if ((rooms.get(key) ?? null) !== before) return false;
      if (next) {
        rooms.set(key, next);
        setTimeout(() => { if (rooms.get(key) === next) rooms.delete(key); }, 120000).unref();
      } else rooms.delete(key);
      return true;
    },
  };
  server.middlewares.use('/api/trace', async (req, res) => {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2048) { res.writeHead(413).end(); return; }
    }
    const response = await serve(new Request('http://localhost/api/trace', {
      method: req.method, headers: { 'content-type': req.headers['content-type'] ?? '' },
      body: req.method === 'POST' ? body : undefined,
    }), store);
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
  });
}
export default defineConfig({
  plugins: [{ name: 'local-trace', configureServer: localRooms, configurePreviewServer: localRooms }],
});
