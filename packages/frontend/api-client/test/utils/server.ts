import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A request as the server saw it. */
export interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

/** What the server answers: JSON, raw text, a hang-up without an answer, or nothing for a long time. */
export interface Reply {
  status?: number;
  json?: unknown;
  text?: string;
  headers?: Record<string, string>;
  hangUp?: boolean;
  delayMs?: number;
}

export type Handler = (seen: Seen, all: readonly Seen[]) => Reply;

export interface TestServer {
  url: string;
  seen: Seen[];
  close(): Promise<void>;
}

function answer(response: ServerResponse, reply: Reply): void {
  if (reply.hangUp === true) {
    response.socket?.destroy();
    return;
  }
  const headers: Record<string, string> = { ...reply.headers };
  let body = '';
  if (reply.json !== undefined) {
    headers['content-type'] ??= 'application/json';
    body = JSON.stringify(reply.json);
  } else if (reply.text !== undefined) {
    headers['content-type'] ??= 'text/html';
    body = reply.text;
  }
  response.writeHead(reply.status ?? 200, headers);
  response.end(body);
}

/** A real HTTP server on this machine (127.0.0.1), so the tests run the real axios. */
export async function startServer(handler: Handler): Promise<TestServer> {
  const seen: Seen[] = [];
  const server = createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      body += chunk;
    });
    request.on('end', () => {
      const entry: Seen = {
        method: request.method ?? '',
        url: request.url ?? '',
        headers: request.headers,
        body,
      };
      seen.push(entry);
      const reply = handler(entry, seen);
      if (reply.delayMs === undefined) answer(response, reply);
      else {
        setTimeout(() => {
          answer(response, reply);
        }, reply.delayMs).unref();
      }
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}

export const errorBody = (code: string, message: string, details: unknown = null) => ({
  error: { code, message, details, requestId: `req_${code.toLowerCase()}` },
});
