import { useLocalSearchParams } from 'expo-router';

import type { SessionMode } from '@/domain';
import { SessionScreen } from '@/features/study';

export default function SessionRoute() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: SessionMode = params.mode === 'failed' ? 'failed' : 'daily';

  return <SessionScreen mode={mode} />;
}
