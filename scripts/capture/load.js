import { sleep } from "k6";
import exec from "k6/execution";
import http from "k6/http";

const env = globalThis.__ENV || {};
const mode = env.MODE || "baseline";
const targetUrl = env.PETCLINIC_URL || "http://localhost:8080";
const iterations = Number(env.K6_ITERATIONS || "1000");
const routes = [
  { method: "GET", path: "/owners?lastName=", name: "GET /owners", body: null },
  { method: "GET", path: "/owners/1", name: "GET /owners/{id}", body: null },
  { method: "GET", path: "/owners/6", name: "GET /owners/{id}", body: null },
  { method: "GET", path: "/vets", name: "GET /vets", body: null },
  {
    method: "GET",
    path: "/owners/6/pets/7/visits/new",
    name: "GET /pets/{id}/visits",
    body: null,
  },
  {
    method: "POST",
    path: "/owners/new",
    name: "POST /owners",
    body: (iteration) =>
      `firstName=Test&lastName=${mode}-${iteration}&address=1+Main+St&city=Madison&telephone=6085550000`,
  },
  {
    method: "POST",
    path: "/owners/6/pets/7/visits/new",
    name: "POST /visits",
    body: (iteration) => `date=2026-05-27&description=${mode}-${iteration}`,
  },
];

export const options = {
  scenarios: {
    steady: {
      executor: "shared-iterations",
      vus: mode === "regression" ? 10 : 6,
      iterations,
      maxDuration: "5m",
    },
  },
  discardResponseBodies: true,
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)"],
};

export default function () {
  const iteration = exec.scenario.iterationInTest;
  const item = routes[iteration % routes.length];
  const url = `${targetUrl}${item.path}`;
  const params = {
    headers:
      item.method === "POST"
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : undefined,
    tags: {
      name: item.name,
      service: "petclinic",
    },
  };
  if (item.method === "POST") {
    http.post(url, item.body(iteration), params);
  } else {
    http.get(url, params);
  }
  sleep(mode === "regression" ? 0.001 : 0.003);
}
