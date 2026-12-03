import type { AddressInfo } from "node:net"
import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import { createServer, type Plugin } from "vite"

const root = resolve(import.meta.dirname, "..")

export async function openScreen(port = 0) {
  const saves: unknown[] = []
  const saveSettings: Plugin = {
    name: "capture-benchmark-saves",
    configureServer(server) {
      server.middlewares.use(
        "/api/settings",
        async (request, response) => {
          if (request.method !== "POST") {
            response.writeHead(405, { Allow: "POST" }).end()
            return
          }
          if (
            request.headers.origin !==
              `http://${request.headers.host}` ||
            request.headers["sec-fetch-site"] !==
              "same-origin" ||
            request.headers["content-type"] !==
              "application/json"
          ) {
            response.writeHead(403).end()
            return
          }

          let body = ""
          request.setEncoding("utf8")
          try {
            for await (const chunk of request) {
              body += String(chunk)
              if (Buffer.byteLength(body) > 16_384) {
                response.writeHead(413).end()
                return
              }
            }
            saves.push(JSON.parse(body))
          } catch {
            response.writeHead(400).end()
            return
          }
          response.writeHead(204).end()
        },
      )
    },
  }

  const server = await createServer({
    configFile: false,
    root,
    plugins: [tailwindcss(), saveSettings],
    server: {
      host: "127.0.0.1",
      port,
      strictPort: true,
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/benchmarks/agent/harness/**",
        ],
      },
    },
  })
  try {
    await server.listen()
    const address =
      server.httpServer?.address() as AddressInfo
    return {
      url: `http://127.0.0.1:${address.port}`,
      saves,
      close: () => server.close(),
    }
  } catch (error) {
    await server.close()
    throw error
  }
}
