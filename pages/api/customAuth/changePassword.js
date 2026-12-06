export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({ message: "Prijava kupaca je premeštena na prodavnicu." });
}
