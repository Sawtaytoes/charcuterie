import { defineConfig } from "vitest/config"

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: "agent-benchmark",
    include: ["harness/task.test.ts"],
  },
})
