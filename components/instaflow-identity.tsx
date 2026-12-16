"use client";

import { useEffect } from "react";
import type { HelpAssistChatAPI, HelpAssistIdentityPayload } from "@/types/instaflow";

const POLL_INTERVAL_MS = 250;
const POLL_TIMEOUT_MS = 10_000;

function waitForHelpAssistChat(signal?: { cancelled: boolean }): Promise<HelpAssistChatAPI | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.HelpAssistChat) return Promise.resolve(window.HelpAssistChat);

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (signal?.cancelled) {
        window.clearInterval(timer);
        resolve(null);
        return;
      }
      if (window.HelpAssistChat) {
        window.clearInterval(timer);
        resolve(window.HelpAssistChat);
        return;
      }
      if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, POLL_INTERVAL_MS);
  });
}

/**
 * Fetches the signed-in user's HelpAssist identity from the server and
 * identifies them with `window.HelpAssistChat.identify`.
 */
export async function identifyInstaFlowUser(signal?: { cancelled: boolean }): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const res = await fetch("/api/helpassist/identity", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!res.ok || signal?.cancelled) return;

    const data = (await res.json()) as Partial<HelpAssistIdentityPayload>;
    if (!data?.name || !data?.email || !data?.hash) return;

    const chat = await waitForHelpAssistChat(signal);
    if (!chat || signal?.cancelled) return;

    chat.identify({
      name: data.name,
      email: data.email,
      hash: data.hash,
      ...(data.pic ? { pic: data.pic } : {}),
    });
  } catch {
    // Ignore network or unauthenticated errors so widget continues working anonymously
  }
}

/**
 * Resets the HelpAssist chat session on logout.
 */
export function resetInstaFlowUser(): void {
  if (typeof window === "undefined") return;
  try {
    window.HelpAssistChat?.reset?.();
  } catch {
    // Ignore if widget is not loaded
  }
}

export default function InstaFlowIdentity() {
  useEffect(() => {
    const signal = { cancelled: false };
    void identifyInstaFlowUser(signal);
    return () => {
      signal.cancelled = true;
    };
  }, []);

  return null;
}
