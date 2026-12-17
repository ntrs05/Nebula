import type { AppEventBus } from '@/shared/event-bus';
import type { RealtimeHub } from '@/shared/realtime';
import { ServerAdminService } from './application/ServerAdminService';
import { ServerService } from './application/ServerService';
import { createServerInfrastructure } from './infrastructure';

let instance: ServerService | null = null;
let admin: ServerAdminService | null = null;

export function initServerModule(deps: { bus: AppEventBus; hub: RealtimeHub }): ServerService {
  const infra = createServerInfrastructure();
  instance = new ServerService(infra.servers, infra.settings, deps.bus, deps.hub);
  admin = new ServerAdminService(infra.admin, instance, deps.bus);
  return instance;
}

export function serverAdminService(): ServerAdminService {
  if (!admin) throw new Error('Module Server chưa được khởi tạo');
  return admin;
}

export function serverService(): ServerService {
  if (!instance) throw new Error('Module Server chưa được khởi tạo');
  return instance;
}
