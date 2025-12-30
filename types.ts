
export interface MarketingAnalytics {
  id: string;
  meeting_title?: string;
  raw_transcript?: string;
  title: string;
  hypothesis_statement: string;
  platform?: string;
  hadi: {
    h: string;
    a: string;
    d: string;
    i: string;
  };
  metrics: Record<string, any>;
  agent_results: Record<string, string>; // Храним результаты всех 4-х агентов здесь
  created_at?: string;
}

export interface MeetingDraft {
  title: string;
  raw_transcript: string;
}

export enum AppTab {
  UPLOAD = 'upload',
  HADI = 'hadi',
  HISTORY = 'history',
  AGENTS = 'agents',
  PROTOCOL = 'protocol'
}
