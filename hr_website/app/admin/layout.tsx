import AdminShell from "@/components/admin/AdminShell";

/**
 * `/admin` is the platform plane (SCRUM-109): `proxy.ts` has already refused anybody who is not on the
 * `platform_admins` list, so this layout only renders the separate interface — its own bar, its own queue
 * navigation and a link back to the HR dashboard.
 */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AdminShell>{children}</AdminShell>;
}
