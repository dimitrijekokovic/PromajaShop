import { DEV_ADMIN_COOKIE, isDevAdminBypassEnabled } from "@/lib/devAuth";

export default function handler(req, res) {
  if (!isDevAdminBypassEnabled()) {
    return res.status(404).json({ message: "Not found" });
  }

  if (req.method === "POST") {
    res.setHeader(
      "Set-Cookie",
      `${DEV_ADMIN_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=86400`,
    );
    return res.status(200).json({ ok: true });
  }

  if (req.method === "DELETE") {
    res.setHeader(
      "Set-Cookie",
      `${DEV_ADMIN_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`,
    );
    return res.status(200).json({ ok: true });
  }

  res.setHeader("Allow", ["POST", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
