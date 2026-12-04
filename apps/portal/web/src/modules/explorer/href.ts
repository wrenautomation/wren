/** Explorer's addresses: a page per root, the route in `?at=`, the view in `?view=`. */
import { rootOf } from "@wren/core/paths";
import { EXPLORER_VIEWS, type ExplorerView } from "@wren/ui";
import { href } from "../../route.js";

/** A root's page; Canon's Explorer is its own place's Library (WA-1565), the rest sit in Explorer. */
export const rootBase = (root: string) =>
  root === "canon" ? "/canon/library" : `/explorer/${root}`;

export const viewOf = (v: string | null): ExplorerView =>
  EXPLORER_VIEWS.includes(v as ExplorerView) ? (v as ExplorerView) : "columns";

/** A route's address: its root's page; the root itself and Columns are the page's own. */
export const explorerHref = (route: string, view: ExplorerView = "columns") => {
  const root = rootOf(route);
  return href(rootBase(root), {
    at: route === root ? null : route,
    view: view === "columns" ? null : view,
  });
};

/** A route opened whole (`?whole=1`): the item's own view fills the page, the columns step aside. */
export const wholeHref = (route: string, extra: Record<string, string | null> = {}) => {
  const root = rootOf(route);
  return href(rootBase(root), { at: route === root ? null : route, whole: "1", ...extra });
};
