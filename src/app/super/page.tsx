import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { adminListStores } from "@/lib/actions/admin";
import { StoreAdmin } from "@/components/superadmin/store-admin";

export const metadata = {
  title: "Superadmin · Catálogo SaaS",
  description: "Listado de tiendas y operación de la plataforma",
};

export const instant = false;

export default async function SuperAdminPage() {
  await connection();
  const user = await getSessionUser();

  if (!user) notFound();

  const data = await adminListStores();
  if (!data) notFound();

  return <StoreAdmin initial={data} />;
}
