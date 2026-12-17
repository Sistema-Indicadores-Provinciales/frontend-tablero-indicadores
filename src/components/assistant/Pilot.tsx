import { lazy, Suspense, useContext, useEffect, useState, type ComponentProps } from 'react';
import { apiClient } from 'config/Axios';
import { AuthContext } from 'contexts/AuthContext';

const Panel = lazy(() => import('./SectionAssistant'));
type Props = ComponentProps<typeof Panel> & { revision: string; ready?: boolean };

export default function Pilot(props: Props) {
  const { authUser, profileType, sessionExpired } = useContext(AuthContext);
  if (!authUser?._id || profileType !== 'ADMIN' || sessionExpired) return null;
  return <VerifiedAssistant key={authUser._id} userId={authUser._id} {...props} />;
}

function VerifiedAssistant({ userId, revision, ready = true, ...view }: Props & { userId: string }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<{ data?: { _id: string; profileType: string } }>('/user', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setAllowed(data.data?._id === userId && data.data.profileType === 'ADMIN');
        }
      })
      .catch(() => { /* The assistant stays hidden if the role cannot be verified. */ });
    return () => controller.abort();
  }, [userId]);

  if (!allowed || !ready) return null;
  return <Suspense fallback={null}><Panel key={revision} {...view} /></Suspense>;
}
