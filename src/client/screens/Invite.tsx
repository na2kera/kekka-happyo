import { useEffect, useRef, useState } from 'react';

/** 招待リンク（QR と同じもの）を、スマホなら共有の画面で送り、それ以外ではコピーする。 */
export function Invite({ code, title }: { code: string; title: string }) {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    if (label === null) return;
    const timer = setTimeout(() => setLabel(null), 2500);
    return () => clearTimeout(timer);
  }, [label]);

  const url = `${location.origin}/r/${code}`;
  const dialog = useRef<HTMLDialogElement>(null);

  const invite = async () => {
    if ('share' in navigator && matchMedia('(pointer: coarse)').matches) {
      try {
        return await navigator.share({ title: `結果発表「${title}」`, url });
      } catch (e) {
        // 送るのをやめたときは何もしない。共有できない環境なら、リンクを見せる（続けて自動でコピーしようとしても、Safari では断られる）
        if (!(e instanceof DOMException && e.name === 'AbortError')) dialog.current?.showModal();
        return;
      }
    }
    await copy();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      dialog.current?.close();
      setLabel('コピーしました');
    } catch {
      if (!dialog.current?.open) dialog.current?.showModal();
    }
  };
  return (
    <>
      <button className="secondary" aria-live="polite" onClick={() => void invite()}>{label ?? '招待リンク'}</button>
      <dialog ref={dialog} className="invite" aria-label="招待リンク">
        <p>このリンクを送ってください</p>
        <input readOnly value={url} aria-label="招待リンク" onFocus={(e) => e.target.select()} />
        <button className="primary" onClick={() => void copy()}>コピー</button>
        <button className="plain" onClick={() => dialog.current?.close()}>閉じる</button>
      </dialog>
    </>
  );
}
