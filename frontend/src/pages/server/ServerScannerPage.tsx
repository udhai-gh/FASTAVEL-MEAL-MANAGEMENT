import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { serverService } from '../../services';
import type { VerifiedStudent } from '../../types';
import { AlertCircle, Camera, CheckCircle2, Scan, X } from 'lucide-react';

type ScanState = 'idle' | 'scanning' | 'verifying' | 'verified' | 'approved' | 'error';

const ServerScannerPage: React.FC = () => {
  const [scanState, setScanState] = useState<ScanState>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [verifiedStudent, setVerifiedStudent] = useState<VerifiedStudent | null>(null);
  const [manualToken, setManualToken] = useState('');
  const [showManual, setShowManual] = useState(false);
  const qrScannerRef = useRef<{ clear?: () => void } | null>(null);
  const scannerContainerId = 'qr-reader';
  const queryClient = useQueryClient();

  const verifyMutation = useMutation({
    mutationFn: (token: string) => serverService.verifyToken(token).then((r) => r.data.data as VerifiedStudent),
    onSuccess: (data) => {
      setVerifiedStudent(data);
      setScanState('verified');
    },
    onError: (err: { response?: { data?: { error?: { message?: string; code?: string } } } }) => {
      setErrorMsg(err?.response?.data?.error?.message || 'Verification failed');
      setScanState('error');
    },
  });

  const approveMutation = useMutation({
    mutationFn: (tokenId: number) => serverService.approveToken(tokenId).then((r) => r.data.data),
    onSuccess: () => {
      setScanState('approved');
      queryClient.invalidateQueries({ queryKey: ['server-recent'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setErrorMsg(err?.response?.data?.error?.message || 'Approval failed');
      setScanState('error');
    },
  });

  const stopScanner = useCallback(() => {
    if (qrScannerRef.current?.clear) {
      try {
        qrScannerRef.current.clear();
      } catch {
        // swallow
      }
      qrScannerRef.current = null;
    }
  }, []);

  const startScanner = useCallback(async () => {
    setScanState('scanning');
    setErrorMsg('');
    setVerifiedStudent(null);

    try {
      // Dynamically import html5-qrcode to avoid SSR issues
      const { Html5QrcodeScanner } = await import('html5-qrcode');
      const scanner = new Html5QrcodeScanner(
        scannerContainerId,
        { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
        false
      );
      qrScannerRef.current = scanner as unknown as { clear?: () => void };

      scanner.render(
        (decodedText: string) => {
          // Stop scanner immediately after successful scan
          stopScanner();
          setScanState('verifying');
          verifyMutation.mutate(decodedText.trim());
        },
        () => {} // Ignore scan errors
      );
    } catch {
      setScanState('idle');
      setShowManual(true);
      setErrorMsg('Camera not available. Use manual token entry below.');
    }
  }, [stopScanner, verifyMutation]);

  useEffect(() => () => stopScanner(), [stopScanner]);

  const handleManualVerify = () => {
    if (!manualToken.trim()) return;
    setScanState('verifying');
    setErrorMsg('');
    setVerifiedStudent(null);
    verifyMutation.mutate(manualToken.trim());
  };

  const reset = () => {
    setScanState('idle');
    setVerifiedStudent(null);
    setErrorMsg('');
    setManualToken('');
    stopScanner();
  };

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">QR Scanner</h1>
        <p className="text-slate-500 mt-1">Scan student dinner QR to verify and approve.</p>
      </div>

      {/* Idle */}
      {scanState === 'idle' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 flex items-center justify-center mx-auto">
            <Scan className="w-8 h-8 text-blue-600" />
          </div>
          <div>
            <p className="font-semibold text-slate-800">Ready to Scan</p>
            <p className="text-slate-500 text-sm mt-1">Tap below to open camera and scan student's QR code.</p>
          </div>
          <button
            onClick={startScanner}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors flex items-center justify-center gap-2"
          >
            <Camera className="w-5 h-5" />
            Open QR Scanner
          </button>
          <button
            onClick={() => setShowManual(!showManual)}
            className="text-sm text-slate-500 underline hover:text-slate-700"
          >
            Enter token manually
          </button>
          {showManual && (
            <div className="flex gap-2 mt-3">
              <input
                type="text"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="DNR_..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handleManualVerify}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-medium text-sm hover:bg-blue-700 transition-colors"
              >
                Verify
              </button>
            </div>
          )}
        </div>
      )}

      {/* Scanning */}
      {scanState === 'scanning' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">Camera Active</span>
            <button onClick={reset} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div id={scannerContainerId} className="w-full" />
        </div>
      )}

      {/* Verifying */}
      {scanState === 'verifying' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mx-auto mb-4" />
          <p className="font-semibold text-slate-700">Verifying token...</p>
        </div>
      )}

      {/* Verified — Show student & approve */}
      {scanState === 'verified' && verifiedStudent && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-blue-50 p-5 border-b border-blue-100 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-blue-600" />
            <p className="font-semibold text-blue-800">Student Verified</p>
          </div>
          <div className="p-6 space-y-4">
            <InfoRow label="Name" value={verifiedStudent.student_name} highlight />
            <InfoRow label="Student ID" value={verifiedStudent.student_id} />
            <InfoRow label="Hostel" value={verifiedStudent.hostel} />
            <InfoRow label="Block" value={verifiedStudent.block} />
            <InfoRow label="Room" value={verifiedStudent.room_number} />
            <InfoRow label="Dinner Date" value={verifiedStudent.dinner_date} />
            <div className="flex items-center gap-2 pt-2">
              <span className="text-xs text-slate-500">Token Status:</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium border border-green-200">
                {verifiedStudent.status}
              </span>
            </div>
          </div>
          <div className="p-6 border-t border-slate-100 grid grid-cols-2 gap-3">
            <button
              onClick={reset}
              className="py-3 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => approveMutation.mutate(verifiedStudent.token_id)}
              disabled={approveMutation.isPending}
              className="py-3 rounded-xl bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white font-semibold transition-colors"
            >
              {approveMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  Approving...
                </span>
              ) : (
                'APPROVE DINNER'
              )}
            </button>
          </div>
        </div>
      )}

      {/* Approved */}
      {scanState === 'approved' && (
        <div className="bg-white rounded-2xl border border-green-200 shadow-sm p-8 text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-green-600 mx-auto" />
          <div>
            <p className="text-2xl font-bold text-green-700">Dinner Approved ✓</p>
            <p className="text-slate-500 mt-1">Meal has been served and recorded.</p>
          </div>
          <button
            onClick={reset}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors"
          >
            Scan Next Student
          </button>
        </div>
      )}

      {/* Error */}
      {scanState === 'error' && (
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-8 text-center space-y-4">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
          <div>
            <p className="text-lg font-bold text-red-700">Verification Failed</p>
            <p className="text-slate-500 mt-1 text-sm">{errorMsg}</p>
          </div>
          <button
            onClick={reset}
            className="w-full py-3 rounded-xl bg-slate-600 hover:bg-slate-700 text-white font-semibold transition-colors"
          >
            Try Again
          </button>
        </div>
      )}
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: string; highlight?: boolean }> = ({ label, value, highlight }) => (
  <div className="flex justify-between items-center">
    <span className="text-sm text-slate-500">{label}</span>
    <span className={`text-sm font-semibold ${highlight ? 'text-slate-900 text-base' : 'text-slate-700'}`}>{value}</span>
  </div>
);

export default ServerScannerPage;
