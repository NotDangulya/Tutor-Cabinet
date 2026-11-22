const QUEUE_KEY = 'tutor-calendar:queue';

function readRaw() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRaw(queue) {
  try {
    if (!queue.length) localStorage.removeItem(QUEUE_KEY);
    else localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error('Не удалось сохранить очередь изменений', error);
  }
}

export function readQueue() {
  return readRaw().filter((item) => item && item.kind && item.id);
}

export function enqueue(kind, payload) {
  const queue = readRaw();
  const op = {
    id: `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    kind,
    payload,
    at: Date.now(),
  };
  queue.push(op);
  writeRaw(queue);
  return op;
}

export function shiftQueue(opId) {
  writeRaw(readRaw().filter((item) => item.id !== opId));
}

export function clearQueue() {
  writeRaw([]);
}

export function queueSize() {
  return readRaw().length;
}
