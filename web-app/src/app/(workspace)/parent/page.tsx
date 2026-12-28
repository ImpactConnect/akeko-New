import { redirect } from "next/navigation";

export default function ParentRedirectPage() {
  redirect("/dashboard");
}
