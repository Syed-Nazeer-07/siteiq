import { redirect } from "next/navigation";

/** Running and past runs are one list. This keeps old links working. */
export default function LiveIndexPage() {
  redirect("/app/history");
}
