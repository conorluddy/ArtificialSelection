// The page is normally served from the root of its own server. Built for a project site it lives under a
// sub-path (/artificialselection/), so every address the router reads or writes goes through here.

const BASE_PATH = import.meta.env.BASE_URL.replace(/\/$/, "");

/** A route path (/w/poster) as the address the browser shows. */
export function toAddress(routePath: string, basePath = BASE_PATH): string {
  return `${basePath}${routePath}`;
}

/** The address the browser shows as a route path; an address outside the base is left as it is. */
export function fromAddress(pathname: string, basePath = BASE_PATH): string {
  if (basePath === "" || !pathname.startsWith(basePath)) {
    return pathname;
  }
  return pathname.slice(basePath.length) || "/";
}
