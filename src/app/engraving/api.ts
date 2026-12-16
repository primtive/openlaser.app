export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    const content = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      typeof content.detail === 'string' ? content.detail : response.statusText,
    );
  }
  return response;
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    if (body instanceof Blob) init.body = body;
    else {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }
  }
  const response = await request(path, init);
  return response.status === 204 ? (undefined as T) : response.json();
}

export async function readFile(id: string) {
  return new Uint8Array(await (await request(`/assets/${id}`)).arrayBuffer());
}

export async function upload(blob: Blob) {
  return (await api<{ id: string }>('/assets', 'POST', blob)).id;
}

export type User = { id: string; email: string; name: string };
export type CloudProject = {
  id: string;
  owner_id: string;
  author: string;
  name: string;
  revision: number;
  width: number;
  height: number;
  modified: string;
  asset_id: string;
  thumbnail_id: string | null;
  settings?: { thumbnail_version?: number };
};
export type Version = { revision: number; created: string; name: string };
export type Machine = { state: string; detail?: string };
export type Job = {
  id: string;
  name: string;
  author: string;
  owner_id: string;
  width: number;
  height: number;
  preset: string;
  state: string;
  detail?: string;
  created: string;
};
export type JobDetails = Job & {
  settings?: {
    card?: { dpi?: number };
    layers?: { id?: string; name: string; mode: 'line' | 'fill' | 'image'; output: boolean }[];
  };
  events: { id: number; state: string; detail?: string; created: string }[];
};
