import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getPaths } from './paths';
import { log } from './logger';
import { killProcessTree } from './media-tools';
import { fetchJson } from './download';

let serverChild: ChildProcess | null = null;
let serverPort: number | null = null;
let serverExitInfo: string | null = null;

export function ollamaBaseUrl(port: number): string {
  return `http://127.0.0.1:${port}`;
}

export async function pingOllama(port: number, timeoutMs = 1500): Promise<boolean> {
  try {
    const res = await fetch(`${ollamaBaseUrl(port)}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function stopOllamaServer(): void {
  if (serverChild) {
    try {
      killProcessTree(serverChild);
    } catch {
      // ignore
    }
    serverChild = null;
    serverPort = null;
  }
}

export function ownOllamaServerRunning(): boolean {
  return !!serverChild;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error('ABORTED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Ensures that an Ollama server answers on the given port. Starts the bundled
 * Ollama server if none is reachable. Returns true when the server is ready.
 */
export async function ensureOllamaServer(port: number, signal?: AbortSignal): Promise<boolean> {
  const p = getPaths();
  if (await pingOllama(port)) return true;
  if (!fs.existsSync(p.ollama)) return false;

  if (serverChild && serverPort !== port) {
    stopOllamaServer();
  }

  if (!serverChild) {
    serverExitInfo = null;
    log('info', 'ollama', `Starting bundled Ollama server on port ${port}`);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      OLLAMA_HOST: `127.0.0.1:${port}`,
      OLLAMA_MODELS: p.ollamaModels,
      OLLAMA_KEEP_ALIVE: '20m',
    };
    const child = spawn(p.ollama, ['serve'], {
      cwd: p.ollamaDir,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverChild = child;
    serverPort = port;
    let errTail = '';
    child.stdout?.on('data', (d: Buffer) => {
      const text = d.toString('utf8').trim();
      if (text) log('debug', 'ollama-server', text.slice(0, 2000));
    });
    child.stderr?.on('data', (d: Buffer) => {
      const text = d.toString('utf8');
      errTail = (errTail + text).slice(-2000);
      if (text.trim()) log('debug', 'ollama-server', text.trim().slice(0, 2000));
    });
    child.on('exit', (code) => {
      if (serverChild === child) {
        serverExitInfo = errTail.trim() || `exit code ${code}`;
        serverChild = null;
        serverPort = null;
      }
    });
    child.on('error', (err) => {
      serverExitInfo = err.message;
      if (serverChild === child) {
        serverChild = null;
        serverPort = null;
      }
    });
  }

  const deadline = Date.now() + 75_000;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error('ABORTED');
    if (await pingOllama(port, 1200)) return true;
    if (!serverChild) {
      log('warn', 'ollama', 'Ollama server exited during startup', serverExitInfo);
      return false;
    }
    try {
      await wait(450, signal);
    } catch {
      return false;
    }
  }
  log('warn', 'ollama', 'Ollama server startup timed out');
  return false;
}

export interface OllamaTag {
  name: string;
  model?: string;
  size?: number;
}

export async function listOllamaModels(port: number, signal?: AbortSignal): Promise<string[]> {
  try {
    const data = await fetchJson<{ models?: OllamaTag[] }>(`${ollamaBaseUrl(port)}/api/tags`, {
      timeoutMs: 5000,
      signal,
    });
    return (data.models ?? []).map((m) => m.name ?? m.model ?? '').filter(Boolean);
  } catch {
    return [];
  }
}

export function ollamaManifestPath(modelsDir: string, name: string): string {
  const [modelPart, tagPart] = name.includes(':') ? name.split(':') : [name, 'latest'];
  const safeModel = modelPart.replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeTag = (tagPart || 'latest').replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(modelsDir, 'manifests', 'registry.ollama.ai', 'library', safeModel, safeTag);
}

export function isOllamaModelInstalled(name: string): boolean {
  try {
    return fs.existsSync(ollamaManifestPath(getPaths().ollamaModels, name));
  } catch {
    return false;
  }
}

/** Removes an Ollama model manifest and all blob layers it references. */
export function deleteOllamaModel(name: string): void {
  const p = getPaths();
  const manifestPath = ollamaManifestPath(p.ollamaModels, name);
  if (!fs.existsSync(manifestPath)) return;
  const blobsDir = path.join(p.ollamaModels, 'blobs');
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      config?: { digest?: string };
      layers?: { digest?: string }[];
    };
    const digests = new Set<string>();
    if (manifest.config?.digest) digests.add(manifest.config.digest);
    for (const layer of manifest.layers ?? []) {
      if (layer?.digest) digests.add(layer.digest);
    }
    for (const digest of digests) {
      const match = /^sha256:([a-f0-9]+)$/i.exec(digest);
      if (!match) continue;
      const blob = path.join(blobsDir, `sha256-${match[1].toLowerCase()}`);
      if (fs.existsSync(blob)) fs.rmSync(blob, { force: true });
    }
  } catch (err) {
    log('warn', 'ollama', 'Could not parse manifest while deleting model', err);
  }
  try {
    fs.rmSync(manifestPath, { force: true });
  } catch (err) {
    log('warn', 'ollama', 'Could not delete model manifest', err);
  }
  let dir = path.dirname(manifestPath);
  for (let depth = 0; depth < 5; depth++) {
    try {
      if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
        fs.rmdirSync(dir);
        dir = path.dirname(dir);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
}

export interface PullProgress {
  status: string;
  completed?: number;
  total?: number;
  percent?: number | null;
}

export async function pullOllamaModel(
  port: number,
  name: string,
  onProgress: (p: PullProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${ollamaBaseUrl(port)}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, stream: true }),
    signal,
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ollama pull failed: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let lastError: string | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      try {
        const obj = JSON.parse(line) as {
          status?: string;
          digest?: string;
          total?: number;
          completed?: number;
          error?: string;
        };
        if (obj.error) lastError = obj.error;
        const total = obj.total ?? undefined;
        const completed = obj.completed ?? undefined;
        onProgress({
          status: obj.status ?? 'Working…',
          completed,
          total,
          percent: total && total > 0 && completed !== undefined ? Math.min(100, (completed / total) * 100) : null,
        });
      } catch {
        // partial JSON line, ignore
      }
    }
  }
  if (lastError) throw new Error(lastError);
  // Validate the model is now present
  const tags = await listOllamaModels(port);
  const present =
    tags.includes(name) ||
    tags.includes(`${name}:latest`) ||
    (name.endsWith(':latest') && tags.includes(name.replace(':latest', '')));
  if (!present && !isOllamaModelInstalled(name)) {
    throw new Error(`Model ${name} was not found after pull`);
  }
}

export interface ChatOptions {
  temperature?: number;
  json?: boolean;
  signal?: AbortSignal;
  numCtx?: number;
  numPredict?: number;
  timeoutMs?: number;
}

export async function chatOllama(
  port: number,
  model: string,
  system: string,
  user: string,
  opts: ChatOptions = {},
): Promise<string> {
  const payload: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    stream: false,
    options: {
      temperature: opts.temperature ?? 0.3,
      num_ctx: opts.numCtx ?? 8192,
      num_predict: opts.numPredict ?? 2048,
    },
  };
  if (opts.json) payload.format = 'json';
  const signals: AbortSignal[] = [];
  if (opts.signal) signals.push(opts.signal);
  if (opts.timeoutMs) signals.push(AbortSignal.timeout(opts.timeoutMs));
  const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
  const res = await fetch(`${ollamaBaseUrl(port)}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  }
  const data = (await res.json()) as { message?: { content?: string }; response?: string; error?: string };
  if (data.error) throw new Error(data.error);
  return data.message?.content ?? data.response ?? '';
}
