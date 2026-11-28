import type { Request, Response } from 'express';

const requestCounts = new Map<string, number>();
const durationSum = new Map<string, number>();
const durationCount = new Map<string, number>();
const startedAt = Date.now();

function normalizePath(path: string): string {
  return path
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:id');
}

function increment(map: Map<string, number>, key: string, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

export function recordHttpMetric(req: Request, res: Response, durationMs: number): void {
  const method = req.method.toUpperCase();
  const route = normalizePath(req.path);
  const status = String(res.statusCode);
  increment(requestCounts, `${method}|${route}|${status}`, 1);
  increment(durationSum, `${method}|${route}`, durationMs);
  increment(durationCount, `${method}|${route}`, 1);
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export function renderMetrics(): string {
  const lines: string[] = [
    '# HELP http_requests_total Total HTTP requests.',
    '# TYPE http_requests_total counter',
  ];
  for (const [key, value] of requestCounts) {
    const [method = '', route = '', status = ''] = key.split('|');
    lines.push(`http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${escapeLabel(status)}"} ${value}`);
  }
  lines.push('# HELP http_request_duration_ms HTTP request duration in milliseconds.', '# TYPE http_request_duration_ms summary');
  for (const [key, total] of durationSum) {
    const [method = '', route = ''] = key.split('|');
    const count = durationCount.get(key) ?? 0;
    lines.push(`http_request_duration_ms_sum{method="${escapeLabel(method)}",route="${escapeLabel(route)}"} ${total}`);
    lines.push(`http_request_duration_ms_count{method="${escapeLabel(method)}",route="${escapeLabel(route)}"} ${count}`);
  }
  lines.push('# HELP process_uptime_seconds API process uptime in seconds.', '# TYPE process_uptime_seconds gauge');
  lines.push(`process_uptime_seconds ${((Date.now() - startedAt) / 1000).toFixed(3)}`);
  return `${lines.join('\n')}\n`;
}
