import { describe, expect, it } from "vitest";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { requireProject, requireUser } from "../access/auth.access";
import { toConnectionView, toProjectView } from "../access/view.access";
import { list as listConnections } from "../connections";
import { create as createProject, list as listProjects } from "../projects";
import { listRecent } from "../runs";

type UserDoc = Doc<"users">;
type ProjectDoc = Doc<"projects">;
type ConnectionDoc = Doc<"connections">;
type RunDoc = Doc<"runs">;

type DbDoc = UserDoc | ProjectDoc | ConnectionDoc | RunDoc;

type TableDoc<T extends TableNames> = Extract<DbDoc, { _id: Id<T> }>;

type QueryCall = {
  table: TableNames;
  index?: string;
  filters: Record<string, unknown>;
  order?: "asc" | "desc";
  limit?: number;
  mode?: "unique" | "take";
};

type Identity = {
  issuer: string;
  subject: string;
  tokenIdentifier: string;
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
};

type TestCtx = {
  auth: {
    getUserIdentity: () => Promise<Identity | null>;
  };
  db: TestDb;
};

type AccessTestCtx = Pick<QueryCtx, "auth" | "db">;

type Seed = {
  identity: Identity | null;
  users: UserDoc[];
  projects: ProjectDoc[];
  connections?: ConnectionDoc[];
  runs?: RunDoc[];
};

const ids = {
  owner: "users:owner" as Id<"users">,
  other: "users:other" as Id<"users">,
  project: "projects:owned" as Id<"projects">,
  otherProject: "projects:other" as Id<"projects">,
  connection: "connections:owned" as Id<"connections">,
  run: "runs:owned" as Id<"runs">,
};

const CREATED_PROJECT_ID = /^projects:created-/;

const users = {
  owner: {
    _id: ids.owner,
    _creationTime: 1,
    authId: "auth-owner",
    email: "owner@example.test",
    updatedAt: 1,
  },
  other: {
    _id: ids.other,
    _creationTime: 1,
    authId: "auth-other",
    email: "other@example.test",
    updatedAt: 1,
  },
} satisfies Record<string, UserDoc>;

const projects = {
  owned: {
    _id: ids.project,
    _creationTime: 1,
    userId: ids.owner,
    name: "Owned",
    slug: "owned",
    updatedAt: 1,
  },
  other: {
    _id: ids.otherProject,
    _creationTime: 1,
    userId: ids.other,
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
    ...seed.users,
    ...seed.projects,
    ...(seed.connections ?? []),
    ...(seed.runs ?? []),
  ] as DbDoc[];

const getIdentity = (subject: string): Identity => ({
  issuer: "better-auth",
  subject,
  tokenIdentifier: `better-auth|${subject}`,
});

const getCtx = (seed: Seed) => {
  const calls: QueryCall[] = [];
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
  };

  const ctx: TestCtx = {
    auth: {
      getUserIdentity: () => Promise.resolve(seed.identity),
    },
    db,
  };

  return { calls, ctx };
};

const asHandler = <Args, Result>(fn: unknown) => fn as Handler<Args, Result>;

const asAccessCtx = (ctx: TestCtx) => ctx as unknown as AccessTestCtx;

describe("access helpers", () => {
  it("rejects unauthenticated access", async () => {
    const { ctx } = getCtx({
      identity: null,
      users: [users.owner],
      projects: [projects.owned],
    });

    await expect(requireUser(asAccessCtx(ctx))).rejects.toThrow(
      "Not authenticated"
    );
  });

  it("accepts an authenticated project owner", async () => {
    const { ctx } = getCtx({
      identity: getIdentity("auth-owner"),
      users: [users.owner],
      projects: [projects.owned],
    });

    await expect(
      requireProject(asAccessCtx(ctx), ids.project)
    ).resolves.toMatchObject({
      authId: "auth-owner",
      user: users.owner,
      project: projects.owned,
    });
  });

  it("rejects authenticated non-owner project access", async () => {
    const { ctx } = getCtx({
      identity: getIdentity("auth-other"),
      users: [users.owner, users.other],
      projects: [projects.owned],
    });

    await expect(requireProject(asAccessCtx(ctx), ids.project)).rejects.toThrow(
      "Unauthorized"
    );
  });
});

describe("public product functions", () => {
  it("lists only the current user's projects through users.by_authId and projects.by_userId", async () => {
    const { calls, ctx } = getCtx({
      identity: getIdentity("auth-owner"),
      users: [users.owner, users.other],
      projects: [projects.owned, projects.other],
    });
    const query = asHandler<ProjectListArgs, ProjectListResult>(listProjects);
    const result = await query._handler(ctx, {});

    expect(result).toEqual([toProjectView(projects.owned)]);
    expect(calls).toMatchObject([
      {
        table: "users",
        index: "by_authId",
        filters: { authId: "auth-owner" },
        mode: "unique",
      },
      {
        table: "projects",
        index: "by_userId",
        filters: { userId: ids.owner },
        mode: "take",
        limit: 20,
      },
    ]);
  });

  it("rejects a public project query for another user's project before reading runs", async () => {
    const { calls, ctx } = getCtx({
      identity: getIdentity("auth-other"),
      users: [users.owner, users.other],
      projects: [projects.owned],
      runs: [run],
    });
    const query = asHandler<ProjectScopedArgs, RunsResult>(listRecent);

    await expect(
      query._handler(ctx, { projectId: ids.project })
    ).rejects.toThrow("Unauthorized");
    expect(calls.map((call) => call.table)).toEqual(["users"]);
  });

  it("uses verified project ownership before indexed run reads", async () => {
    const { calls, ctx } = getCtx({
      identity: getIdentity("auth-owner"),
      users: [users.owner],
      projects: [projects.owned],
      runs: [run],
    });
    const query = asHandler<ProjectScopedArgs, RunsResult>(listRecent);
    const result = await query._handler(ctx, { projectId: ids.project });

    expect(result).toEqual([run]);
    expect(calls).toMatchObject([
      {
        table: "users",
        index: "by_authId",
        filters: { authId: "auth-owner" },
        mode: "unique",
      },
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
      identity: getIdentity("auth-owner"),
      users: [users.owner],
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

  it("creates projects only for the authenticated app user", async () => {
    const { calls, ctx } = getCtx({
      identity: getIdentity("auth-owner"),
      users: [users.owner],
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
    expect(calls).toMatchObject([
      {
        table: "users",
        index: "by_authId",
        filters: { authId: "auth-owner" },
        mode: "unique",
      },
      {
        table: "projects",
        index: "by_userId_slug",
        filters: { userId: ids.owner, slug: "created" },
        mode: "unique",
      },
    ]);
  });
});
