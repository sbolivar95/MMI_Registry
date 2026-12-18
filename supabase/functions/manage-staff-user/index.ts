import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BAN_FOREVER = "876000h";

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
  const { data: actor } = await admin
    .from("staff_profiles")
    .select("is_super_admin, disabled_at")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (!actor?.is_super_admin || actor.disabled_at) {
    return json({ code: "forbidden", message: "No tiene permiso para esta acción." }, 403);
  }

  const body = await request.json();
  const action = String(body.action ?? "");
  const targetId = String(body.user_id ?? "");
  if (!targetId) {
    return json({ code: "invalid", message: "Falta el usuario." }, 400);
  }

  const { data: target } = await admin
    .from("staff_profiles")
    .select("id, display_name, is_super_admin, disabled_at")
    .eq("id", targetId)
    .maybeSingle();
  if (!target) {
    return json({ code: "missing", message: "Ese usuario no existe." }, 400);
  }

  if (action === "set_password") {
    const password = String(body.password ?? "");
    if (password.length < 8) {
      return json({
        code: "invalid",
        message: "Escriba una contraseña de al menos 8 caracteres.",
      }, 400);
    }
    const { error } = await admin.auth.admin.updateUserById(targetId, { password });
    if (error) {
      return json({ code: "update_failed", message: "No se pudo cambiar la contraseña." }, 400);
    }
    return json({ id: targetId, action }, 200);
  }

  if (target.is_super_admin) {
    return json({ code: "forbidden", message: "No se puede cambiar la cuenta de super admin." }, 403);
  }

  if (action === "disable") {
    const { error: profileError } = await admin
      .from("staff_profiles")
      .update({ disabled_at: new Date().toISOString() })
      .eq("id", targetId);
    if (profileError) {
      return json({ code: "update_failed", message: "No se pudo deshabilitar el usuario." }, 400);
    }
    const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: BAN_FOREVER });
    if (banError) {
      return json({ code: "update_failed", message: "No se pudo deshabilitar el usuario." }, 400);
    }
    return json({ id: targetId, action }, 200);
  }

  if (action === "enable") {
    const { error: profileError } = await admin
      .from("staff_profiles")
      .update({ disabled_at: null })
      .eq("id", targetId);
    if (profileError) {
      return json({ code: "update_failed", message: "No se pudo habilitar el usuario." }, 400);
    }
    const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
    if (banError) {
      return json({ code: "update_failed", message: "No se pudo habilitar el usuario." }, 400);
    }
    return json({ id: targetId, action }, 200);
  }

  if (action === "delete") {
    const actorId = userData.user.id;
    const cleanup = [
      admin.from("staff_devices").delete().eq("user_id", targetId),
      admin.from("user_permissions").update({ granted_by: actorId }).eq("granted_by", targetId),
      admin.from("service_days").update({ created_by: actorId }).eq("created_by", targetId),
      admin.from("registrations").update({ registered_by_user_id: null }).eq("registered_by_user_id", targetId),
      admin.from("patient_documents").update({ uploaded_by: actorId }).eq("uploaded_by", targetId),
    ];
    for (const step of cleanup) {
      const { error } = await step;
      if (error) {
        return json({ code: "delete_failed", message: "No se pudo eliminar el usuario." }, 400);
      }
    }
    const { error: profileError } = await admin.from("staff_profiles").delete().eq("id", targetId);
    if (profileError) {
      return json({ code: "delete_failed", message: "No se pudo eliminar el usuario." }, 400);
    }
    const { error: authError } = await admin.auth.admin.deleteUser(targetId);
    if (authError) {
      return json({ code: "delete_failed", message: "No se pudo eliminar el usuario." }, 400);
    }
    return json({ id: targetId, action }, 200);
  }

  return json({ code: "invalid", message: "Esa acción no existe." }, 400);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}
