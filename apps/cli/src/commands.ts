import { readFile, stat } from "node:fs/promises";
import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { err, ok, type Result, ResultAsync } from "neverthrow";
import { getFlag, getJson, getNumber, getRequired, hasFlag } from "./args";
import { callApi } from "./client";
import { toError } from "./redact";
import type {
  ApiCall,
  CliError,
  Client,
  CommandResult,
  Progress,
} from "./types";

const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;

const view = (title: string, data: unknown): CommandResult => ({
  title,
  data: data as CommandResult["data"],
});

const query = (
  ref: ApiCall["ref"],
  args: Record<string, unknown>
): ApiCall => ({
  args,
  kind: "query",
  ref,
});

const mutation = (
  ref: ApiCall["ref"],
  args: Record<string, unknown>
): ApiCall => ({
  args,
  kind: "mutation",
  ref,
});

const action = (
  ref: ApiCall["ref"],
  args: Record<string, unknown>
): ApiCall => ({
  args,
  kind: "action",
  ref,
});

const withLimit = (parts: readonly string[], args: Record<string, unknown>) => {
  const limit = getNumber(parts, "--limit");
  if (limit.isErr()) {
    return err(limit.error);
  }
  return ok(limit.value === undefined ? args : { ...args, limit: limit.value });
};

const withWindow = (
  parts: readonly string[],
  args: Record<string, unknown>
) => {
  const startIndex = getNumber(parts, "--start-index");
  if (startIndex.isErr()) {
    return err(startIndex.error);
  }
  const limit = getNumber(parts, "--limit");
  if (limit.isErr()) {
    return err(limit.error);
  }
  return ok({
    ...args,
    ...(startIndex.value === undefined ? {} : { startIndex: startIndex.value }),
    ...(limit.value === undefined ? {} : { limit: limit.value }),
  });
};

const getId = (
  value: string | undefined,
  name: string
): Result<string, CliError> =>
  value === undefined || value.startsWith("--")
    ? err({ code: "usage", message: `Missing required ${name}.` })
    : ok(value);

