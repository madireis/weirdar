import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import '@google/model-viewer';

export interface ArSupportStatus {
  isSecureContext: boolean;
  hasWebXR: boolean;
  isIOS: boolean;
  canLaunchNativeAR: boolean;
}

export interface ModelViewerARHandle {
  /** Must be called synchronously inside a user click/tap handler to preserve user gesture! */
  activateARSync: () => Promise<boolean>;
  getSupport: () => ArSupportStatus;
}

interface ModelViewerARProps {
  glbUrl: string | null;
  usdzUrl: string | null;
  arScaleLocked: boolean;
  modelName: string;
}

interface ModelViewerElement extends HTMLElement {
  canActivateAR?: boolean;
  activateAR?: () => Promise<void>;
}

export const ModelViewerAR = forwardRef<ModelViewerARHandle, ModelViewerARProps>(
  ({ glbUrl, usdzUrl, arScaleLocked, modelName }, ref) => {
    const viewerRef = useRef<ModelViewerElement>(null);
    const [arPresenting, setArPresenting] = useState(false);

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (typeof navigator !== 'undefined' &&
        navigator.platform === 'MacIntel' &&
        navigator.maxTouchPoints > 1);

    const supportRef = useRef<ArSupportStatus>({
      isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
      hasWebXR: false,
      isIOS,
      canLaunchNativeAR: false,
    });

    // Pre-check WebXR support so activateAR can be called synchronously on tap
    useEffect(() => {
      let active = true;
      async function probe() {
        const isSecureContext = window.isSecureContext;
        let hasWebXR = false;
        if (isSecureContext && 'xr' in navigator && navigator.xr) {
          try {
            hasWebXR = await navigator.xr.isSessionSupported('immersive-ar');
          } catch {
            hasWebXR = false;
          }
        }
        if (!active) return;
        supportRef.current = {
          isSecureContext,
          hasWebXR,
          isIOS,
          canLaunchNativeAR: hasWebXR || (isIOS && Boolean(usdzUrl)),
        };
      }
      probe();
      return () => {
        active = false;
      };
    }, [isIOS, usdzUrl]);

    // Track model-viewer ar-status so the element is visible during WebXR DOM overlay
    useEffect(() => {
      const el = viewerRef.current;
      if (!el) return;

      const handleArStatus = (event: Event) => {
        const customEvent = event as CustomEvent<{ status?: string }>;
        const status = customEvent.detail?.status;
        if (status === 'session-started' || status === 'object-placed') {
          setArPresenting(true);
        } else if (status === 'not-presenting' || status === 'failed') {
          setArPresenting(false);
        }
      };

      el.addEventListener('ar-status', handleArStatus);
      return () => {
        el.removeEventListener('ar-status', handleArStatus);
      };
    }, [glbUrl]);

    useImperativeHandle(ref, () => ({
      getSupport: () => supportRef.current,
      activateARSync: () => {
        const el = viewerRef.current;
        if (!el || typeof el.activateAR !== 'function') {
          return Promise.resolve(false);
        }
        // Call activateAR() synchronously before any await so browser user-gesture is preserved
        try {
          setArPresenting(true);
          const promise = el.activateAR();
          return promise
            .then(() => true)
            .catch(() => {
              setArPresenting(false);
              return false;
            });
        } catch {
          setArPresenting(false);
          return Promise.resolve(false);
        }
      },
    }));

    if (!glbUrl) return null;

    // Exclude `scene-viewer` when src is a `blob:` URL because the external
    // Google Scene Viewer app cannot read browser blob URLs and closes immediately.
    const isBlobSrc = glbUrl.startsWith('blob:');
    const arModes = isBlobSrc ? 'webxr quick-look' : 'webxr scene-viewer quick-look';

    return (
      <div
        className={
          arPresenting
            ? 'fixed inset-0 z-50 h-full w-full pointer-events-auto'
            : 'fixed inset-0 -z-10 h-full w-full pointer-events-none'
        }
        aria-hidden={!arPresenting}
      >
        <model-viewer
          ref={viewerRef}
          src={glbUrl}
          ios-src={usdzUrl ?? undefined}
          alt={modelName}
          ar
          ar-modes={arModes}
          ar-scale={arScaleLocked ? 'fixed' : 'auto'}
          camera-controls
          shadow-intensity="1"
        />
      </div>
    );
  }
);

ModelViewerAR.displayName = 'ModelViewerAR';
