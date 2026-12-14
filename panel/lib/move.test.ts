import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A fresh database; the agents, the deploy and the file transfers are stand-ins.
const dir = mkdtempSync(join(tmpdir(), "layer-move-"));
process.env.LAYER_DB = join(dir, "panel.db");
process.env.LAYER_DATA_DIR = dir;

type Call = { action: string; params: Record<string, unknown>; server: unknown };
const calls: Call[] = [];
const order: string[] = [];
let answer: (action: string, params: Record<string, unknown>) => unknown = () => ({});
vi.mock("./agent", () => ({
  agent: async (action: string, params: Record<string, unknown>, opts: { server?: unknown } = {}) => {
    calls.push({ action, params, server: opts.server });
    order.push(action);
    const r = answer(action, params);
    if (r instanceof Error) throw r;
    return r;
  },
}));
let deployStatus: "ready" | "failed" = "ready";
vi.mock("./deploy", () => ({
  activeDeployment: () => null,
  deployProject: async () => {
    order.push("deploy");
    return { id: 1 };
  },
  getDeployment: () => ({ id: 1, status: deployStatus, error: deployStatus === "failed" ? "exit code 1" : null }),
}));
vi.mock("./servers", async (original) => ({
  ...(await original<typeof import("./servers")>()),
  getServer: (id: number) => ({ id, seenAt: 1 }),
  freeHostOn: (slug: string) => `${slug}.201-79-113-152.sslip.io`,
  fetchStaged: async () => {},
  putFile: async () => {},
}));
vi.mock("node:fs", async (original) => ({ ...(await original<typeof import("node:fs")>()), copyFileSync: () => {} }));

const { createProject, getProject } = await import("./projects");
const { moveProject, movedFrom } = await import("./move");
const { addServer } = await import("./servers");

const NEW = addServer("new", "203.0.113.7").id;
let n = 0;
const project = () =>
  createProject({
    slug: `mail${++n}`,
    repoOwner: "me",
    repoName: "mail",
    installationId: null,
    branch: "main",
    rootDir: "",
    framework: "nextjs",
    packageManager: "npm",
    nodeVersion: "24.13.1",
    installCommand: null,
    buildCommand: null,
    runtime: { kind: "node", exec: ["node", "server.js"], writablePaths: [], healthPath: "/" },
    domains: [`mail${n}.internal`],
    memoryMb: 512,
    autoDeploy: true,
  });
const move = (p: ReturnType<typeof project>) => moveProject(p, NEW, () => {});

beforeEach(() => {
  calls.length = 0;
  order.length = 0;
  deployStatus = "ready";
  answer = (action) => (action === "service.status" ? { postgres: {}, installed: {} } : action === "app.create" ? { created: true } : action === "backup.snapshot" ? { file: "snap.tar.gz" } : {});
});

describe("moveProject", () => {
  it("copies the data, with Postgres as plain SQL, before the app is deployed there", async () => {
    const p = project();
    await move(p);
    expect(order).toEqual(["service.status", "app.create", "service.install", "postgres.add", "backup.snapshot", "backup.restore", "backup.discard", "deploy"]);
    expect(calls.find((c) => c.action === "backup.snapshot")).toMatchObject({ params: { slug: p.slug, portable: true }, server: null });
    expect(calls.find((c) => c.action === "backup.restore")!.server).toBe(NEW);
    expect(getProject(p.id)!.serverId).toBe(NEW);
    expect(movedFrom(p.id)).toBeNull();
  });

  it("removes the new copy and changes nothing when the data doesn't load there", async () => {
    const p = project();
    const base = answer;
    answer = (action, params) => (action === "backup.restore" ? new Error("p.tar.gz was not restored: loading its Postgres dump failed") : base(action, params));
    await expect(move(p)).rejects.toThrow(/loading its Postgres dump failed\. Nothing was changed: it's still on its old server/);
    expect(order).not.toContain("deploy");
    expect(calls.find((c) => c.action === "app.delete")).toMatchObject({ params: { slug: p.slug, keepData: false }, server: NEW });
    expect(getProject(p.id)!.serverId).toBeNull();
    expect(movedFrom(p.id)).toBeUndefined();
  });

  it("never touches an app of that name already on the new server", async () => {
    const p = project();
    const base = answer;
    answer = (action, params) => (action === "app.create" ? { created: false } : base(action, params));
    await expect(move(p)).rejects.toThrow(/already has an app called/);
    expect(order).toEqual(["service.status", "app.create"]);
  });

  it("goes back to the old server and removes the new copy when the deploy fails", async () => {
    const p = project();
    deployStatus = "failed";
    await expect(move(p)).rejects.toThrow(/the deploy there failed: exit code 1/);
    expect(order.slice(-2)).toEqual(["deploy", "app.delete"]);
    expect(getProject(p.id)!.serverId).toBeNull();
    expect(movedFrom(p.id)).toBeUndefined();
  });
});
