/// <reference types="vite/client" />

/**
 * Runtime API configuration.
 * Local dev:   VITE_API_URL is unset → uses localhost:8000 (Vite proxy)
 * Production:  VITE_API_URL=https://trivaani-backend.onrender.com (set in Cloudflare Pages build env)
 */

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

export const WS_URL: string = import.meta.env.VITE_WS_URL ??
  API_URL.replace(/^https:\/\//, "wss://").replace(/^http:\/\//, "ws://");
