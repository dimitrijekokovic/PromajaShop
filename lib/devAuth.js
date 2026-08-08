export const DEV_ADMIN_COOKIE = "promaja_dev_admin";

export function isDevAdminBypassEnabled() {
  return process.env.NODE_ENV === "development";
}

export function hasDevAdminCookie(req) {
  const cookieHeader = req?.headers?.cookie || "";
  return cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .some((cookie) => cookie === `${DEV_ADMIN_COOKIE}=1`);
}

export function isDevAdminRequest(req) {
  return isDevAdminBypassEnabled() && hasDevAdminCookie(req);
}

export function getDevAdminSession(req) {
  if (!isDevAdminRequest(req)) return null;

  return {
    user: {
      name: "Local Admin",
      email: "local-admin@promaja.dev",
      role: "admin",
    },
  };
}
