import React, { useState } from 'react';
import { ArrowRight, Check, Mic, ShieldCheck, Smartphone, Store } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import type { AppLanguage } from '../types';
import { PWAInstallButton } from '../components/PWAInstallButton';

const LANGUAGES: Array<{ id: AppLanguage; label: string; sample: string }> = [
  { id: 'hinglish', label: 'Hinglish', sample: '“Ramesh ko do tel aur teen biscuit diya”' },
  { id: 'hi', label: 'हिन्दी (Hindi)', sample: '“रमेश को दो तेल और तीन बिस्कुट दिया”' },
  { id: 'mr', label: 'मराठी (Marathi)', sample: '“रमेशला दोन तेल आणि तीन बिस्किट दिले”' },
  { id: 'en', label: 'English', sample: '“Bill Ramesh 2 cooking oil and 3 biscuits”' },
];

export const WelcomeSetupPage: React.FC = () => {
  const { activePage, setActivePage, initDemoShop, completeSetup, snapshot } = useShop();

  const [shopName, setShopName] = useState(snapshot?.shopProfile.shopName || '');
  const [ownerName, setOwnerName] = useState(snapshot?.shopProfile.ownerName || '');
  const [phone, setPhone] = useState(snapshot?.shopProfile.phone || '');
  const [city, setCity] = useState(snapshot?.shopProfile.city || '');
  const [language, setLanguage] = useState<AppLanguage>(snapshot?.shopProfile.language || 'hinglish');
  const [withSampleCatalog, setWithSampleCatalog] = useState(true);

  if (activePage === 'welcome') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="max-w-6xl w-full mx-auto px-6 py-5 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            BOL-BAHI
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              onClick={() => setActivePage('setup')}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Create My Shop
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="text-sm font-medium text-amber-700">
              Offline-First · Voice-First · Confirmation-First
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900 leading-tight max-w-2xl">
              Run your entire shop by speaking naturally.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
              Speak in Hindi, Marathi, English, or Hinglish to generate bills, update stock, track customer udhaar, compare wholesale prices, and review daily summaries — stored locally on your phone by default.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={initDemoShop}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm sm:text-base font-semibold transition-colors min-h-[48px] whitespace-nowrap"
              >
                <Mic className="w-5 h-5" />
                <span>Try Demo Kirana Shop</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setActivePage('setup')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-900 text-sm sm:text-base font-semibold transition-colors min-h-[48px] whitespace-nowrap"
              >
                <Store className="w-4 h-4" />
                <span>Set Up New Shop</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Smartphone className="w-4 h-4 text-amber-600" />
                  <span>Phone-First Storage</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  IndexedDB keeps your bills, ledger, and stock working offline.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Zero Silent Edits</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  AI drafts bills and entries; you review and confirm every Rupee.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Mic className="w-4 h-4 text-slate-900" />
                  <span>4-Language Counter AI</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Understands natural Hinglish, Hindi, Marathi, and English orders.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col">
            <div className="relative rounded-3xl overflow-hidden border border-slate-200 bg-slate-900 flex-1 min-h-[340px]">
              <img
                src="/src/assets/images/storefront_kirana_hero_1796049640341.jpg"
                alt="Modern Indian kirana store counter"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent flex flex-col justify-end p-6 text-white">
                <div className="text-xs font-medium text-amber-300">Example Voice Command</div>
                <p className="text-base font-semibold mt-1">
                  “Bol Bahi, Ramesh ko do tel, teen biscuit aur ek sabun diya. 100 rupaye cash liye.”
                </p>
                <div className="mt-3 pt-3 border-t border-white/20 flex items-center justify-between text-xs text-slate-200 tabular-nums">
                  <span>Draft Bill · 3 Items · ₹355</span>
                  <span>Cash ₹100 · Udhaar ₹255</span>
                </div>
              </div>
            </div>
          </div>
        </main>

        <footer className="max-w-6xl w-full mx-auto px-6 py-4 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
          <span>BOL-BAHI · Offline-First Counter OS</span>
          <a
            href="https://autistic-1.ai.studio"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 transition-colors"
          >
            Created with autistic.1
          </a>
        </footer>
      </div>
    );
  }

  // Setup Wizard Screen
  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await completeSetup(
      {
        shopName: shopName.trim() || 'My Kirana Store',
        ownerName: ownerName.trim() || 'Shop Owner',
        phone: phone.trim(),
        city: city.trim(),
        language,
      },
      withSampleCatalog
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-8">
      <form
        onSubmit={handleSetupSubmit}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Set up your shop</h1>
            <p className="text-sm text-slate-500 mt-1">
              Everything stays stored locally on your device. No cloud login required.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('welcome')}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            Back
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Shop Name</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Laxmi General Store"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Owner Name</label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="e.g. Rajesh Sharma"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">WhatsApp / Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9823045110"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">City / Area</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Pune"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-700">Preferred Voice & Assistant Language</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {LANGUAGES.map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => setLanguage(lang.id)}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  language === lang.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>{lang.label}</span>
                  {language === lang.id && <Check className="w-4 h-4" />}
                </div>
                <div
                  className={`text-xs mt-1 ${
                    language === lang.id ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {lang.sample}
                </div>
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={withSampleCatalog}
            onChange={(e) => setWithSampleCatalog(e.target.checked)}
            className="mt-1 h-4 w-4 accent-slate-900"
          />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Start with common Indian kirana product catalog
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Includes Cooking Oil, Biscuits, Soap, Sugar, Atta, Rice, Tea, and Dal so voice billing works immediately.
            </div>
          </div>
        </label>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="submit"
            className="flex-1 h-12 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
          >
            Launch BOL-BAHI Counter
          </button>
          <button
            type="button"
            onClick={initDemoShop}
            className="h-12 px-5 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-100 whitespace-nowrap"
          >
            Load Full Demo Data
          </button>
        </div>
      </form>
    </div>
  );
};
