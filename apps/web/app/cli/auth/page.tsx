import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  generateCliToken,
  getCliAuthRedirect,
  getCliCallbackUrl,
  getCliErrorUrl,
} from "@/lib/cli/auth";

type PageProps = {
  readonly searchParams: Promise<{
    readonly callback?: string;
    readonly state?: string;
  }>;
};

const Page = async ({ searchParams }: PageProps) => {
  const params = await searchParams;
  const hdrs = await headers();
  const result = getCliAuthRedirect({
    callback: params.callback ?? null,
    state: params.state ?? null,
  });

  if (result.ok) {
    const origin = `${hdrs.get("x-forwarded-proto") ?? "http"}://${hdrs.get("host") ?? "localhost:3000"}`;
    const token = await generateCliToken(origin, hdrs.get("cookie"));
    if (token.ok) {
      redirect(
        getCliCallbackUrl(result.url, params.state ?? "", token.token, origin)
      );
    }
    redirect(getCliErrorUrl(result.url, params.state ?? "", token.message));
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 px-6">
      <h1 className="font-semibold text-2xl">Maple CLI Login</h1>
      <p className="text-muted-foreground text-sm">{result.message}</p>
    </main>
  );
};

export default Page;
