import { lazy, Suspense, useContext, type ComponentProps } from 'react';
import { AuthContext } from 'contexts/AuthContext';

const Panel = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  ? lazy(() => import('./SectionAssistant')) : null;

export default function Pilot(props: ComponentProps<NonNullable<typeof Panel>>) {
  const { authUser, profileType, sessionExpired } = useContext(AuthContext);
  if (!Panel || !authUser?._id || profileType !== 'ADMIN' || sessionExpired) return null;
  return <Suspense fallback={null}><Panel key={authUser._id} {...props} /></Suspense>;
}
