import { redirect } from "next/navigation";
import { NEEDS_YOU_HREF } from "../../components/site/places";

// A short address for the admin console (Daniel 2026-12-04): /admin opens Program's Needs you. The workspace still asks the server who is signed in.
export default function AdminShortAddress(): never {
  redirect(NEEDS_YOU_HREF);
}
