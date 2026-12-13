import { useEffect, useState } from 'react';

// Обновляет текущее время, чтобы «долг» и прошедшие занятия
// пересчитывались без перезагрузки страницы.
export function useNow(intervalMs = 60000) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  return now;
}
