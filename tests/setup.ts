import { afterAll } from 'vitest';
import { stopLogWriter } from '@/lib/log-store';

afterAll(async () => {
  await stopLogWriter();
});
