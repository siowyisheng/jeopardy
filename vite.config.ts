import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** In `npm run dev`, serve the Vercel functions in /api so the whole site runs locally. */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${url.pathname.slice(5)}.ts`);
          const handler = mod[req.method ?? 'GET'];
          if (!handler) return next();
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const request = new Request(url, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          });
          const response: Response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch {
          next();
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devApi()],
});
