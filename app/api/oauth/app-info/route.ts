import { getActiveOAuthApp, oauthError } from "@/lib/oauth";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const clientId = req.nextUrl.searchParams.get("client_id");

  if (!clientId) {
    return oauthError("invalid_request", "Missing client_id");
  }

  const app = await getActiveOAuthApp(clientId);

  if (!app) {
    return oauthError("invalid_client", "Unknown client_id");
  }

  return Response.json({ name: app.name, description: app.description, scopes: app.scopes });
}