export const getCall = (
  parts: readonly string[]
): Result<ApiCall, CliError> => {
  const [group, verb, id] = parts;
  if (!(group && verb)) {
    return err({ code: "usage", message: "Missing command." });
  }

  if (group === "projects") {
    if (verb === "list") {
      return ok(query(api.projects.list, {}));
    }
    if (verb === "get") {
      const projectId = getId(id, "<projectId>");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.projects.get, { projectId: projectId.value }));
    }
    if (verb === "overview") {
      const projectId = getId(id, "<projectId>");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.projects.overview, { projectId: projectId.value }));
    }
    if (verb === "create") {
      const name = getRequired(parts, "--name");
      const slug = getRequired(parts, "--slug");
      if (name.isErr()) return err(name.error);
      if (slug.isErr()) return err(slug.error);
      return ok(
        mutation(api.projects.create, { name: name.value, slug: slug.value })
      );
    }
    if (verb === "archive") {
      const projectId = getId(id, "<projectId>");
      if (projectId.isErr()) return err(projectId.error);
      return ok(mutation(api.projects.archive, { projectId: projectId.value }));
    }
  }

  if (group === "connections") {
    if (verb === "list") {
      const projectId = getRequired(parts, "--project");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.connections.list, { projectId: projectId.value }));
    }
    if (verb === "get") {
      const connectionId = getId(id, "<connectionId>");
      if (connectionId.isErr()) return err(connectionId.error);
      return ok(
        query(api.connections.get, { connectionId: connectionId.value })
      );
    }
    if (verb === "create" || verb === "update") {
      const kind = getRequired(parts, "--kind");
      const name = getRequired(parts, "--name");
      const config = getJson(parts, "--config-json");
      if (kind.isErr()) return err(kind.error);
      if (name.isErr()) return err(name.error);
      if (config.isErr()) return err(config.error);
      const payload = {
        kind: kind.value,
        name: name.value,
        config: config.value,
      };
      if (verb === "create") {
        const projectId = getRequired(parts, "--project");
        if (projectId.isErr()) return err(projectId.error);
        return ok(
          mutation(api.connections.create, {
            ...payload,
            projectId: projectId.value,
          })
        );
      }
      const connectionId = getId(id, "<connectionId>");
      if (connectionId.isErr()) return err(connectionId.error);
      return ok(
        mutation(api.connections.update, {
          ...payload,
          connectionId: connectionId.value,
        })
      );
    }
    if (verb === "disable") {
      const connectionId = getId(id, "<connectionId>");
      if (connectionId.isErr()) return err(connectionId.error);
      return ok(
        mutation(api.connections.disable, { connectionId: connectionId.value })
      );
    }
  }

  if (group === "secrets") {
    if (verb === "get") {
      const connectionId = getId(id, "<connectionId>");
      if (connectionId.isErr()) return err(connectionId.error);
      return ok(query(api.secrets.get, { connectionId: connectionId.value }));
    }
    if (verb === "set") {
      const connectionId = getId(id, "<connectionId>");
      const credential = getJson(parts, "--credential-json");
      if (connectionId.isErr()) return err(connectionId.error);
      if (credential.isErr()) return err(credential.error);
      return ok(
        action(api.secrets.set, {
          connectionId: connectionId.value,
          credential: credential.value,
        })
      );
    }
  }

  if (group === "artifacts") {
    if (verb === "list") {
      const projectId = getRequired(parts, "--project");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.artifacts.list, { projectId: projectId.value }));
    }
    if (verb === "get") {
      const artifactId = getId(id, "<artifactId>");
      if (artifactId.isErr()) return err(artifactId.error);
      return ok(query(api.artifacts.get, { artifactId: artifactId.value }));
    }
  }

  if (group === "runs") {
    if (verb === "list") {
      const projectId = getRequired(parts, "--project");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.runs.listRecent, { projectId: projectId.value }));
    }
    if (verb === "get") {
      const runId = getId(id, "<runId>");
      if (runId.isErr()) return err(runId.error);
      return ok(query(api.runs.get, { runId: runId.value }));
    }
    if (verb === "series") {
      const metricId = getRequired(parts, "--metric");
      const kind = getRequired(parts, "--kind");
      if (metricId.isErr()) return err(metricId.error);
      if (kind.isErr()) return err(kind.error);
      const args = withWindow(parts, {
        metricId: metricId.value,
        kind: kind.value,
      });
      if (args.isErr()) return err(args.error);
      return ok(query(api.runs.listSeries, args.value));
    }
  }

  if (group === "reports") {
    if (verb === "list") {
      const projectId = getRequired(parts, "--project");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.reports.list, { projectId: projectId.value }));
    }
    if (verb === "get") {
      const reportId = getId(id, "<reportId>");
      if (reportId.isErr()) return err(reportId.error);
      return ok(query(api.reports.get, { reportId: reportId.value }));
    }
    if (verb === "status") {
      const reportId = getId(id, "<reportId>");
      if (reportId.isErr()) return err(reportId.error);
      return ok(query(api.reports.status, { reportId: reportId.value }));
    }
    if (verb === "generate" || verb === "start") {
      const projectId = getRequired(parts, "--project");
      const runId = getRequired(parts, "--run");
      const baselines = getFlag(parts, "--baselines") ?? "";
      if (projectId.isErr()) return err(projectId.error);
      if (runId.isErr()) return err(runId.error);
      const args = {
        baselineIds: baselines.split(",").filter(Boolean),
        projectId: projectId.value,
        runId: runId.value,
      };
      return ok(
        verb === "generate"
          ? action(api.reports.generate, args)
          : mutation(api.reports.start, args)
      );
    }
  }

  if (group === "findings") {
    if (verb === "open") {
      const projectId = getRequired(parts, "--project");
      if (projectId.isErr()) return err(projectId.error);
      return ok(query(api.findings.listOpen, { projectId: projectId.value }));
    }
    if (verb === "list") {
      const projectId = getRequired(parts, "--project");
      const status = getRequired(parts, "--status");
      if (projectId.isErr()) return err(projectId.error);
      if (status.isErr()) return err(status.error);
      const args = withLimit(parts, {
        projectId: projectId.value,
        status: status.value,
      });
      if (args.isErr()) return err(args.error);
      return ok(query(api.findings.list, args.value));
    }
    if (verb === "get") {
      const findingId = getId(id, "<findingId>");
      if (findingId.isErr()) return err(findingId.error);
      return ok(query(api.findings.get, { findingId: findingId.value }));
    }
    if (verb === "status") {
      const findingId = getId(id, "<findingId>");
      const projectId = getRequired(parts, "--project");
      const status = getRequired(parts, "--status");
      if (findingId.isErr()) return err(findingId.error);
      if (projectId.isErr()) return err(projectId.error);
      if (status.isErr()) return err(status.error);
      return ok(
        mutation(api.findings.updateStatus, {
          findingId: findingId.value,
          projectId: projectId.value,
          status: status.value,
        })
      );
    }
  }

  if (group === "jobs" && verb === "trace") {
    const jobId = getId(id, "<jobId>");
    if (jobId.isErr()) return err(jobId.error);
    const args = withLimit(parts, { jobId: jobId.value });
    if (args.isErr()) return err(args.error);
    return ok(query(api.jobs.trace, args.value));
  }

  if (group === "search") {
    return getSearchCall(verb, id, parts);
  }

  return err({
    code: "usage",
    message: `Unknown command: ${parts.join(" ")}.`,
  });
};

