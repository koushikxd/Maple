import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Doc, Id, TableNames } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";
import {
  requireProject,
  requireProjectForAuth,
  requireUser,
} from "@/access/auth.access";
import { toConnectionView, toProjectView } from "@/access/view.access";
import { list as listConnections } from "@/connections";
import { create as createProject, list as listProjects } from "@/projects";
import { listRecent } from "@/runs";

type ProjectDoc = Doc<"projects">;
type ConnectionDoc = Doc<"connections">;
type RunDoc = Doc<"runs">;

type DbDoc = ProjectDoc | ConnectionDoc | RunDoc;

type TableDoc<T extends TableNames> = Extract<DbDoc, { _id: Id<T> }>;

type QueryCall = {
  table: TableNames;
  index?: string;
  filters: Record<string, unknown>;
  order?: "asc" | "desc";
  limit?: number;
  mode?: "unique" | "take";
};

type AuthQueryCall = {
  model: string;
  where: AuthWhere[];
};

type Identity = {
  issuer: string;
  subject: string;
  tokenIdentifier: string;
  sessionId?: string;
  email?: string;
};

type AuthWhere = {
  field: string;
  operator?: "gt";
  value: unknown;
};

type AuthQueryArgs = {
  model: string;
  where?: AuthWhere[];
};

type AuthUser = {
  _id: string;
  _creationTime: number;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: number;
  updatedAt: number;
};

type AuthSession = {
  _id: string;
  _creationTime: number;
  expiresAt: number;
  token: string;
  createdAt: number;
  updatedAt: number;
  userId: string;
};

type AuthDoc = AuthUser | AuthSession;

type FilterBuilder = {
  eq: (field: string, value: unknown) => FilterBuilder;
};

type QueryBuilder<T extends TableNames> = {
  withIndex: (
    index: string,
    filter: (q: FilterBuilder) => FilterBuilder
  ) => QueryBuilder<T>;
  order: (direction: "asc" | "desc") => QueryBuilder<T>;
  unique: () => Promise<TableDoc<T> | null>;
  take: (limit: number) => Promise<TableDoc<T>[]>;
};

type TestDb = {
  get: <T extends TableNames>(id: Id<T>) => Promise<TableDoc<T> | null>;
  query: <T extends TableNames>(table: T) => QueryBuilder<T>;
  insert: <T extends TableNames>(
    table: T,
    value: Omit<TableDoc<T>, "_id" | "_creationTime">
  ) => Promise<Id<T>>;
  patch: <T extends TableNames>(
    id: Id<T>,
    value: Partial<Omit<TableDoc<T>, "_id" | "_creationTime">>
  ) => Promise<void>;
};

type TestCtx = {
  auth: {
    getUserIdentity: () => Promise<Identity | null>;
  };
  db: TestDb;
  runQuery: (
    reference: unknown,
    args: AuthQueryArgs
  ) => Promise<AuthDoc | null>;
};

type AccessTestCtx = MutationCtx | QueryCtx;

type Seed = {
  identity: Identity | null;
  authUsers: AuthUser[];
  authSessions: AuthSession[];
  projects: ProjectDoc[];
  connections?: ConnectionDoc[];
  runs?: RunDoc[];
};

type Handler<Args, Result> = {
  _handler: (ctx: TestCtx, args: Args) => Promise<Result>;
};

type ProjectListArgs = Record<string, never>;

type ProjectCreateArgs = {
  name: string;
  slug: string;
};

type ProjectListResult = ReturnType<typeof toProjectView>[];

type ProjectCreateResult = Id<"projects">;

type ProjectScopedArgs = {
  projectId: Id<"projects">;
};

type RunsResult = RunDoc[];

type ConnectionsResult = ReturnType<typeof toConnectionView>[];

const AUTH_OWNER_ID = "auth-owner";
const AUTH_OTHER_ID = "auth-other";
const OWNER_SESSION_ID = "session-owner";
const OTHER_SESSION_ID = "session-other";

