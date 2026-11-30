import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  BarChart3,
  Check,
  ClipboardList,
  Copy,
  Edit3,
  FileAudio,
  IndianRupee,
  MessageCircle,
  Mic,
  MicOff,
  Package,
  PhoneCall,
  PhoneOff,
  Radio,
  Receipt,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  encodeFloat32SamplesToWavBase64,
  floatTo16BitPcmBase64,
  mergeFloat32Chunks,
  pcm16Base64ToFloat32,
  resampleFloat32,
} from '../lib/audioUtils';
import {
  analyzeInventoryAlerts,
  computeAnalytics,
  computeBillTotals,
  formatINR,
  parseVoiceOffline,
} from '../lib/businessEngine';
import { buildWhatsAppBillText, getWhatsAppShareUrl } from '../lib/shareUtils';
import type { Bill, BillItem, PaymentMethod, VoiceActionProposal } from '../types';

type AssistantMode = 'counter' | 'gemini_live' | 'live_transcribe';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface LiveTurn {
  id: string;
  speaker: 'you' | 'bolbahi';
  text: string;
  timestamp: string;
}

const QUICK_PROMPTS = [
  'Bol Bahi, Ramesh ko do tel, teen biscuit aur ek sabun diya. 100 rupaye cash liye.',
  'Change the quantity to 10',
  'Remove the last item',
  'Haan, confirm karo',
  'Ramesh ne 200 rupaye UPI se jama kiye',
  'Tempo bhada 150 rupaye cash kharcha',
  'Show today’s sales',
];

function buildWsUrl(path: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}

