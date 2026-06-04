import { notFound } from "next/navigation";

import { getLLMText } from "@/lib/llm";
import { source } from "@/lib/source";

export const revalidate = false;

export const GET = async (
  _req: Request,
  ctx: RouteContext<"/llms.mdx/docs/[[...slug]]">
): Promise<Response> => {
  const { slug } = await ctx.params;
  const page = source.getPage(slug);
  if (!page) notFound();

  return new Response(await getLLMText(page), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
    },
  });
};

export const generateStaticParams = () => source.generateParams();
