export interface HelpAssistIdentityPayload {
  name: string;
  email: string;
  hash: string;
  pic?: string;
}

export interface HelpAssistChatAPI {
  identify: (payload: HelpAssistIdentityPayload) => void;
  reset: () => void;
}

export type InstaFlowIdentityPayload = HelpAssistIdentityPayload;
export type InstaFlowChatAPI = HelpAssistChatAPI;

declare global {
  interface Window {
    HelpAssistChat?: HelpAssistChatAPI;
    InstaFlowChat?: HelpAssistChatAPI;
  }
}
