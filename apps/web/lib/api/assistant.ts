"use client";

import { api } from "@workspace/api/api";
import { useAction } from "convex/react";

/**
 * Ask the project assistant. Action — returns `{ answer, citations: evidence[] }`.
 * Args: `{ projectId, question }`. Powers the `/chat` page.
 */
export const useAskAssistant = () => useAction(api.assistant.ask);
