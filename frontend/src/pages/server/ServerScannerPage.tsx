import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { serverService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon } from '../../components/MealIcon';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  GraduationCap,
  Keyboard,
  RefreshCw,
  ScanLine,
  User,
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
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    <div className="max-w-lg mx-auto space-y-5 animate-fade-slide-up">
      {/* Header & Controls */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Mobile QR Scanner</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">Verify meal slot, student ID & Veg/Non-Veg category</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMuted((m) => !m)}
            className="p-2.5 rounded-xl bg-[#151D27] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB] hover:bg-[#1B2633] transition-colors"
            title={muted ? 'Unmute scanner beep' : 'Mute scanner beep'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#34D399]" />}
          </button>
          <button
            onClick={() => setAutoApprove((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
              autoApprove
                ? 'bg-amber-500/15 text-[#F59E0B] border-amber-500/40'
                : 'bg-[#151D27] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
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
        <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-7 text-center space-y-5 animate-pop-in">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#10B981] to-[#34D399] text-slate-950 flex items-center justify-center mx-auto shadow-lg shadow-emerald-950/50">
            <ScanLine className="w-10 h-10" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#F9FAFB]">Ready to Scan Student QR</h2>
            <p className="text-xs text-[#9CA3AF] mt-1">
              Point your phone or webcam at the student’s Fastavel Meal Pass QR code.
            </p>
          </div>

          {cameraError && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-[#F59E0B] text-xs font-medium text-left">
              {cameraError}
            </div>
          )}

          <button
            onClick={() => startCamera()}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 font-extrabold text-sm shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
          >
            <Camera className="w-5 h-5" />
            Start Camera Scanner
          </button>
        </div>
      )}

      {/* SCANNING VIEWFINDER */}
      {phase === 'scanning' && (
        <div className="bg-[#111820] rounded-3xl overflow-hidden shadow-2xl border border-[#263442] animate-pop-in">
          <div className="px-4 py-3 flex items-center justify-between text-[#F9FAFB] border-b border-[#263442]">
            <span className="inline-flex items-center gap-2 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-[#34D399] animate-pulse" />
              Camera Active
            </span>
            <div className="flex items-center gap-2">
              {cameras.length > 1 && (
                <button
                  onClick={switchCamera}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B2633] hover:bg-[#243243] border border-[#263442] text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#34D399]" />
                  Switch
                </button>
              )}
              <button
                onClick={async () => {
                  await stopCamera();
                  setPhase('idle');
                }}
                className="p-1.5 rounded-lg bg-[#1B2633] hover:bg-[#243243] border border-[#263442]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative aspect-square w-full bg-[#0B0F14] flex items-center justify-center p-4">
            <div id={readerId} className="w-full h-full overflow-hidden rounded-2xl" />
            {/* High-Contrast Emerald Viewfinder Overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative w-56 h-56 rounded-2xl">
                <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-[#34D399] rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-[#34D399] rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-[#34D399] rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-[#34D399] rounded-br-xl" />
                <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-[#34D399] to-transparent animate-scan-line" />
              </div>
            </div>
          </div>
          <p className="text-center text-[11px] text-[#9CA3AF] py-2.5">Align QR inside the emerald frame</p>
        </div>
      )}

      {/* VERIFYING SPINNER */}
      {phase === 'verifying' && (
        <div className="bg-[#151D27] rounded-3xl border border-[#263442] p-10 text-center space-y-3 shadow-lg">
          <div className="w-12 h-12 rounded-full border-4 border-emerald-500/20 border-t-[#10B981] animate-spin mx-auto" />
          <p className="font-bold text-[#F9FAFB]">Validating QR Token...</p>
          <p className="text-xs text-[#9CA3AF]">Checking meal timing, student status & duplicate guard</p>
        </div>
      )}

      {/* VERIFIED — PROMINENT VEG / NON-VEG CATEGORY BEFORE APPROVING */}
      {phase === 'verified' && verifiedData && (
        <div className="bg-[#151D27] rounded-3xl border border-[#10B981]/50 shadow-xl overflow-hidden animate-pop-in">
          <div className="bg-gradient-to-r from-[#10B981] to-teal-600 p-5 text-slate-950 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <MealIcon mealType={verifiedData.meal_type} className="w-6 h-6 text-slate-950" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-950/75">Valid Meal Pass</p>
                <h2 className="text-xl font-extrabold">{verifiedData.meal_label}</h2>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-slate-950/15 text-xs font-bold">Ready to Serve</span>
          </div>

          <div className="p-6 space-y-5">
            {/* Prominent Food Category Banner */}
            <div
              className={`p-4 rounded-2xl border-2 flex items-center justify-between ${
                verifiedData.food_category === 'VEG'
                  ? 'bg-emerald-500/10 border-[#10B981]/50'
                  : 'bg-rose-500/10 border-rose-500/50'
              }`}
            >
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#9CA3AF]">
                  Serve Food Category
                </p>
                <p className="text-xs font-medium text-[#F9FAFB] mt-0.5">{verifiedData.menu_item}</p>
              </div>
              <FoodCategoryBadge category={verifiedData.food_category} size="lg" />
            </div>

            {/* Student Identity Card with Prominent Profile Photo */}
            <div className="bg-[#1B2633] rounded-2xl p-4 space-y-3 border border-[#263442]">
              <div className="flex items-center gap-4 pb-3 border-b border-[#263442]">
                <div className="w-16 h-16 rounded-2xl bg-[#111820] border-2 border-[#10B981]/50 flex items-center justify-center overflow-hidden flex-shrink-0 shadow-md">
                  {verifiedData.profile_photo_url ? (
                    <img
                      src={verifiedData.profile_photo_url}
                      alt={verifiedData.student_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-8 h-8 text-[#34D399]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-extrabold text-[#F9FAFB] truncate">{verifiedData.student_name}</p>
                  <p className="text-sm font-mono font-bold text-[#34D399] mt-0.5">{verifiedData.student_id}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] text-[10px] font-bold uppercase">
                      Valid • Unused
                    </span>
                    <span className="text-[11px] font-mono text-[#9CA3AF]">{verifiedData.session_date}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#9CA3AF] flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5" /> Department
                </span>
                <span className="text-xs font-semibold text-[#F9FAFB]">{verifiedData.department}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#9CA3AF] flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" /> Hostel
                </span>
                <span className="text-xs font-semibold text-[#F9FAFB]">{verifiedData.hostel_name}</span>
              </div>
            </div>

            {/* Approve / Cancel Buttons */}
            <div className="grid grid-cols-5 gap-3">
              <button
                onClick={() => {
                  setVerifiedData(null);
                  setPhase('idle');
                }}
                className="col-span-2 py-3.5 rounded-2xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] font-bold text-sm hover:bg-[#233142] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => approveMutation.mutate(verifiedData.token_id)}
                disabled={approveMutation.isPending}
                className="col-span-3 py-3.5 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-110 text-slate-950 font-extrabold text-sm shadow-lg shadow-emerald-950/50 transition-all disabled:opacity-60"
              >
                {approveMutation.isPending ? 'Approving...' : 'Approve & Serve Meal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* APPROVED SUCCESS ANIMATION */}
      {phase === 'approved' && approvedData && (
        <div className="bg-[#151D27] rounded-3xl border-2 border-[#22C55E]/70 shadow-2xl p-7 text-center space-y-5 animate-success-bounce">
          <div className="relative w-20 h-20 mx-auto">
            <div className="w-20 h-20 rounded-full bg-[#22C55E]/15 border-2 border-[#22C55E]/50 text-[#22C55E] flex items-center justify-center overflow-hidden">
              {approvedData.profile_photo_url ? (
                <img
                  src={approvedData.profile_photo_url}
                  alt={approvedData.student_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <CheckCircle2 className="w-12 h-12" />
              )}
            </div>
            {approvedData.profile_photo_url && (
              <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#22C55E] text-slate-950 flex items-center justify-center border-2 border-[#151D27]">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            )}
          </div>
          <div>
            <h2 className="text-2xl font-extrabold text-[#22C55E]">{approvedData.message}</h2>
            <p className="text-sm text-[#9CA3AF] mt-1">
              Served to <span className="font-bold text-[#F9FAFB]">{approvedData.student_name}</span> (
              <span className="font-mono text-[#34D399]">{approvedData.student_id}</span>)
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <FoodCategoryBadge category={approvedData.food_category} size="lg" />
            <span className="text-xs font-mono font-semibold text-[#9CA3AF]">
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
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 font-extrabold text-sm shadow-lg shadow-emerald-950/50 transition-all"
          >
            Scan Next Student
          </button>
        </div>
      )}

      {/* REJECTED / DUPLICATE / EXPIRED / WRONG MEAL */}
      {phase === 'rejected' && errorBanner && (
        <div className="bg-[#151D27] rounded-3xl border-2 border-[#EF4444]/75 shadow-2xl p-7 text-center space-y-5 animate-card-shake">
          <div className="w-20 h-20 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#EF4444] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-11 h-11" />
          </div>
          <div>
            <span className="inline-block px-3 py-1 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/35 text-red-400 font-mono text-[11px] font-bold mb-2">
              {errorBanner.code}
            </span>
            <h2 className="text-xl font-extrabold text-red-400">{errorBanner.message}</h2>
          </div>
          <button
            onClick={resetAndScanNext}
            className="w-full py-4 rounded-2xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] font-extrabold text-sm transition-all"
          >
            Scan Another QR
          </button>
        </div>
      )}

      {/* Collapsible Manual Token Entry */}
      <div className="bg-[#151D27] rounded-2xl border border-[#263442] p-4">
        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
        >
          <span className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#10B981]" />
            Manual Token Verification (Desktop / Fallback)
          </span>
          <span className="text-[#34D399]">{showManual ? 'Hide' : 'Open'}</span>
        </button>

        {showManual && (
          <form onSubmit={handleManualVerify} className="mt-3 flex gap-2">
            <input
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste QR token (FST_...)"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/60 font-mono text-xs focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-slate-950 text-xs font-bold transition-colors"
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
