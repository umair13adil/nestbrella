import { useSyncExternalStore } from "react";

/** Hash routes work on any static host and in the installed app, with no server rules. */
export const go = (path: string) => { location.hash = path; };
export const back = (fallback: string) => { if (history.length > 1) history.back(); else go(fallback); };

const read = () => location.hash.replace(/^#/, "") || "/";
const listen = (fn: () => void) => {
  addEventListener("hashchange", fn);
  return () => removeEventListener("hashchange", fn);
};
export function useRoute(): { parts: string[]; query: URLSearchParams } {
  const raw = useSyncExternalStore(listen, read);
  const [path = "", query = ""] = raw.split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query) };
}
