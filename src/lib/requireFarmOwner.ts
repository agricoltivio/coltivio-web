import { redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { meQueryOptions } from "@/api/user.queries";

/** For a route's beforeLoad: the farm journal is owner-only, others go back to the diary. */
export async function requireFarmOwner(queryClient: QueryClient) {
  const me = await queryClient.ensureQueryData(meQueryOptions());
  if (me.farmRole !== "owner") {
    throw redirect({ to: "/journal" });
  }
}
