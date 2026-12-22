export const APP_NAME = 'SILENTPANEL';

export type UserRole = 'owner' | 'administrator' | 'moderator' | 'support' | 'customer';

export type ServerState =
  | 'installing'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'offline'
  | 'crashed'
  | 'transferring'
  | 'error';

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
  meta?: Record<string, unknown>;
}