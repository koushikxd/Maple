import { getLLMText } from "@/lib/llm";
import { source } from "@/lib/source";

export const revalidate = false;

export const GET = async (): Promise<Response> => {
  const pages = await Promise.all(source.getPages().map(getLLMText));

  return new Response(pages.join("\n\n"), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
    },
  });
};
