import { redirect } from "next/navigation";

export default function ManagerDashboardRedirect() {
  redirect("/protected/dashboard");
}

