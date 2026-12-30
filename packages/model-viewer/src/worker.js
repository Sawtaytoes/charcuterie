import { staticServer } from "./server.js"

const directory = process.argv[2]
const port = Number(process.argv[3])
if (
  !directory ||
  !Number.isInteger(port) ||
  port < 0 ||
  port > 65535
) {
  console.error("usage: worker.js <directory> <port>")
  process.exit(1)
}

const server = await staticServer(directory, port)
process.send?.({ port: server.address().port })
const stop = () => {
  server.closeAllConnections()
  server.close(() => process.exit(0))
}
process.on("disconnect", stop)
process.once("SIGTERM", stop)
process.once("SIGINT", stop)