const ids = {
  project: "projects:owned" as Id<"projects">,
  otherProject: "projects:other" as Id<"projects">,
  connection: "connections:owned" as Id<"connections">,
  run: "runs:owned" as Id<"runs">,
};

const CREATED_PROJECT_ID = /^projects:created-/;

const ownerAuth = {
  _id: AUTH_OWNER_ID,
  _creationTime: 1,
  name: "Owner",
  email: "owner@example.test",
  emailVerified: true,
  createdAt: 1,
  updatedAt: 1,
} satisfies AuthUser;

const otherAuth = {
  _id: AUTH_OTHER_ID,
  _creationTime: 1,
  name: "Other",
  email: "other@example.test",
  emailVerified: true,
  createdAt: 1,
  updatedAt: 1,
} satisfies AuthUser;

const ownerSession = {
  _id: OWNER_SESSION_ID,
  _creationTime: 1,
  expiresAt: Date.now() + 60_000,
  token: "owner-token",
  createdAt: 1,
  updatedAt: 1,
  userId: AUTH_OWNER_ID,
} satisfies AuthSession;

const otherSession = {
  _id: OTHER_SESSION_ID,
  _creationTime: 1,
  expiresAt: Date.now() + 60_000,
  token: "other-token",
  createdAt: 1,
  updatedAt: 1,
  userId: AUTH_OTHER_ID,
} satisfies AuthSession;

const projects = {
  owned: {
    _id: ids.project,
    _creationTime: 1,
    userId: AUTH_OWNER_ID,
    name: "Owned",
    slug: "owned",
    updatedAt: 1,
  },
  other: {
    _id: ids.otherProject,
    _creationTime: 1,
    userId: AUTH_OTHER_ID,
    name: "Other",
    slug: "other",
    updatedAt: 1,
  },
} satisfies Record<string, ProjectDoc>;

const connection = {
  _id: ids.connection,
  _creationTime: 1,
  projectId: ids.project,
  kind: "prometheus",
  name: "Prometheus",
  status: "active",
  config: {
    kind: "prometheus",
    endpoint: "https://metrics.example.test",
  },
  updatedAt: 1,
} satisfies ConnectionDoc;

const run = {
  _id: ids.run,
  _creationTime: 1,
  projectId: ids.project,
  source: "k6",
  name: "Owned run",
  status: "ready",
  startedAt: 10,
  endedAt: 20,
  summary: {
    durationMs: 10,
    requestCount: 100,
    errorRate: 0,
  },
  updatedAt: 1,
} satisfies RunDoc;

const getTableId = (doc: DbDoc) => doc._id.split(":")[0];

const matches = (doc: DbDoc, filters: Record<string, unknown>) =>
  Object.entries(filters).every(([field, value]) => {
    if (!(field in doc)) {
      return false;
    }

    return doc[field as keyof DbDoc] === value;
  });

const getStore = (seed: Seed) =>
  [
    ...seed.projects,
    ...(seed.connections ?? []),
    ...(seed.runs ?? []),
  ] as DbDoc[];

const getIdentity = (
  subject = AUTH_OWNER_ID,
  sessionId = OWNER_SESSION_ID
): Identity => ({
  issuer: "better-auth",
  subject,
  sessionId,
  tokenIdentifier: `better-auth|${subject}`,
});

const getAuthSeed = (identity = getIdentity()): Seed => ({
  identity,
  authUsers: [ownerAuth, otherAuth],
  authSessions: [ownerSession, otherSession],
  projects: [projects.owned, projects.other],
});

const authMatches = (doc: AuthDoc, where: AuthWhere[]) =>
  where.every((filter) => {
    const value = doc[filter.field as keyof AuthDoc];

    if (filter.operator === "gt") {
      return (
        typeof value === "number" &&
        typeof filter.value === "number" &&
        value > filter.value
      );
    }

    return value === filter.value;
  });

