import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Copy, Check, Smartphone, Wifi } from 'lucide-react';
import { startSenderSession, type HandoffPayload, type HandoffStatus } from '../lib/webrtcHandoff';

interface QrHandoffModalProps {
  isOpen: boolean;
  onClose: () => void;
  getPayload: () => Promise<HandoffPayload>;
}

export const QrHandoffModal: React.FC<QrHandoffModalProps> = ({
  isOpen,
  onClose,
  getPayload,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [handoffUrl, setHandoffUrl] = useState<string>('');
  const [status, setStatus] = useState<HandoffStatus>('initializing');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    const session = startSenderSession(getPayload, (newStatus, detail) => {
      if (!active) return;
      setStatus(newStatus);
      if (detail) setErrorDetail(detail);
    });

    session.peerIdPromise
      .then(async (peerId) => {
        if (!active) return;
        const url = new URL(window.location.href);
        url.searchParams.set('peer', peerId);
        const fullUrl = url.toString();
        setHandoffUrl(fullUrl);

        const dataUrl = await QRCode.toDataURL(fullUrl, {
          width: 240,
          margin: 2,
          color: {
            dark: '#141311',
            light: '#F5EFE6',
          },
        });
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        // Handled in onStatus
      });

    return () => {
      active = false;
      session.destroy();
    };
  }, [isOpen, getPayload]);

  if (!isOpen) return null;

  const statusText: Record<HandoffStatus, string> = {
    initializing: 'Starting peer-to-peer session...',
    ready: 'Scan with your phone camera to transfer 1:1 .GLB',
    connected: 'Phone connected! Preparing transfer...',
    sending: 'Sending meter-scaled .GLB via WebRTC...',
    sent: 'Transferred! Tap "Place in Room (AR)" on your phone.',
    receiving: 'Receiving...',
    received: 'Received!',
    error: errorDetail || 'Connection error',
  };

  const handleCopy = async () => {
    if (!handoffUrl) return;
    await navigator.clipboard.writeText(handoffUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-sm rounded-3xl border border-[#E6C79C]/25 bg-[#1A1815] p-6 text-[#F5EFE6] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-[#A69E91] transition hover:bg-[#2A2621] hover:text-[#F5EFE6]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6C79C]/15 text-[#E6C79C]">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">Send to Phone (QR)</h3>
            <p className="text-xs text-[#A69E91]">Direct WebRTC P2P • No cloud storage</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl bg-[#F5EFE6] p-4">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="ScaleAR QR Handoff" className="h-52 w-52 rounded-lg" />
          ) : (
            <div className="flex h-52 w-52 items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#141311] border-t-transparent" />
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-[#141311] px-3 py-2.5 text-center text-xs font-medium text-[#E6C79C]">
          <Wifi className="h-3.5 w-3.5 shrink-0" />
          <span>{statusText[status]}</span>
        </div>

        {handoffUrl && (
          <button
            type="button"
            onClick={handleCopy}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E6C79C]/20 bg-[#221F1B] px-3 py-2 text-xs font-medium text-[#D8CFC2] transition hover:border-[#E6C79C]/50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Link Copied' : 'Copy Handoff Link'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
