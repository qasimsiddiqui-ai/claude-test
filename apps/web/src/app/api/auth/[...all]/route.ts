import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/server/auth";

// Auth is built per request (Cloudflare bindings exist only at request time).
export async function GET(request: Request) {
  return toNextJsHandler(getAuth()).GET(request);
}
export async function POST(request: Request) {
  return toNextJsHandler(getAuth()).POST(request);
}
