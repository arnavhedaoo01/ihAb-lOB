import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, Type, type LiveServerMessage } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getWisprKey(): string | null {
  const key = process.env.WISPR_FLOW_API_KEY;
  if (!key || key === 'MY_WISPR_FLOW_API_KEY') {
    return null;
  }
  return key;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const record = err as { message?: unknown; error?: unknown; reason?: unknown };
    if (typeof record.message === 'string' && record.message) return record.message;
    if (record.error instanceof Error) return record.error.message;
    if (typeof record.error === 'string' && record.error) return record.error;
    if (typeof record.reason === 'string' && record.reason) return record.reason;
    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') return json;
    } catch {
      // ignore
    }
  }
  return String(err);
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '36mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const hasGemini = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const hasWispr = Boolean(getWisprKey());
    res.json({ ok: true, aiConfigured: hasGemini, wisprConfigured: hasWispr });
  });

  // 1. Voice & natural language command parser (Hindi / Marathi / Hinglish / English)
  app.post('/api/ai/parse-voice', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured in Settings > Secrets. Using local offline parser.',
      });
      return;
    }

    const {
      transcript,
      language = 'hinglish',
      catalogSummary = [],
      customersSummary = [],
      activeStaffName = 'Owner',
      pendingDraft = null,
    } = req.body ?? {};

    if (typeof transcript !== 'string' || transcript.trim().length === 0 || transcript.length > 4000) {
      res.status(400).json({ error: 'Valid transcript string (1–4000 chars) is required.' });
      return;
    }

    try {
      const systemInstruction = `You are BOL-BAHI, a voice-first AI operating system assistant for small Indian retail shops (kirana, general stores, chemists, hardware).
You understand Hindi, Marathi, English, and Hinglish naturally.
CRITICAL RULES:
1. Never invent product prices. Match spoken items against the shop catalog provided below. If a spoken item is in the catalog, use its exact catalog sellingPrice and matchedProductId. If an item is NOT in the catalog or its sellingPrice is <= 0, set priceMissing=true and unitPrice=0, and ask the shopkeeper for the price in replyText.
2. Never silently finalize financial records. Return a structured proposedAction for confirmation unless the user is explicitly confirming an existing pendingDraft ("haan", "confirm", "confirm karo", "theek hai", "save karo", "yes", "ok", "pakka").
3. If pendingDraft is provided and user says a correction ("change quantity to 10", "tel 3 karo", "remove last item", "last item hatao", "discount 20"), emit intent="edit_bill" with the correction details.
4. If the user asks to navigate ("show today's sales", "open Ramesh's ledger", "make wholesale list", "inventory dikhao", "udhaar khata"), emit intent="navigate" with targetPage and optional filterQuery.
5. If the user asks a business question ("aaj kitna sale hua", "sabse zyada kya bika", "Ramesh ka kitna baki hai"), emit intent="business_qa" and answer clearly from the provided context.
6. Reply warmly, concisely, and practically in the requested language (${String(language)}).`;

      const prompt = JSON.stringify({
        transcript: transcript.trim(),
        activeStaffName,
        pendingDraft,
        catalogSummary: Array.isArray(catalogSummary) ? catalogSummary.slice(0, 80) : [],
        customersSummary: Array.isArray(customersSummary) ? customersSummary.slice(0, 60) : [],
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intent: {
                type: Type.STRING,
                description:
                  'One of: create_bill, record_payment, record_expense, update_stock, edit_bill, confirm_action, navigate, create_demand_list, business_qa, clarify',
              },
              replyText: {
                type: Type.STRING,
                description: 'Natural, concise reply to show and speak to the shopkeeper.',
              },
              confidence: {
                type: Type.NUMBER,
                description: '0.0 to 1.0 confidence score.',
              },
              customerName: { type: Type.STRING },
              matchedCustomerId: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productName: { type: Type.STRING },
                    matchedProductId: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    unitPrice: { type: Type.NUMBER },
                    priceMissing: { type: Type.BOOLEAN },
                    stockAction: { type: Type.STRING },
                  },
                },
              },
              amount: { type: Type.NUMBER },
              paidAmount: { type: Type.NUMBER },
              discount: { type: Type.NUMBER },
              paymentMethod: { type: Type.STRING },
              expenseTitle: { type: Type.STRING },
              expenseCategory: { type: Type.STRING },
              editAction: { type: Type.STRING },
              editTargetItem: { type: Type.STRING },
              targetPage: { type: Type.STRING },
              filterQuery: { type: Type.STRING },
              confirmed: { type: Type.BOOLEAN },
              speakerAttributionUncertain: { type: Type.BOOLEAN },
              notes: { type: Type.STRING },
            },
            required: ['intent', 'replyText'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: `AI voice parse failed: ${getErrorMessage(err)}` });
    }
  });

  // 2. Audio transcription using gemini-3.5-transcribe
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
      return;
    }

    const { audioBase64, mimeType = 'audio/webm', language = 'hinglish' } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || audioBase64.length === 0) {
      res.status(400).json({ error: 'audioBase64 is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: String(mimeType),
                data: audioBase64,
              },
            },
            {
              text: `Transcribe this Indian shopkeeper audio accurately. Language context: ${String(language)} (Hindi, Marathi, Hinglish, or English). Preserve product names, quantities, customer names, and Rupee amounts clearly.`,
            },
          ],
        },
      });
      res.json({ transcript: (response.text ?? '').trim() });
    } catch (err) {
      res.status(500).json({ error: `Audio transcription failed: ${getErrorMessage(err)}` });
    }
  });

  // 2b. Wispr Flow voice transcription proxy (expects 16kHz WAV base64 audio)
  app.post('/api/voice/wispr-flow', async (req: Request, res: Response) => {
    const wisprKey = getWisprKey();
    if (!wisprKey) {
      res.status(503).json({
        error:
          'Wispr Flow API key (WISPR_FLOW_API_KEY) is not configured in Settings > Secrets.',
      });
      return;
    }

    const {
      audioBase64,
      language = 'hinglish',
      dictionaryContext = [],
      beforeText = '',
    } = req.body ?? {};

    if (
      typeof audioBase64 !== 'string' ||
      audioBase64.length < 64 ||
      audioBase64.length > 35_000_000
    ) {
      res.status(400).json({ error: 'Valid 16kHz WAV audioBase64 payload is required.' });
      return;
    }

    const langMap: Record<string, string[]> = {
      hinglish: ['hi', 'en'],
      hi: ['hi'],
      mr: ['mr', 'hi'],
      en: ['en'],
    };
    const langCodes = Array.isArray(language)
      ? language.filter((x): x is string => typeof x === 'string').slice(0, 4)
      : langMap[String(language)] || ['hi', 'en'];

    const cleanDict = Array.isArray(dictionaryContext)
      ? dictionaryContext
          .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          .map((w) => w.trim().slice(0, 60))
          .slice(0, 100)
      : [];

    try {
      const response = await fetch('https://platform-api.wisprflow.ai/api/v1/dash/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${wisprKey}`,
        },
        body: JSON.stringify({
          audio: audioBase64,
          language: langCodes,
          context: {
            app: {
              type: 'other',
              name: 'BOL-BAHI Retail Counter',
            },
            dictionary_context: cleanDict,
            textbox_contents: {
              before_text: typeof beforeText === 'string' ? beforeText.slice(0, 500) : '',
              selected_text: '',
              after_text: '',
            },
          },
        }),
      });

      const bodyText = await response.text();
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(bodyText) as Record<string, unknown>;
      } catch {
        data = { raw: bodyText };
      }

      if (!response.ok) {
        const message =
          typeof data.error === 'string'
            ? data.error
            : typeof data.message === 'string'
            ? data.message
            : `Wispr Flow returned HTTP ${response.status}`;
        res.status(response.status).json({ error: message });
        return;
      }

      res.json({
        id: data.id || null,
        text: typeof data.text === 'string' ? data.text.trim() : '',
        detectedLanguage: data.detected_language || langCodes[0] || 'hi',
        totalTime: typeof data.total_time === 'number' ? data.total_time : null,
      });
    } catch (err) {
      res.status(500).json({ error: `Wispr Flow request failed: ${getErrorMessage(err)}` });
    }
  });

  // 3. Text-to-Speech using gemini-3.8-flash-lite-tts
  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured.' });
      return;
    }

    const { text, style = 'Warm, clear, friendly Indian shop assistant' } = req.body ?? {};
    if (typeof text !== 'string' || text.trim().length === 0 || text.length > 1500) {
      res.status(400).json({ error: 'Valid text (1–1500 chars) is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.trim(),
                speechMetadata: { style: String(style) },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned by TTS model.' });
        return;
      }
      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      res.status(500).json({ error: `TTS generation failed: ${getErrorMessage(err)}` });
    }
  });

  // 4. Wholesale bill image / text extraction using gemini-4-hydrogen
  app.post('/api/ai/scan-wholesale-bill', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
      return;
    }

    const { imageBase64, mimeType = 'image/jpeg', rawText = '', catalogSummary = [] } = req.body ?? {};
    if (!imageBase64 && (!rawText || typeof rawText !== 'string')) {
      res.status(400).json({ error: 'Provide either a bill image or bill text to extract.' });
      return;
    }

    try {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      if (typeof imageBase64 === 'string' && imageBase64.length > 0) {
        parts.push({
          inlineData: {
            mimeType: String(mimeType),
            data: imageBase64,
          },
        });
      }
      parts.push({
        text: `Extract supplier details and all line items from this Indian wholesale purchase bill. Match product names to catalogSummary where possible. Never invent missing numbers.\nRaw notes/text: ${String(rawText)}\nCatalog: ${JSON.stringify(Array.isArray(catalogSummary) ? catalogSummary.slice(0, 60) : [])}`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: { type: Type.STRING },
              invoiceNo: { type: Type.STRING },
              billDate: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productName: { type: Type.STRING },
                    matchedProductId: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    purchasePrice: { type: Type.NUMBER },
                    batchNo: { type: Type.STRING },
                    expiryDate: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['supplierName', 'items'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: `Wholesale bill scan failed: ${getErrorMessage(err)}` });
    }
  });

  // 5. End-of-day audio/transcript extraction for human review (never auto-saves)
  app.post('/api/ai/daily-audio-summary', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
      return;
    }

    const {
      transcript = '',
      audioBase64 = '',
      mimeType = 'audio/webm',
      catalogSummary = [],
      customersSummary = [],
      employeesSummary = [],
    } = req.body ?? {};

    if (!transcript && !audioBase64) {
      res.status(400).json({ error: 'Provide either a session transcript or audio recording.' });
      return;
    }

    try {
      let workingTranscript = typeof transcript === 'string' ? transcript.trim() : '';

      if (!workingTranscript && typeof audioBase64 === 'string' && audioBase64.length > 0) {
        const txResponse = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              { inlineData: { mimeType: String(mimeType), data: audioBase64 } },
              {
                text: 'Transcribe this multi-turn shopkeeper day recording in Hindi, Marathi, Hinglish, or English.',
              },
            ],
          },
        });
        workingTranscript = (txResponse.text ?? '').trim();
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          transcript: workingTranscript,
          catalogSummary: Array.isArray(catalogSummary) ? catalogSummary.slice(0, 60) : [],
          customersSummary: Array.isArray(customersSummary) ? customersSummary.slice(0, 40) : [],
          employeesSummary: Array.isArray(employeesSummary) ? employeesSummary.slice(0, 20) : [],
        }),
        config: {
          systemInstruction: `Analyze a shopkeeper's daily spoken transcript and extract candidate business entries for human review.
Never assume speaker identity unless clearly stated; set speakerUncertain=true when uncertain.
Classify each candidate entry as: sale, expense, stock_update, repayment, or unclear.
Include an overall human-readable summary.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaryText: { type: Type.STRING },
              transcript: { type: Type.STRING },
              candidateEntries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    customerName: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    paidAmount: { type: Type.NUMBER },
                    paymentMethod: { type: Type.STRING },
                    productName: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    speakerName: { type: Type.STRING },
                    speakerUncertain: { type: Type.BOOLEAN },
                  },
                },
              },
            },
            required: ['summaryText', 'candidateEntries'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      if (!parsed.transcript) parsed.transcript = workingTranscript;
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: `Daily audio analysis failed: ${getErrorMessage(err)}` });
    }
  });

  // 6. Business insights & natural-language Q&A grounded strictly in real shop metrics
  app.post('/api/ai/business-insights', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
      return;
    }

    const { question = '', metricsSnapshot = {}, language = 'hinglish' } = req.body ?? {};
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({ question, metricsSnapshot, language }),
        config: {
          systemInstruction: `You are an honest, practical business advisor for an Indian shopkeeper.
ONLY cite numbers and products present in metricsSnapshot. Always state the concrete reason behind each suggestion.
If question is provided, answer it directly in 2-4 clear sentences in ${String(language)}. Also return 3 actionable suggestions.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    actionLabel: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['answer', 'suggestions'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: `Business insights failed: ${getErrorMessage(err)}` });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });

    // Self-unregister any stale dev-mode service worker and clear its caches
    app.get('/dev-sw.js', (_req: Request, res: Response) => {
      res
        .type('application/javascript')
        .set('Cache-Control', 'no-store')
        .send(
          "self.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', (e) => e.waitUntil((async () => { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); await self.registration.unregister(); })()));\n"
        );
    });

    app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req: Request, res: Response) => {
      res
        .type('application/javascript')
        .set('Cache-Control', 'no-store')
        .send('export default function registerDevSW() {}\n');
    });

    if (disableHmr) {
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const mod = await vite.transformRequest('/@vite/client');
          if (!mod) {
            next();
            return;
          }
          const patched = mod.code.replace(
            /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
            'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
          );
          res.type('application/javascript').set('Cache-Control', 'no-store').send(patched);
        } catch {
          next();
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  const liveWss = new WebSocketServer({ noServer: true });
  const transcribeWss = new WebSocketServer({ noServer: true });

  // Gemini Live Voice Conversations (gemini-3.8-live)
  liveWss.on('connection', (clientWs: WebSocket) => {
    const ai = getAiClient();
    if (!ai) {
      sendWsJson(clientWs, {
        type: 'error',
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      clientWs.close(1008, 'GEMINI_API_KEY missing');
      return;
    }

    let sessionPromise: Promise<Awaited<ReturnType<typeof ai.live.connect>> | null> | null = null;
    let activeSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let closed = false;

    const ensureSession = (initContext?: {
      shopName?: string;
      language?: string;
      activeStaffName?: string;
      shopSummary?: string;
    }) => {
      if (sessionPromise) return sessionPromise;

      const langLabel = initContext?.language || 'hinglish';
      const systemInstruction = `You are BOL-BAHI Live Voice Counter, a warm, fast, practical voice assistant for an Indian retail shopkeeper (${initContext?.shopName || 'Kirana Store'}).
Active staff member: ${initContext?.activeStaffName || 'Owner'}. Preferred language: ${langLabel} (understand Hindi, Marathi, Hinglish, and English seamlessly).
Shop snapshot: ${initContext?.shopSummary || 'General kirana catalog and customer udhaar ledger.'}
RULES:
- Keep spoken answers crisp and helpful (1–3 short sentences).
- When the shopkeeper dictates a sale, repayment, expense, or stock update, clearly read back the items/amounts and remind them that financial records are only saved when confirmed on the counter.`;

      sessionPromise = ai.live
        .connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              sendWsJson(clientWs, { type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendWsJson(clientWs, {
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                sendWsJson(clientWs, {
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendWsJson(clientWs, {
                    type: 'audio',
                    audio: part.inlineData.data,
                  });
                }
              }
              if (content?.interrupted) {
                sendWsJson(clientWs, { type: 'interrupted' });
              }
              if (content?.turnComplete) {
                sendWsJson(clientWs, { type: 'turnComplete' });
              }
            },
            onerror: (err: unknown) => {
              sendWsJson(clientWs, {
                type: 'error',
                error: `Gemini Live error: ${getErrorMessage(err)}`,
              });
            },
            onclose: () => {
              if (!closed) {
                sendWsJson(clientWs, { type: 'closed' });
              }
            },
          },
        })
        .then((sess) => {
          activeSession = sess;
          if (closed) {
            try {
              sess.close();
            } catch {
              // ignore
            }
          }
          return sess;
        })
        .catch((err) => {
          sendWsJson(clientWs, {
            type: 'error',
            error: `Could not connect Gemini Live: ${getErrorMessage(err)}`,
          });
          return null;
        });

      return sessionPromise;
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          shopName?: string;
          language?: string;
          activeStaffName?: string;
          shopSummary?: string;
        };

        if (msg.type === 'init') {
          await ensureSession({
            shopName: msg.shopName,
            language: msg.language,
            activeStaffName: msg.activeStaffName,
            shopSummary: msg.shopSummary,
          });
          return;
        }

        const sess = await ensureSession();
        if (!sess) return;
        if (msg.audio) {
          sess.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          sess.sendRealtimeInput({
            text: msg.text,
          });
        }
      } catch {
        // ignore malformed frames after closing
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        activeSession?.close();
      } catch {
        // ignore
      }
    });
  });

  // Live Real-Time Audio Transcription (gemini-3.5-transcribe-live)
  transcribeWss.on('connection', async (clientWs: WebSocket) => {
    const ai = getAiClient();
    if (!ai) {
      sendWsJson(clientWs, {
        type: 'error',
        error: 'Gemini API key is not configured in Settings > Secrets.',
      });
      clientWs.close(1008, 'GEMINI_API_KEY missing');
      return;
    }

    let closed = false;
    let activeSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

    const sessionPromise = ai.live
      .connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: [],
          },
        },
        callbacks: {
          onopen: () => {
            sendWsJson(clientWs, { type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              sendWsJson(clientWs, {
                type: 'interimTranscript',
                interimTranscript: content.interimInputTranscription.text,
              });
            }
            if (content?.inputTranscription?.text) {
              sendWsJson(clientWs, {
                type: 'transcript',
                transcript: content.inputTranscription.text,
              });
            }
          },
          onerror: (err: unknown) => {
            sendWsJson(clientWs, {
              type: 'error',
              error: `Live Transcribe error: ${getErrorMessage(err)}`,
            });
          },
          onclose: () => {
            if (!closed) {
              sendWsJson(clientWs, { type: 'closed' });
            }
          },
        },
      })
      .then((sess) => {
        activeSession = sess;
        if (closed) {
          try {
            sess.close();
          } catch {
            // ignore
          }
        }
        return sess;
      })
      .catch((err) => {
        sendWsJson(clientWs, {
          type: 'error',
          error: `Could not connect Live Transcribe: ${getErrorMessage(err)}`,
        });
        return null;
      });

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as { audio?: string };
        if (!msg.audio) return;
        const sess = await sessionPromise;
        if (!sess) return;
        sess.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch {
        // ignore closed/malformed chunk
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        activeSession?.close();
      } catch {
        // ignore
      }
    });
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/gemini-live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/live-transcribe') {
      transcribeWss.handleUpgrade(request, socket, head, (ws) => {
        transcribeWss.emit('connection', ws, request);
      });
    } else if (IS_PROD || request.headers['sec-websocket-protocol'] !== 'vite-hmr') {
      socket.destroy();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BOL-BAHI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
