import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PERMISSIONS = [
  "days.manage",
  "capacity.manage",
  "patients.register",
  "patients.search",
  "patients.print",
  "patients.activity.read",
];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return json({ code: "forbidden", message: "No tiene permiso para esta acción." }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const caller = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  if (userError || !userData.user) {
    return json({ code: "forbidden", message: "No tiene permiso para esta acción." }, 401);
  }

  const admin = createClient(url, serviceKey);
  const { data: profile } = await admin
    .from("staff_profiles")
    .select("is_super_admin, disabled_at")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (!profile?.is_super_admin || profile.disabled_at) {
    return json({ code: "forbidden", message: "No tiene permiso para esta acción." }, 403);
  }

  const body = await request.json();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const displayName = String(body.display_name ?? "").trim();
  if (!email || password.length < 8 || !displayName) {
    return json({
      code: "invalid",
      message: "Escriba el nombre, el correo y una contraseña de al menos 8 caracteres.",
    }, 400);
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError || !created.user) {
    return json({ code: "create_failed", message: "No se pudo crear el usuario." }, 400);
  }

  const { error: profileError } = await admin.from("staff_profiles").insert({
    id: created.user.id,
    email,
    display_name: displayName,
    is_super_admin: false,
  });
  if (profileError) {
    return json({ code: "create_failed", message: "No se pudo crear el perfil." }, 400);
  }

  const { error: permissionError } = await admin.from("user_permissions").insert(
    PERMISSIONS.map((permission) => ({
      user_id: created.user.id,
      permission_key: permission,
      granted_by: userData.user.id,
    })),
  );
  if (permissionError) {
    return json({ code: "create_failed", message: "No se pudieron asignar los permisos." }, 400);
  }

  await admin.from("audit_log").insert({
    actor_type: "staff",
    actor_user_id: userData.user.id,
    action: "staff_user.created",
    entity_type: "staff_profile",
    entity_id: created.user.id,
    after: { email, display_name: displayName },
    source: "admin_app",
  });

  return json({ id: created.user.id, email, display_name: displayName }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}
