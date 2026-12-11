// How a parent is named in the Inbox (Nimish, 11 Dec): "Parent (Child)" instead of a number, so Lakshmi ma'am finds a
// family by either. A parent with no name, or a name that is only their number, reads "Parent of Child".
type Named = { name?: string | null; phone?: string | null; child_name?: string | null };

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function familyLabel(contact: Named | null | undefined, fallback = ""): string {
  if (!contact) return fallback;
  const name = contact.name?.trim() ?? "";
  const child = contact.child_name?.trim();
  const realName = name && !(digits(name) && digits(name) === digits(contact.phone)) ? name : "";
  if (!realName) return child ? `Parent of ${child}` : contact.phone || name || fallback;
  return child && !realName.toLowerCase().includes(child.toLowerCase()) ? `${realName} (${child})` : realName;
}