export const AssistantPage: React.FC = () => {
  const {
    snapshot,
    activeEmployee,
    confirmNewBill,
    recordRepayment,
    recordExpense,
    adjustStock,
    addCustomDemandItem,
    setActivePage,
    setPageFilterQuery,
    showToast,
  } = useShop();

  const [mode, setMode] = useState<AssistantMode>('counter');

  // --- Mode 1: Confirmation-First Voice Counter state ---
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      text: 'Namaste! Tap Speak or Wispr Dictate, or say "Bol Bahi" to record a sale, udhaar, payment, expense, or ask about today’s business.',
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [wakeModeEnabled, setWakeModeEnabled] = useState(false);
  const [voiceSpeakEnabled, setVoiceSpeakEnabled] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [pendingProposal, setPendingProposal] = useState<VoiceActionProposal | null>(null);
  const [draftItems, setDraftItems] = useState<BillItem[]>([]);
  const [draftCustomer, setDraftCustomer] = useState('Walk-in Customer');
  const [draftDiscount, setDraftDiscount] = useState(0);
  const [draftPaid, setDraftPaid] = useState(0);
  const [draftMethod, setDraftMethod] = useState<PaymentMethod>('cash');
  const [lastSavedBill, setLastSavedBill] = useState<Bill | null>(null);
  const [recordingFallback, setRecordingFallback] = useState(false);

  const recognitionRef = useRef<unknown>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // --- Mode 2: Gemini Live Voice Conversations (gemini-3.8-live) ---
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [liveError, setLiveError] = useState('');
  const [liveTurns, setLiveTurns] = useState<LiveTurn[]>([]);
  const [liveInputPartial, setLiveInputPartial] = useState('');
  const [liveOutputPartial, setLiveOutputPartial] = useState('');
  const [liveTextPrompt, setLiveTextPrompt] = useState('');

  const liveWsRef = useRef<WebSocket | null>(null);
  const liveInputCtxRef = useRef<AudioContext | null>(null);
  const liveOutputCtxRef = useRef<AudioContext | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveProcRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeAudioSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const liveInputPartialRef = useRef('');
  const liveOutputPartialRef = useRef('');

  // --- Mode 3A: Live Real-Time Audio Transcription (gemini-3.5-transcribe-live) ---
  const [txFeedSource, setTxFeedSource] = useState<'mic' | 'file'>('mic');
  const [txStatus, setTxStatus] = useState<'idle' | 'connecting' | 'streaming'>('idle');
  const [txError, setTxError] = useState('');
  const [txFinalLines, setTxFinalLines] = useState<string[]>([]);
  const [txInterim, setTxInterim] = useState('');
  const [audioFileUrl, setAudioFileUrl] = useState('');
  const [audioFileName, setAudioFileName] = useState('');

  const txWsRef = useRef<WebSocket | null>(null);
  const txCtxRef = useRef<AudioContext | null>(null);
  const txStreamRef = useRef<MediaStream | null>(null);
  const txProcRef = useRef<ScriptProcessorNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaElementSourceRef = useRef<MediaElementAudioSourceNode | null>(null);

  // --- Mode 3B / Counter: Wispr Flow Voice API ---
  const [wisprRecording, setWisprRecording] = useState(false);
  const [wisprBusy, setWisprBusy] = useState(false);
  const [wisprResult, setWisprResult] = useState<{
    text: string;
    detectedLanguage: string;
    totalTime: number | null;
  } | null>(null);
  const [wisprError, setWisprError] = useState('');

  const wisprCtxRef = useRef<AudioContext | null>(null);
  const wisprStreamRef = useRef<MediaStream | null>(null);
  const wisprProcRef = useRef<ScriptProcessorNode | null>(null);
  const wisprChunksRef = useRef<Float32Array[]>([]);
  const wisprSampleRateRef = useRef<number>(16000);

  const stopGeminiLive = () => {
    try {
      liveProcRef.current?.disconnect();
    } catch {
      // ignore
    }
    liveProcRef.current = null;

    if (liveStreamRef.current) {
      liveStreamRef.current.getTracks().forEach((t) => t.stop());
      liveStreamRef.current = null;
    }

    for (const src of activeAudioSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeAudioSourcesRef.current = [];
    nextStartTimeRef.current = 0;

    if (liveInputCtxRef.current) {
      void liveInputCtxRef.current.close().catch(() => {});
      liveInputCtxRef.current = null;
    }
    if (liveOutputCtxRef.current) {
      void liveOutputCtxRef.current.close().catch(() => {});
      liveOutputCtxRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    setLiveStatus('idle');
  };

  const stopLiveTranscribe = () => {
    try {
      txProcRef.current?.disconnect();
    } catch {
      // ignore
    }
    txProcRef.current = null;

    if (txStreamRef.current) {
      txStreamRef.current.getTracks().forEach((t) => t.stop());
      txStreamRef.current = null;
    }
    mediaElementSourceRef.current = null;

    if (txCtxRef.current) {
      void txCtxRef.current.close().catch(() => {});
      txCtxRef.current = null;
    }
    if (txWsRef.current) {
      try {
        txWsRef.current.close();
      } catch {
        // ignore
      }
      txWsRef.current = null;
    }
    setTxStatus('idle');
    setTxInterim('');
  };

  const cleanupWisprCapture = () => {
    try {
      wisprProcRef.current?.disconnect();
    } catch {
      // ignore
    }
    wisprProcRef.current = null;
    if (wisprStreamRef.current) {
      wisprStreamRef.current.getTracks().forEach((t) => t.stop());
      wisprStreamRef.current = null;
    }
    if (wisprCtxRef.current) {
      void wisprCtxRef.current.close().catch(() => {});
      wisprCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      try {
        const rec = recognitionRef.current as { stop?: () => void } | null;
        rec?.stop?.();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopGeminiLive();
      stopLiveTranscribe();
      cleanupWisprCapture();
      if (audioFileUrl) URL.revokeObjectURL(audioFileUrl);
    };
  }, []);

  if (!snapshot) return null;

  const appendMsg = (role: 'user' | 'assistant', text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role,
        text,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const speakReply = async (text: string) => {
    if (!voiceSpeakEnabled || !text) return;
    try {
      if (navigator.onLine) {
        const res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.audioBase64) {
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            void audio.play();
            return;
          }
        }
      }
    } catch {
      // Fallback to browser synthesis
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = snapshot.shopProfile.language === 'mr' ? 'mr-IN' : 'hi-IN';
      window.speechSynthesis.speak(utter);
    }
  };

  const syncDraftFromProposal = (proposal: VoiceActionProposal) => {
    if (proposal.intent === 'create_bill' && proposal.items) {
      const mapped: BillItem[] = proposal.items.map((i) => {
        const catalogMatch = snapshot.products.find(
          (p) =>
            p.id === i.matchedProductId ||
            p.name.toLowerCase() === i.productName.toLowerCase() ||
            p.aliases.some((a) => a.toLowerCase() === i.productName.toLowerCase())
        );
        const unitPrice = catalogMatch
          ? catalogMatch.sellingPrice
          : Number(i.unitPrice) || 0;
        const qty = Math.max(1, Number(i.quantity) || 1);
        return {
          productId: catalogMatch?.id || '',
          productName: catalogMatch?.name || i.productName,
          quantity: qty,
          unit: catalogMatch?.unit || i.unit || 'Pc',
          unitPrice,
          total: Math.round(qty * unitPrice * 100) / 100,
          priceMissing: unitPrice <= 0,
        };
      });
      const sub = mapped.reduce((s, item) => s + item.total, 0);
      setDraftItems(mapped);
      setDraftCustomer(proposal.customerName || 'Walk-in Customer');
      setDraftDiscount(Number(proposal.discount) || 0);
      const method: PaymentMethod = proposal.paymentMethod || 'cash';
      setDraftMethod(method);
      setDraftPaid(
        proposal.paidAmount !== undefined
          ? Number(proposal.paidAmount)
          : method === 'credit'
          ? 0
          : sub
      );
    }
  };

  const handleConfirmPending = async () => {
    if (!pendingProposal) return;

    if (pendingProposal.intent === 'create_bill') {
      if (draftItems.length === 0) {
        showToast('Add at least one item before confirming.');
        return;
      }
      if (draftItems.some((i) => i.unitPrice <= 0)) {
        showToast('Please enter missing item price(s) before confirming.');
        return;
      }
      const saved = await confirmNewBill({
        customerId: pendingProposal.matchedCustomerId,
        customerName: draftCustomer,
        items: draftItems,
        discount: draftDiscount,
        paidAmount: draftPaid,
        paymentMethod: draftMethod,
        notes: pendingProposal.notes || 'Voice order',
        speakerUncertain: pendingProposal.speakerAttributionUncertain,
      });
      setLastSavedBill(saved);
      setPendingProposal(null);
      setDraftItems([]);
      const msg = `Bill ${saved.billNumber} confirmed (${formatINR(saved.grandTotal)}). Inventory, ledger & audit trail updated.`;
      appendMsg('assistant', msg);
      void speakReply(msg);
      return;
    }

    if (pendingProposal.intent === 'record_payment') {
      const cust = snapshot.customers.find(
        (c) =>
          c.id === pendingProposal.matchedCustomerId ||
          c.name.toLowerCase().includes((pendingProposal.customerName || '').toLowerCase())
      );
      if (!cust) {
        showToast('Could not match customer. Select customer on Udhaar page.');
        return;
      }
      const amt = Number(pendingProposal.amount) || 0;
      const method = pendingProposal.paymentMethod === 'upi' ? 'upi' : 'cash';
      await recordRepayment(cust.id, amt, method, 'Voice repayment');
      setPendingProposal(null);
      appendMsg('assistant', `Saved repayment of ${formatINR(amt)} for ${cust.name}.`);
      return;
    }

    if (pendingProposal.intent === 'record_expense') {
      const amt = Number(pendingProposal.amount) || 0;
      await recordExpense(
        pendingProposal.expenseTitle || 'Shop Expense',
        pendingProposal.expenseCategory || 'General',
        amt,
        pendingProposal.paymentMethod === 'upi' ? 'upi' : 'cash',
        '',
        'Logged via Bol Bahi voice'
      );
      setPendingProposal(null);
      appendMsg('assistant', `Logged expense of ${formatINR(amt)}.`);
      return;
    }

    if (pendingProposal.intent === 'update_stock' && pendingProposal.items) {
      for (const item of pendingProposal.items) {
        const prod = snapshot.products.find(
          (p) =>
            p.id === item.matchedProductId ||
            p.name.toLowerCase() === item.productName.toLowerCase()
        );
        if (prod) {
          const delta =
            item.stockAction === 'wastage' ? -Math.abs(item.quantity) : item.quantity;
          await adjustStock(
            prod.id,
            delta,
            item.stockAction === 'wastage' ? 'wastage' : 'adjustment',
            'Voice stock update'
          );
        }
      }
      setPendingProposal(null);
      appendMsg('assistant', 'Inventory stock updated and logged in Audit Trail.');
      return;
    }

    if (pendingProposal.intent === 'create_demand_list' && pendingProposal.items) {
      for (const item of pendingProposal.items) {
        await addCustomDemandItem(item.productName, item.quantity || 1, item.unit || 'Pc', '');
      }
      setPendingProposal(null);
      appendMsg('assistant', 'Added items to your Demand List.');
    }
  };

  const applyEditToDraft = (proposal: VoiceActionProposal) => {
    if (proposal.editAction === 'remove_item') {
      setDraftItems((prev) => prev.slice(0, -1));
      return;
    }
    if (proposal.editAction === 'update_qty' && draftItems.length > 0) {
      const newQty = Math.max(1, Number(proposal.amount) || 1);
      setDraftItems((prev) =>
        prev.map((item, idx) => {
          const matchesTarget = proposal.editTargetItem
            ? item.productName.toLowerCase().includes(proposal.editTargetItem.toLowerCase())
            : idx === prev.length - 1;
          if (!matchesTarget) return item;
          return { ...item, quantity: newQty, total: Math.round(newQty * item.unitPrice * 100) / 100 };
        })
      );
    }
  };

  const processUserUtterance = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setMode('counter');
    appendMsg('user', clean);
    setInputText('');
    setLastSavedBill(null);
    setProcessing(true);

    try {
      let proposal: VoiceActionProposal | null = null;
      if (navigator.onLine) {
        try {
          const res = await fetch('/api/ai/parse-voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              transcript: clean,
              language: snapshot.shopProfile.language,
              activeStaffName: activeEmployee?.name || snapshot.shopProfile.ownerName,
              pendingDraft: pendingProposal
                ? {
                    intent: pendingProposal.intent,
                    customerName: draftCustomer,
                    items: draftItems,
                    paidAmount: draftPaid,
                  }
                : null,
              catalogSummary: snapshot.products.map((p) => ({
                id: p.id,
                name: p.name,
                aliases: p.aliases,
                unit: p.unit,
                sellingPrice: p.sellingPrice,
                stockQty: p.stockQty,
              })),
              customersSummary: snapshot.customers.map((c) => ({
                id: c.id,
                name: c.name,
                outstandingBalance: c.outstandingBalance,
              })),
            }),
          });
          if (res.ok) {
            proposal = (await res.json()) as VoiceActionProposal;
          }
        } catch {
          proposal = null;
        }
      }

      if (!proposal) {
        proposal = parseVoiceOffline(clean, snapshot, Boolean(pendingProposal));
      }

      if (proposal.intent === 'confirm_action' && pendingProposal) {
        await handleConfirmPending();
        return;
      }

      if (proposal.intent === 'edit_bill' && pendingProposal?.intent === 'create_bill') {
        applyEditToDraft(proposal);
        appendMsg('assistant', proposal.replyText);
        void speakReply(proposal.replyText);
        return;
      }

      if (proposal.intent === 'navigate' && proposal.targetPage) {
        appendMsg('assistant', proposal.replyText);
        void speakReply(proposal.replyText);
        if (proposal.filterQuery) setPageFilterQuery(proposal.filterQuery);
        setTimeout(() => setActivePage(proposal!.targetPage!), 700);
        return;
      }

      if (
        proposal.intent === 'create_bill' ||
        proposal.intent === 'record_payment' ||
        proposal.intent === 'record_expense' ||
        proposal.intent === 'update_stock' ||
        proposal.intent === 'create_demand_list'
      ) {
        setPendingProposal(proposal);
        syncDraftFromProposal(proposal);
      }

      appendMsg('assistant', proposal.replyText);
      void speakReply(proposal.replyText);
    } finally {
      setProcessing(false);
    }
  };

  // Start foreground microphone recognition (Web Speech API with MediaRecorder -> Gemini Transcribe fallback)
  const toggleListening = async () => {
    if (isListening) {
      try {
        const rec = recognitionRef.current as { stop?: () => void } | null;
        rec?.stop?.();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsListening(false);
      setRecordingFallback(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (SpeechRec) {
      const rec = new SpeechRec();
      rec.lang =
        snapshot.shopProfile.language === 'mr'
          ? 'mr-IN'
          : snapshot.shopProfile.language === 'en'
          ? 'en-IN'
          : 'hi-IN';
      rec.interimResults = false;
      rec.continuous = wakeModeEnabled;

      rec.onresult = (event) => {
        const lastIdx = event.results.length - 1;
        const transcript = event.results[lastIdx]?.[0]?.transcript || '';
        if (transcript) {
          if (wakeModeEnabled) {
            if (/bol\s*bahi/i.test(transcript)) {
              void processUserUtterance(transcript);
            }
          } else {
            void processUserUtterance(transcript);
          }
        }
      };

      rec.onerror = () => {
        setIsListening(false);
      };

      rec.onend = () => {
        if (!wakeModeEnabled) setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      return;
    }

    // Fallback: record audio and send to Gemini 3.5 Transcribe
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1];
          if (!base64) return;
          setProcessing(true);
          try {
            const res = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: 'audio/webm',
                language: snapshot.shopProfile.language,
              }),
            });
            const data = await res.json();
            if (data.transcript) {
              await processUserUtterance(data.transcript);
            } else {
              showToast(data.error || 'Could not transcribe audio.');
            }
          } finally {
            setProcessing(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
      setRecordingFallback(true);
    } catch {
      showToast('Microphone permission denied or unavailable. Type your command below.');
    }
  };

  // --- Mode 2: Gemini Live API Voice Conversation Handlers ---
  const playPcm24kChunk = (base64: string) => {
    const outCtx = liveOutputCtxRef.current;
    if (!outCtx) return;
    if (outCtx.state === 'suspended') {
      void outCtx.resume();
    }
    const floatSamples = pcm16Base64ToFloat32(base64);
    if (floatSamples.length === 0) return;

    const buffer = outCtx.createBuffer(1, floatSamples.length, 24000);
    buffer.getChannelData(0).set(floatSamples);

    const source = outCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeAudioSourcesRef.current.push(source);
    source.onended = () => {
      activeAudioSourcesRef.current = activeAudioSourcesRef.current.filter((s) => s !== source);
    };
  };

  const startGeminiLive = async () => {
    if (liveStatus !== 'idle') {
      stopGeminiLive();
      return;
    }
    setLiveError('');
    setLiveStatus('connecting');
    liveInputPartialRef.current = '';
    liveOutputPartialRef.current = '';
    setLiveInputPartial('');
    setLiveOutputPartial('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      liveInputCtxRef.current = inputCtx;
      liveOutputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const ws = new WebSocket(buildWsUrl('/ws/gemini-live'));
      liveWsRef.current = ws;

      const topItems = snapshot.products
        .slice(0, 12)
        .map((p) => `${p.name} (₹${p.sellingPrice}/${p.unit}, stock ${p.stockQty})`)
        .join('; ');
      const udhaarTotal = snapshot.customers.reduce((s, c) => s + c.outstandingBalance, 0);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            shopName: snapshot.shopProfile.shopName,
            language: snapshot.shopProfile.language,
            activeStaffName: activeEmployee?.name || snapshot.shopProfile.ownerName,
            shopSummary: `Items: ${topItems}. Total customer udhaar outstanding: ₹${udhaarTotal}.`,
          })
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type?: string;
          audio?: string;
          text?: string;
          error?: string;
        };

        if (msg.type === 'ready') {
          setLiveStatus('connected');
        } else if (msg.type === 'audio' && msg.audio) {
          playPcm24kChunk(msg.audio);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          liveInputPartialRef.current = `${liveInputPartialRef.current} ${msg.text}`.trim();
          setLiveInputPartial(liveInputPartialRef.current);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          liveOutputPartialRef.current = `${liveOutputPartialRef.current} ${msg.text}`.trim();
          setLiveOutputPartial(liveOutputPartialRef.current);
        } else if (msg.type === 'interrupted') {
          for (const src of activeAudioSourcesRef.current) {
            try {
              src.stop();
            } catch {
              // ignore
            }
          }
          activeAudioSourcesRef.current = [];
          nextStartTimeRef.current = 0;
        } else if (msg.type === 'turnComplete') {
          const ts = new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          });
          const userFinal = liveInputPartialRef.current.trim();
          const aiFinal = liveOutputPartialRef.current.trim();
          if (userFinal || aiFinal) {
            setLiveTurns((prev) => [
              ...prev,
              ...(userFinal
                ? [{ id: `u-${Date.now()}`, speaker: 'you' as const, text: userFinal, timestamp: ts }]
                : []),
              ...(aiFinal
                ? [
                    {
                      id: `a-${Date.now() + 1}`,
                      speaker: 'bolbahi' as const,
                      text: aiFinal,
                      timestamp: ts,
                    },
                  ]
                : []),
            ]);
          }
          liveInputPartialRef.current = '';
          liveOutputPartialRef.current = '';
          setLiveInputPartial('');
          setLiveOutputPartial('');
        } else if (msg.type === 'error' && msg.error) {
          setLiveError(msg.error);
          stopGeminiLive();
        }
      };

      ws.onerror = () => {
        setLiveError('WebSocket connection to Gemini Live failed.');
        stopGeminiLive();
      };

      ws.onclose = () => {
        setLiveStatus('idle');
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      liveProcRef.current = processor;

      processor.onaudioprocess = (e) => {
        const socket = liveWsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        const raw = e.inputBuffer.getChannelData(0);
        const pcm16k =
          inputCtx.sampleRate === 16000
            ? raw
            : resampleFloat32(raw, inputCtx.sampleRate, 16000);
        socket.send(JSON.stringify({ audio: floatTo16BitPcmBase64(pcm16k) }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch {
      setLiveError('Microphone permission is required for Gemini Live voice conversations.');
      stopGeminiLive();
    }
  };

  const sendLiveTextMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = liveTextPrompt.trim();
    if (!clean || !liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) return;
    liveWsRef.current.send(JSON.stringify({ text: clean }));
    setLiveTurns((prev) => [
      ...prev,
      {
        id: `u-txt-${Date.now()}`,
        speaker: 'you',
        text: clean,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setLiveTextPrompt('');
  };

  // --- Mode 3A: Live Real-Time Audio Transcription (gemini-3.5-transcribe-live) ---
  const startLiveTranscription = async () => {
    if (txStatus !== 'idle') {
      stopLiveTranscribe();
      return;
    }
    if (txFeedSource === 'file' && !audioFileUrl) {
      setTxError('Choose an audio/video file first to transcribe its live playback feed.');
      return;
    }

    setTxError('');
    setTxStatus('connecting');
    setTxInterim('');

    try {
      const ctx = new AudioContext({ sampleRate: 16000 });
      txCtxRef.current = ctx;

      let audioSource: AudioNode;
      if (txFeedSource === 'mic') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        txStreamRef.current = stream;
        audioSource = ctx.createMediaStreamSource(stream);
      } else {
        const el = audioElRef.current;
        if (!el) throw new Error('Audio player not ready.');
        if (ctx.state === 'suspended') await ctx.resume();
        const elSrc = ctx.createMediaElementSource(el);
        mediaElementSourceRef.current = elSrc;
        elSrc.connect(ctx.destination);
        audioSource = elSrc;
        void el.play();
      }

      const ws = new WebSocket(buildWsUrl('/ws/live-transcribe'));
      txWsRef.current = ws;

      ws.onopen = () => {
        setTxStatus('streaming');
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type?: string;
          interimTranscript?: string;
          transcript?: string;
          error?: string;
        };
        if (msg.type === 'ready') {
          setTxStatus('streaming');
        } else if (msg.type === 'interimTranscript') {
          setTxInterim(msg.interimTranscript || '');
        } else if (msg.type === 'transcript' && msg.transcript) {
          setTxFinalLines((prev) => [...prev, msg.transcript!.trim()]);
          setTxInterim('');
        } else if (msg.type === 'error' && msg.error) {
          setTxError(msg.error);
          stopLiveTranscribe();
        }
      };

      ws.onerror = () => {
        setTxError('Live Transcribe WebSocket connection failed.');
        stopLiveTranscribe();
      };

      ws.onclose = () => {
        setTxStatus('idle');
      };

      const processor = ctx.createScriptProcessor(4096, 1, 1);
      txProcRef.current = processor;

      processor.onaudioprocess = (e) => {
        const socket = txWsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        const raw = e.inputBuffer.getChannelData(0);
        const pcm16k =
          ctx.sampleRate === 16000 ? raw : resampleFloat32(raw, ctx.sampleRate, 16000);
        socket.send(JSON.stringify({ audio: floatTo16BitPcmBase64(pcm16k) }));
      };

      audioSource.connect(processor);
      processor.connect(ctx.destination);
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Unable to start live audio stream.');
      stopLiveTranscribe();
    }
  };

  // --- Mode 3B & Counter: Wispr Flow 16kHz WAV Capture & API Call ---
  const toggleWisprDictation = async (autoRunCounter = false) => {
    if (wisprRecording) {
      setWisprRecording(false);
      const chunks = wisprChunksRef.current;
      const srcRate = wisprSampleRateRef.current;
      cleanupWisprCapture();

      if (chunks.length === 0) return;
      setWisprBusy(true);
      setWisprError('');

      try {
        const merged = mergeFloat32Chunks(chunks);
        const resampled = srcRate === 16000 ? merged : resampleFloat32(merged, srcRate, 16000);
        const wavBase64 = encodeFloat32SamplesToWavBase64(resampled, 16000);
        const dictionaryContext = [
          ...snapshot.products.slice(0, 50).map((p) => p.name),
          ...snapshot.customers.slice(0, 30).map((c) => c.name),
        ];

        const res = await fetch('/api/voice/wispr-flow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: wavBase64,
            language: snapshot.shopProfile.language,
            dictionaryContext,
            beforeText: inputText,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setWisprError(data.error || 'Wispr Flow transcription failed.');
          showToast(data.error || 'Wispr Flow transcription failed.');
          return;
        }
        const text = String(data.text || '').trim();
        setWisprResult({
          text,
          detectedLanguage: String(data.detectedLanguage || snapshot.shopProfile.language),
          totalTime: typeof data.totalTime === 'number' ? data.totalTime : null,
        });
        if (text && autoRunCounter) {
          await processUserUtterance(text);
        } else if (text) {
          showToast('Wispr Flow dictation ready.');
        }
      } catch {
        setWisprError('Network error reaching Wispr Flow endpoint.');
      } finally {
        setWisprBusy(false);
      }
      return;
    }

    setWisprError('');
    wisprChunksRef.current = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      wisprStreamRef.current = stream;
      const ctx = new AudioContext({ sampleRate: 16000 });
      wisprCtxRef.current = ctx;
      wisprSampleRateRef.current = ctx.sampleRate;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      wisprProcRef.current = processor;

      processor.onaudioprocess = (e) => {
        const copy = new Float32Array(e.inputBuffer.getChannelData(0));
        wisprChunksRef.current.push(copy);
      };

      source.connect(processor);
      processor.connect(ctx.destination);
      setWisprRecording(true);
    } catch {
      setWisprError('Microphone permission denied or unavailable for Wispr Flow.');
      cleanupWisprCapture();
    }
  };

  const triggerQuickAction = (
    action:
      | 'record_sale'
      | 'check_stock'
      | 'add_udhaar'
      | 'receive_payment'
      | 'record_expense'
      | 'today_sales'
  ) => {
    setMode('counter');
    setLastSavedBill(null);
    const firstProduct = snapshot.products[0];
    const secondProduct = snapshot.products[1];
    const firstCustomer =
      snapshot.customers.find((c) => c.outstandingBalance > 0) || snapshot.customers[0];

    if (action === 'record_sale') {
      const items: BillItem[] = [firstProduct, secondProduct]
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((p) => ({
          productId: p.id,
          productName: p.name,
          quantity: 1,
          unit: p.unit,
          unitPrice: p.sellingPrice,
          total: p.sellingPrice,
          priceMissing: p.sellingPrice <= 0,
        }));
      const total = items.reduce((s, it) => s + it.total, 0);
      const proposal: VoiceActionProposal = {
        intent: 'create_bill',
        customerName: 'Walk-in Customer',
        items: items.map((it) => ({
          productName: it.productName,
          matchedProductId: it.productId,
          quantity: it.quantity,
          unit: it.unit,
          unitPrice: it.unitPrice,
          priceMissing: it.priceMissing,
        })),
        paidAmount: total,
        paymentMethod: 'cash',
        confidence: 1,
        notes: 'Quick Action Sale',
        replyText:
          items.length > 0
            ? `Drafted a sale bill (${items.map((i) => i.productName).join(', ')}). Adjust items, quantity, or customer on the right and confirm.`
            : 'No catalog items found yet — add items in Inventory or adjust your draft bill on the right.',
      };
      appendMsg('user', 'Quick Action: Record Sale');
      setPendingProposal(proposal);
      setDraftItems(items);
      setDraftCustomer('Walk-in Customer');
      setDraftDiscount(0);
      setDraftMethod('cash');
      setDraftPaid(total);
      appendMsg('assistant', proposal.replyText);
      void speakReply(proposal.replyText);
      return;
    }

    if (action === 'add_udhaar') {
      const custName = firstCustomer?.name || 'Ramesh Verma';
      const items: BillItem[] = firstProduct
        ? [
            {
              productId: firstProduct.id,
              productName: firstProduct.name,
              quantity: 1,
              unit: firstProduct.unit,
              unitPrice: firstProduct.sellingPrice,
              total: firstProduct.sellingPrice,
              priceMissing: firstProduct.sellingPrice <= 0,
            },
          ]
        : [];
      const proposal: VoiceActionProposal = {
        intent: 'create_bill',
        matchedCustomerId: firstCustomer?.id,
        customerName: custName,
        items: items.map((it) => ({
          productName: it.productName,
          matchedProductId: it.productId,
          quantity: it.quantity,
          unit: it.unit,
          unitPrice: it.unitPrice,
          priceMissing: it.priceMissing,
        })),
        paidAmount: 0,
        paymentMethod: 'credit',
        confidence: 1,
        notes: 'Quick Action Udhaar',
        replyText: `Prepared an Udhaar entry for ${custName}. Choose the customer, items, or amount on the right and click Confirm & Save Bill.`,
      };
      appendMsg('user', `Quick Action: Add Udhaar (${custName})`);
      setPendingProposal(proposal);
      setDraftItems(items);
      setDraftCustomer(custName);
      setDraftDiscount(0);
      setDraftMethod('credit');
      setDraftPaid(0);
      appendMsg('assistant', proposal.replyText);
      void speakReply(proposal.replyText);
      return;
    }

    if (action === 'check_stock') {
      const alerts = analyzeInventoryAlerts(snapshot.products, snapshot.batches, snapshot.bills);
      const lowList = alerts.lowStock
        .slice(0, 5)
        .map((p) => `${p.name} (${p.stockQty} ${p.unit})`)
        .join(', ');
      const reply =
        alerts.lowStock.length > 0
          ? `Stock Check: ${alerts.lowStock.length} low-stock item(s): ${lowList}. Expiring soon batches: ${alerts.expiringSoonBatches.length}, Expired: ${alerts.expiredBatches.length}.`
          : `All ${snapshot.products.length} catalog items have healthy stock. Expiring soon batches: ${alerts.expiringSoonBatches.length}.`;
      appendMsg('user', 'Quick Action: Check Stock');
      appendMsg('assistant', reply);
      void speakReply(reply);
      return;
    }

    if (action === 'today_sales') {
      const analytics = computeAnalytics(snapshot);
      const reply = `Today's sales: ${formatINR(analytics.todaySales)} (Cash ${formatINR(analytics.todayCash)}, UPI ${formatINR(analytics.todayUpi)}, Udhaar ${formatINR(analytics.todayCredit)}). Expenses: ${formatINR(analytics.todayExpenses)}. Total Udhaar outstanding: ${formatINR(analytics.totalUdhaarOutstanding)}.`;
      appendMsg('user', 'Quick Action: Today’s Sales');
      appendMsg('assistant', reply);
      void speakReply(reply);
      return;
    }

    if (action === 'receive_payment') {
      const custName = firstCustomer?.name || 'Ramesh Verma';
      const suggestedAmt = firstCustomer && firstCustomer.outstandingBalance > 0
        ? Math.min(500, firstCustomer.outstandingBalance)
        : 200;
      const proposal: VoiceActionProposal = {
        intent: 'record_payment',
        matchedCustomerId: firstCustomer?.id,
        customerName: custName,
        amount: suggestedAmt,
        paymentMethod: 'upi',
        confidence: 1,
        replyText: `Prepared repayment of ${formatINR(suggestedAmt)} from ${custName} via UPI. Confirm on the right to update the ledger.`,
      };
      appendMsg('user', `Quick Action: Receive Udhaar Payment`);
      setPendingProposal(proposal);
      appendMsg('assistant', proposal.replyText);
      void speakReply(proposal.replyText);
      return;
    }

    if (action === 'record_expense') {
      const proposal: VoiceActionProposal = {
        intent: 'record_expense',
        expenseTitle: 'Shop Tempo / Utility Expense',
        expenseCategory: 'Shop Expense',
        amount: 150,
        paymentMethod: 'cash',
        confidence: 1,
        replyText: 'Prepared shop expense of ₹150 (Cash). Confirm on the right or type your exact expense.',
      };
      appendMsg('user', 'Quick Action: Record Expense');
      setPendingProposal(proposal);
      appendMsg('assistant', proposal.replyText);
      void speakReply(proposal.replyText);
    }
  };

  const draftTotals = computeBillTotals(draftItems, draftDiscount, draftPaid, draftMethod);
  const fullLiveTranscript = [txFinalLines.join(' '), txInterim].filter(Boolean).join(' ').trim();

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'counter', label: 'Voice Counter', icon: Mic },
              { id: 'gemini_live', label: 'Gemini Live Voice', icon: PhoneCall },
              { id: 'live_transcribe', label: 'Live Transcribe & Wispr Flow', icon: AudioLines },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`h-11 px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-500">
          Counter Staff: <strong className="text-slate-800">{activeEmployee?.name}</strong> ·{' '}
          {snapshot.shopProfile.language}
        </div>
      </div>

      {/* MODE 1: CONFIRMATION-FIRST VOICE COUNTER */}
      {mode === 'counter' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 flex flex-col bg-white border border-slate-200 rounded-3xl overflow-hidden min-h-[540px]">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Bol Bahi Voice Counter
                </h1>
                <p className="text-xs text-slate-500">
                  Speak naturally or use Wispr Flow dictation. All financial records require confirmation.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWakeModeEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors min-h-[36px] whitespace-nowrap ${
                    wakeModeEnabled
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                  title="Foreground listening for 'Bol Bahi' while this screen is open"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Wake “Bol Bahi” {wakeModeEnabled ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceSpeakEnabled((v) => !v)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                  aria-label="Toggle spoken replies"
                >
                  {voiceSpeakEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[380px]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    {m.text}
                  </div>
                  <span className="text-[11px] text-slate-400 mt-1 px-1 tabular-nums">
                    {m.timestamp}
                  </span>
                </div>
              ))}
              {processing && (
                <div className="text-xs text-slate-500 px-2">Understanding spoken order…</div>
              )}
            </div>

            {/* Quick Actions Menu (Alternative to Speaking) */}
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 tracking-wide">
                  Quick Actions (Tap Instead of Speaking)
                </span>
                <span className="text-[11px] text-slate-500">
                  1-tap command triggers
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'record_sale',
                      label: 'Record Sale',
                      hint: 'Draft cash/UPI bill',
                      icon: Receipt,
                      tone: 'bg-white border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 text-slate-900',
                    },
                    {
                      id: 'check_stock',
                      label: 'Check Stock',
                      hint: 'Low stock & expiry',
                      icon: Package,
                      tone: 'bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-100 text-slate-900',
                    },
                    {
                      id: 'add_udhaar',
                      label: 'Add Udhaar',
                      hint: 'Credit sale to customer',
                      icon: Wallet,
                      tone: 'bg-white border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 text-slate-900',
                    },
                    {
                      id: 'receive_payment',
                      label: 'Receive Payment',
                      hint: 'Log udhaar vasuli',
                      icon: IndianRupee,
                      tone: 'bg-white border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 text-slate-900',
                    },
                    {
                      id: 'record_expense',
                      label: 'Record Expense',
                      hint: 'Bhada / shop spend',
                      icon: ClipboardList,
                      tone: 'bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-100 text-slate-900',
                    },
                    {
                      id: 'today_sales',
                      label: 'Today’s Sales',
                      hint: 'Cash, UPI & Udhaar',
                      icon: BarChart3,
                      tone: 'bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-100 text-slate-900',
                    },
                  ] as const
                ).map((qa) => {
                  const Icon = qa.icon;
                  return (
                    <button
                      key={qa.id}
                      type="button"
                      onClick={() => triggerQuickAction(qa.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors flex items-start gap-2.5 min-h-[48px] ${qa.tone}`}
                    >
                      <Icon className="w-4 h-4 mt-0.5 text-amber-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight truncate">
                          {qa.label}
                        </div>
                        <div className="text-[11px] text-slate-500 leading-tight truncate mt-0.5">
                          {qa.hint}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pt-1">
                {QUICK_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => void processUserUtterance(sample)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-medium text-slate-600 whitespace-nowrap shrink-0 min-h-[32px]"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-white space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleListening()}
                  className={`min-h-[48px] px-4 rounded-2xl flex items-center gap-2 text-sm font-semibold transition-colors shrink-0 ${
                    isListening
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-600 hover:bg-amber-700 text-white'
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="w-4 h-4" />
                      <span>{recordingFallback ? 'Stop & Transcribe' : 'Listening…'}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>Speak</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={wisprBusy}
                  onClick={() => void toggleWisprDictation(true)}
                  className={`min-h-[48px] px-4 rounded-2xl flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors shrink-0 border ${
                    wisprRecording
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
                  }`}
                  title="Dictate with Wispr Flow API using shop catalog context"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {wisprBusy
                      ? 'Wispr…'
                      : wisprRecording
                      ? 'Stop Wispr'
                      : 'Wispr Dictate'}
                  </span>
                </button>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void processUserUtterance(inputText);
                  }}
                  className="flex-1 min-w-[200px] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Or type in Hinglish, Hindi, Marathi, English…"
                    className="flex-1 h-12 px-4 rounded-2xl border border-slate-300 text-sm focus:outline-none focus:border-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={processing || !inputText.trim()}
                    className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-slate-900 text-white disabled:opacity-40"
                    aria-label="Send command"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
              <p className="text-[11px] text-slate-500">
                All financial entries wait for your confirmation on the right and write to the Audit Trail.
              </p>
            </div>
          </div>

          {/* Right: Confirmation-First Action Review Card */}
          <div className="lg:col-span-5 space-y-4">
            {pendingProposal && pendingProposal.intent === 'create_bill' && (
              <div className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-amber-700">Waiting for Confirmation</div>
                    <h2 className="font-display text-lg font-bold text-slate-900">Draft Voice Bill</h2>
                  </div>
                  <button
                    onClick={() => {
                      setPendingProposal(null);
                      setDraftItems([]);
                    }}
                    className="text-xs text-slate-500 hover:text-red-600 font-medium"
                  >
                    Discard
                  </button>
                </div>

                {pendingProposal.speakerAttributionUncertain && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Speaker uncertain — confirming will attribute this bill to{' '}
                      <strong>{activeEmployee?.name}</strong>.
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600">Customer Name</label>
                  <input
                    type="text"
                    list="assistant-customer-options"
                    value={draftCustomer}
                    onChange={(e) => setDraftCustomer(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                  <datalist id="assistant-customer-options">
                    <option value="Walk-in Customer" />
                    {snapshot.customers.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">Extracted Items</span>
                    {snapshot.products.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const prod = snapshot.products.find((p) => p.id === e.target.value);
                          if (!prod) return;
                          setDraftItems((prev) => [
                            ...prev,
                            {
                              productId: prod.id,
                              productName: prod.name,
                              quantity: 1,
                              unit: prod.unit,
                              unitPrice: prod.sellingPrice,
                              total: prod.sellingPrice,
                              priceMissing: prod.sellingPrice <= 0,
                            },
                          ]);
                        }}
                        className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 max-w-[170px]"
                      >
                        <option value="">+ Add item…</option>
                        {snapshot.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (₹{p.sellingPrice})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                    {draftItems.map((item, idx) => (
                      <div key={idx} className="p-3 bg-white space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {item.productName}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-red-600 p-1"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2 items-center">
                          <div>
                            <label className="text-[11px] text-slate-500">
                              Qty ({item.unit})
                            </label>
                            <input
                              type="number"
                              min={0.1}
                              step="any"
                              value={item.quantity}
                              onChange={(e) => {
                                const q = Math.max(0, Number(e.target.value) || 0);
                                setDraftItems((prev) =>
                                  prev.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          quantity: q,
                                          total: Math.round(q * it.unitPrice * 100) / 100,
                                        }
                                      : it
                                  )
                                );
                              }}
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-500">
                              Rate ₹ {item.unitPrice <= 0 ? '(Required)' : ''}
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.unitPrice}
                              onChange={(e) => {
                                const p = Math.max(0, Number(e.target.value) || 0);
                                setDraftItems((prev) =>
                                  prev.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          unitPrice: p,
                                          priceMissing: p <= 0,
                                          total: Math.round(it.quantity * p * 100) / 100,
                                        }
                                      : it
                                  )
                                );
                              }}
                              className={`w-full h-9 px-2.5 rounded-lg border text-sm font-mono tabular-nums ${
                                item.unitPrice <= 0
                                  ? 'border-amber-500 bg-amber-50'
                                  : 'border-slate-300'
                              }`}
                            />
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">Amount</div>
                            <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                              {formatINR(item.quantity * item.unitPrice)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-xs font-medium text-slate-600">Method</label>
                    <select
                      value={draftMethod}
                      onChange={(e) => setDraftMethod(e.target.value as PaymentMethod)}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="split">Cash + Udhaar</option>
                      <option value="credit">Full Udhaar</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">Paid Now ₹</label>
                    <input
                      type="number"
                      min={0}
                      value={draftMethod === 'credit' ? 0 : draftPaid}
                      onChange={(e) => {
                        setDraftPaid(Math.max(0, Number(e.target.value) || 0));
                        if (draftMethod === 'credit') setDraftMethod('split');
                      }}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">Discount ₹</label>
                    <input
                      type="number"
                      min={0}
                      value={draftDiscount}
                      onChange={(e) =>
                        setDraftDiscount(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between text-sm tabular-nums">
                  <div>
                    <div className="text-slate-600">Grand Total</div>
                    <div className="text-xl font-bold text-slate-900 font-mono">
                      {formatINR(draftTotals.grandTotal)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-emerald-700 font-medium">
                      Paid: {formatINR(draftTotals.paidAmount)}
                    </div>
                    {draftTotals.creditAmount > 0 && (
                      <div className="text-amber-700 font-semibold">
                        Udhaar: {formatINR(draftTotals.creditAmount)}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleConfirmPending()}
                  className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Check className="w-5 h-5" />
                  <span>Confirm & Save Bill</span>
                </button>
              </div>
            )}

            {pendingProposal && pendingProposal.intent !== 'create_bill' && (
              <div className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4">
                <div>
                  <div className="text-xs font-semibold text-amber-700">Waiting for Confirmation</div>
                  <h2 className="font-display text-lg font-bold text-slate-900 capitalize">
                    {pendingProposal.intent.replace('_', ' ')}
                  </h2>
                </div>
                <p className="text-sm text-slate-700">{pendingProposal.replyText}</p>
                {pendingProposal.intent === 'record_payment' && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-xs font-medium text-slate-600">Customer</label>
                      <select
                        value={pendingProposal.matchedCustomerId || ''}
                        onChange={(e) => {
                          const cust = snapshot.customers.find((c) => c.id === e.target.value);
                          setPendingProposal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  matchedCustomerId: cust?.id,
                                  customerName: cust?.name || prev.customerName,
                                }
                              : prev
                          );
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                      >
                        {snapshot.customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} (Due {formatINR(c.outstandingBalance)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
                {pendingProposal.intent === 'record_expense' && (
                  <div>
                    <label className="text-xs font-medium text-slate-600">Expense Title</label>
                    <input
                      type="text"
                      value={pendingProposal.expenseTitle || ''}
                      onChange={(e) =>
                        setPendingProposal((prev) =>
                          prev ? { ...prev, expenseTitle: e.target.value } : prev
                        )
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                )}
                {pendingProposal.amount !== undefined && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-medium text-slate-600">Amount ₹</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={pendingProposal.amount}
                        onChange={(e) =>
                          setPendingProposal((prev) =>
                            prev
                              ? { ...prev, amount: Math.max(0, Number(e.target.value) || 0) }
                              : prev
                          )
                        }
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600">Method</label>
                      <select
                        value={pendingProposal.paymentMethod || 'cash'}
                        onChange={(e) =>
                          setPendingProposal((prev) =>
                            prev
                              ? { ...prev, paymentMethod: e.target.value as PaymentMethod }
                              : prev
                          )
                        }
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                      </select>
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingProposal(null)}
                    className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmPending()}
                    className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                  >
                    Confirm & Save
                  </button>
                </div>
              </div>
            )}

            {lastSavedBill && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-emerald-900">
                    Saved {lastSavedBill.billNumber} · {formatINR(lastSavedBill.grandTotal)}
                  </div>
                  <button
                    onClick={() => setActivePage('billing')}
                    className="text-xs font-semibold text-emerald-800 inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>View / Edit</span>
                  </button>
                </div>
                <p className="text-xs text-emerald-800">
                  Inventory deducted, customer ledger updated, and Audit Trail entry saved.
                </p>
                <a
                  href={getWhatsAppShareUrl(
                    buildWhatsAppBillText(lastSavedBill, snapshot.shopProfile),
                    lastSavedBill.customerPhone
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Share Bill on WhatsApp</span>
                </a>
              </div>
            )}

            {!pendingProposal && !lastSavedBill && (
              <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  How Bol Bahi Works
                </h2>
                <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside">
                  <li>Speak naturally or use Wispr Dictate in Hindi, Marathi, English, or Hinglish.</li>
                  <li>Review the structured draft bill, prices, and payment split here.</li>
                  <li>Say “Haan, confirm karo” or tap Confirm to save, deduct stock, and log audit trail.</li>
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: GEMINI LIVE VOICE CONVERSATIONS (gemini-3.8-live) */}
      {mode === 'gemini_live' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Gemini Live Voice Conversation
                </h1>
                <p className="text-xs text-slate-500">
                  Real-time two-way voice powered by Gemini Live API (16kHz PCM mic → 24kHz voice reply). Interrupt anytime while speaking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void startGeminiLive()}
                className={`h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  liveStatus === 'idle'
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {liveStatus === 'idle' ? (
                  <>
                    <PhoneCall className="w-4 h-4" />
                    <span>Start Live Conversation</span>
                  </>
                ) : liveStatus === 'connecting' ? (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                    <span>Connecting…</span>
                  </>
                ) : (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                    <PhoneOff className="w-4 h-4" />
                    <span>End Call</span>
                  </>
                )}
              </button>
            </div>

            {liveError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {liveError}
              </div>
            )}

            {/* Live Transcripts */}
            <div className="min-h-[300px] max-h-[380px] overflow-y-auto space-y-3 bg-slate-50 border border-slate-200 rounded-2xl p-4">
              {liveTurns.length === 0 && !liveInputPartial && !liveOutputPartial && (
                <div className="text-center py-12 space-y-2 text-slate-500">
                  <PhoneCall className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-sm font-medium text-slate-700">
                    Tap “Start Live Conversation” to talk with Bol Bahi
                  </div>
                  <div className="text-xs">
                    Ask “Aaj ka sabse zyada bikne wala item kaunsa hai?” or dictate a shop task naturally.
                  </div>
                </div>
              )}

              {liveTurns.map((t) => (
                <div
                  key={t.id}
                  className={`flex flex-col ${t.speaker === 'you' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm ${
                      t.speaker === 'you'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-900'
                    }`}
                  >
                    {t.text}
                  </div>
                  <div className="flex items-center gap-2 mt-1 px-1">
                    <span className="text-[11px] text-slate-400 tabular-nums">{t.timestamp}</span>
                    {t.speaker === 'you' && (
                      <button
                        type="button"
                        onClick={() => void processUserUtterance(t.text)}
                        className="text-[11px] font-semibold text-amber-700 hover:underline"
                      >
                        Draft Order on Counter
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {liveInputPartial && (
                <div className="flex flex-col items-end">
                  <div className="max-w-[85%] px-4 py-2 rounded-2xl text-sm bg-slate-800 text-slate-200">
                    {liveInputPartial}
                  </div>
                </div>
              )}
              {liveOutputPartial && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[85%] px-4 py-2 rounded-2xl text-sm bg-white border border-slate-300 text-slate-700">
                    {liveOutputPartial}
                  </div>
                </div>
              )}
            </div>

            {liveStatus === 'connected' && (
              <form onSubmit={sendLiveTextMessage} className="flex gap-2">
                <input
                  type="text"
                  value={liveTextPrompt}
                  onChange={(e) => setLiveTextPrompt(e.target.value)}
                  placeholder="Optional: send a text follow-up into the live voice session…"
                  className="flex-1 h-11 px-4 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  className="h-11 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  Send
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Live Voice Safeguards
            </h2>
            <ul className="text-xs text-slate-600 space-y-2.5 list-disc list-inside">
              <li>Grounded in your real shop catalog and customer udhaar totals.</li>
              <li>24kHz gapless scheduled audio playback with instant interruption support.</li>
              <li>
                Live Voice never silently edits bills or stock — click{' '}
                <strong>Draft Order on Counter</strong> under any spoken turn to review and confirm.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* MODE 3: LIVE REAL-TIME AUDIO TRANSCRIPTION + WISPR FLOW */}
      {mode === 'live_transcribe' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Gemini Live Transcribe (Any Live Audio Feed) */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Live Real-Time Audio Transcription
                </h1>
                <p className="text-xs text-slate-500">
                  Streams live microphone or uploaded audio feed to Gemini Live Transcribe with auto language detection.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void startLiveTranscription()}
                className={`h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  txStatus === 'idle'
                    ? 'bg-slate-900 hover:bg-slate-800 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {txStatus === 'idle' ? (
                  <>
                    <AudioLines className="w-4 h-4" />
                    <span>Start Live Feed</span>
                  </>
                ) : (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                    <span>Stop Stream</span>
                  </>
                )}
              </button>
            </div>

            {/* Audio Feed Source Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={txStatus !== 'idle'}
                onClick={() => setTxFeedSource('mic')}
                className={`h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border ${
                  txFeedSource === 'mic'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Live Microphone Feed</span>
              </button>
              <button
                type="button"
                disabled={txStatus !== 'idle'}
                onClick={() => setTxFeedSource('file')}
                className={`h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border ${
                  txFeedSource === 'file'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <FileAudio className="w-3.5 h-3.5" />
                <span>Audio / Media Stream File</span>
              </button>
            </div>

            {txFeedSource === 'file' && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer">
                  <FileAudio className="w-4 h-4" />
                  <span>{audioFileName || 'Choose Audio / Voice Note File (.mp3, .wav, .webm, .m4a)'}</span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (audioFileUrl) URL.revokeObjectURL(audioFileUrl);
                      setAudioFileUrl(URL.createObjectURL(f));
                      setAudioFileName(f.name);
                      setTxError('');
                    }}
                  />
                </label>
                {audioFileUrl && (
                  <audio ref={audioElRef} src={audioFileUrl} controls className="w-full h-10" />
                )}
              </div>
            )}

            {txError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {txError}
              </div>
            )}

            {/* Live Transcription Canvas */}
            <div className="min-h-[220px] max-h-[320px] overflow-y-auto p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-sm leading-relaxed">
              {txFinalLines.length === 0 && !txInterim ? (
                <div className="text-slate-400 text-xs py-10 text-center">
                  Start the live feed to see real-time captions appear word-by-word here.
                </div>
              ) : (
                <>
                  <p className="text-slate-900 whitespace-pre-wrap">{txFinalLines.join(' ')}</p>
                  {txInterim && <p className="text-amber-700 italic">{txInterim}</p>}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!fullLiveTranscript}
                  onClick={() => {
                    void navigator.clipboard.writeText(fullLiveTranscript);
                    showToast('Transcript copied to clipboard.');
                  }}
                  className="h-10 px-3.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Transcript</span>
                </button>
                <button
                  type="button"
                  disabled={!fullLiveTranscript}
                  onClick={() => {
                    setTxFinalLines([]);
                    setTxInterim('');
                  }}
                  className="h-10 px-3.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 disabled:opacity-40"
                >
                  Clear
                </button>
              </div>
              <button
                type="button"
                disabled={!fullLiveTranscript}
                onClick={() => void processUserUtterance(fullLiveTranscript)}
                className="h-10 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-40"
              >
                Convert to Bol Bahi Action
              </button>
            </div>
          </div>

          {/* Right: Wispr Flow Voice API Integration */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Wispr Flow Voice Dictation
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Context-aware 16kHz WAV speech dictation seeded with your shop’s product & customer names.
              </p>
            </div>

            <button
              type="button"
              disabled={wisprBusy}
              onClick={() => void toggleWisprDictation(false)}
              className={`w-full h-12 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                wisprRecording
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              } disabled:opacity-50`}
            >
              {wisprBusy ? (
                <span>Sending 16kHz WAV to Wispr Flow…</span>
              ) : wisprRecording ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                  <MicOff className="w-4 h-4" />
                  <span>Stop & Transcribe with Wispr Flow</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>Start Wispr Flow Dictation</span>
                </>
              )}
            </button>

            {wisprError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {wisprError}
              </div>
            )}

            {wisprResult ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                  <span>Lang: {wisprResult.detectedLanguage}</span>
                  {wisprResult.totalTime !== null && (
                    <span>{wisprResult.totalTime.toFixed(2)}s</span>
                  )}
                </div>
                <p className="text-sm text-slate-900 font-medium leading-relaxed">
                  {wisprResult.text || '(Empty speech detected)'}
                </p>
                {wisprResult.text && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(wisprResult.text);
                        showToast('Wispr dictation copied.');
                      }}
                      className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => void processUserUtterance(wisprResult.text)}
                      className="flex-1 h-9 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                    >
                      Run as Bol Bahi Order
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                <div className="font-semibold text-slate-800">Catalog Dictionary Sync Active</div>
                <p>
                  Sends up to {Math.min(50, snapshot.products.length)} product names and{' '}
                  {Math.min(30, snapshot.customers.length)} customer names as dictionary context so Wispr Flow spells local brands & names accurately.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