const getSearchCall = (
  verb: string,
  id: string | undefined,
  parts: readonly string[]
): Result<ApiCall, CliError> => {
  const projectId = getRequired(parts, "--project");
  if (projectId.isErr()) return err(projectId.error);
  const project = projectId.value;
  if (verb === "runs") {
    const args = withLimit(parts, { projectId: project });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.listRuns, args.value));
  }
  if (verb === "run") {
    const runId = getId(id, "<runId>");
    if (runId.isErr()) return err(runId.error);
    return ok(
      query(api.search.getRun, { projectId: project, runId: runId.value })
    );
  }
  if (verb === "metrics") {
    const args = withLimit(parts, {
      projectId: project,
      ...(getFlag(parts, "--run") === undefined
        ? {}
        : { runId: getFlag(parts, "--run") }),
      ...(getFlag(parts, "--text") === undefined
        ? {}
        : { text: getFlag(parts, "--text") }),
      ...(getFlag(parts, "--kind") === undefined
        ? {}
        : { kind: getFlag(parts, "--kind") }),
    });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.searchMetrics, args.value));
  }
  if (verb === "series") {
    const metricId = getRequired(parts, "--metric");
    if (metricId.isErr()) return err(metricId.error);
    const args = withWindow(parts, {
      projectId: project,
      metricId: metricId.value,
    });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.readSeries, args.value));
  }
  if (verb === "reports") {
    const args = withLimit(parts, { projectId: project });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.listReports, args.value));
  }
  if (verb === "report") {
    const reportId = getId(id, "<reportId>");
    if (reportId.isErr()) return err(reportId.error);
    return ok(
      query(api.search.getReport, {
        projectId: project,
        reportId: reportId.value,
      })
    );
  }
  if (verb === "findings") {
    const args = withLimit(parts, {
      projectId: project,
      ...(getFlag(parts, "--status") === undefined
        ? {}
        : { status: getFlag(parts, "--status") }),
    });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.listFindings, args.value));
  }
  if (verb === "extracts") {
    const text = getRequired(parts, "--text");
    if (text.isErr()) return err(text.error);
    const args = withLimit(parts, { projectId: project, text: text.value });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.searchExtracts, args.value));
  }
  if (verb === "artifact") {
    const artifactId = getId(id, "<artifactId>");
    if (artifactId.isErr()) return err(artifactId.error);
    const args = withWindow(parts, {
      projectId: project,
      artifactId: artifactId.value,
    });
    if (args.isErr()) return err(args.error);
    return ok(query(api.search.readArtifact, args.value));
  }
  if (verb === "steps") {
    const jobId = getId(id, "<jobId>");
    const limit = getNumber(parts, "--limit");
    const startOrder = getNumber(parts, "--start-order");
    if (jobId.isErr()) return err(jobId.error);
    if (limit.isErr()) return err(limit.error);
    if (startOrder.isErr()) return err(startOrder.error);
    return ok(
      query(api.search.readSteps, {
        projectId: project,
        jobId: jobId.value,
        ...(limit.value === undefined ? {} : { limit: limit.value }),
        ...(startOrder.value === undefined
          ? {}
          : { startOrder: startOrder.value }),
      })
    );
  }
  if (verb === "prometheus") {
    const promql = getRequired(parts, "--query");
    const start = getNumber(parts, "--start");
    const end = getNumber(parts, "--end");
    if (promql.isErr()) return err(promql.error);
    if (start.isErr()) return err(start.error);
    if (end.isErr()) return err(end.error);
    return ok(
      action(api.search.queryPrometheus, {
        projectId: project,
        query: promql.value,
        ...(getFlag(parts, "--connection") === undefined
          ? {}
          : { connectionId: getFlag(parts, "--connection") }),
        ...(start.value === undefined ? {} : { start: start.value }),
        ...(end.value === undefined ? {} : { end: end.value }),
      })
    );
  }
  return err({ code: "usage", message: `Unknown search command: ${verb}.` });
};

