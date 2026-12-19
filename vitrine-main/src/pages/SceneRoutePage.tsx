import { getSceneById } from '@app/scene-registry';
import { SceneShell } from '@components/SceneShell';
import { Button } from '@ui-sdk/react/button';
import { useNavigate, useParams } from 'react-router';

export function SceneRoutePage() {
  const { sceneId } = useParams<{ sceneId: string }>();
  const navigate = useNavigate();
  const scene = getSceneById(sceneId);

  if (!scene) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-6 text-[var(--ink-primary)]">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
          <p className="font-mono text-xs text-[var(--accent-brand)]">404</p>
          <h1 className="mt-1 text-lg font-semibold text-[var(--ink-primary)]">Work not found</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            No registered work matches{' '}
            <code className="rounded bg-[var(--bg-pill)] px-1.5 py-0.5 font-mono text-xs text-[var(--ink-primary)]">
              /scenes/{sceneId ?? ''}
            </code>
            .
          </p>
          <Button
            onClick={() => void navigate('/')}
            className="mt-5 inline-flex cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-pill)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            Back to Vitrine
          </Button>
        </div>
      </div>
    );
  }

  return <SceneShell key={scene.meta.id} scene={scene} />;
}
