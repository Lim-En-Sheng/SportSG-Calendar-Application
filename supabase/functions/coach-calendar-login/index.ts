import { createClient } from "npm:@supabase/supabase-js@2";
const url = Deno.env.get("SUPABASE_URL")!;
const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const allowed = (
  Deno.env.get("COACH_CALENDAR_ALLOWED_ORIGINS") ??
  "http://localhost:5173,https://sport-sg-calendar-application.vercel.app"
)
  .split(",")
  .map((x) => x.trim());
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
    "Access-Control-Allow-Origin": allowed.includes(origin)
      ? origin
      : allowed[0],
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  if (origin && !allowed.includes(origin))
    return reply({ error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const denied = () =>
    reply(
      {
        error:
          "Invalid credentials or unavailable account. Use your ID if names are duplicated.",
      },
      401,
    );
  try {
    const raw = await req.text();
    if (raw.length > 4096) return denied();
    const body = JSON.parse(raw);
    if (
      typeof body.identifier !== "string" ||
      typeof body.password !== "string"
    )
      return denied();
    const identifier = body.identifier.trim().toLowerCase(),
      password = body.password;
    if (
      !identifier ||
      identifier.length > 160 ||
      !password ||
      password.length > 256
    )
      return denied();
    const digest = async (value: string) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(value),
          ),
        ),
      )
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
    // Limit both identifier and client address; never store passwords or raw identifiers in the limiter.
    for (const bucket of [
      "identifier:" + identifier,
      "ip:" +
        (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown"),
    ]) {
      const { data, error } = await service.rpc(
        "coach_calendar_login_attempt",
        { bucket: await digest(bucket) },
      );
      if (error || !data)
        return reply(
          { error: "Sign-in temporarily unavailable. Try again later." },
          429,
        );
    }
    let result = await service
      .from("coach_calendar_profiles")
      .select("id,active")
      .eq("sportsync_id_normalized", identifier)
      .limit(2);
    if (result.error) return denied();
    if (!result.data?.length)
      result = await service
        .from("coach_calendar_profiles")
        .select("id,active")
        .eq("full_name_normalized", identifier)
        .limit(2);
    if (result.error || result.data?.length !== 1 || !result.data[0].active)
      return denied();
    const { data: user, error: userError } =
      await service.auth.admin.getUserById(result.data[0].id);
    if (userError || !user.user.email) return denied();
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.signInWithPassword({
      email: user.user.email,
      password,
    });
    if (error || !data.session) return denied();
    return reply({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch {
    return denied();
  }
});