export const runUpload = (
  client: Client,
  parts: readonly string[],
  progress?: Progress
): ResultAsync<CommandResult, CliError> => {
  const path = parts[1];
  if (!path) {
    return ResultAsync.fromSafePromise(
      Promise.resolve(
        err({ code: "usage" as const, message: "Missing upload file path." })
      )
    ).andThen((value) => value);
  }
  const projectId = getRequired(parts, "--project");
  if (projectId.isErr()) {
    return ResultAsync.fromSafePromise(
      Promise.resolve(err(projectId.error))
    ).andThen((value) => value);
  }
  return ResultAsync.fromPromise(stat(path), (error) => toError("input", error))
    .andThen((info) => {
      if (info.size > MAX_UPLOAD_BYTES) {
        const error: CliError = {
          code: "input",
          message: "Upload exceeds the 250 MB k6 result limit.",
        };
        return err(error);
      }
      return ok(info);
    })
    .andThen(() => {
      progress?.step("Requesting upload URL...");
      return callApi(client, mutation(api.ingest.generateUploadUrl, {}));
    })
    .andThen((url) => {
      if (typeof url !== "string") {
        const error: CliError = {
          code: "server",
          message: "Upload URL response was not a string.",
        };
        return err(error);
      }
      progress?.step("Uploading k6 result file...");
      return ResultAsync.fromPromise(readFile(path), (error) =>
        toError("input", error)
      ).andThen((bytes) =>
        ResultAsync.fromPromise(
          client.upload(url, new Blob([bytes]), "application/json"),
          (error) => toError("network", error)
        )
      );
    })
    .andThen((storage) => {
      if (storage === null || typeof storage !== "object") {
        const error: CliError = {
          code: "server",
          message: "Storage response was not an object.",
        };
        return err(error);
      }
      const storageId = (storage as Record<string, unknown>).storageId;
      if (typeof storageId !== "string") {
        const error: CliError = {
          code: "server",
          message: "Storage response did not include storageId.",
        };
        return err(error);
      }
      progress?.step("Ingesting uploaded artifact...");
      return callApi(
        client,
        action(api.ingest.upload, {
          projectId: projectId.value as Id<"projects">,
          storageId: storageId as Id<"_storage">,
          name: path.split("/").at(-1) ?? "k6-result.json",
        })
      );
    })
    .map((data) => view("Upload", data));
};

export const runApiCommand = (
  client: Client,
  parts: readonly string[],
  progress?: Progress
): ResultAsync<CommandResult, CliError> => {
  const call = getCall(parts);
  if (call.isErr()) {
    return ResultAsync.fromSafePromise(
      Promise.resolve(err(call.error))
    ).andThen((value) => value);
  }
  if (parts[0] === "reports" && parts[1] === "generate") {
    progress?.step("Generating report...");
  }
  return callApi(client, call.value).map((data) =>
    view(parts.slice(0, 2).join(" "), data)
  );
};

export const isNoAuthCommand = (parts: readonly string[]): boolean =>
  parts.length === 0 ||
  parts[0] === "help" ||
  hasFlag(parts, "--help") ||
  parts[0] === "login" ||
  parts[0] === "skills";