const getAuthDoc = (seed: Seed, args: AuthQueryArgs) => {
  if (args.model === "session") {
    return (
      seed.authSessions.find((doc) => authMatches(doc, args.where ?? [])) ??
      null
    );
  }

  if (args.model === "user") {
    return (
      seed.authUsers.find((doc) => authMatches(doc, args.where ?? [])) ?? null
    );
  }

  return null;
};

const getCtx = (seed: Seed) => {
  const calls: QueryCall[] = [];
  const authCalls: AuthQueryCall[] = [];
  const store = getStore(seed);

  const getQuery = <T extends TableNames>(table: T): QueryBuilder<T> => {
    const call: QueryCall = {
      table,
      filters: {},
    };
    calls.push(call);

    const query: QueryBuilder<T> = {
      withIndex: (index, filter) => {
        call.index = index;
        const filterBuilder: FilterBuilder = {
          eq: (field, value) => {
            call.filters[field] = value;

            return filterBuilder;
          },
        };

        filter(filterBuilder);

        return query;
      },
      order: (direction) => {
        call.order = direction;

        return query;
      },
      unique: () => {
        call.mode = "unique";

        return Promise.resolve(
          (store.find(
            (doc) => getTableId(doc) === table && matches(doc, call.filters)
          ) ?? null) as TableDoc<T> | null
        );
      },
      take: (limit) => {
        call.mode = "take";
        call.limit = limit;

        const docs = store.filter(
          (doc) => getTableId(doc) === table && matches(doc, call.filters)
        );

        if (table === "runs" && call.order === "desc") {
          docs.sort((left, right) => {
            if (!("startedAt" in left && "startedAt" in right)) {
              return 0;
            }

            return right.startedAt - left.startedAt;
          });
        }

        return Promise.resolve(docs.slice(0, limit) as TableDoc<T>[]);
      },
    };

    return query;
  };

  const db: TestDb = {
    get: (id) =>
      Promise.resolve(
        (store.find((doc) => doc._id === id) ?? null) as TableDoc<
          typeof id extends Id<infer T> ? T : never
        > | null
      ),
    query: (table) => getQuery(table),
    insert: (table, value) => {
      const id = `${table}:created-${store.length}` as Id<typeof table>;
      store.push({
        ...value,
        _id: id,
        _creationTime: 100,
      } as TableDoc<typeof table>);

      return Promise.resolve(id);
    },
    patch: (id, value) => {
      const index = store.findIndex((doc) => doc._id === id);

      if (index >= 0) {
        store[index] = { ...store[index], ...value } as DbDoc;
      }

      return Promise.resolve();
    },
  };

  const ctx: TestCtx = {
    auth: {
      getUserIdentity: () => Promise.resolve(seed.identity),
    },
    db,
    runQuery: (_reference, args) => {
      authCalls.push({
        model: args.model,
        where: args.where ?? [],
      });

      return Promise.resolve(getAuthDoc(seed, args));
    },
  };

  return { authCalls, calls, ctx, store };
};

const asHandler = <Args, Result>(fn: unknown) => fn as Handler<Args, Result>;

const asAccessCtx = (ctx: TestCtx) => ctx as unknown as AccessTestCtx;

const readConvexFile = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

