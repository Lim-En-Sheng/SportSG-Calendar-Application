import { createClient } from "npm:@supabase/supabase-js@2";
const service = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const origins = (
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
    "Access-Control-Allow-Origin": origins.includes(origin)
      ? origin
      : origins[0],
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.includes(origin))
    return reply({ error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Sign in again" }, 401);
    const { data: auth, error: authError } = await service.auth.getUser(token);
    if (authError || !auth.user) return reply({ error: "Sign in again" }, 401);
    const { data: admin, error: profileError } = await service
      .from("coach_calendar_profiles")
      .select("role,active")
      .eq("id", auth.user.id)
      .single();
    if (profileError || !admin?.active || admin.role !== "Admin")
      return reply({ error: "Administrator access required" }, 403);
    const raw = await req.text();
    if (raw.length > 4096) return reply({ error: "Request too large" }, 400);
    const body = JSON.parse(raw);
    if (body.action === "list") {
      const { data, error } = await service
        .from("coach_calendar_profiles")
        .select("id,full_name,sportsync_id,role,active")
        .order("full_name");
      return error
        ? reply({ error: "Could not load accounts" }, 503)
        : reply({ accounts: data });
    }
    const login =
      typeof body.sportsync_id === "string" ? body.sportsync_id.trim() : "";
    if (!login || login.length > 160)
      return reply(
        { error: "Enter a SportSync ID (maximum 160 characters)" },
        400,
      );
    if (body.action === "update") {
      if (
        typeof body.full_name !== "string" ||
        !body.full_name.trim() ||
        body.full_name.length > 160 ||
        !["Admin", "Assistant Coach", "Head Coach"].includes(body.role) ||
        typeof body.active !== "boolean"
      )
        return reply({ error: "Enter a name, role and account status" }, 400);
      if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id))
        return reply({ error: "Invalid account" }, 400);
      const { error } = await service.rpc("coach_calendar_edit_account", {
        actor: auth.user.id,
        target: body.id,
        login_id: login,
        display_name: body.full_name,
        coach_role: body.role,
        enabled: body.active,
      });
      return error
        ? reply(
            {
              error:
                error.code === "23505"
                  ? "This SportSync ID or head coach name is already in use"
                  : "Could not update the account. Check the account-management SQL migration.",
            },
            400,
          )
        : reply({ ok: true });
    }
    if (body.action !== "create")
      return reply({ error: "Invalid action" }, 400);
    const name =
      typeof body.full_name === "string" ? body.full_name.trim() : "";
    if (
      !name ||
      name.length > 160 ||
      !["Assistant Coach", "Head Coach"].includes(body.role) ||
      typeof body.password !== "string" ||
      body.password.length < 6 ||
      body.password.length > 128
    )
      return reply(
        {
          error: "Enter a name, coach role and password of 6 to 128 characters",
        },
        400,
      );
    const { data: created, error } = await service.auth.admin.createUser({
      email: crypto.randomUUID() + "@coach-calendar.example",
      password: body.password,
      email_confirm: true,
    });
    if (error)
      return reply(
        {
          error:
            "Could not create the login. Check the password meets the project requirements.",
        },
        400,
      );
    const { error: saved } = await service.rpc(
      "coach_calendar_manage_account",
      {
        actor: auth.user.id,
        target: created.user.id,
        login_id: login,
        display_name: name,
        coach_role: body.role,
      },
    );
    if (saved) {
      const { error: cleanup } = await service.auth.admin.deleteUser(
        created.user.id,
      );
      if (cleanup)
        console.error("Account rollback failed for auth user", created.user.id);
      return reply(
        {
          error:
            saved.code === "23505"
              ? "SportSync ID or head coach name already exists"
              : "Could not save the coach profile. Check the account-management migration and initialise shared data first.",
        },
        400,
      );
    }
    return reply({ ok: true });
  } catch {
    return reply({ error: "Account service unavailable. Try again." }, 500);
  }
});
