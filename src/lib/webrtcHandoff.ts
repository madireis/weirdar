import Peer from 'peerjs';

export type HandoffStatus =
  | 'initializing'
  | 'ready'
  | 'connected'
  | 'sending'
  | 'sent'
  | 'receiving'
  | 'received'
  | 'error';

export interface HandoffPayload {
  fileName: string;
  glbBuffer: ArrayBuffer;
}

export function startSenderSession(
  getPayload: () => Promise<HandoffPayload>,
  onStatus: (status: HandoffStatus, detail?: string) => void
): { peerIdPromise: Promise<string>; destroy: () => void } {
  const peer = new Peer();
  onStatus('initializing');

  const peerIdPromise = new Promise<string>((resolve, reject) => {
    peer.on('open', (id) => {
      onStatus('ready');
      resolve(id);
    });

    peer.on('error', (err) => {
      onStatus('error', err.message || 'WebRTC connection error');
      reject(err);
    });
  });

  peer.on('connection', (conn) => {
    onStatus('connected');
    conn.on('open', async () => {
      try {
        onStatus('sending');
        const payload = await getPayload();
        conn.send({
          type: 'scalear-glb',
          fileName: payload.fileName,
          glbBuffer: payload.glbBuffer,
        });
        onStatus('sent');
      } catch (err) {
        onStatus('error', err instanceof Error ? err.message : 'Failed to send model');
      }
    });

    conn.on('error', (err) => {
      onStatus('error', err.message || 'DataChannel error');
    });
  });

  return {
    peerIdPromise,
    destroy: () => {
      peer.destroy();
    },
  };
}

export function startReceiverSession(
  remotePeerId: string,
  onStatus: (status: HandoffStatus, detail?: string) => void,
  onReceiveFile: (file: File) => void
): () => void {
  const peer = new Peer();
  onStatus('initializing');

  peer.on('open', () => {
    onStatus('connected');
    const conn = peer.connect(remotePeerId, { reliable: true });

    conn.on('open', () => {
      onStatus('receiving');
    });

    conn.on('data', (data: unknown) => {
      const msg = data as { type?: string; fileName?: string; glbBuffer?: ArrayBuffer | Uint8Array };
      if (msg?.type === 'scalear-glb' && msg.glbBuffer) {
        const buffer =
          msg.glbBuffer instanceof ArrayBuffer
            ? msg.glbBuffer
            : new Uint8Array(msg.glbBuffer).buffer;
        const name = (msg.fileName || 'handoff_model').replace(/\.[^.]+$/, '') + '.glb';
        const file = new File([buffer], name, { type: 'model/gltf-binary' });
        onStatus('received');
        onReceiveFile(file);
      }
    });

    conn.on('error', (err) => {
      onStatus('error', err.message || 'Failed to receive model');
    });
  });

  peer.on('error', (err) => {
    onStatus('error', err.message || 'Could not reach desktop session');
  });

  return () => {
    peer.destroy();
  };
}
