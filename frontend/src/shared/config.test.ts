import { describe, expect, it } from 'vitest';
import { backendUrl } from './config';

describe('backendUrl', () => {
  it('chỉ gắn địa chỉ backend khi API ở địa chỉ khác', () => {
    expect(backendUrl('/api/avatars/1', '/api')).toBe('/api/avatars/1');
    expect(backendUrl('/api/avatars/1', 'https://be.example.com/api')).toBe('https://be.example.com/api/avatars/1');
    expect(backendUrl('/avatars/av-01.svg', 'https://be.example.com/api')).toBe('/avatars/av-01.svg');
  });
});