describe("Better Auth component access", () => {
  it("rejects missing Better Auth sessions", async () => {
    const { ctx } = getCtx({
      identity: null,
      authUsers: [ownerAuth],
      authSessions: [ownerSession],
      projects: [projects.owned],
    });

    await expect(requireUser(asAccessCtx(ctx))).rejects.toThrow(
      "Not authenticated"
    );
  });

  it("resolves the authenticated user through the component boundary", async () => {
    const { authCalls, calls, ctx } = getCtx(getAuthSeed());

    await expect(requireUser(asAccessCtx(ctx))).resolves.toMatchObject({
      authId: AUTH_OWNER_ID,
      user: ownerAuth,
    });
    expect(authCalls).toMatchObject([
      {
        model: "session",
        where: expect.arrayContaining([
          expect.objectContaining({ field: "_id", value: OWNER_SESSION_ID }),
          expect.objectContaining({ field: "expiresAt", operator: "gt" }),
        ]),
      },
      {
        model: "user",
        where: [{ field: "_id", value: AUTH_OWNER_ID }],
      },
    ]);
    expect(calls).toEqual([]);
  });

  it("creates projects for an authenticated Better Auth user without users.sync", async () => {
    const { authCalls, calls, ctx, store } = getCtx({
      identity: getIdentity(),
      authUsers: [ownerAuth],
      authSessions: [ownerSession],
      projects: [],
    });
    const mutation = asHandler<ProjectCreateArgs, ProjectCreateResult>(
      createProject
    );
    const projectId = await mutation._handler(ctx, {
      name: "Created",
      slug: "created",
    });

    expect(projectId).toMatch(CREATED_PROJECT_ID);
    expect(store).toContainEqual(
      expect.objectContaining({
        _id: projectId,
        userId: AUTH_OWNER_ID,
        name: "Created",
        slug: "created",
      })
    );
    expect(authCalls.map((call) => call.model)).toEqual(["session", "user"]);
    expect(calls).toMatchObject([
      {
        table: "projects",
        index: "by_userId_slug",
        filters: { userId: AUTH_OWNER_ID, slug: "created" },
        mode: "unique",
      },
    ]);
  });

  it("rejects internal project access for unknown Better Auth users", async () => {
    const { ctx } = getCtx({
      identity: getIdentity(),
      authUsers: [ownerAuth],
      authSessions: [ownerSession],
      projects: [projects.owned],
    });

    await expect(
      requireProjectForAuth(
        asAccessCtx(ctx) as MutationCtx,
        ids.project,
        "missing-auth-user"
      )
    ).rejects.toThrow("Unauthorized");
  });

  it("does not create duplicate owner mappings for repeated project creation", async () => {
    const seed = {
      identity: getIdentity(),
      authUsers: [ownerAuth],
      authSessions: [ownerSession],
      projects: [],
    };
    const { ctx, store } = getCtx(seed);
    const mutation = asHandler<ProjectCreateArgs, ProjectCreateResult>(
      createProject
    );

    await mutation._handler(ctx, { name: "One", slug: "one" });
    await mutation._handler(ctx, { name: "Two", slug: "two" });

    expect(store).toEqual([
      expect.objectContaining({ slug: "one", userId: AUTH_OWNER_ID }),
      expect.objectContaining({ slug: "two", userId: AUTH_OWNER_ID }),
    ]);
    expect(seed.authUsers).toEqual([ownerAuth]);
  });

  it("rejects authenticated non-owner project access", async () => {
    const { ctx } = getCtx(
      getAuthSeed(getIdentity(AUTH_OTHER_ID, OTHER_SESSION_ID))
    );

    await expect(requireProject(asAccessCtx(ctx), ids.project)).rejects.toThrow(
      "Unauthorized"
    );
  });

  it("keeps ownership on the Better Auth user id when emails change", async () => {
    const renamedOwner = {
      ...ownerAuth,
      email: "renamed@example.test",
    } satisfies AuthUser;
    const matchingEmailOther = {
      ...otherAuth,
      email: ownerAuth.email,
    } satisfies AuthUser;
    const ownerCtx = getCtx({
      identity: getIdentity(),
      authUsers: [renamedOwner, matchingEmailOther],
      authSessions: [ownerSession, otherSession],
      projects: [projects.owned],
    }).ctx;
    const otherCtx = getCtx({
      identity: getIdentity(AUTH_OTHER_ID, OTHER_SESSION_ID),
      authUsers: [renamedOwner, matchingEmailOther],
      authSessions: [ownerSession, otherSession],
      projects: [projects.owned],
    }).ctx;

    await expect(
      requireProject(asAccessCtx(ownerCtx), ids.project)
    ).resolves.toMatchObject({
      authId: AUTH_OWNER_ID,
      project: projects.owned,
      user: renamedOwner,
    });
    await expect(
      requireProject(asAccessCtx(otherCtx), ids.project)
    ).rejects.toThrow("Unauthorized");
  });

  it("does not expose the old users.sync route", () => {
    expect(existsSync(new URL("../users.ts", import.meta.url))).toBe(false);
    expect(readConvexFile("../projects.ts")).not.toContain("syncUser");
    expect(readConvexFile("../access/auth.access.ts")).not.toContain(
      "syncUser"
    );
  });

  it("wires the Better Auth Convex component files required by the docs", () => {
    expect(readConvexFile("../auth.config.ts")).toContain(
      "getAuthConfigProvider()"
    );
    expect(readConvexFile("../convex.config.ts")).toContain("app.use(auth)");
    expect(readConvexFile("../auth/convex.config.ts")).toContain(
      'defineComponent("auth")'
    );
    expect(readConvexFile("../auth/auth.ts")).toContain("components.auth");
    expect(readConvexFile("../auth/adapter.ts")).toContain(
      "createApi(schema, createAuthOptions)"
    );
    expect(readConvexFile("../auth/auth.ts")).toContain(
      "convex({ authConfig })"
    );
    expect(readConvexFile("../http.ts")).toContain(
      "authComponent.registerRoutes(http, createAuth)"
    );
  });
});

