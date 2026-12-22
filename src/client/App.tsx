import { lazy, Suspense } from 'react';
import { usePath } from './lib/router.ts';
import { Home } from './screens/Home.tsx';
import { Player } from './screens/Player.tsx';

// メイン画面は演出の部品が重いので、参加者のスマホでは読み込まない
const Host = lazy(() => import('./screens/Host.tsx'));
const Dev = import.meta.env.DEV ? lazy(() => import('./screens/Dev.tsx')) : null;

export function App() {
  const path = usePath();
  const host = /^\/host\/(\d{4})$/.exec(path);
  const room = /^\/r\/(\d{4})$/.exec(path);
  if (room) return <Player key={room[1]} code={room[1]!} />;
  return (
    <Suspense>
      {host ? <Host key={host[1]} code={host[1]!} /> : Dev && path.startsWith('/dev/') ? <Dev path={path} /> : <Home create={path === '/new'} />}
    </Suspense>
  );
}
