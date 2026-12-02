// A hash router with four routes and no dependency.
//
// The console is a static site served from a path that may be anything, so
// hash routing is the simplest thing that cannot break on a refresh.

export type Route =
  | { name: "register" }
  | { name: "new-service" }
  | { name: "service"; id: number }
  | { name: "method" }
  | { name: "samples" }
  | { name: "not-found"; path: string };

export function parseRoute(hash: string): Route {
  const clean = hash.replace(/^#/, "").replace(/^\/+/, "");
  if (clean === "" || clean === "register" || clean === "services") {
    return { name: "register" };
  }
  if (clean === "new-service") return { name: "new-service" };
  if (clean === "method") return { name: "method" };
  if (clean === "samples") return { name: "samples" };
  const serviceMatch = /^service\/(\d+)$/.exec(clean);
  if (serviceMatch) {
    return { name: "service", id: Number.parseInt(serviceMatch[1], 10) };
  }
  return { name: "not-found", path: clean };
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case "register":
      return "#/";
    case "new-service":
      return "#/new-service";
    case "service":
      return `#/service/${route.id}`;
    case "method":
      return "#/method";
    case "samples":
      return "#/samples";
    default:
      return "#/";
  }
}

/** The watch mode target, if the page was opened with ?watch=<service id>. */
export function watchServiceId(): number | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("watch");
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
