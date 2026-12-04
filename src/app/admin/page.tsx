import { redirect } from "next/navigation";
import { ADMIN_HREF } from "../../components/portal/shell/tabs";

// A short address for the admin console (Daniel 2026-12-04): /admin opens This week. The workspace still asks the server who is signed in.
export default function AdminShortAddress(): never {
  redirect(ADMIN_HREF);
}
