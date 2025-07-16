
export interface Account {
  id: number;
  email: string;
  password?: string;
  full_name: string;
  status: 'pending' | 'pending_verification' | 'verified' | 'failed';
  access_token?: string;
  refresh_token?: string;
  user_info?: any;
  balance?: number;
  created_at: string;
}

export type ProgressStatus =
  | 'pending'
  | 'credentials_generated'
  | 'verification_link_sent'
  | 'email_received'
  | 'pending_verification'
  | 'verified'
  | 'failed';

export interface ProgressUpdate {
  accountId: number;
  email: string;
  status: ProgressStatus;
  message: string;
}

export type StreamEvent = 
  | { type: 'progress', data: ProgressUpdate }
  | { type: 'account_created', data: Account }
  | { type: 'all_done', message: string };
