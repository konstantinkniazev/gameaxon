import { getSessionUserId } from "@/lib/session";
import { App } from "@/client/App";

export const dynamic = "force-dynamic";

export default async function Page() {
  const userId = await getSessionUserId();
  return <App loggedIn={userId !== null} />;
}