describe("public product functions", () => {
  it("lists only the current Better Auth user's projects", async () => {
    const { calls, ctx } = getCtx(getAuthSeed());
    const query = asHandler<ProjectListArgs, ProjectListResult>(listProjects);
    const result = await query._handler(ctx, {});

    expect(result).toEqual([toProjectView(projects.owned)]);
    expect(calls).toMatchObject([
      {
        table: "projects",
        index: "by_userId",
        filters: { userId: AUTH_OWNER_ID },
        mode: "take",
        limit: 20,
      },
    ]);
  });

  it("rejects another user's project before reading runs", async () => {
    const { calls, ctx } = getCtx({
      ...getAuthSeed(getIdentity(AUTH_OTHER_ID, OTHER_SESSION_ID)),
      projects: [projects.owned],
      runs: [run],
    });
    const query = asHandler<ProjectScopedArgs, RunsResult>(listRecent);

    await expect(
      query._handler(ctx, { projectId: ids.project })
    ).rejects.toThrow("Unauthorized");
    expect(calls.some((call) => call.table === "runs")).toBe(false);
  });

  it("uses verified project ownership before indexed run reads", async () => {
    const { calls, ctx } = getCtx({
      ...getAuthSeed(),
      projects: [projects.owned],
      runs: [run],
    });
    const query = asHandler<ProjectScopedArgs, RunsResult>(listRecent);
    const result = await query._handler(ctx, { projectId: ids.project });

    expect(result).toEqual([run]);
    expect(calls).toMatchObject([
      {
        table: "runs",
        index: "by_projectId_startedAt",
        filters: { projectId: ids.project },
        order: "desc",
        mode: "take",
        limit: 20,
      },
    ]);
  });

  it("redacts public project and connection projections", async () => {
    const { ctx } = getCtx({
      ...getAuthSeed(),
      projects: [projects.owned],
      connections: [connection],
    });
    const projectsQuery = asHandler<ProjectListArgs, ProjectListResult>(
      listProjects
    );
    const connectionsQuery = asHandler<ProjectScopedArgs, ConnectionsResult>(
      listConnections
    );
    const projectResult = await projectsQuery._handler(ctx, {});
    const connectionResult = await connectionsQuery._handler(ctx, {
      projectId: ids.project,
    });

    expect(projectResult[0]).not.toHaveProperty("userId");
    expect(connectionResult[0]).toEqual(toConnectionView(connection));
    expect(connectionResult[0]).not.toHaveProperty("token");
    expect(connectionResult[0]).not.toHaveProperty("password");
    expect(connectionResult[0]).not.toHaveProperty("headerValue");
  });
});
