import { openScreen } from "./screen.ts"

const screen = await openScreen(5173)
console.log(screen.url)
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void screen.close()
  })
}
