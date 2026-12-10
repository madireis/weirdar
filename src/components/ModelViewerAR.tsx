import { forwardRef, useImperativeHandle, useRef } from 'react';
import '@google/model-viewer';

export interface ArSupportStatus {
  isSecureContext: boolean;
  hasWebXR: boolean;
  isIOS: boolean;
  canLaunchNativeAR: boolean;
}

export interface ModelViewerARHandle {
  activateAR: () => Promise<boolean>;
  checkSupport: () => Promise<ArSupportStatus>;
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

    const checkSupport = async (): Promise<ArSupportStatus> => {
      const isSecureContext = window.isSecureContext;
      const ua = navigator.userAgent || '';
      const isIOS =
        /iPad|iPhone|iPod/.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

      let hasWebXR = false;
      if (isSecureContext && 'xr' in navigator && navigator.xr) {
        try {
          hasWebXR = await navigator.xr.isSessionSupported('immersive-ar');
        } catch {
          hasWebXR = false;
        }
      }

      // Note: Google Scene Viewer cannot read in-memory `blob:` URLs and will
      // immediately close if launched with one. Only use native AR when WebXR
      // (Android Chrome) or Quick Look (iOS Safari) is available.
      const canLaunchNativeAR = hasWebXR || (isIOS && Boolean(usdzUrl));

      return {
        isSecureContext,
        hasWebXR,
        isIOS,
        canLaunchNativeAR,
      };
    };

    useImperativeHandle(ref, () => ({
      checkSupport,
      activateAR: async () => {
        const support = await checkSupport();
        if (!support.canLaunchNativeAR) {
          return false;
        }
        const el = viewerRef.current;
        if (!el || typeof el.activateAR !== 'function') {
          return false;
        }
        try {
          await el.activateAR();
          return true;
        } catch {
          return false;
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
        className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-0"
        aria-hidden="true"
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
