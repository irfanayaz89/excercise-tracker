import { Directory, File, Paths } from 'expo-file-system';

/**
 * Proof photos on disk. While a set runs, the camera saves candidates to the cache; when it ends,
 * the best one moves to the documents folder under the set's id, with the body points of that
 * frame (for the face blur and framing). Kept a day, then deleted; also deleted with its set.
 * Nothing here ever leaves the phone: only a proof card the user shares does.
 */

export const KEEP_MS = 24 * 60 * 60 * 1000;

export interface PhotoMeta {
  v: 1;
  /** Width / height of the saved photo. */
  aspect: number;
  /** Body points of the frame, as the app draws them (x, y in 0..1, visibility), 33 × 3. */
  points: number[];
  takenAt: number;
}

export interface ProofPhoto {
  uri: string;
  meta: PhotoMeta;
}

function dir(base: Directory, name: string): Directory {
  const d = new Directory(base, name);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

const candidates = () => dir(Paths.cache, 'proof-candidates');
const kept = () => dir(Paths.document, 'proof-photos');

/** A plain file path (what the camera thread writes to), not a file:// URL. */
export function candidateDirPath(): string {
  return decodeURI(candidates().uri.replace(/^file:\/\//, '')).replace(/\/$/, '');
}

export const candidateName = (id: number) => `c${id}.jpg`;

function remove(f: File): void {
  try {
    if (f.exists) f.delete();
  } catch {
    // Already gone.
  }
}

export function dropCandidates(ids: number[]): void {
  if (!ids.length) return;
  try {
    const d = candidates();
    for (const id of ids) remove(new File(d, candidateName(id)));
  } catch {
    // The cache is cleared at the next set anyway.
  }
}

/** A new set starts with no candidates left over (a set that crashed or was left). */
export function clearCandidates(): void {
  try {
    const d = new Directory(Paths.cache, 'proof-candidates');
    if (d.exists) d.delete();
  } catch {
    // ignore
  }
}

/** Keep candidate `id` as the photo of saved set `sessionId`. */
export function keepPhoto(id: number, sessionId: string, meta: Omit<PhotoMeta, 'v'>): boolean {
  try {
    const src = new File(candidates(), candidateName(id));
    if (!src.exists) return false;
    const d = kept();
    const dest = new File(d, `${sessionId}.jpg`);
    remove(dest);
    src.move(dest);
    new File(d, `${sessionId}.json`).write(JSON.stringify({ v: 1, ...meta }));
    return true;
  } catch {
    return false;
  }
}

function parseMeta(raw: string): PhotoMeta | null {
  try {
    const o = JSON.parse(raw) as Partial<PhotoMeta>;
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    if (o.v !== 1 || !num(o.aspect) || !num(o.takenAt) || !Array.isArray(o.points) || o.points.length !== 99) return null;
    if (!o.points.every(num)) return null;
    return o as PhotoMeta;
  } catch {
    return null;
  }
}

/** The photo of a set, if one is kept and not past its day (an expired one is deleted here). */
export function getPhoto(sessionId: string, now = Date.now()): ProofPhoto | null {
  try {
    const d = kept();
    const img = new File(d, `${sessionId}.jpg`);
    const json = new File(d, `${sessionId}.json`);
    if (!img.exists || !json.exists) return null;
    const meta = parseMeta(json.textSync());
    if (!meta || now - meta.takenAt > KEEP_MS) {
      deletePhoto(sessionId);
      return null;
    }
    return { uri: img.uri, meta };
  } catch {
    return null;
  }
}

export function deletePhoto(sessionId: string): void {
  try {
    const d = kept();
    remove(new File(d, `${sessionId}.jpg`));
    remove(new File(d, `${sessionId}.json`));
  } catch {
    // ignore
  }
}

export function clearPhotos(): void {
  try {
    const d = new Directory(Paths.document, 'proof-photos');
    if (d.exists) d.delete();
  } catch {
    // ignore
  }
}

/** Delete every photo past its day (at app start and before a set). */
export function prunePhotos(now = Date.now()): void {
  try {
    for (const f of kept().list()) {
      if (!(f instanceof File) || !f.name.endsWith('.json')) continue;
      const id = f.name.slice(0, -'.json'.length);
      const meta = parseMeta(f.textSync());
      if (!meta || now - meta.takenAt > KEEP_MS) deletePhoto(id);
    }
  } catch {
    // ignore
  }
}
