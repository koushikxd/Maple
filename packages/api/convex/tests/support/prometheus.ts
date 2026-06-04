import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export type PrometheusRequest = {
  authorization?: string;
  pathname: string;
  query?: string | null;
  start?: string | null;
  end?: string | null;
  step?: string | null;
};

export const withPrometheusServer = async <T>(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
  test: (endpoint: string, requests: PrometheusRequest[]) => Promise<T>
) => {
  const requests: PrometheusRequest[] = [];
  const server = createServer((req, res) => {
    const host = req.headers.host ?? "127.0.0.1";
    const url = new URL(req.url ?? "/", `http://${host}`);

    requests.push({
      authorization: req.headers.authorization,
      pathname: url.pathname,
      query: url.searchParams.get("query"),
      start: url.searchParams.get("start"),
      end: url.searchParams.get("end"),
      step: url.searchParams.get("step"),
    });
    handler(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address() as AddressInfo;

  try {
    return await test(`http://127.0.0.1:${address.port}`, requests);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);

          return;
        }

        resolve();
      });
    });
  }
};
