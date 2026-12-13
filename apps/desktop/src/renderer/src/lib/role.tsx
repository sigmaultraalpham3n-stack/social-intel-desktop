import { createContext, useContext } from "react";
import type { UserRole } from "@sid/validation";

/** The signed-in account's role. Only hides controls; the database enforces the rules. */
export const RoleContext = createContext<UserRole>("owner");
export const useRole = () => useContext(RoleContext);
export const useIsOwner = () => useContext(RoleContext) === "owner";
