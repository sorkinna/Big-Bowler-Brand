export class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api/competition/" + path, {
    method, cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new RequestError(response.status, data.error);
  return data.result;
}

// getRandomValues also works on a local HTTP development host.
export function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return [...bytes].map((n,i) => ([4,6,8,10].includes(i) ? "-" : "") + n.toString(16).padStart(2,"0")).join("");
}

export type Run = (task: () => Promise<void>) => void;

// One queue per mounted night. Capture the expected revision only when a
// request reaches the front. Retrying an uncertain write uses the same revision.
export function draftWriter(id: string, initial: number, snapshot: string) {
  let revision = initial;
  let saved = snapshot;
  let pending = Promise.resolve();
  const path = "nights/" + id;

  function enqueue(task: () => Promise<void>) {
    const next = pending.then(task);
    pending = next.catch(() => {});
    return next;
  }
  async function persist(value: string) {
    if (value === saved) return;
    revision = await api<number>(path + "/setup", "PUT", { ...JSON.parse(value), expected: revision });
    saved = value;
  }
  return {
    save: (value: string) => enqueue(() => persist(value)),
    start: (value: string) => enqueue(async () => {
      await persist(value);
      await api(path + "/start", "POST", { expected: revision });
    }),
    cancel: () => enqueue(async () => {
      await api(path + "/cancel", "POST", { expected: revision });
    }),
  };
}
