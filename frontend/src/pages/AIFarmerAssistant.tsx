import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  LoaderCircle,
  Mic,
  MicOff,
  Send,
  Sprout,
  Volume2,
  X,
} from "lucide-react";

import GlassCard from "../components/common/GlassCard";
import { useLanguage } from "../i18n/useLanguage";
import { getActiveLocale, type Language } from "../i18n/translations";
import { getMarketPrices, getMLForecast, type MarketPriceResponse } from "../services/api";

const MARKETS = ["Hubballi", "Bengaluru", "Belagavi"] as const;
const CROPS = ["Tomato", "Onion", "Potato"] as const;
const SUGGESTIONS = [
  "What is today's onion price?",
  "Which market has the highest price?",
  "How can I improve tomato growth?",
  "How do I protect crops from pests?",
  "When is the best time to sell my crop?",
] as const;

type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
};

type PriceReport = {
  market: string;
  data: MarketPriceResponse;
};

type AssistantIntent =
  | "weather"
  | "pest"
  | "cultivation"
  | "seeds"
  | "irrigation"
  | "disease"
  | "definition"
  | "compare"
  | "trend"
  | "forecast"
  | "sell"
  | "price"
  | "general";

type SpeechRecognitionResultLike = ArrayLike<{ transcript: string }>;

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor() {
  const speechWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

function normalizeText(value: string) {
  return value.toLocaleLowerCase().replace(/[.,!?;:()[\]{}]/g, " ");
}

function containsAny(value: string, terms: string[]) {
  return terms.some((term) => value.includes(term));
}

function findCrop(question: string) {
  const text = normalizeText(question);
  if (
    containsAny(text, [
      "tomato",
      "tomatoes",
      "ಟೊಮೇಟೊ",
      "ಟೊಮಾಟೊ",
      "ಟೊಮೆಟೊ",
      "टमाटर",
    ])
  ) {
    return "Tomato";
  }
  if (
    containsAny(text, [
      "onion",
      "onions",
      "ಈರುಳ್ಳಿ",
      "ಈರುಳ್ಲಿ",
      "प्याज",
      "प्याज़",
    ])
  ) {
    return "Onion";
  }
  if (
    containsAny(text, [
      "potato",
      "potatoes",
      "ಆಲೂಗಡ್ಡೆ",
      "ಆಲೂ",
      "आलू",
    ])
  ) {
    return "Potato";
  }
  return null;
}

function findMarket(question: string) {
  const text = normalizeText(question);
  if (text.includes("hubballi") || text.includes("ಹುಬ್ಬಳ್ಳಿ")) {
    return "Hubballi";
  }
  if (
    text.includes("bengaluru") ||
    text.includes("bangalore") ||
    text.includes("ಬೆಂಗಳೂರು") ||
    text.includes("बेंगलुरु") ||
    text.includes("बैंगलोर")
  ) {
    return "Bengaluru";
  }
  if (
    text.includes("belagavi") ||
    text.includes("belgaum") ||
    text.includes("ಬೆಳಗಾವಿ") ||
    text.includes("बेलगावी")
  ) {
    return "Belagavi";
  }
  return null;
}

function getIntent(question: string): AssistantIntent {
  const text = normalizeText(question);
  if (
    containsAny(text, [
      "weather",
      "rain",
      "ಮಳೆ",
      "ಹವಾಮಾನ",
      "मौसम",
      "बारिश",
    ])
  ) {
    return "weather";
  }
  if (
    containsAny(text, [
      "pest",
      "insect",
      "ಕೀಟ",
      "ಹುಳು",
      "कीट",
      "कीड़ा",
    ])
  ) {
    return "pest";
  }
  if (
    containsAny(text, [
      "seed",
      "fertilizer",
      "fertiliser",
      "ಬೀಜ",
      "ಗೊಬ್ಬರ",
      "बीज",
      "खाद",
    ])
  ) {
    return "seeds";
  }
  if (
    containsAny(text, [
      "irrigat",
      "water",
      "watering",
      "ನೀರಾವರಿ",
      "ನೀರು",
      "सिंचाई",
      "पानी",
    ])
  ) {
    return "irrigation";
  }
  if (
    containsAny(text, [
      "disease",
      "sick plant",
      "ರೋಗ",
      "ಕಾಯಿಲೆ",
      "रोग",
      "बीमारी",
    ])
  ) {
    return "disease";
  }
  if (
    containsAny(text, [
      "modal",
      "ಮಾದರಿ ಬೆಲೆ",
      "ಮೋಡಲ್",
      "मोडल",
      "मॉडल भाव",
    ])
  ) {
    return "definition";
  }
  if (
    containsAny(text, [
      "which market",
      "better market",
      "compare",
      "highest",
      "ಯಾವ ಮಾರುಕಟ್ಟೆ",
      "ಹೆಚ್ಚು ಬೆಲೆ",
      "ಹೋಲಿಸಿ",
      "ಯಾವ ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ",
      "किस बाजार",
      "कौन सा बाजार",
      "तुलना",
      "सबसे ज्यादा",
    ])
  ) {
    return "compare";
  }
  if (
    containsAny(text, [
      "forecast",
      "predict",
      "prediction",
      "future price",
      "tomorrow",
      "next day",
      "ಭವಿಷ್ಯ",
      "ನಾಳೆ",
      "ಅಂದಾಜು",
      "ಮುಂದಿನ ಬೆಲೆ",
      "पूर्वानुमान",
      "कल",
      "अनुमान",
      "आने वाला भाव",
    ])
  ) {
    return "forecast";
  }
  if (
    containsAny(text, [
      "sell",
      "selling",
      "when to sell",
      "should i",
      "ಮಾರಬೇಕೇ",
      "ಮಾರಲಿ",
      "ಮಾರಾಟ",
      "ಮಾರುವುದು",
      "बेच",
      "बेचना",
    ])
  ) {
    return "sell";
  }
  if (
    containsAny(text, [
      "trend",
      "increased",
      "decreased",
      "movement",
      "ಬದಲಾವಣೆ",
      "ಏರಿಕೆ",
      "ಇಳಿಕೆ",
      "ಬೆಲೆ ಹೇಗಿದೆ",
      "ರुझान",
      "बदलाव",
      "बढ़ा",
      "घटा",
    ])
  ) {
    return "trend";
  }
  if (
    containsAny(text, [
      "grow",
      "growth",
      "cultivat",
      "ಬೆಳೆಸ",
      "ಬೆಳೆ ಚೆನ್ನಾಗಿ",
      "ಚೆನ್ನಾಗಿ ಬೆಳೆಯಲು",
      "ಬೆಳವಣಿಗೆ",
      "ಕೃಷಿ",
      "उगाने",
      "बढ़त",
      "खेती",
    ])
  ) {
    return "cultivation";
  }
  if (
    containsAny(text, [
      "price",
      "rate",
      "ಬೆಲೆ",
      "ದರ",
      "ಭಾವ",
      "दाम",
      "भाव",
      "कीमत",
    ])
  ) {
    return "price";
  }
  return "general";
}

function formatPrice(value: number) {
  return new Intl.NumberFormat(getActiveLocale(), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(getActiveLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

async function getPriceReports(crop: string, market: string | null) {
  const selectedMarkets = market ? [market] : [...MARKETS];
  return Promise.all(
    selectedMarkets.map(async (selectedMarket) => ({
      market: selectedMarket,
      data: await getMarketPrices(selectedMarket, crop),
    }))
  );
}

function formatPriceReport(
  report: PriceReport,
  crop: string,
  t: (key: string, values?: Record<string, string | number>) => string
) {
  const latest = report.data.latest;
  if (!latest || latest.modal_price === null) {
    return t("No reported price is available for {crop} in {market}.", {
      crop,
      market: report.market,
    });
  }
  const status = t(
    report.data.data_status === "current"
      ? "Recent report, but not confirmed as today's price."
      : "Historical report, not today's price."
  );
  return t(
    "Latest reported price in {market}: {price} per quintal, reported on {date}. {status}",
    {
      market: report.market,
      price: formatPrice(latest.modal_price),
      date: formatDate(latest.report_date),
      status,
    }
  );
}

function formatPriceSummary(
  reports: PriceReport[],
  crop: string,
  t: (key: string, values?: Record<string, string | number>) => string
) {
  const details = reports
    .filter(
      (report) =>
        report.data.latest !== null &&
        report.data.latest.modal_price !== null
    )
    .map((report) => {
      const latest = report.data.latest;
      if (!latest || latest.modal_price === null) return "";
      const status = t(
        report.data.data_status === "current"
          ? "Recent report, but not confirmed as today's price."
          : "Historical report, not today's price."
      );
      return `${t("{market}: {price} per quintal ({date})", {
        market: report.market,
        price: formatPrice(latest.modal_price),
        date: formatDate(latest.report_date),
      })} — ${status}`;
    })
    .filter(Boolean);

  if (!details.length) {
    return t("No valid reported prices for {crop} are available in these markets.", {
      crop,
    });
  }
  return t("Latest available reports for {crop}: {details}", {
    crop,
    details: details.join("; "),
  });
}

function formatTrend(
  report: PriceReport,
  crop: string,
  t: (key: string, values?: Record<string, string | number>) => string
) {
  const points = [...report.data.price_trend].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  if (points.length < 2) {
    return t("There are not enough dated price reports for {crop} in {market} to describe a trend.", {
      crop,
      market: report.market,
    });
  }
  const previous = points[points.length - 2];
  const latest = points[points.length - 1];
  const difference = Number(Math.abs(latest.modal_price - previous.modal_price).toFixed(2));
  const values = {
    difference: formatPrice(difference),
    market: report.market,
    fromDate: formatDate(previous.date),
    toDate: formatDate(latest.date),
  };
  if (latest.modal_price > previous.modal_price) {
    return t("Price increased by {difference} per quintal in {market} between {fromDate} and {toDate}.", values);
  }
  if (latest.modal_price < previous.modal_price) {
    return t("Price decreased by {difference} per quintal in {market} between {fromDate} and {toDate}.", values);
  }
  return t("Price was unchanged in {market} between {fromDate} and {toDate}.", values);
}

async function createAnswer(
  question: string,
  t: (key: string, values?: Record<string, string | number>) => string
) {
  const intent = getIntent(question);
  const crop = findCrop(question);
  const selectedMarket = findMarket(question);

  if (intent === "weather") {
    return t("No verified local weather information is available in this project. Check an official local forecast before making weather-related decisions.");
  }
  if (intent === "pest") {
    return t("Check plants regularly and identify the pest before treatment. Use locally recommended prevention and follow product labels. Ask local agriculture staff before using pesticides.");
  }
  if (intent === "seeds") {
    return t("Choose certified seed and apply fertilizer based on a soil test and local agriculture recommendations.");
  }
  if (intent === "irrigation") {
    return t("Check soil moisture and crop stage. Avoid waterlogging and follow local irrigation advice.");
  }
  if (intent === "disease") {
    return t("Ask local agriculture staff to confirm the disease before treatment. Advice depends on the crop and location.");
  }
  if (intent === "cultivation") {
    return t("For tomato growth, use a variety recommended for your area, well-drained soil, steady watering, and fertilizer advice based on a soil test or local agriculture guidance.");
  }
  if (intent === "definition") {
    return t("Modal price is the price reported most often in a market on a report date. It is not a guaranteed price for every farmer.");
  }
  if (intent === "general") {
    return t("Please mention the crop and what you want to know. I can check recorded market prices and available price estimates; I don't have verified local weather data.");
  }
  if (!crop || !CROPS.includes(crop as (typeof CROPS)[number])) {
    return t("Please include a crop name, such as onion, tomato or potato.");
  }

  const cropLabel = t(crop);
  if (intent === "compare") {
    const reports = await getPriceReports(crop, null);
    const datedPrices = reports
      .map((report) => ({
        market: report.market,
        date: report.data.latest?.report_date,
        price: report.data.latest?.modal_price,
      }))
      .filter(
        (item): item is { market: string; date: string; price: number } =>
          Boolean(item.date) && item.price !== null && item.price !== undefined
      );
    const byDate = new Map<string, typeof datedPrices>();
    datedPrices.forEach((item) => {
      const group = byDate.get(item.date) ?? [];
      group.push(item);
      byDate.set(item.date, group);
    });
    const comparisonDate = [...byDate.keys()]
      .filter((date) => (byDate.get(date)?.length ?? 0) >= 2)
      .sort()
      .at(-1);
    if (!comparisonDate) {
      return t("There are not enough {crop} prices from two markets on the same reporting date for a fair comparison.", {
        crop: cropLabel,
      });
    }
    const sameDate = (byDate.get(comparisonDate) ?? []).sort(
      (left, right) => right.price - left.price
    );
    const highest = sameDate[0];
    const tiedMarkets = sameDate
      .filter((item) => item.price === highest.price)
      .map((item) => item.market);
    const marketName = tiedMarkets.join(", ");
    return t(
      "On {date}, {market} had the highest reported {crop} price at {price} per quintal. Transport and other costs are not included.",
      {
        date: formatDate(comparisonDate),
        market: marketName,
        crop: cropLabel,
        price: formatPrice(highest.price),
      }
    );
  }

  const reports = await getPriceReports(crop, selectedMarket);
  if (intent === "price") {
    if (selectedMarket) {
      return formatPriceReport(reports[0], cropLabel, t);
    }
    return formatPriceSummary(reports, cropLabel, t);
  }
  if (intent === "trend") {
    return reports
      .map((report) => formatTrend(report, cropLabel, t))
      .join(" ");
  }
  if (intent === "sell") {
    const latestSummary = formatPriceSummary(reports, cropLabel, t);
    return `${latestSummary} ${t("The latest reported prices for {crop} are listed below. Price alone cannot show whether it is best to sell. Check actual buyer offers, quality, transport and storage costs. This is not a guaranteed recommendation.", {
      crop: cropLabel,
    })}`;
  }
  if (intent === "forecast") {
    const today = new Date().toISOString().slice(0, 10);
    const forecastRequests = reports
      .filter((report) => report.data.latest?.markets[0])
      .map(async (report) => {
        const actualMarket = report.data.latest?.markets[0];
        if (!actualMarket) return null;
        const response = await getMLForecast({
          commodity: crop,
          market: actualMarket,
          horizon: 1,
        });
        const prediction = response.predictions[0];
        if (
          !prediction ||
          prediction.predicted_price <= 0 ||
          prediction.date <= today
        ) {
          return null;
        }
        return t(
          "Estimated price for {crop} in {market} on {date}: {price} per quintal. This is a model estimate, not an observed price or a guarantee.",
          {
            crop: cropLabel,
            market: report.market,
            date: formatDate(prediction.date),
            price: formatPrice(prediction.predicted_price),
          }
        );
      });
    const forecasts = (await Promise.all(forecastRequests)).filter(
      (answer): answer is string => Boolean(answer)
    );
    return forecasts.length
      ? forecasts.join(" ")
      : t("No crop price estimate is available for this crop.");
  }
  return t("Please mention the crop and what you want to know. I can check recorded market prices and available price estimates; I don't have verified local weather data.");
}

function getSpeechLocale(language: Language) {
  if (language === "kn") return "kn-IN";
  if (language === "hi") return "hi-IN";
  return "en-IN";
}

export default function AIFarmerAssistant() {
  const { language, t } = useLanguage();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [chatError, setChatError] = useState(false);
  const nextMessageId = useRef(1);
  const transcriptEnd = useRef<HTMLDivElement>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(
    () => () => {
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
    },
    []
  );

  useEffect(() => {
    recognition.current?.stop();
    window.speechSynthesis?.cancel();
  }, [language]);

  async function sendQuestion(question = input) {
    const trimmed = question.trim();
    if (!trimmed || sending) return;

    setChatError(false);
    setVoiceMessage(null);
    setMessages((current) => [
      ...current,
      { id: nextMessageId.current++, role: "user", content: trimmed },
    ]);
    setSending(true);

    try {
      const answer = await createAnswer(trimmed, t);
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId.current++,
          role: "assistant",
          content: answer,
        },
      ]);
      setInput("");
    } catch {
      setChatError(true);
    } finally {
      setSending(false);
    }
  }

  function toggleVoiceInput() {
    setVoiceMessage(null);
    if (recording) {
      recognition.current?.stop();
      return;
    }

    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) {
      setVoiceMessage("Voice input is not supported in this browser.");
      return;
    }

    const activeRecognition = new Recognition();
    activeRecognition.lang = getSpeechLocale(language);
    activeRecognition.continuous = false;
    activeRecognition.interimResults = false;
    activeRecognition.onresult = (event) => {
      const recognizedText = event.results[0]?.[0]?.transcript.trim();
      if (recognizedText) {
        setInput(recognizedText);
        setVoiceMessage(null);
      }
    };
    activeRecognition.onerror = (event) => {
      if (event.error === "aborted") {
        setRecording(false);
        return;
      }
      const message =
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access was denied. Allow access in browser settings and try again."
          : event.error === "audio-capture"
          ? "Microphone is unavailable. Check your microphone and try again."
          : event.error === "no-speech"
          ? "No speech was detected. Please try again."
          : "Voice input failed. Please try again.";
      setVoiceMessage(message);
      setRecording(false);
    };
    activeRecognition.onend = () => {
      setRecording(false);
      if (recognition.current === activeRecognition) {
        recognition.current = null;
      }
    };

    recognition.current = activeRecognition;
    setRecording(true);
    try {
      activeRecognition.start();
    } catch {
      recognition.current = null;
      setRecording(false);
      setVoiceMessage("Voice input failed. Please try again.");
    }
  }

  function speakAnswer(content: string) {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      setVoiceMessage("Speech playback is not supported in this browser.");
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(content);
    const locale = getSpeechLocale(language);
    utterance.lang = locale;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find((item) => item.lang.toLowerCase() === locale.toLowerCase())
      ?? voices.find((item) => item.lang.toLowerCase().startsWith(language));
    if (voices.length > 0 && !voice) {
      setVoiceMessage("No browser voice is available for the selected language.");
      return;
    }
    if (voice) utterance.voice = voice;
    utterance.onerror = (event) => {
      if (event.error === "interrupted" || event.error === "canceled") return;
      setVoiceMessage("Could not play speech. Check your device audio and try again.");
    };
    setVoiceMessage(null);
    window.speechSynthesis.speak(utterance);
  }

  const welcomeMessage: Message = {
    id: 0,
    role: "assistant",
    content: t("Welcome! Ask a question about your crop or market."),
  };
  const visibleMessages = messages.length ? messages : [welcomeMessage];

  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <Sprout className="text-lime-300" size={30} aria-hidden="true" />
          <h1 className="text-3xl font-bold">{t("AI Farmer Assistant")}</h1>
        </div>
        <p className="text-[#A7B99B]">{t("Ask questions about farming and get helpful answers.")}</p>
      </header>

      <p className="rounded-xl border border-lime-400/15 bg-lime-400/5 px-4 py-3 text-sm text-[#D9F99D]">
        {t("No AI model is connected. Answers use saved market reports, the existing price-estimate service, and general farming guidance.")}
      </p>

      <GlassCard className="!p-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
          <h2 className="font-semibold">{t("Conversation")}</h2>
          <button
            type="button"
            className="secondary-button flex items-center gap-2 !px-3 !py-2 text-sm"
            onClick={() => {
              setMessages([]);
              setInput("");
              setChatError(false);
              setVoiceMessage(null);
              window.speechSynthesis?.cancel();
            }}
          >
            <X size={16} aria-hidden="true" />
            {t("Clear Chat")}
          </button>
        </div>

        <div
          className="min-h-64 max-h-[50vh] space-y-4 overflow-y-auto p-4 sm:p-5"
          aria-live="polite"
          aria-label={t("Conversation")}
        >
          {visibleMessages.map((message) => (
            <div
              key={message.id}
              className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`flex max-w-[92%] items-start gap-2 ${
                  message.role === "user" ? "flex-row-reverse" : ""
                }`}
              >
                <p
                  className={`whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    message.role === "user"
                      ? "rounded-br-sm bg-lime-300 text-[#101C0D]"
                      : "rounded-bl-sm border border-white/10 bg-black/20 text-white"
                  }`}
                >
                  {message.content}
                </p>
                {message.role === "assistant" && (
                  <button
                    type="button"
                    className="mt-1 shrink-0 rounded-lg p-2 text-lime-200 hover:bg-white/10"
                    onClick={() => speakAnswer(message.content)}
                    aria-label={t("Speak answer")}
                    title={t("Speak answer")}
                  >
                    <Volume2 size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
          {sending && (
            <div role="status" className="flex items-center gap-2 text-sm text-[#A7B99B]">
              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
              {t("Preparing an answer...")}
            </div>
          )}
          {chatError && (
            <div role="alert" className="flex items-start gap-2 text-sm text-red-200">
              <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              {t("I couldn't retrieve information just now. Please try again.")}
            </div>
          )}
          <div ref={transcriptEnd} />
        </div>

        <div className="border-t border-white/10 p-4 sm:p-5">
          <form
            className="flex items-end gap-2 sm:gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void sendQuestion();
            }}
          >
            <label className="sr-only" htmlFor="farmer-assistant-question">
              {t("Type your question here...")}
            </label>
            <textarea
              id="farmer-assistant-question"
              rows={2}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void sendQuestion();
                }
              }}
              placeholder={t("Type your question here...")}
              className="min-w-0 flex-1 resize-y rounded-xl border border-lime-400/20 bg-[#20331A] p-3 text-sm text-white placeholder:text-[#A7B99B] focus:outline-none focus:ring-2 focus:ring-lime-300"
              disabled={sending}
            />
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={sending}
              className={`secondary-button !p-3 ${recording ? "text-red-300" : ""}`}
              aria-label={t(recording ? "Stop voice input" : "Start voice input")}
              title={t(recording ? "Stop voice input" : "Start voice input")}
              aria-pressed={recording}
            >
              {recording ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="primary-button flex shrink-0 items-center gap-2 !px-3 !py-3 sm:!px-4"
            >
              <Send size={17} aria-hidden="true" />
              <span className="hidden sm:inline">{t("Send")}</span>
            </button>
          </form>

          {(recording || voiceMessage) && (
            <p
              role={voiceMessage ? "alert" : "status"}
              className={`mt-2 text-sm ${
                voiceMessage ? "text-amber-200" : "text-lime-200"
              }`}
            >
              {voiceMessage ? t(voiceMessage) : t("Listening for your question...")}
            </p>
          )}
        </div>
      </GlassCard>

      <section aria-labelledby="assistant-suggestions">
        <h2 id="assistant-suggestions" className="mb-3 text-lg font-semibold">
          {t("Suggested questions")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((question) => (
            <button
              key={question}
              type="button"
              disabled={sending}
              onClick={() => void sendQuestion(t(question))}
              className="secondary-button !px-3 !py-2 text-left text-sm"
            >
              {t(question)}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
