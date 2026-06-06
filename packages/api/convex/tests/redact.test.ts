import { describe, expect, it } from "vitest";
import { redact } from "@/report/redact";

describe("redact", () => {
  it("keeps allowlisted labels", () => {
    expect(
      redact({
        endpoint: "/owners",
        method: "GET",
        service: "petclinic",
      })
    ).toEqual({
      endpoint: "/owners",
      method: "GET",
      service: "petclinic",
    });
  });

  it("drops blocked and unknown labels by default", () => {
    expect(
      redact({
        endpoint: "/owners",
        host: "db.internal",
        hostname: "node-1.internal",
        instance: "10.0.0.1:8080",
        namespace: "prod",
        pod: "petclinic-7f9",
        region: "us-east",
      })
    ).toEqual({
      endpoint: "/owners",
    });
  });

  it("does not leak blocked label values embedded in allowed fields", () => {
    expect(
      redact({
        endpoint: "/owners pod petclinic-7f9",
        method: "GET",
      })
    ).toEqual({
      method: "GET",
    });
  });
});
