/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Play, Pause, Film, X, ChevronRight } from "lucide-react";

interface SaasDemoVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SCRIPT_SCENES = [
  {
    title: "1. परिचय & वन-टाईम बिझनेस सेटअप (Introduction & Business Mode Lock)",
    narration: "नमस्ते! आपका स्वागत है 'Billing On Hand' (मेज़र) के इस प्रीमियम SaaS डेमोनस्ट्रेशन में। जब आप पहली बार ऐप शुरू करते हैं, तो आप अपने व्यवसाय के अनुसार—चाहे वह रेस्टोरेंट और कैफ़े हो, मेडिकल स्टोर, किराना, गारमेंट्स, या कृषि सेवा केंद्र—सही मोड चुन सकते हैं। एक बार सेट होने पर यह लॉक हो जाता है, जिससे पूरी सुरक्षा और शुद्धता मिलती है।",
    duration: 12,
    badge: "00:00 - 00:12"
  },
  {
    title: "2. रेस्टोरेंट & कैफ़े मोड: वेज, नॉन-वेज, एग और बेवरिज मेनू बाइफर्केशन",
    narration: "रेस्टोरेंट और होटल मोड में, मेज़र अब आपके मेनू को अपने आप 'Veg', 'Non-Veg', 'Egg' और 'Beverages' में बिल्कुल सटीक नाम के आधार पर अलग-अलग बांट देता है। आप आइटम्स व्यू में जाकर एक क्लिक में सभी डिहेज़ को फ़िल्टर कर सकते हैं।",
    duration: 12,
    badge: "00:12 - 00:24"
  },
  {
    title: "3. 'मुनीम जी' AI वॉयस असिस्टेंट और कंटीन्यूअस स्पीच रेकग्निशन",
    narration: "मिलिए हमारे स्मार्ट AI असिस्टेंट 'मुनीम जी' से! माइक्रोफ़ोन बटन पर क्लिक करके आप लगातार बोल सकते हैं—जब तक आप दोबारा क्लिक नहीं करते, मुनीम जी आपकी पूरी बात शांति से सुनते हैं और 'मेनू को वेज और नॉन वेज में बाइफर्केट करो' जैसे जटिल कमांड सेकंडों में निष्पादित कर देते हैं।",
    duration: 14,
    badge: "00:24 - 00:38"
  },
  {
    title: "4. मल्टी-किचन KOT थर्मल प्रिंटर और डायनेमिक सर्विस चार्जेस",
    narration: "रेस्टोरेंट के लिए—डाइन-इन आर्डर पर ऑटोमैटिक सर्विस चार्ज (%), पार्सल के लिए पैकेजिंग चार्ज (₹), और होम डिलीवरी के लिए डिलीवरी चार्ज (₹) बिल में अपने आप जुड़ जाते हैं। साथ ही, इंडियन किचन, तंदूर और बार के लिए अलग-अलग KOT थर्मल प्रिंटर स्लिप्स सीधे रसोई में प्रिंट होती हैं।",
    duration: 14,
    badge: "00:38 - 00:52"
  },
  {
    title: "5. ऑटोमैटिक क्लाउड बैकअप और सुरक्षित डेटा सुरक्षा",
    narration: "आपका सारा डेटा पूरी तरह सुरक्षित है। हर लेनदेन के बाद गूगल ड्राइव और स्थानीय बैकअप अपने आप सिंक हो जाते हैं। आज ही 'Billing On Hand' अपनाएं और अपने व्यापार को नई ऊंचाइयों पर ले जाएं!",
    duration: 10,
    badge: "00:52 - 01:02"
  }
];

export default function SaasDemoVideoModal({ isOpen, onClose }: SaasDemoVideoModalProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSceneIdx, setCurrentSceneIdx] = useState(0);

  if (!isOpen) return null;

  const currentScene = SCRIPT_SCENES[currentSceneIdx];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400">
              <Film className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                  Professional SaaS Demo Reel
                </span>
                <span className="text-[11px] text-amber-400 font-mono">Hindi Voiceover Storyboard</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-100 mt-0.5">
                Billing On Hand / Meazure — Master Product Tour
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Video Player Preview Stage */}
        <div className="relative bg-slate-950 aspect-video flex flex-col items-center justify-center p-4 text-center overflow-hidden">
          <video
            id="saas-demo-mp4-player"
            controls
            autoPlay={isPlaying}
            src="/videos/billing-on-hand-saas-demo-hindi.mp4"
            className="w-full h-full object-contain rounded-xl bg-black shadow-2xl"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
          >
            Your browser does not support the video tag.
          </video>
        </div>

        {/* Storyboard Script Timeline Footer */}
        <div className="bg-slate-50 border-t border-slate-200 p-4 sm:p-5 overflow-y-auto max-h-[280px]">
          <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider mb-3">
            Professional Hindi Narration Storyboard (5 Core Scenes)
          </h4>

          <div className="space-y-2">
            {SCRIPT_SCENES.map((scene, idx) => (
              <div
                key={idx}
                onClick={() => setCurrentSceneIdx(idx)}
                className={`p-3 rounded-2xl border transition cursor-pointer flex items-start gap-3 ${
                  currentSceneIdx === idx
                    ? "bg-indigo-50 border-indigo-300 shadow-xs"
                    : "bg-white border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                  currentSceneIdx === idx ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}>
                  {idx + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">{scene.title}</span>
                    <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">{scene.badge}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 line-clamp-1">{scene.narration}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
