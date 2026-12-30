import { execFile, fork } from "node:child_process"
import {
  accessSync,
  constants,
  createReadStream,
  lstatSync,
  statSync,
} from "node:fs"
import {
  chmod,
  mkdir,
  realpath,
  stat,
  unlink,
} from "node:fs/promises"
import http from "node:http"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import metadata from "../package.json" with { type: "json" }

const run = promisify(execFile)
const workerPath = fileURLToPath(
  new URL("./worker.js", import.meta.url),
)
export const persistentRoots = [
  "/config/model-viewer",
  "/data/plain/model-viewer",
]
function isWritableDirectory(directory) {
  try {
    accessSync(directory, constants.W_OK)
    return statSync(directory).isDirectory()
  } catch {
    return false
  }
}
export function resolvePreviewRoot(
  env = process.env,
  candidates = persistentRoots,
) {
  if (env.MODEL_VIEWER_ROOT)
    return path.resolve(env.MODEL_VIEWER_ROOT)
  for (const candidate of candidates) {
    if (isWritableDirectory(candidate)) return candidate
    let hasEntry = false
    try {
      lstatSync(candidate)
      hasEntry = true
    } catch {
      hasEntry = false
    }
    if (
      !hasEntry &&
      isWritableDirectory(path.dirname(candidate))
    )
      return candidate
  }
  return path.join(
    os.tmpdir(),
    `model-viewer-${process.getuid?.() ?? "user"}`,
  )
}
export function resolveSocketPath(
  env = process.env,
  root = previewRoot,
) {
  if (env.MODEL_VIEWER_SOCKET)
    return env.MODEL_VIEWER_SOCKET
  if (env.MODEL_VIEWER_ROOT)
    return path.join(root, "service.sock")
  return path.join(
    os.tmpdir(),
    `model-viewer-${process.getuid?.() ?? "user"}`,
    "service.sock",
  )
}
export const previewRoot = resolvePreviewRoot()
export const socketPath = resolveSocketPath(
  process.env,
  previewRoot,
)
export function sanitizeShareName(name) {
  const cleaned = String(name ?? "")
    .trim()
    .replace(/[\r\n\0]+/g, " ")
    .replace(/^[^a-zA-Z0-9]+/, "")
    .trim()
  return cleaned || "model-preview"
}
export function devshareArgs(
  directory,
  port,
  name = "model-preview",
  env = process.env,
) {
  const args = [
    String(port),
    sanitizeShareName(name),
    "--cwd",
    directory,
    "--health",
    "/",
  ]
  if (env.MODEL_VIEWER_ROOT) {
    args.push(
      "--env",
      `MODEL_VIEWER_ROOT=${path.resolve(env.MODEL_VIEWER_ROOT)}`,
    )
  }
  args.push(
    "--",
    process.execPath,
    workerPath,
    directory,
    String(port),
  )
  return args
}
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".stl": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".css": "text/css",
}
export function isWithin(root, file) {
  const relative = path.relative(root, file)
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  )
}
export async function staticServer(directory, port = 0) {
  const root = await realpath(directory)
  const server = http.createServer(
    async (request, response) => {
      if (!["GET", "HEAD"].includes(request.method)) {
        response.writeHead(405)
        response.end()
        return
      }
      try {
        const url = new URL(request.url, "http://localhost")
        let pathname = decodeURIComponent(url.pathname)
        if (pathname.endsWith("/")) pathname += "index.html"
        const file = await realpath(
          path.resolve(root, `.${pathname}`),
        )
        if (!isWithin(root, file)) {
          response.writeHead(403)
          response.end()
          return
        }
        const information = await stat(file)
        if (!information.isFile()) {
          response.writeHead(404)
          response.end()
          return
        }
        response.writeHead(200, {
          "content-type":
            types[path.extname(file)] ||
            "application/octet-stream",
          "content-length": information.size,
          "x-content-type-options": "nosniff",
          "cache-control": "no-cache",
        })
        if (request.method === "HEAD") {
          response.end()
          return
        }
        const stream = createReadStream(file)
        stream.on("error", () => response.destroy())
        response.on("close", () => stream.destroy())
        stream.pipe(response)
      } catch {
        response.writeHead(404)
        response.end()
      }
    },
  )
  await new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", resolve)
  })
  return server
}
export function serviceRequest(body) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        socketPath,
        path: "/serve",
        method: "POST",
        headers: { "content-type": "application/json" },
      },
      (response) => {
        let content = ""
        response.on("data", (chunk) => {
          content += chunk
        })
        response.on("end", () => {
          try {
            const value = JSON.parse(content)
            if (response.statusCode !== 200)
              reject(new Error(value.error || content))
            else resolve(value)
          } catch (error) {
            reject(error)
          }
        })
      },
    )
    request.setTimeout(15000, () =>
      request.destroy(
        new Error("Preview service did not respond"),
      ),
    )
    request.on("error", reject)
    request.end(JSON.stringify(body))
  })
}
async function listReservedRoutes() {
  let stdout
  try {
    ;({ stdout } = await run("devshare", ["list"], {
      timeout: 5000,
      maxBuffer: 16 * 1024 * 1024,
    }))
  } catch (error) {
    throw new Error(
      `Could not read existing devshare routes: ${error.message}`,
    )
  }
  let parsed
  try {
    parsed = JSON.parse(stdout)
  } catch {
    throw new Error(
      "Could not parse existing devshare routes",
    )
  }
  if (!Array.isArray(parsed?.routes))
    throw new Error(
      "Unexpected response from devshare list",
    )
  return parsed.routes
}
async function pickFreePort(reservedPorts, inFlightPorts) {
  const held = []
  try {
    for (let attempt = 0; attempt < 32; attempt++) {
      const probe = net.createServer()
      await new Promise((resolve, reject) => {
        probe.once("error", reject)
        probe.listen(0, "127.0.0.1", resolve)
      })
      const { port } = probe.address()
      if (
        !reservedPorts.has(port) &&
        !inFlightPorts.has(port)
      ) {
        inFlightPorts.add(port)
        await new Promise((resolve) => probe.close(resolve))
        return port
      }
      held.push(probe)
    }
    throw new Error(
      "Could not find an unregistered loopback port",
    )
  } finally {
    await Promise.all(
      held.map(
        (probe) =>
          new Promise((resolve) => probe.close(resolve)),
      ),
    )
  }
}
async function startWorker(directory, port, onExit) {
  const workerEnv = process.env.MODEL_VIEWER_ROOT
    ? { ...process.env, MODEL_VIEWER_ROOT: previewRoot }
    : process.env
  const child = fork(
    workerPath,
    [directory, String(port || 0)],
    {
      cwd: directory,
      env: workerEnv,
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    },
  )
  const boundPort = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      child.kill()
      reject(new Error("Preview worker did not start"))
    }, 10000)
    child.once("message", (message) => {
      clearTimeout(timeout)
      resolve(message.port)
    })
    child.once("error", (error) => {
      clearTimeout(timeout)
      reject(error)
    })
    child.once("exit", () => {
      clearTimeout(timeout)
      reject(new Error("Preview worker exited"))
      onExit(child)
    })
  })
  return { child, port: boundPort }
}
export async function daemon() {
  await mkdir(previewRoot, { recursive: true, mode: 0o700 })
  await mkdir(path.dirname(socketPath), {
    recursive: true,
    mode: 0o700,
  })
  // Refuse a second daemon; unlink only a socket which no process answers.
  try {
    await serviceRequest({ probe: true })
    throw new Error("Preview service is already running")
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code))
      throw error
    await unlink(socketPath).catch((error) => {
      if (error.code !== "ENOENT") throw error
    })
  }
  const active = new Map()
  const pending = new Map()
  const inFlightPorts = new Set()
  const service = http.createServer(
    async (request, response) => {
      const send = (status, body) => {
        response.writeHead(status, {
          "content-type": "application/json",
        })
        response.end(JSON.stringify(body))
      }
      if (
        request.method !== "POST" ||
        request.url !== "/serve"
      ) {
        send(404, { error: "Unknown request" })
        return
      }
      let content = ""
      try {
        for await (const chunk of request) {
          content += chunk
          if (content.length > 16384)
            throw new Error("Request too large")
        }
        const body = JSON.parse(content)
        if (body.probe) {
          send(200, { version: metadata.version })
          return
        }
        const root = await realpath(previewRoot)
        const directory = await realpath(body.directory)
        if (
          directory === root ||
          !isWithin(root, directory)
        )
          throw new Error(
            "Only staged preview directories can be shared",
          )
        if (
          !Number.isInteger(body.port ?? 0) ||
          body.port < 0 ||
          body.port > 65535
        )
          throw new Error("Invalid port")
        const previous =
          pending.get(directory) ?? Promise.resolve()
        let release
        const gate = new Promise((resolve) => {
          release = resolve
        })
        const tail = previous.then(() => gate)
        pending.set(directory, tail)
        await previous
        try {
          const requestedPort = body.port || 0
          const maxAttempts = requestedPort === 0 ? 5 : 1
          let entry = active.get(directory)
          const isExisting = Boolean(entry)
          const routes = await listReservedRoutes()
          if (requestedPort > 0) {
            const conflict = routes.find(
              (route) =>
                route.port === requestedPort &&
                route.cwd !== directory,
            )
            if (conflict)
              throw new Error(
                `Port ${requestedPort} is already held by share ${conflict.id || "another preview"}`,
              )
          }
          const reservedPorts = new Set(
            routes.map((route) => route.port),
          )
          for (const current of active.values())
            reservedPorts.add(current.port)
          let url
          for (
            let attempt = 0;
            attempt < maxAttempts;
            attempt++
          ) {
            let claimedPort = null
            try {
              if (!entry) {
                let targetPort
                if (requestedPort === 0) {
                  targetPort = await pickFreePort(
                    reservedPorts,
                    inFlightPorts,
                  )
                  claimedPort = targetPort
                } else {
                  if (inFlightPorts.has(requestedPort))
                    throw new Error(
                      `Port ${requestedPort} is already being registered`,
                    )
                  targetPort = requestedPort
                  inFlightPorts.add(targetPort)
                  claimedPort = targetPort
                }
                reservedPorts.add(targetPort)
                entry = await startWorker(
                  directory,
                  targetPort,
                  (exited) => {
                    if (
                      active.get(directory)?.child ===
                      exited
                    )
                      active.delete(directory)
                  },
                )
              }
              const { stdout } = await run(
                "devshare",
                devshareArgs(
                  directory,
                  entry.port,
                  body.name,
                ),
                {
                  timeout: 12000,
                  env: {
                    ...process.env,
                    DEVSHARE_SESSION_ID:
                      body.sessionId || "",
                  },
                  maxBuffer: 65536,
                },
              )
              url = stdout.trim().split("\n").at(-1)
              if (!/^https?:\/\//.test(url))
                throw new Error(
                  "Devshare did not return a URL",
                )
              if (
                entry.child.exitCode === null &&
                entry.child.signalCode === null
              )
                active.set(directory, entry)
              break
            } catch (error) {
              if (!isExisting && entry) {
                entry.child.kill()
                if (active.get(directory) === entry)
                  active.delete(directory)
                entry = null
              }
              const detail = `${error.stderr || ""}\n${error.message || ""}`
              const isRetryable =
                requestedPort === 0 &&
                !isExisting &&
                attempt + 1 < maxAttempts &&
                (/already held by share/i.test(detail) ||
                  /Preview worker exited/i.test(detail))
              if (isRetryable) continue
              throw error
            } finally {
              if (claimedPort !== null)
                inFlightPorts.delete(claimedPort)
            }
          }
          send(200, {
            directory,
            port: entry.port,
            url,
            version: metadata.version,
          })
        } finally {
          release()
          if (pending.get(directory) === tail)
            pending.delete(directory)
        }
      } catch (error) {
        send(400, { error: error.message })
      }
    },
  )
  await new Promise((resolve, reject) => {
    service.once("error", reject)
    service.listen(socketPath, resolve)
  })
  await chmod(socketPath, 0o600)
  console.log(`Model viewer service: ${socketPath}`)
  const stop = () => {
    for (const { child } of active.values()) child.kill()
    service.close(() => {
      unlink(socketPath).catch(() => {})
      process.exit(0)
    })
  }
  process.once("SIGTERM", stop)
  process.once("SIGINT", stop)
  return service
}
