export type EntryType = 'credit' | 'debit' | 'charge';
export type FormEntryType = 'opening' | 'credit' | 'debit' | 'withdraw' | 'charge' | 'transfer';
export type PaymentMethod = 'cash' | 'cheque' | 'bank transfer' | 'other';
export type PageId = 'dashboard' | 'ledger' | 'people' | 'documents' | 'reports' | 'chat';

export interface LedgerEntry {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  type: EntryType;
  method: PaymentMethod | string | null;
  person: string | null;
  expense_date: string;
  created_at: string;
  image_path?: string | null;
  transfer_id?: string | null;
}

export interface VaultDocument {
  id: string;
  user_id: string;
  name: string;
  path: string;
  created_at: string;
}

export interface VaultUser {
  id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  vault_code: string;
  user_metadata: {
    vault_salt?: string;
    vault_wrapped_key?: string;
    vault_code?: string;
    display_name?: string;
    avatar_url?: string | null;
    [key: string]: unknown;
  };
}

export interface ChatProfile {
  id: string;
  vault_code: string;
  display_name: string;
  avatar_url?: string | null;
  email?: string;
}

export interface ChatAttachment {
  name: string;
  mime: string;
  size: number;
  id?: string;
  path?: string;
  url?: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_code: string;
  recipient_id: string;
  recipient_code: string;
  body: string;
  created_at: string;
}

export interface ChatConversation {
  partnerCode: string;
  partnerName: string;
  partnerAvatar?: string | null;
  partnerId: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
  messages: ChatMessage[];
}

export interface PersonSummary {
  given: number;
  received: number;
  charged: number;
  count: number;
}

export interface LedgerStats {
  inTotal: number;
  outTotal: number;
  inCount: number;
  outCount: number;
  balance: number;
}

export interface NewEntryInput {
  userId: string;
  formType: FormEntryType;
  person: string;
  fromPerson: string;
  toPerson: string;
  amount: number;
  chargeTaken: boolean;
  chargeAmount: number;
  method: PaymentMethod;
  expenseDate: string;
  note: string;
  imagePath: string | null;
  transferId?: string;
}
