/** Default 30-day range at FIXED_NOW in Asia/Shanghai, using the default reporting rate. */
export function shortUsageKeys(project?: string) {
  const filter = project ? "&project_name=" + encodeURIComponent(project) : "";
  const since = "since=2025-12-02T16:00:00.000Z";
  return {
    summary: `GET /api/v1/usage/summary?${since}&tz=Asia/Shanghai&usd_cny=7${filter}`,
    records: `GET /api/v1/usage/records?limit=20&${since}&status=success,failed,cancelled,pending&include_task_pending=true&usd_cny=7${filter}`,
    queue: `GET /api/v1/tasks?include_usage=true&page=1&page_size=15&usd_cny=7${filter}`,
  };
}

// The static workspace has no live event producer. Scenarios can provide a real event stream via page.route.
export const DEMO_EVENTS_KEY = "GET /api/v1/projects/demo/events/stream";
