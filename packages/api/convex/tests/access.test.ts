import { describe, expect, it } from "vitest";
import { api, components } from "@/_generated/api";
import {
  createTest,
  getDoc,
  seedConnection,
  seedProject,
  seedRun,
  seedUser,
} from "./harness.helper";

describe("Better Auth access", () => {
  it("rejects product reads without a Better Auth session", async () => {
    const t = createTest();
    const { user } = await seedUser(t);
    const projectId = await seedProject(t, user._id);

    await expect(t.query(api.projects.get, { projectId })).rejects.toThrow(
      "Not authenticated"
    );
  });

  it("keeps project ownership on the Better Auth user id when emails change", async () => {
    const t = createTest();
    const owner = await seedUser(t, { email: "owner@example.test" });
    const other = await seedUser(t, { email: "other@example.test" });
    const projectId = await seedProject(t, owner.user._id);

    await t.mutation(components.auth.adapter.updateOne, {
      input: {
        model: "user",
        where: [{ field: "_id", value: owner.user._id }],
        update: { email: "renamed@example.test" },
      },
    });
    await t.mutation(components.auth.adapter.updateOne, {
      input: {
        model: "user",
        where: [{ field: "_id", value: other.user._id }],
        update: { email: "owner@example.test" },
      },
    });

    await expect(
      owner.client.query(api.projects.get, { projectId })
    ).resolves.toMatchObject({
      _id: projectId,
      name: "Owned",
    });
    await expect(
      other.client.query(api.projects.get, { projectId })
    ).rejects.toThrow("Unauthorized");
  });

  it("creates projects for the authenticated Better Auth user", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await client.mutation(api.projects.create, {
      name: "Created",
      slug: "created",
    });
    const stored = await getDoc(client, projectId);

    expect(stored).toMatchObject({
      userId: user._id,
      name: "Created",
      slug: "created",
    });
    await expect(client.query(api.projects.list, {})).resolves.toEqual([
      expect.objectContaining({
        _id: projectId,
        name: "Created",
        slug: "created",
      }),
    ]);
  });

  it("rejects duplicate project slugs for the same owner", async () => {
    const t = createTest();
    const { client } = await seedUser(t);

    await client.mutation(api.projects.create, {
      name: "One",
      slug: "same",
    });
    await expect(
      client.mutation(api.projects.create, {
        name: "Two",
        slug: "same",
      })
    ).rejects.toThrow("Project slug already exists");
  });

  it("allows the same project slug for different owners", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const other = await seedUser(t, { email: "other@example.test" });

    const ownerProjectId = await owner.client.mutation(api.projects.create, {
      name: "Owner",
      slug: "same",
    });
    const otherProjectId = await other.client.mutation(api.projects.create, {
      name: "Other",
      slug: "same",
    });

    expect(ownerProjectId).not.toBe(otherProjectId);
    await expect(owner.client.query(api.projects.list, {})).resolves.toEqual([
      expect.objectContaining({ _id: ownerProjectId, slug: "same" }),
    ]);
    await expect(other.client.query(api.projects.list, {})).resolves.toEqual([
      expect.objectContaining({ _id: otherProjectId, slug: "same" }),
    ]);
  });

  it("rejects archived project reads for unauthenticated callers", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);

    await client.mutation(api.projects.archive, { projectId });
    await expect(t.query(api.projects.get, { projectId })).rejects.toThrow(
      "Not authenticated"
    );
  });
});

describe("public product functions", () => {
  it("lists only the authenticated Better Auth user's projects", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const other = await seedUser(t, { email: "other@example.test" });
    const ownerProjectId = await seedProject(owner.client, owner.user._id);

    await seedProject(other.client, other.user._id, {
      name: "Other",
      slug: "other",
    });

    await expect(owner.client.query(api.projects.list, {})).resolves.toEqual([
      expect.objectContaining({
        _id: ownerProjectId,
        name: "Owned",
      }),
    ]);
  });

  it("rejects another user's project before exposing runs", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const other = await seedUser(t, { email: "other@example.test" });
    const projectId = await seedProject(owner.client, owner.user._id);

    await seedRun(owner.client, projectId);

    await expect(
      other.client.query(api.runs.listRecent, { projectId })
    ).rejects.toThrow("Unauthorized");
  });

  it("returns recent runs only after verified project ownership", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const oldRun = await seedRun(client, projectId, {
      name: "Older",
      startedAt: 10,
    });
    const newRun = await seedRun(client, projectId, {
      name: "Newer",
      startedAt: 20,
    });

    await expect(
      client.query(api.runs.listRecent, { projectId })
    ).resolves.toEqual([
      expect.objectContaining({ _id: newRun, name: "Newer" }),
      expect.objectContaining({ _id: oldRun, name: "Older" }),
    ]);
  });

  it("redacts project ownership and secret values from public projections", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const connectionId = await seedConnection(client, projectId, {
      config: {
        kind: "prometheus",
        endpoint: "https://metrics.example.test",
      },
    });

    const projects = await client.query(api.projects.list, {});
    const connections = await client.query(api.connections.list, { projectId });

    expect(projects[0]).not.toHaveProperty("userId");
    expect(connections).toEqual([
      expect.objectContaining({
        _id: connectionId,
        projectId,
        kind: "prometheus",
      }),
    ]);
    expect(connections[0]).not.toHaveProperty("token");
    expect(connections[0]).not.toHaveProperty("password");
    expect(connections[0]).not.toHaveProperty("headerValue");
  });
});
