import type { Request } from 'express';

/**
 * Detrás del proxy de Railway, `req.ip` es la IP del proxy y todos los
 * clientes compartirían el mismo límite. Railway envía la IP real en X-Real-IP.
 */
export function getClientIp(req: Record<string, any>): string {
  const { headers, ip } = req as Request;
  const realIp = headers['x-real-ip'];
  return (typeof realIp === 'string' && realIp.trim()) || ip || 'unknown';
}
