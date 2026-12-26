import { beforeEach, expect, mock, test } from "bun:test"
import { basename } from "node:path"

let profile, policy
// Keep tests independent of the machine's actual OpenCode configuration.
mock.module("node:fs", () => ({
  readFileSync(file) {
    if (basename(file) === "omo-variant-bridge.json") return JSON.stringify(policy)
    if (basename(file) === "omo.jsonc") {
      return "\uFEFF// fixture\n" + JSON.stringify({ "[opencode]": profile })
    }
    throw new Error("Unexpected read")
  }
}))
const { OmoVariantBridge } = await import("./omo-variant-bridge.js")

const main = "Sisyphus - ultraworker"
const junior = "Sisyphus-Junior"
const variants = Object.fromEntries(["low", "medium", "high", "xhigh"]
  .map(level => [level, { reasoningEffort: level }]))

beforeEach(() => {
  policy = { enabled: true, providers: ["demo"] }
  profile = {
    agents: {
      sisyphus: { model: "demo/base", reasoning: "high" },
      prometheus: { model: "demo/base", variant: "medium" },
      explore: { model: "demo/fast", reasoning: "high" },
      "sisyphus-junior": { model: "demo/base", variant: "medium" }
    },
    categories: {
      deep: { model: "demo/advanced", reasoning: "high" },
      challenge: { model: "demo/advanced", reasoning: "xhigh" }
    }
  }
})

async function start(config = { agent: { [main]: { model: "demo/base" } } }) {
  const hooks = await OmoVariantBridge()
  await hooks.config(config)
  async function send({ agent = main, id = "base", providerID = "demo",
    key = "m1", variant, choices = variants, prior } = {}) {
    const input = { agent, message: { id: key, variant }, model: { providerID, id, variants: choices } }
    const output = { options: { reasoningEffort: prior, other: true } }
    await hooks["chat.params"](input, output)
    expect(output.options.other).toBe(true)
    return output.options.reasoningEffort
  }
  async function select(id, variant) {
    await hooks["chat.message"]({ variant }, { message: { id } })
  }
  return { config, hooks, select, send }
}

test("reads both OMO field names and normalizes display names", async () => {
  const { send } = await start()
  expect(await send()).toBe("high")
  expect(await send({ agent: "\u200BPrometheus (Plan Builder)" })).toBe("medium")
  expect(await send({ agent: junior })).toBe("medium")
})

test("retains a manual selection across multiple tool turns", async () => {
  const { send, select } = await start()
  await select("m1", "low")
  expect(await send({ variant: "high" })).toBe("low")
  expect(await send()).toBe("low")
  expect(await send({ key: "other" })).toBe("high")
})

test("parallel tasks using the same model keep distinct levels", async () => {
  const { send, select } = await start()
  await select("a", "high")
  await select("b", "xhigh")
  const input = { agent: junior, id: "advanced", variant: "medium" }
  expect(await send({ ...input, key: "b" })).toBe("xhigh")
  expect(await send({ ...input, key: "a" })).toBe("high")
  expect(await send({ agent: junior, id: "advanced" })).toBeUndefined()
})

test("ignores unknown providers, models, agents and disabled entries", async () => {
  profile.disabled_agents = ["prometheus"]
  const { send } = await start()
  expect(await send({ providerID: "other" })).toBeUndefined()
  expect(await send({ id: "advanced" })).toBeUndefined()
  expect(await send({ agent: "custom" })).toBeUndefined()
  expect(await send({ agent: "prometheus" })).toBeUndefined()
})

test("never translates unsupported or disabled variants", async () => {
  const { send } = await start()
  expect(await send({ choices: {}, prior: "low" })).toBe("low")
  expect(await send({ choices: { high: { reasoningEffort: "low" } } })).toBeUndefined()
  expect(await send({ choices: { high: { disabled: true, reasoningEffort: "high" } } })).toBeUndefined()
  expect(await send({ variant: "auto" })).toBeUndefined()
})

test("does nothing without the matching orchestrator or a valid policy", async () => {
  expect(await (await start({ agent: {} })).send()).toBeUndefined()
  expect(await (await start({ agent: { [main]: { model: "demo/other" } } })).send()).toBeUndefined()
  policy.enabled = false
  expect(await (await start()).send()).toBeUndefined()
  policy = undefined
  expect(await (await start()).send()).toBeUndefined()
})

test("resets state when switching profiles", async () => {
  const { send, select, hooks } = await start()
  await select("m1", "low")
  await hooks.config({ agent: {} })
  expect(await send()).toBeUndefined()
  await hooks.config({ agent: { [main]: { model: "demo/base" } } })
  expect(await send()).toBe("high")
})

test("applies Explore's own effort without changing the native agent", async () => {
  const config = { agent: { [main]: { model: "demo/base" },
    explore: { model: "demo/fast", mode: "subagent", permission: { edit: "deny" } } } }
  const original = structuredClone(config)
  const { send } = await start(config)
  expect(await send({ agent: "explore", id: "fast" })).toBe("high")
  expect(await send({ agent: "explore", id: "fast", variant: "low" })).toBe("low")
  expect(config).toEqual(original)
})

test("legacy settings cannot register extra agents or change permissions", async () => {
  policy.librarian = true
  profile.agents.librarian = { model: "demo/fast", variant: "low" }
  const config = { permission: { webfetch: "deny" }, agent: { [main]: { model: "demo/base" } } }
  const original = structuredClone(config)
  await start(config)
  expect(config).toEqual(original)
})
