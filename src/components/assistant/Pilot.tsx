import { lazy, Suspense, useContext, useEffect, useState, type ComponentProps } from 'react';
import { apiClient } from 'config/Axios';
import { AuthContext } from 'contexts/AuthContext';
import type { InfantReference } from './infantMortality';

const Panel = lazy(() => import('./SectionAssistant'));
type Props = ComponentProps<typeof Panel> & {
  revision: string; ready?: boolean; prepareReference?: (signal: AbortSignal) => Promise<InfantReference>;
};

export default function Pilot(props: Props) {
  const { authUser, profileType, sessionExpired } = useContext(AuthContext);
  if (!authUser?._id || profileType !== 'ADMIN' || sessionExpired) return null;
  return <VerifiedAssistant key={authUser._id} userId={authUser._id} {...props} />;
}

function VerifiedAssistant({ userId, revision, ready = true, prepareReference, ...view }: Props & { userId: string }) {
  const [allowed, setAllowed] = useState(false);
  const [reference, setReference] = useState<{ revision: string; value: InfantReference }>();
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

  useEffect(() => {
    if (!allowed || !ready || !prepareReference) return;
    const controller = new AbortController();
    const save = (value: InfantReference) => {
      if (!controller.signal.aborted) setReference({ revision, value });
    };
    prepareReference(controller.signal).then(save, () => save({ status: 'unavailable' }));
    return () => controller.abort();
  }, [allowed, ready, prepareReference, revision]);

  if (!allowed || !ready) return null;
  const infantReference = prepareReference ? reference?.revision === revision ? reference.value : { status: 'loading' as const } : undefined;
  return <Suspense fallback={null}><Panel key={revision} {...view} infantReference={infantReference} /></Suspense>;
}
