export const WORKER_ENDPOINTS = ["/ingest", "/analyze"] as const;

export type WorkerEndpoint = (typeof WORKER_ENDPOINTS)[number];
