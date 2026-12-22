// ブラウザに覚えておく値。localStorage が使えないときは、そのタブの間だけ覚える。
// 開発中だけ、URL に ?p=1 などを付けると保存先が分かれる（1つのブラウザで何人ぶんも開いて試すため）。

const memory = new Map<string, string>();
const suffix = !import.meta.env.DEV ? '' : /[?&]p=(\w{1,8})/.exec(location.search)?.[1] ?? '';
const key = (name: string) => `kekka.${name}${suffix && `.${suffix}`}`;

export function read(name: string): string | null {
  try {
    return localStorage.getItem(key(name)) ?? memory.get(key(name)) ?? null;
  } catch {
    return memory.get(key(name)) ?? null;
  }
}

export function write(name: string, value: string): void {
  memory.set(key(name), value);
  try {
    localStorage.setItem(key(name), value);
  } catch {
    // メモリには残っている
  }
}

export function forget(name: string): void {
  memory.delete(key(name));
  try {
    localStorage.removeItem(key(name));
  } catch {
    // 消せなくても困らない
  }
}

/** この端末の印。同じ席に戻るために使う。 */
export function playerToken(): string {
  const old = read('token');
  if (old !== null) return old;
  const t = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  write('token', t);
  return t;
}
