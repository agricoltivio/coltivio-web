import { createFileRoute, Outlet } from "@tanstack/react-router";

// The diary is open to every member (it shows the journals they can read); the farm journal pages
// below it check for the owner themselves (requireFarmOwner)
export const Route = createFileRoute("/_authed/journal")({
  component: () => <Outlet />,
});
