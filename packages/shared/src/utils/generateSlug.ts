import { generateUID } from "./generateUID";

export function generateSlug(text: string): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  // Names without any Latin letter or digit leave nothing to build a slug from
  return slug || generateUID();
}
