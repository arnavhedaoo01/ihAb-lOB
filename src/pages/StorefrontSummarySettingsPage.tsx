import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Mic,
  MicOff,
  QrCode,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  computeAnalytics,
  formatDateTime,
  formatINR,
} from '../lib/businessEngine';
import {
  decryptCloudBackup,
  deleteEncryptedCloudBackup,
  listEncryptedCloudBackups,
  signInWithGoogle,
  signOutGoogle,
  uploadEncryptedCloudBackup,
  type CloudBackupMeta,
} from '../lib/firebase';
import {
  buildStorefrontShareText,
  downloadJsonFile,
  generateQrDataUrl,
  getWhatsAppShareUrl,
} from '../lib/shareUtils';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { AppLanguage, AudioSession, CandidateAudioEntry, ShopSnapshot } from '../types';

export const StorefrontSummarySettingsPage: React.FC = () => {
  const {
    snapshot,
    activePage,
    firebaseUser,
    updateShopProfile,
    saveProduct,
    saveAudioSession,
    updateAudioCandidateStatus,
    purgeAllAudioNow,
    confirmNewBill,
    recordExpense,
    adjustStock,
    restoreSnapshot,
    resetToClean,
    initDemoShop,
    setActivePage,
    pendingSyncCount,
    markBackupSynced,
    showToast,
  } = useShop();

  // Storefront QR
  const [storeQr, setStoreQr] = useState('');

  // Daily Audio Summary state
  const [recordingSession, setRecordingSession] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [analyzingAudio, setAnalyzingAudio] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Settings & Cloud Backup state
  const [shopNameInput, setShopNameInput] = useState(snapshot?.shopProfile.shopName || '');
  const [taglineInput, setTaglineInput] = useState(snapshot?.shopProfile.storefrontTagline || '');
  const [passphrase, setPassphrase] = useState('');
  const [cloudBackups, setCloudBackups] = useState<CloudBackupMeta[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);

  useEffect(() => {
    if (snapshot) {
      setShopNameInput(snapshot.shopProfile.shopName);
      setTaglineInput(snapshot.shopProfile.storefrontTagline);
    }
  }, [snapshot?.shopProfile.shopName, snapshot?.shopProfile.storefrontTagline]);

  useEffect(() => {
    if (activePage === 'settings' && firebaseUser) {
      void listEncryptedCloudBackups().then(setCloudBackups).catch(() => {});
    }
  }, [activePage, firebaseUser]);

  if (!snapshot) return null;

  // 1. STOREFRONT PAGE
  if (activePage === 'storefront') {
    const visibleProducts = snapshot.products.filter((p) => p.storefrontVisible);
    const shareText = buildStorefrontShareText(snapshot.shopProfile, snapshot.products);

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Digital Storefront</h1>
            <p className="text-sm text-slate-500">
              Public catalog only — customer udhaar balances and business analytics stay strictly private.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={async () => {
                const qr = await generateQrDataUrl(shareText);
                setStoreQr(qr);
              }}
              className="h-11 px-4 rounded-xl border border-slate-300 bg-white text-sm font-medium inline-flex items-center gap-2"
            >
              <QrCode className="w-4 h-4" />
              <span>Storefront QR</span>
            </button>
            <a
              href={getWhatsAppShareUrl(shareText)}
              target="_blank"
              rel="noopener noreferrer"
              className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Share Storefront on WhatsApp</span>
            </a>
          </div>
        </div>

        {/* Public Storefront Hero Card */}
        <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 min-h-[220px] bg-slate-900">
            <img
              src="/src/assets/images/kirana_staples_showcase_1796049641637.jpg"
              alt={snapshot.shopProfile.shopName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-3">
            <div className="text-xs font-semibold text-amber-700">Customer-Facing Shop Catalog</div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {snapshot.shopProfile.shopName}
            </h2>
            <p className="text-sm text-slate-600">{snapshot.shopProfile.storefrontTagline}</p>
            <div className="text-xs text-slate-500 pt-1">
              {snapshot.shopProfile.address}
              {snapshot.shopProfile.city ? `, ${snapshot.shopProfile.city}` : ''}
              {snapshot.shopProfile.phone ? ` · Order Call/WhatsApp: ${snapshot.shopProfile.phone}` : ''}
            </div>
          </div>
        </div>

        {storeQr && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4 max-w-md">
            <img src={storeQr} alt="Storefront QR" className="w-28 h-28 rounded-xl border border-slate-200" />
            <div className="space-y-2">
              <div className="text-sm font-bold text-slate-900">Scan to view shop catalog</div>
              <button
                onClick={() => setStoreQr('')}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Hide QR
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {snapshot.products.map((p) => (
            <div
              key={p.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <div className="font-mono font-bold tabular-nums text-slate-900">
                    {formatINR(p.sellingPrice)}
                  </div>
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Per {p.unit} · {p.stockQty > 0 ? 'In Stock' : 'Out of Stock'}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={p.storefrontVisible}
                    onChange={(e) =>
                      void saveProduct({ ...p, storefrontVisible: e.target.checked })
                    }
                    className="accent-slate-900"
                  />
                  <span>Show on Storefront</span>
                </label>
                {p.storefrontVisible && (
                  <a
                    href={getWhatsAppShareUrl(
                      `Hi ${snapshot.shopProfile.shopName}, I'd like to order ${p.name} (${formatINR(p.sellingPrice)}/${p.unit}).`,
                      snapshot.shopProfile.phone
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-emerald-700 hover:underline"
                  >
                    Order via WhatsApp
                  </a>
                )}
              </div>
            </div>
          ))}
          {visibleProducts.length === 0 && (
            <div className="col-span-full py-10 text-center text-sm text-slate-500">
              Enable “Show on Storefront” on products to build your public catalog.
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. DAILY SUMMARY & OPT-IN AUDIO REVIEW PAGE
  if (activePage === 'summary') {
    const analytics = computeAnalytics(snapshot);

    const startOptInRecording = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
          const base64 = await new Promise<string>((resolve) => {
            const r = new FileReader();
            r.onloadend = () => resolve(String(r.result || '').split(',')[1] || '');
            r.readAsDataURL(blob);
          });
          await analyzeAudioOrTranscript('', base64);
        };
        mediaRecRef.current = recorder;
        recorder.start();
        setRecordingSession(true);
      } catch {
        showToast('Microphone unavailable. You can paste or type a day transcript below.');
      }
    };

    const stopOptInRecording = () => {
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        mediaRecRef.current.stop();
      }
      setRecordingSession(false);
    };

    const analyzeAudioOrTranscript = async (transcriptText: string, audioBase64 = '') => {
      setAnalyzingAudio(true);
      try {
        const res = await fetch('/api/ai/daily-audio-summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: transcriptText,
            audioBase64,
            mimeType: 'audio/webm',
            catalogSummary: snapshot.products.map((p) => ({ id: p.id, name: p.name, sellingPrice: p.sellingPrice })),
            customersSummary: snapshot.customers.map((c) => ({ id: c.id, name: c.name })),
            employeesSummary: snapshot.employees.map((e) => ({ id: e.id, name: e.name })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Could not analyze audio session.');
          return;
        }
        const now = new Date();
        const expiresAt = new Date(
          now.getTime() + snapshot.shopProfile.audioRetentionHours * 3600 * 1000
        ).toISOString();

        const newSession: AudioSession = {
          id: `aud-${Date.now()}`,
          title: `Audio Session · ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
          startedAt: now.toISOString(),
          endedAt: now.toISOString(),
          expiresAt,
          transcript: data.transcript || transcriptText,
          summaryText: data.summaryText || 'Extracted candidate entries for review.',
          status: 'recorded',
          candidateEntries: (data.candidateEntries || []).map((c: Record<string, unknown>, idx: number) => ({
            id: `cand-${Date.now()}-${idx}`,
            type: (c.type as CandidateAudioEntry['type']) || 'unclear',
            summary: String(c.summary || ''),
            confidence: Number(c.confidence) || 0.75,
            customerName: c.customerName ? String(c.customerName) : undefined,
            amount: c.amount !== undefined ? Number(c.amount) : undefined,
            paidAmount: c.paidAmount !== undefined ? Number(c.paidAmount) : undefined,
            paymentMethod: (c.paymentMethod as CandidateAudioEntry['paymentMethod']) || 'cash',
            productName: c.productName ? String(c.productName) : undefined,
            quantity: c.quantity !== undefined ? Number(c.quantity) : undefined,
            speakerName: c.speakerName ? String(c.speakerName) : undefined,
            speakerUncertain: Boolean(c.speakerUncertain ?? true),
            status: 'pending',
          })),
        };
        await saveAudioSession(newSession);
        setLiveTranscript('');
        showToast('Audio session extracted for your review. Nothing saved to ledger yet.');
      } finally {
        setAnalyzingAudio(false);
      }
    };

    const confirmCandidate = async (sessionId: string, cand: CandidateAudioEntry) => {
      if (cand.type === 'expense') {
        await recordExpense(
          cand.summary.slice(0, 60),
          'Daily Audio Review',
          cand.amount || 0,
          cand.paymentMethod === 'upi' ? 'upi' : 'cash',
          '',
          'Confirmed from daily audio summary'
        );
      } else if (cand.type === 'sale') {
        await confirmNewBill({
          customerName: cand.customerName || 'Walk-in Customer',
          items: [
            {
              productId: '',
              productName: cand.productName || cand.summary.slice(0, 40),
              quantity: Math.max(1, cand.quantity || 1),
              unit: 'Pc',
              unitPrice: cand.amount || 0,
              total: cand.amount || 0,
            },
          ],
          discount: 0,
          paidAmount: cand.paidAmount ?? cand.amount ?? 0,
          paymentMethod: cand.paymentMethod || 'cash',
          notes: 'Confirmed from daily audio summary',
          speakerUncertain: cand.speakerUncertain,
        });
      } else if (cand.type === 'stock_update' && cand.productName) {
        const prod = snapshot.products.find((p) =>
          p.name.toLowerCase().includes(cand.productName!.toLowerCase())
        );
        if (prod) {
          await adjustStock(prod.id, cand.quantity || -1, 'wastage', cand.summary);
        }
      }
      await updateAudioCandidateStatus(sessionId, cand.id, 'confirmed');
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              End-of-Day Summary & Audio Review
            </h1>
            <p className="text-sm text-slate-500">
              Opt-in audio sessions auto-expire in {snapshot.shopProfile.audioRetentionHours}h. Nothing is saved to your books without confirmation.
            </p>
          </div>
          <button
            onClick={() => {
              if ('speechSynthesis' in window) {
                const msg = `Today's sales are ${Math.round(analytics.todaySales)} rupees. Expenses are ${Math.round(analytics.todayExpenses)} rupees. Total pending udhaar is ${Math.round(analytics.totalUdhaarOutstanding)} rupees.`;
                window.speechSynthesis.speak(new SpeechSynthesisUtterance(msg));
              }
            }}
            className="h-11 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold whitespace-nowrap"
          >
            Speak Daily Recap
          </button>
        </div>

        {/* Daily Numbers Recap */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Today's Sales</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{formatINR(analytics.todaySales)}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Cash + UPI Collected</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatINR(analytics.todayCash + analytics.todayUpi)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Udhaar Given Today</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatINR(analytics.todayCredit)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Today's Expenses</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{formatINR(analytics.todayExpenses)}</div>
          </div>
        </div>

        {/* Opt-in Audio Capture Panel */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Opt-In Counter Audio Session
              </h2>
              <p className="text-xs text-slate-500">
                Foreground recording only while active. Visible indicator stays on during capture.
              </p>
            </div>
            <button
              onClick={() => (recordingSession ? stopOptInRecording() : void startOptInRecording())}
              className={`h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 ${
                recordingSession ? 'bg-red-600 text-white' : 'bg-amber-600 hover:bg-amber-700 text-white'
              }`}
            >
              {recordingSession ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                  <MicOff className="w-4 h-4" />
                  <span>Stop & Extract Entries</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>Start Counter Recording</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={liveTranscript}
              onChange={(e) => setLiveTranscript(e.target.value)}
              placeholder="Or paste spoken day notes to extract candidate bills, expenses & stock changes…"
              className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
            <button
              disabled={analyzingAudio || !liveTranscript.trim()}
              onClick={() => void analyzeAudioOrTranscript(liveTranscript)}
              className="h-11 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold disabled:opacity-40 whitespace-nowrap"
            >
              {analyzingAudio ? 'Extracting…' : 'Analyze Notes'}
            </button>
          </div>
        </div>

        {/* Review -> Edit -> Confirm -> Save Queue */}
        <div className="space-y-4">
          {snapshot.audioSessions.map((sess) => (
            <div key={sess.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-bold text-slate-900">{sess.title}</h3>
                  <div className="text-xs text-slate-500 tabular-nums">
                    Auto-expires: {formatDateTime(sess.expiresAt)} · {sess.summaryText}
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
                Transcript: “{sess.transcript}”
              </div>

              <div className="divide-y divide-slate-100">
                {sess.candidateEntries.map((cand) => (
                  <div key={cand.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{cand.summary}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Type: {cand.type} · Confidence: {Math.round(cand.confidence * 100)}%
                        {cand.speakerUncertain ? ' · Speaker uncertain (confirm attribution)' : ''}
                      </div>
                    </div>

                    {cand.status === 'pending' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => void updateAudioCandidateStatus(sess.id, cand.id, 'discarded')}
                          className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-100"
                        >
                          Discard
                        </button>
                        <button
                          onClick={() => void confirmCandidate(sess.id, cand)}
                          className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm & Save</span>
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`text-xs font-semibold capitalize ${
                          cand.status === 'confirmed' ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {cand.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 3. SETTINGS PAGE (Google Auth, Encrypted Backup, Language, Audio Retention, Demo/Reset)
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Shop Settings & Backup</h1>
          <p className="text-sm text-slate-500">
            Your shop records live in local IndexedDB on this device. Cloud backup is optional and encrypted with your passphrase.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('backup')}
          className="h-10 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          Open Sync & Encrypted Backup ({pendingSyncCount} pending)
        </button>
      </div>

      {/* Shop Profile & Language */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await updateShopProfile({
            shopName: shopNameInput.trim() || snapshot.shopProfile.shopName,
            storefrontTagline: taglineInput.trim(),
          });
        }}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">Shop Profile & Preferences</h2>
          <PWAInstallButton compact />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600">Shop Name</label>
            <input
              type="text"
              value={shopNameInput}
              onChange={(e) => setShopNameInput(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Assistant Language</label>
            <select
              value={snapshot.shopProfile.language}
              onChange={(e) =>
                void updateShopProfile({ language: e.target.value as AppLanguage })
              }
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white mt-1"
            >
              <option value="hinglish">Hinglish</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="mr">मराठी (Marathi)</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-600">Storefront Tagline</label>
          <input
            type="text"
            value={taglineInput}
            onChange={(e) => setTaglineInput(e.target.value)}
            className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm mt-1"
          />
        </div>

        <button
          type="submit"
          className="h-11 px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
        >
          Save Shop Details
        </button>
      </form>

      {/* Firebase Google Sign-In + User-Controlled Encrypted Cloud Backup */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-slate-800" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Google Account & Optional Encrypted Backup
              </h2>
              <p className="text-xs text-slate-500">
                Signing in never uploads local data automatically. Backups are encrypted on your phone before upload.
              </p>
            </div>
          </div>

          {firebaseUser ? (
            <button
              onClick={async () => {
                await signOutGoogle();
                setCloudBackups([]);
                showToast('Signed out of Google.');
              }}
              className="h-10 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out ({firebaseUser.email})</span>
            </button>
          ) : (
            <button
              onClick={async () => {
                try {
                  await signInWithGoogle();
                  const list = await listEncryptedCloudBackups();
                  setCloudBackups(list);
                  showToast('Signed in with Google. Local data remains on your phone.');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
                }
              }}
              className="h-11 px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>

        {firebaseUser && (
          <div className="pt-3 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter backup encryption passphrase (min 4 chars)"
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                disabled={cloudBusy}
                onClick={async () => {
                  setCloudBusy(true);
                  try {
                    const created = await uploadEncryptedCloudBackup(snapshot, passphrase);
                    setCloudBackups((prev) => [created, ...prev]);
                    await markBackupSynced('cloud');
                    showToast('Encrypted backup uploaded to your Google account.');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Backup failed.');
                  } finally {
                    setCloudBusy(false);
                  }
                }}
                className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                {cloudBusy ? 'Encrypting…' : 'Upload Encrypted Backup'}
              </button>
            </div>

            {cloudBackups.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {cloudBackups.map((b) => (
                  <div key={b.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <div className="font-semibold text-slate-900">{b.shopName}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {formatDateTime(b.createdAtIso)} · {b.recordSummary}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          if (!passphrase) {
                            showToast('Enter your passphrase above to decrypt and restore.');
                            return;
                          }
                          try {
                            const restored = await decryptCloudBackup(b, passphrase);
                            await restoreSnapshot(restored);
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'Restore failed.');
                          }
                        }}
                        className="h-9 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                      >
                        Decrypt & Restore
                      </button>
                      <button
                        onClick={async () => {
                          await deleteEncryptedCloudBackup(b.id);
                          setCloudBackups((prev) => prev.filter((x) => x.id !== b.id));
                          showToast('Cloud backup deleted.');
                        }}
                        className="h-9 px-2.5 rounded-lg border border-slate-300 text-slate-500 hover:text-red-600"
                        aria-label="Delete backup"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Audio Retention & Local JSON Backup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-slate-800" />
            <h2 className="font-display text-base font-bold text-slate-900">Audio Privacy & Expiry</h2>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">
              Auto-Delete Audio Sessions After
            </label>
            <select
              value={snapshot.shopProfile.audioRetentionHours}
              onChange={(e) =>
                void updateShopProfile({
                  audioRetentionHours: Number(e.target.value) as 24 | 72 | 168,
                })
              }
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white mt-1"
            >
              <option value={24}>24 Hours</option>
              <option value={72}>3 Days (72 Hours)</option>
              <option value={168}>7 Days</option>
            </select>
          </div>
          <button
            onClick={() => void purgeAllAudioNow()}
            className="h-10 px-4 rounded-xl border border-red-300 text-red-700 text-xs font-semibold hover:bg-red-50"
          >
            Delete All Audio Sessions Now
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">Local Device Data</h2>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() =>
                downloadJsonFile(
                  `bol-bahi-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  snapshot
                )
              }
              className="h-10 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>Export Local JSON</span>
            </button>
            <label className="h-10 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Restore JSON File</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = async () => {
                    try {
                      const parsed = JSON.parse(String(reader.result || '')) as ShopSnapshot;
                      if (!parsed.shopProfile || !Array.isArray(parsed.products)) {
                        showToast('Invalid BOL-BAHI backup file.');
                        return;
                      }
                      await restoreSnapshot(parsed);
                    } catch {
                      showToast('Could not read JSON backup file.');
                    }
                  };
                  reader.readAsText(f);
                }}
              />
            </label>
          </div>
          <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2.5">
            <button
              onClick={() => void initDemoShop()}
              className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800"
            >
              Reload Demo Shop Data
            </button>
            <button
              onClick={() => void resetToClean()}
              className="h-10 px-4 rounded-xl border border-red-300 text-red-700 text-xs font-semibold hover:bg-red-50"
            >
              Wipe Local Device Storage
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
