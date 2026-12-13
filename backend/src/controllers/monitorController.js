// Why: HTTP glue for managing per-bin uptime monitors and triggering immediate checks (requires manage token).
import * as monitorService from '../services/monitorService.js';

export async function listMonitors(req, res) {
  const monitors = await monitorService.listMonitors(res.locals.bin.slug);
  res.json({ monitors });
}

export async function createMonitor(req, res) {
  const monitor = await monitorService.createMonitor(res.locals.bin.slug, req.body);
  res.status(201).json({ monitor });
}

export async function updateMonitor(req, res) {
  const monitor = await monitorService.updateMonitor(
    res.locals.bin.slug,
    req.params.monitorId,
    req.body,
  );
  res.json({ monitor });
}

export async function deleteMonitor(req, res) {
  res.json(await monitorService.deleteMonitor(res.locals.bin.slug, req.params.monitorId));
}

export async function checkNow(req, res) {
  const monitor = await monitorService.checkMonitorNow(res.locals.bin.slug, req.params.monitorId);
  res.json({ monitor });
}
