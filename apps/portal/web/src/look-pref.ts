/** His own look over Wren's workspace (Settings → Preferences → Colors), read by the frame and its settings page. */
import type { Pref } from "@wren/ui";
import { createContext, useContext } from "react";

const LookContext = createContext<Pref<unknown> | null>(null);
export const LookProvider = LookContext.Provider;
/** Null outside Wren's workspace. */
export const useMyLook = () => useContext(LookContext);

/** A preset tried over the workspace's look (`?theme=night`), kept in this browser; empty drops it. */
export const THEME_KEY = "wren.portal.theme";
