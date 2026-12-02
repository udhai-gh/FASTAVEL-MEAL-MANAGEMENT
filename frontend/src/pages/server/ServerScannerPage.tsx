import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { serverService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  GraduationCap,
  Keyboard,
  RefreshCw,
  ScanLine,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { ApprovedScanResult, VerifiedScanResult } from '../../types';

type ScannerPhase = 'idle' | 'scanning' | 'verifying' | 'verified' | 'approved' | 'rejected';

function playTone(type: 'scan' | 'success' | 'error', muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'scan') {
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else if (type === 'success') {
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(990, ctx.currentTime + 0.09);
      gain.gain.value = 0.1;
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.value = 220;
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    }
  } catch {
    // ignore audio block
  }
}

const ServerScannerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<ScannerPhase>('idle');
  const [verifiedData, setVerifiedData] = useState<VerifiedScanResult | null>(null);
  const [approvedData, setApprovedData] = useState<ApprovedScanResult | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ code: string; message: string } | null>(null);
  const [manualToken, setManualToken] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [autoApprove, setAutoApprove] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [cameraIndex, setCameraIndex] = useState(0);

  const html5QrRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const isHandlingScan = useRef(false);
  const readerId = 'fastavel-qr-reader';

  const stopCamera = useCallback(async () => {
    if (html5QrRef.current) {
      try {
        await html5QrRef.current.stop();
        html5QrRef.current.clear();
      } catch {
        // already stopped
      }
      html5QrRef.current = null;
    }
  }, []);

  const approveMutation = useMutation({
    mutationFn: (tokenId: number) =>
      serverService.approveQR(tokenId).then((r) => r.data.data as ApprovedScanResult),
    onSuccess: (data) => {
      playTone('success', muted);
      setApprovedData(data);
      setPhase('approved');
      queryClient.invalidateQueries({ queryKey: ['server-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-collections'] });
    },
    onError: (err: unknown) => {
      playTone('error', muted);
      const e = err as { response?: { data?: { error?: { code?: string; message?: string } } } };
      setErrorBanner({
        code: e?.response?.data?.error?.code || 'APPROVAL_FAILED',
        message: e?.response?.data?.error?.message || 'Unable to approve meal.',
      });
      setPhase('rejected');
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (rawToken: string) =>
      serverService.verifyQR(rawToken).then((r) => r.data.data as VerifiedScanResult),
    onSuccess: (data) => {
      setVerifiedData(data);
      if (autoApprove) {
        approveMutation.mutate(data.token_id);
      } else {
        playTone('scan', muted);
        setPhase('verified');
      }
    },
    onError: (err: unknown) => {
      playTone('error', muted);
      const e = err as { response?: { data?: { error?: { code?: string; message?: string } } } };
      setErrorBanner({
        code: e?.response?.data?.error?.code || 'INVALID_QR',
        message: e?.response?.data?.error?.message || 'QR verification failed.',
      });
      setPhase('rejected');
    },
  });

  const startCamera = useCallback(
    async (overrideIndex?: number) => {
      setCameraError('');
      setErrorBanner(null);
      setVerifiedData(null);
      setApprovedData(null);
      isHandlingScan.current = false;
      setPhase('scanning');

      await stopCamera();

      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        const devices = await Html5Qrcode.getCameras();
        if (!devices || devices.length === 0) {
          throw new Error('No camera detected on this device.');
        }

        // Prefer back/environment camera first on mobile
        const sorted = [...devices].sort((a, b) => {
          const aBack = /back|rear|environment/i.test(a.label) ? 0 : 1;
          const bBack = /back|rear|environment/i.test(b.label) ? 0 : 1;
          return aBack - bBack;
        });
        setCameras(sorted);
        const idx = overrideIndex !== undefined ? overrideIndex % sorted.length : cameraIndex % sorted.length;
        const selectedId = sorted[idx].id;

        const scanner = new Html5Qrcode(readerId);
        html5QrRef.current = scanner;

        await scanner.start(
          selectedId,
          { fps: 12, qrbox: { width: 220, height: 220 }, aspectRatio: 1 },
          async (decodedText: string) => {
            if (isHandlingScan.current) return;
            isHandlingScan.current = true;
            await stopCamera();
            setPhase('verifying');
            verifyMutation.mutate(decodedText.trim());
          },
          () => {}
        );
      } catch (err: unknown) {
        setPhase('idle');
        setShowManual(true);
        const msg = err instanceof Error ? err.message : 'Camera access blocked or unavailable.';
        setCameraError(`${msg} Use manual token verification below if testing on desktop.`);
      }
    },
    [cameraIndex, stopCamera, verifyMutation]
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleManualVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setErrorBanner(null);
    setVerifiedData(null);
    setApprovedData(null);
    setPhase('verifying');
    verifyMutation.mutate(manualToken.trim());
  };

  const resetAndScanNext = () => {
    setManualToken('');
    setErrorBanner(null);
    setVerifiedData(null);
    setApprovedData(null);
    startCamera();
  };

  const switchCamera = () => {
    const nextIdx = cameraIndex + 1;
    setCameraIndex(nextIdx);
    startCamera(nextIdx);
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Header & Controls */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Mobile QR Scanner</h1>
          <p className="text-xs text-slate-500 mt-0.5">Verify meal slot, student ID & Veg/Non-Veg category</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMuted((m) => !m)}
            className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            title={muted ? 'Unmute scanner beep' : 'Mute scanner beep'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setAutoApprove((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
              autoApprove
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
            title="Skip confirmation step for rapid line scanning"
          >
            <Zap className="w-3.5 h-3.5" />
            {autoApprove ? 'Auto-Approve ON' : '2-Step Verify'}
          </button>
        </div>
      </div>

      {/* IDLE STATE */}
      {phase === 'idle' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-7 text-center space-y-5 animate-pop-in">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-blue-600/20">
            <ScanLine className="w-10 h-10" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Ready to Scan Student QR</h2>
            <p className="text-xs text-slate-500 mt-1">
              Point your phone or webcam at the student’s Fastavel Meal Pass QR code.
            </p>
          </div>

          {cameraError && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium text-left">
              {cameraError}
            </div>
          )}

          <button
            onClick={() => startCamera()}
            className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
          >
            <Camera className="w-5 h-5" />
            Start Camera Scanner
          </button>
        </div>
      )}

      {/* SCANNING VIEWFINDER */}
      {phase === 'scanning' && (
        <div className="bg-slate-950 rounded-3xl overflow-hidden shadow-xl border border-slate-800 animate-pop-in">
          <div className="px-4 py-3 flex items-center justify-between text-white border-b border-slate-800">
            <span className="inline-flex items-center gap-2 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Camera Active
            </span>
            <div className="flex items-center gap-2">
              {cameras.length > 1 && (
                <button
                  onClick={switchCamera}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Switch
                </button>
              )}
              <button
                onClick={async () => {
                  await stopCamera();
                  setPhase('idle');
                }}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative aspect-square w-full bg-black flex items-center justify-center p-4">
            <div id={readerId} className="w-full h-full overflow-hidden rounded-2xl" />
            {/* Viewfinder Overlay Frame */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative w-56 h-56 rounded-2xl">
                <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />
                <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent animate-scan-line" />
              </div>
            </div>
          </div>
          <p className="text-center text-[11px] text-slate-400 py-2.5">Align QR inside the green frame</p>
        </div>
      )}

      {/* VERIFYING SPINNER */}
      {phase === 'verifying' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-full border-4 border-blue-100 border-t-blue-600 animate-spin mx-auto" />
          <p className="font-bold text-slate-800">Validating QR Token...</p>
          <p className="text-xs text-slate-400">Checking meal timing, student status & duplicate guard</p>
        </div>
      )}

      {/* VERIFIED — PROMINENT VEG / NON-VEG CATEGORY BEFORE APPROVING */}
      {phase === 'verified' && verifiedData && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden animate-pop-in">
          <div className={`bg-gradient-to-r ${mealThemes[verifiedData.meal_type].gradient} p-5 text-white flex items-center justify-between`}>
            <div className="flex items-center gap-3">
              <MealIcon mealType={verifiedData.meal_type} className="w-6 h-6" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">Valid Meal Pass</p>
                <h2 className="text-xl font-extrabold">{verifiedData.meal_label}</h2>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/20 text-xs font-bold">Ready to Serve</span>
          </div>

          <div className="p-6 space-y-5">
            {/* Prominent Food Category Banner */}
            <div
              className={`p-4 rounded-2xl border-2 flex items-center justify-between ${
                verifiedData.food_category === 'VEG'
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-rose-50 border-rose-300'
              }`}
            >
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Serve Food Category
                </p>
                <p className="text-xs font-medium text-slate-600 mt-0.5">{verifiedData.menu_item}</p>
              </div>
              <FoodCategoryBadge category={verifiedData.food_category} size="lg" />
            </div>

            {/* Student Identity Card */}
            <div className="bg-slate-50 rounded-2xl p-4 space-y-2.5 border border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Student Name</span>
                <span className="text-base font-extrabold text-slate-900">{verifiedData.student_name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Student ID</span>
                <span className="text-sm font-mono font-bold text-slate-800">{verifiedData.student_id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5" /> Department
                </span>
                <span className="text-xs font-semibold text-slate-700">{verifiedData.department}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" /> Hostel
                </span>
                <span className="text-xs font-semibold text-slate-700">{verifiedData.hostel_name}</span>
              </div>
            </div>

            {/* Approve / Cancel Buttons */}
            <div className="grid grid-cols-5 gap-3">
              <button
                onClick={() => {
                  setVerifiedData(null);
                  setPhase('idle');
                }}
                className="col-span-2 py-3.5 rounded-2xl border border-slate-200 text-slate-700 font-bold text-sm hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => approveMutation.mutate(verifiedData.token_id)}
                disabled={approveMutation.isPending}
                className="col-span-3 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 transition-all disabled:opacity-60"
              >
                {approveMutation.isPending ? 'Approving...' : 'Approve & Serve Meal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* APPROVED SUCCESS ANIMATION */}
      {phase === 'approved' && approvedData && (
        <div className="bg-white rounded-3xl border-2 border-emerald-300 shadow-xl p-7 text-center space-y-5 animate-success-bounce">
          <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-12 h-12" />
          </div>
          <div>
            <h2 className="text-2xl font-extrabold text-emerald-700">{approvedData.message}</h2>
            <p className="text-sm text-slate-600 mt-1">
              Served to <span className="font-bold text-slate-900">{approvedData.student_name}</span> (
              <span className="font-mono">{approvedData.student_id}</span>)
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <FoodCategoryBadge category={approvedData.food_category} size="lg" />
            <span className="text-xs font-mono font-semibold text-slate-500">
              {new Date(approvedData.collected_at).toLocaleTimeString('en-IN', {
                timeZone: 'Asia/Kolkata',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          </div>
          <button
            onClick={resetAndScanNext}
            className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-lg shadow-blue-600/25 transition-all"
          >
            Scan Next Student
          </button>
        </div>
      )}

      {/* REJECTED / DUPLICATE / EXPIRED / WRONG MEAL */}
      {phase === 'rejected' && errorBanner && (
        <div className="bg-white rounded-3xl border-2 border-rose-300 shadow-xl p-7 text-center space-y-5 animate-pop-in">
          <div className="w-20 h-20 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-11 h-11" />
          </div>
          <div>
            <span className="inline-block px-3 py-1 rounded-full bg-rose-100 text-rose-700 font-mono text-[11px] font-bold mb-2">
              {errorBanner.code}
            </span>
            <h2 className="text-xl font-extrabold text-rose-700">{errorBanner.message}</h2>
          </div>
          <button
            onClick={resetAndScanNext}
            className="w-full py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm transition-all"
          >
            Scan Another QR
          </button>
        </div>
      )}

      {/* Collapsible Manual Token Entry (Still strictly validated by backend!) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-bold text-slate-600"
        >
          <span className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-slate-400" />
            Manual Token Verification (Desktop / Fallback)
          </span>
          <span className="text-blue-600">{showManual ? 'Hide' : 'Open'}</span>
        </button>

        {showManual && (
          <form onSubmit={handleManualVerify} className="mt-3 flex gap-2">
            <input
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste QR token (FST_...)"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
            >
              Verify
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default ServerScannerPage;
