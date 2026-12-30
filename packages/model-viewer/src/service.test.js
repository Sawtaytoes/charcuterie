import { execFile, spawn } from "node:child_process"
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { expect, it } from "vitest"
// ⚠️ Read the version, never write it as a literal.
//
// Both probe assertions below used to say "0.1.0". That makes every version
// bump of this package a test failure, so the Version Packages pull request
// could never go green and the package could never be released.
import metadata from "../package.json" with { type: "json" }

const run = promisify(execFile)
const workerPath = fileURLToPath(
  new URL("./worker.js", import.meta.url),
)

async function waitForListening(url, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.status === 200) return response
    } catch {
      /* Worker is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

it("keeps two previews alive, registers a restartable worker command, and isolates workers", async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "viewer-service-test-"),
  )
  const bin = path.join(root, "bin")
  const callsFile = path.join(root, "devshare-calls.jsonl")
  await mkdir(bin)
  await writeFile(
    path.join(bin, "devshare"),
    `#!/usr/bin/env node
import { appendFileSync } from "node:fs"
if (process.argv[2] === "list") {
  console.log(JSON.stringify({ routes: [] }))
  process.exit(0)
}
appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify(process.argv.slice(2)) + "\\n")
console.log("http://127.0.0.1:" + process.argv[2])
`,
    { mode: 0o755 },
  )
  const env = {
    ...process.env,
    MODEL_VIEWER_ROOT: root,
    PATH: `${bin}:${process.env.PATH}`,
  }
  const cli = new URL("./cli.js", import.meta.url)
  const child = spawn(
    process.execPath,
    [cli.pathname, "daemon"],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  )
  const request = (body) =>
    new Promise((resolve, reject) => {
      const socket = http.request(
        {
          socketPath: path.join(root, "service.sock"),
          path: "/serve",
          method: "POST",
        },
        (response) => {
          let text = ""
          response.on("data", (data) => {
            text += data
          })
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              ...JSON.parse(text),
            }),
          )
        },
      )
      socket.on("error", reject)
      socket.end(JSON.stringify(body))
    })
  let revived
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve)
      child.once("error", reject)
      child.once("exit", (code) =>
        reject(new Error(`Service exited: ${code}`)),
      )
    })
    const model = path.join(root, "part.stl")
    await writeFile(
      model,
      "solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid part",
    )
    const first = await run(
      process.execPath,
      [cli.pathname, model],
      { env },
    )
    const second = await run(
      process.execPath,
      [cli.pathname, model],
      { env },
    )
    const urls = [first, second].map((result) =>
      result.stdout.trim().split("\n").at(-1),
    )
    expect(urls[0]).not.toBe(urls[1])
    for (const url of urls) {
      expect(
        (await fetch(`${url}/version.json`)).status,
      ).toBe(200)
      expect(
        (await (await fetch(`${url}/models.json`)).json())
          .models,
      ).toHaveLength(1)
    }
    const calls = (await readFile(callsFile, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
    expect(calls).toHaveLength(2)
    for (const [index, args] of calls.entries()) {
      const port = new URL(urls[index]).port
      const dashDash = args.indexOf("--")
      expect(dashDash).toBeGreaterThan(2)
      const cwdIndex = args.indexOf("--cwd")
      expect(cwdIndex).toBeGreaterThan(1)
      const stagedDir = args[cwdIndex + 1]
      expect(args.slice(dashDash + 1)).toEqual([
        process.execPath,
        workerPath,
        stagedDir,
        port,
      ])
    }
    expect(
      (await request({ directory: os.tmpdir() })).status,
    ).toBe(400)
    expect((await request({ probe: true })).version).toBe(
      metadata.version,
    )
    // Linux runtime proof: stopping one listening process must not stop its sibling or supervisor,
    // and running the registered devshare start command revives the stopped preview on its port.
    if (process.platform === "linux") {
      const children = (
        await readFile(
          `/proc/${child.pid}/task/${child.pid}/children`,
          "utf8",
        )
      )
        .trim()
        .split(/\s+/)
        .map(Number)
      expect(children).toHaveLength(2)
      process.kill(children[0], "SIGTERM")
      const deadline = Date.now() + 5000
      while (Date.now() < deadline) {
        try {
          await fetch(`${urls[0]}/version.json`)
          await new Promise((resolve) =>
            setTimeout(resolve, 50),
          )
        } catch {
          break
        }
      }
      expect(
        (await fetch(`${urls[1]}/version.json`)).status,
      ).toBe(200)
      expect((await request({ probe: true })).version).toBe(
        metadata.version,
      )
      const firstArgs = calls[0]
      const firstCwd =
        firstArgs[firstArgs.indexOf("--cwd") + 1]
      const envIndex = firstArgs.indexOf("--env")
      const revivedEnv = { ...process.env }
      if (envIndex !== -1) {
        const pair = firstArgs[envIndex + 1]
        const equals = pair.indexOf("=")
        revivedEnv[pair.slice(0, equals)] = pair.slice(
          equals + 1,
        )
      }
      const [command, ...commandArgs] = firstArgs.slice(
        firstArgs.indexOf("--") + 1,
      )
      revived = spawn(command, commandArgs, {
        cwd: firstCwd,
        env: revivedEnv,
        stdio: "ignore",
      })
      const response = await waitForListening(
        `${urls[0]}/version.json`,
      )
      expect((await response.json()).version).toBe(
        metadata.version,
      )
      expect(
        (
          await (
            await fetch(`${urls[0]}/models.json`)
          ).json()
        ).models,
      ).toHaveLength(1)
    }
  } finally {
    if (revived && revived.exitCode === null) {
      const stoppedRevived = new Promise((resolve) =>
        revived.once("exit", resolve),
      )
      revived.kill("SIGTERM")
      await stoppedRevived
    }
    const stopped = new Promise((resolve) =>
      child.once("exit", resolve),
    )
    child.kill("SIGTERM")
    await stopped
    await rm(root, { recursive: true, force: true })
  }
}, 15000)

it("retries on a different ephemeral port when devshare reports a port conflict", async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "viewer-conflict-test-"),
  )
  const bin = path.join(root, "bin")
  const stateFile = path.join(root, "attempts.json")
  await mkdir(bin)
  await writeFile(
    path.join(bin, "devshare"),
    `#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs"
if (process.argv[2] === "list") {
  console.log(JSON.stringify({ routes: [] }))
  process.exit(0)
}
const statePath = ${JSON.stringify(stateFile)}
const ports = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : []
const port = process.argv[2]
ports.push(port)
writeFileSync(statePath, JSON.stringify(ports))
if (ports.length === 1) {
  console.error("devshare: port " + port + " is already held by share old-share-123 (https://old.example); choose a free, unregistered port")
  process.exit(1)
}
console.log("http://127.0.0.1:" + port)
`,
    { mode: 0o755 },
  )
  const env = {
    ...process.env,
    MODEL_VIEWER_ROOT: root,
    PATH: `${bin}:${process.env.PATH}`,
  }
  const cli = new URL("./cli.js", import.meta.url)
  const child = spawn(
    process.execPath,
    [cli.pathname, "daemon"],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  )
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve)
      child.once("error", reject)
      child.once("exit", (code) =>
        reject(new Error(`Service exited: ${code}`)),
      )
    })
    const model = path.join(root, "part.stl")
    await writeFile(
      model,
      "solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid part",
    )
    const result = await run(
      process.execPath,
      [cli.pathname, model],
      { env },
    )
    const url = result.stdout.trim().split("\n").at(-1)
    const ports = JSON.parse(
      await readFile(stateFile, "utf8"),
    )
    expect(ports).toHaveLength(2)
    expect(ports[0]).not.toBe(ports[1])
    expect(
      (await fetch(`${url}/version.json`)).status,
    ).toBe(200)
    if (process.platform === "linux") {
      const children = (
        await readFile(
          `/proc/${child.pid}/task/${child.pid}/children`,
          "utf8",
        )
      )
        .trim()
        .split(/\s+/)
        .filter(Boolean)
      expect(children).toHaveLength(1)
    }
  } finally {
    const stopped = new Promise((resolve) =>
      child.once("exit", resolve),
    )
    child.kill("SIGTERM")
    await stopped
    await rm(root, { recursive: true, force: true })
  }
}, 15000)

it("serializes concurrent /serve requests, refuses overwriting another preview's port, and enforces worker root boundaries", async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "viewer-concurrency-test-"),
  )
  const outside = await mkdtemp(
    path.join(os.tmpdir(), "viewer-outside-"),
  )
  const bin = path.join(root, "bin")
  await mkdir(bin)
  const reservedPort = 45678
  await writeFile(
    path.join(bin, "devshare"),
    `#!/usr/bin/env node
if (process.argv[2] === "list") {
  console.log(JSON.stringify({
    routes: [{ id: "stopped-preview-1111", port: ${reservedPort}, label: "model-preview", cwd: ${JSON.stringify(path.join(root, "preview-other"))} }]
  }))
  process.exit(0)
}
setTimeout(() => {
  console.log("http://127.0.0.1:" + process.argv[2])
}, 100)
`,
    { mode: 0o755 },
  )
  const env = {
    ...process.env,
    MODEL_VIEWER_ROOT: root,
    PATH: `${bin}:${process.env.PATH}`,
  }
  const cli = new URL("./cli.js", import.meta.url)
  const child = spawn(
    process.execPath,
    [cli.pathname, "daemon"],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  )
  const request = (body) =>
    new Promise((resolve, reject) => {
      const socket = http.request(
        {
          socketPath: path.join(root, "service.sock"),
          path: "/serve",
          method: "POST",
        },
        (response) => {
          let text = ""
          response.on("data", (data) => {
            text += data
          })
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              ...JSON.parse(text),
            }),
          )
        },
      )
      socket.on("error", reject)
      socket.end(JSON.stringify(body))
    })
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve)
      child.once("error", reject)
      child.once("exit", (code) =>
        reject(new Error(`Service exited: ${code}`)),
      )
    })
    const staged = path.join(root, "preview-concurrent")
    await mkdir(staged)
    await writeFile(path.join(staged, "index.html"), "ok")
    const secondStaged = path.join(
      root,
      "preview-concurrent-2",
    )
    await mkdir(secondStaged)
    await writeFile(
      path.join(secondStaged, "index.html"),
      "ok-2",
    )

    const [first, second, other] = await Promise.all([
      request({ directory: staged, name: "model-preview" }),
      request({ directory: staged, name: "model-preview" }),
      request({
        directory: secondStaged,
        name: "model-preview",
      }),
    ])
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(other.status).toBe(200)
    expect(first.port).toBe(second.port)
    expect(first.url).toBe(second.url)
    expect(other.port).not.toBe(first.port)
    if (process.platform === "linux") {
      const children = (
        await readFile(
          `/proc/${child.pid}/task/${child.pid}/children`,
          "utf8",
        )
      )
        .trim()
        .split(/\s+/)
        .filter(Boolean)
      expect(children).toHaveLength(2)
    }

    const overwrite = await request({
      directory: staged,
      port: reservedPort,
      name: "model-preview",
    })
    expect(overwrite.status).toBe(400)
    expect(overwrite.error).toContain(
      "stopped-preview-1111",
    )

    // Worker revival must refuse directories outside MODEL_VIEWER_ROOT.
    await writeFile(
      path.join(outside, "secret.txt"),
      "secret",
    )
    const escaped = await new Promise((resolve) => {
      const proc = spawn(
        process.execPath,
        [workerPath, outside, "0"],
        { env, stdio: "ignore" },
      )
      proc.once("exit", (code) => resolve(code))
    })
    expect(escaped).toBe(1)
  } finally {
    const stopped = new Promise((resolve) =>
      child.once("exit", resolve),
    )
    child.kill("SIGTERM")
    await stopped
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
}, 15000)

it("refuses registration without spawning a worker when devshare list fails or returns invalid JSON", async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "viewer-list-fail-test-"),
  )
  const bin = path.join(root, "bin")
  const modeFile = path.join(root, "mode.txt")
  const registerLog = path.join(root, "register.log")
  await mkdir(bin)
  await writeFile(modeFile, "exit")
  await writeFile(
    path.join(bin, "devshare"),
    `#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs"
if (process.argv[2] === "list") {
  const mode = readFileSync(${JSON.stringify(modeFile)}, "utf8").trim()
  if (mode === "exit") {
    console.error("devshare: cannot reach dev-proxy")
    process.exit(1)
  }
  console.log("not-json")
  process.exit(0)
}
appendFileSync(${JSON.stringify(registerLog)}, process.argv.slice(2).join(" ") + "\\n")
console.log("http://127.0.0.1:" + process.argv[2])
`,
    { mode: 0o755 },
  )
  const env = {
    ...process.env,
    MODEL_VIEWER_ROOT: root,
    PATH: `${bin}:${process.env.PATH}`,
  }
  const cli = new URL("./cli.js", import.meta.url)
  const child = spawn(
    process.execPath,
    [cli.pathname, "daemon"],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  )
  const request = (body) =>
    new Promise((resolve, reject) => {
      const socket = http.request(
        {
          socketPath: path.join(root, "service.sock"),
          path: "/serve",
          method: "POST",
        },
        (response) => {
          let text = ""
          response.on("data", (data) => {
            text += data
          })
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              ...JSON.parse(text),
            }),
          )
        },
      )
      socket.on("error", reject)
      socket.end(JSON.stringify(body))
    })
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve)
      child.once("error", reject)
      child.once("exit", (code) =>
        reject(new Error(`Service exited: ${code}`)),
      )
    })
    const staged = path.join(root, "preview-blocked")
    await mkdir(staged)
    await writeFile(path.join(staged, "index.html"), "ok")

    const failedList = await request({
      directory: staged,
      name: "model-preview",
    })
    expect(failedList.status).toBe(400)
    expect(failedList.error).toContain(
      "Could not read existing devshare routes",
    )

    await writeFile(modeFile, "malformed")
    const malformedList = await request({
      directory: staged,
      name: "model-preview",
    })
    expect(malformedList.status).toBe(400)
    expect(malformedList.error).toContain(
      "Could not parse existing devshare routes",
    )

    await expect(
      readFile(registerLog, "utf8"),
    ).rejects.toThrow()
    if (process.platform === "linux") {
      const children = (
        await readFile(
          `/proc/${child.pid}/task/${child.pid}/children`,
          "utf8",
        )
      )
        .trim()
        .split(/\s+/)
        .filter(Boolean)
      expect(children).toHaveLength(0)
    }
  } finally {
    const stopped = new Promise((resolve) =>
      child.once("exit", resolve),
    )
    child.kill("SIGTERM")
    await stopped
    await rm(root, { recursive: true, force: true })
  }
}, 15000)

it("resolves a relative MODEL_VIEWER_ROOT to an absolute path for worker startup and revival", async () => {
  const scratch = await mkdtemp(
    path.join(os.tmpdir(), "viewer-relative-root-"),
  )
  const bin = path.join(scratch, "bin")
  const callsFile = path.join(scratch, "calls.jsonl")
  await mkdir(bin)
  await writeFile(
    path.join(bin, "devshare"),
    `#!/usr/bin/env node
import { appendFileSync } from "node:fs"
if (process.argv[2] === "list") {
  console.log(JSON.stringify({ routes: [] }))
  process.exit(0)
}
appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify(process.argv.slice(2)) + "\\n")
console.log("http://127.0.0.1:" + process.argv[2])
`,
    { mode: 0o755 },
  )
  const relativeRoot = "staged-root"
  const absoluteRoot = path.join(scratch, relativeRoot)
  const env = {
    ...process.env,
    MODEL_VIEWER_ROOT: relativeRoot,
    PATH: `${bin}:${process.env.PATH}`,
  }
  const cli = new URL("./cli.js", import.meta.url)
  const child = spawn(
    process.execPath,
    [cli.pathname, "daemon"],
    {
      cwd: scratch,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    },
  )
  let revived
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve)
      child.once("error", reject)
      child.once("exit", (code) =>
        reject(new Error(`Service exited: ${code}`)),
      )
    })
    const model = path.join(scratch, "part.stl")
    await writeFile(
      model,
      "solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid part",
    )
    const result = await run(
      process.execPath,
      [cli.pathname, model],
      { cwd: scratch, env },
    )
    const url = result.stdout.trim().split("\n").at(-1)
    expect(
      (await fetch(`${url}/version.json`)).status,
    ).toBe(200)

    const [args] = (await readFile(callsFile, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
    const envFlagIndex = args.indexOf("--env")
    expect(args[envFlagIndex + 1]).toBe(
      `MODEL_VIEWER_ROOT=${absoluteRoot}`,
    )

    // Stop the daemon and its worker, then revive from the saved command in the staged cwd.
    const stoppedDaemon = new Promise((resolve) =>
      child.once("exit", resolve),
    )
    child.kill("SIGTERM")
    await stoppedDaemon

    const stagedCwd = args[args.indexOf("--cwd") + 1]
    const [command, ...commandArgs] = args.slice(
      args.indexOf("--") + 1,
    )
    const pair = args[envFlagIndex + 1]
    const equals = pair.indexOf("=")
    revived = spawn(command, commandArgs, {
      cwd: stagedCwd,
      env: {
        ...process.env,
        [pair.slice(0, equals)]: pair.slice(equals + 1),
      },
      stdio: "ignore",
    })
    const response = await waitForListening(
      `${url}/version.json`,
    )
    expect((await response.json()).version).toBe(
      metadata.version,
    )
  } finally {
    if (revived && revived.exitCode === null) {
      const stoppedRevived = new Promise((resolve) =>
        revived.once("exit", resolve),
      )
      revived.kill("SIGTERM")
      await stoppedRevived
    }
    if (child.exitCode === null) {
      const stopped = new Promise((resolve) =>
        child.once("exit", resolve),
      )
      child.kill("SIGTERM")
      await stopped
    }
    await rm(scratch, { recursive: true, force: true })
  }
}, 15000)
