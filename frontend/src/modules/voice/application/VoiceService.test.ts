// @vitest-environment jsdom
import { EventBus, type AppEvents } from '@/shared/event-bus';
import { RealtimeHub } from '@/shared/realtime';
import { afterEach, expect, it, vi } from 'vitest';
import { VoiceService } from './VoiceService';
import { resetVoiceStore, useVoiceStore } from './voiceStore';

function setup() {
  const bus = new EventBus<AppEvents>();
  const playToggleSound = vi.fn<(_enabled: boolean) => Promise<void>>().mockResolvedValue(undefined);
  const service = new VoiceService(
    { listByServer: vi.fn(), join: vi.fn(), leave: vi.fn(), update: vi.fn(), heartbeat: vi.fn() },
    { getMicrophone: vi.fn() },
    { join: vi.fn(), leave: vi.fn(), handleSignal: vi.fn(), onRemoteStream: vi.fn() },
    { watch: vi.fn(), unwatch: vi.fn(), unwatchAll: vi.fn() },
    bus,
    new RealtimeHub({
      connect: vi.fn(), disconnect: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), publish: vi.fn(),
      onEvent: vi.fn(), onStateChange: vi.fn(),
    }, bus),
    { playToggleSound },
  );
  return { service, bus, playToggleSound };
}

afterEach(resetVoiceStore);

it('phát một âm cho mỗi lần bật hoặc tắt micro và loa', () => {
  const { service, playToggleSound } = setup();
  service.toggleMute();
  service.toggleMute();
  service.toggleDeafen();
  service.toggleDeafen();

  expect(playToggleSound.mock.calls).toEqual([[false], [true], [false], [true]]);
});

it('không phát âm bật micro khi trình duyệt chưa cấp quyền', () => {
  const { service, bus, playToggleSound } = setup();
  const notify = vi.fn();
  bus.subscribe('ui.toast', notify);
  useVoiceStore.setState({ muted: true, micError: 'Micro bị chặn' });

  service.toggleMute();

  expect(useVoiceStore.getState().muted).toBe(true);
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }));
  expect(playToggleSound).not.toHaveBeenCalled();
});
