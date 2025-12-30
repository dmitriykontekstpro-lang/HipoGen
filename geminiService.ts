
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Exact match with SQL Schema columns provided by user
export const METRICS_COLUMNS = [
  "impressions", "reach", "frequency", "cpm", "sov", "brand_awareness", "brand_lift", "social_sentiment", "viral_coefficient",
  "clicks", "ctr", "cpc", "visits", "new_vs_returning_ratio", "cpi", "aso_conversion",
  "bounce_rate", "avg_session_duration", "pages_per_session", "scroll_depth", "engagement_rate", "vtr", "stickiness", "micro_conversions",
  "conversion_rate", "cpl", "lead_quality_score", "cart_abandonment_rate", "checkout_abandonment_rate", "form_completion_rate", "cta_ctr",
  "cac", "cpo", "aov", "roas", "romi", "gross_margin", "break_even_point", "sales_cycle_length",
  "ltv", "ltv_cac_ratio", "retention_rate", "churn_rate", "repeat_purchase_rate", "arpu", "arppu", "mrr", "nps", "payback_period"
];

export const COLUMN_NAMES_RU: Record<string, string> = {
  title: "Название гипотезы",
  platform: "Канал",
  impressions: "Показы",
  reach: "Охват",
  frequency: "Частота",
  cpm: "CPM (Цена 1к показов)",
  sov: "Доля голоса (SOV)",
  brand_awareness: "Узнаваемость",
  brand_lift: "Brand Lift",
  social_sentiment: "Тон упоминаний",
  viral_coefficient: "Виральность",
  clicks: "Клики",
  ctr: "CTR (%)",
  cpc: "Цена клика (CPC)",
  visits: "Визиты",
  new_vs_returning_ratio: "Новые/Старые (%)",
  cpi: "Цена установки (CPI)",
  aso_conversion: "ASO Конверсия",
  bounce_rate: "Отказы (%)",
  avg_session_duration: "Длительность сессии",
  pages_per_session: "Глубина просмотра",
  scroll_depth: "Скролл страницы",
  engagement_rate: "Вовлеченность (ER)",
  vtr: "Просмотры видео (VTR)",
  stickiness: "Stickiness Factor",
  micro_conversions: "Микро-конверсии",
  conversion_rate: "Конверсия (CR %)",
  cpl: "Цена лида (CPL)",
  lead_quality_score: "Качество лидов",
  cart_abandonment_rate: "Брошенные корзины",
  checkout_abandonment_rate: "Отказ от оплаты",
  form_completion_rate: "Заполнение форм",
  cta_ctr: "Кликабельность кнопок",
  cac: "Стоимость клиента (CAC)",
  cpo: "Цена заказа (CPO)",
  aov: "Средний чек (AOV)",
  roas: "Окупаемость (ROAS)",
  romi: "Возврат инвест. (ROMI %)",
  gross_margin: "Маржинальность",
  break_even_point: "Точка безубыточности",
  sales_cycle_length: "Цикл сделки",
  ltv: "Пожизненная ценность (LTV)",
  ltv_cac_ratio: "LTV / CAC",
  retention_rate: "Удержание (RR)",
  churn_rate: "Отток клиентов",
  repeat_purchase_rate: "Повторные покупки",
  arpu: "Доход на польз. (ARPU)",
  arppu: "Доход на плат. (ARPPU)",
  mrr: "Месячная выручка (MRR)",
  nps: "Лояльность (NPS)",
  payback_period: "Срок окупаемости"
};

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    hypotheses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          report_date: { type: Type.STRING, description: "ISO date of the meeting/analysis" },
          campaign_name: { type: Type.STRING },
          platform: { type: Type.STRING, description: "e.g. Google Ads, Wildberries, Website" },
          title: { type: Type.STRING, description: "Short name for the hypothesis" },
          hypothesis_statement: { type: Type.STRING, description: "Full 'If... then...' description" },
          hadi: {
            type: Type.OBJECT,
            properties: {
              h: { type: Type.STRING },
              a: { type: Type.STRING },
              d: { type: Type.STRING },
              i: { type: Type.STRING }
            }
          },
          metrics: {
            type: Type.OBJECT,
            properties: METRICS_COLUMNS.reduce((acc: any, col) => {
              acc[col] = { type: Type.NUMBER };
              return acc;
            }, {})
          },
          verdicts: {
            type: Type.OBJECT,
            properties: {
              marketer: { type: Type.STRING },
              smo: { type: Type.STRING },
              sales: { type: Type.STRING }
            }
          }
        },
        required: ["title", "hypothesis_statement", "hadi", "metrics", "verdicts"]
      }
    }
  },
  required: ["hypotheses"]
};

export async function transcribeAudio(file: File): Promise<string> {
  const base64Data = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    reader.readAsDataURL(file);
  });

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: [
      {
        parts: [
          { inlineData: { mimeType: file.type || 'audio/mpeg', data: base64Data } },
          { text: "Provide a full, verbatim, and accurate transcript of this business meeting. Capture all discussions clearly." }
        ]
      }
    ]
  });

  return response.text || "";
}

export async function analyzeMeetingTranscript(transcript: string, customPrompt?: string): Promise<any> {
  const defaultPrompt = `As a senior marketing analyst, decompose this meeting transcript into structured hypotheses.
        
        For each hypothesis found:
        1. Formulate a HADI cycle (Hypothesis, Action, Data, Insight).
        2. Assign numeric values (predictions or discussed targets) to the following 50 metrics: ${METRICS_COLUMNS.join(", ")}. Use 0 or null only if absolutely irrelevant.
        3. Provide expert qualitative verdicts from Marketing, Operations (SMO), and Sales perspectives.
        
        TRANSCRIPT:
        ${transcript}`;

  const finalPrompt = customPrompt ? `${customPrompt}\n\nTRANSCRIPT:\n${transcript}` : defaultPrompt;

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: [{ text: finalPrompt }],
    config: {
      responseMimeType: "application/json",
      responseSchema: ANALYSIS_SCHEMA
    }
  });

  return JSON.parse(response.text);
}
