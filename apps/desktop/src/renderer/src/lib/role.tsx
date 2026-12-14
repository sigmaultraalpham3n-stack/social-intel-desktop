import { createContext, useContext } from "react";
import type { UserRole } from "@sid/validation";

/** The signed-in account's role. Only hides controls; the database and Edge Functions enforce the rules. */
export const RoleContext = createContext<UserRole>("owner");
export const useRole = () => useContext(RoleContext);
/** Owner or co-owner: app-wide settings (schedules, budget, pause switch) and the People panel. */
export const useIsAdmin = () => { const r = useContext(RoleContext); return r === "owner" || r === "co_owner"; };
export const ROLE_LABEL: Record<UserRole, string> = { owner: "Owner", co_owner: "Co-owner", viewer: "Member", pending: "Waiting for approval", none: "No access" };
