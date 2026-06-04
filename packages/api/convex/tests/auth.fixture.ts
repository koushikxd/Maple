export type AuthWhere = {
  field: string;
  operator?: "gt";
  value: unknown;
};

export type AuthQueryArgs = {
  model: string;
  where?: AuthWhere[];
};

export type AuthIdentity = {
  issuer: string;
  subject: string;
  tokenIdentifier: string;
  sessionId?: string;
  email?: string;
};

export type AuthUser = {
  _id: string;
  _creationTime: number;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: number;
  updatedAt: number;
};

export type AuthSession = {
  _id: string;
  _creationTime: number;
  expiresAt: number;
  token: string;
  createdAt: number;
  updatedAt: number;
  userId: string;
};

export type AuthDoc = AuthUser | AuthSession;

export type AuthSeed = {
  authUsers?: AuthUser[];
  authSessions?: AuthSession[];
};

export const AUTH_OWNER_ID = "auth-owner";
export const AUTH_OTHER_ID = "auth-other";
export const OWNER_SESSION_ID = "session-owner";
export const OTHER_SESSION_ID = "session-other";

export const ownerAuth = {
  _id: AUTH_OWNER_ID,
  _creationTime: 1,
  name: "Owner",
  email: "owner@example.test",
  emailVerified: true,
  createdAt: 1,
  updatedAt: 1,
} satisfies AuthUser;

export const otherAuth = {
  _id: AUTH_OTHER_ID,
  _creationTime: 1,
  name: "Other",
  email: "other@example.test",
  emailVerified: true,
  createdAt: 1,
  updatedAt: 1,
} satisfies AuthUser;

export const ownerSession = {
  _id: OWNER_SESSION_ID,
  _creationTime: 1,
  expiresAt: Date.now() + 60_000,
  token: "owner-token",
  createdAt: 1,
  updatedAt: 1,
  userId: AUTH_OWNER_ID,
} satisfies AuthSession;

export const otherSession = {
  _id: OTHER_SESSION_ID,
  _creationTime: 1,
  expiresAt: Date.now() + 60_000,
  token: "other-token",
  createdAt: 1,
  updatedAt: 1,
  userId: AUTH_OTHER_ID,
} satisfies AuthSession;

export const getIdentity = (
  subject = AUTH_OWNER_ID,
  sessionId = OWNER_SESSION_ID
): AuthIdentity => ({
  issuer: "better-auth",
  subject,
  sessionId,
  tokenIdentifier: `better-auth|${subject}`,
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

export const getAuthDoc = (seed: AuthSeed, args: AuthQueryArgs) => {
  if (args.model === "session") {
    const docs = seed.authSessions ?? [ownerSession, otherSession];

    return docs.find((doc) => authMatches(doc, args.where ?? [])) ?? null;
  }

  if (args.model === "user") {
    const docs = seed.authUsers ?? [ownerAuth, otherAuth];

    return docs.find((doc) => authMatches(doc, args.where ?? [])) ?? null;
  }

  return null;
};
