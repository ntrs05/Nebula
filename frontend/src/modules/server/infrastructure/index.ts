import type { ServerAdminRepository, ServerRepository, ServerSettingsRepository } from '../application/ports';
import { HttpServerAdminRepository } from './HttpServerAdminRepository';
import { HttpServerRepository, HttpServerSettingsRepository, registerServerWire } from './HttpServerRepository';

export function createServerInfrastructure(): { servers: ServerRepository; settings: ServerSettingsRepository; admin: ServerAdminRepository } {
  registerServerWire();
  return { servers: new HttpServerRepository(), settings: new HttpServerSettingsRepository(), admin: new HttpServerAdminRepository() };
}
