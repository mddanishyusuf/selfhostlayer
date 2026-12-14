import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A fresh database, and an agent whose answer to proxy.set each test chooses.
process.env.LAYER_DB = join(mkdtempSync(join(tmpdir(), "layer-catch-all-")), "panel.db");
const agentCalls: { action: string; params: Record<string, unknown> }[] = [];
let proxyAnswer: Record<string, unknown> = {};
vi.mock("./agent", () => ({
  agent: async (action: string, params: Record<string, unknown>) => {
    agentCalls.push({ action, params });
    return action === "proxy.set" ? proxyAnswer : {};
  },
}));
const { catchAllElsewhere, createProject, getProject, setCatchAll } = await import("./projects");
const { setNodeProxy } = await import("./domains");

const project = (slug: string) =>
  createProject({
    slug,
    repoOwner: "me",
    repoName: slug,
    installationId: null,
    branch: "main",
    rootDir: "",
    framework: "nextjs",
    packageManager: "npm",
    nodeVersion: "24.13.1",
    installCommand: null,
    buildCommand: null,
    runtime: { kind: "node", exec: ["node", "server.js"], writablePaths: [], healthPath: "/" },
    domains: [`${slug}.internal`],
    memoryMb: 512,
    autoDeploy: true,
  });

const mail = project("mail");
const blog = project("blog");

beforeEach(() => {
  agentCalls.length = 0;
  proxyAnswer = {};
  setCatchAll(mail.id, false);
  setCatchAll(blog.id, false);
});

describe("catch-all setting", () => {
  it("is off for a new project and is saved per project", () => {
    expect(getProject(mail.id)!.catchAll).toBe(false);
    setCatchAll(mail.id, true);
    expect(getProject(mail.id)!.catchAll).toBe(true);
    expect(getProject(blog.id)!.catchAll).toBe(false);
  });

  it("finds the other project on the same server that already has it", () => {
    expect(catchAllElsewhere(blog)).toBeNull();
    setCatchAll(mail.id, true);
    expect(catchAllElsewhere(blog)?.slug).toBe("mail");
    // A project's own setting isn't a clash.
    expect(catchAllElsewhere(getProject(mail.id)!)).toBeNull();
  });
});

describe("setNodeProxy", () => {
  const serving = { domains: ["mail.internal"], redirects: [], color: "blue" as const };

  it("sends the project's catch-all with its domains", async () => {
    proxyAnswer = { catchAll: true };
    await setNodeProxy({ ...mail, catchAll: true }, serving);
    expect(agentCalls).toEqual([{ action: "proxy.set", params: { slug: "mail", ...serving, catchAll: true } }]);
    await setNodeProxy(mail, serving);
    expect(agentCalls[1]!.params.catchAll).toBe(false);
  });

  it("says the server needs an update when its agent ignores the catch-all", async () => {
    await expect(setNodeProxy({ ...mail, catchAll: true }, serving)).rejects.toThrow(/too old/);
    // Off needs nothing from the agent, so an old one is fine.
    await expect(setNodeProxy(mail, serving)).resolves.toBeUndefined();
  });
});
