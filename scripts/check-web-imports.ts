import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import ts from "typescript";

type Finding = {
  file: string;
  specifier: string;
};

const ROOT = new URL("..", import.meta.url).pathname;
const WEB_ROOT = join(ROOT, "apps/web");
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx"]);
const IGNORED_DIRS = new Set([".next", ".turbo", "node_modules"]);
const ALLOWED_API_IMPORTS = new Set([
  "@workspace/api/api",
  "@workspace/api/model",
]);

const hasSourceExtension = (file: string) =>
  [...SOURCE_EXTENSIONS].some((extension) => file.endsWith(extension));

const getFiles = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) {
        return IGNORED_DIRS.has(entry.name) ? [] : await getFiles(path);
      }

      return entry.isFile() && hasSourceExtension(entry.name) ? [path] : [];
    })
  );

  return nested.flat();
};

const getModuleSpecifiers = (source: ts.SourceFile) => {
  const specifiers: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }

    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [argument] = node.arguments;

      if (argument && ts.isStringLiteral(argument)) {
        specifiers.push(argument.text);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(source);

  return specifiers;
};

const isForbiddenSpecifier = (specifier: string) => {
  if (specifier.startsWith("@workspace/api/")) {
    return !ALLOWED_API_IMPORTS.has(specifier);
  }

  if (
    specifier.includes("packages/api/convex") ||
    specifier.includes("convex/_generated") ||
    specifier.includes("/convex/")
  ) {
    return true;
  }

  return false;
};

const main = async () => {
  const files = await getFiles(WEB_ROOT);
  const findings: Finding[] = [];

  for (const file of files) {
    const text = await readFile(file, "utf8");
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true
    );
    const specifiers = getModuleSpecifiers(source);

    for (const specifier of specifiers) {
      if (isForbiddenSpecifier(specifier)) {
        findings.push({
          file: relative(ROOT, file).split(sep).join("/"),
          specifier,
        });
      }
    }
  }

  if (findings.length > 0) {
    console.error("apps/web imports Convex implementation modules:");

    for (const finding of findings) {
      console.error(`- ${finding.file}: ${finding.specifier}`);
    }

    process.exit(1);
  }

  console.log(`checked ${files.length} web source files`);
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
