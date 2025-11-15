
export type AppStep = 'welcome' | 'airtable_setup' | 'google_setup' | 'mapping' | 'dashboard';

export interface AirtableConfig {
  apiKey: string;
  baseId: string;
  tableId: string;
}

export interface AirtableRecord {
  id: string;
  createdTime: string;
  fields: { [key: string]: unknown };
}

export interface FieldMapping {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  notes?: string;
}

export interface SyncLog {
  type: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface SyncStatus {
  status: 'idle' | 'syncing' | 'completed' | 'error';
  logs: SyncLog[];
}

// Simplified Google Contact Person resource
export interface GoogleContactPerson {
  names?: { givenName: string }[];
  emailAddresses?: { value: string; type?: string }[];
  phoneNumbers?: { value: string; type?: string }[];
  organizations?: { name: string; title?: string }[];
  biographies?: { value: string }[];
}
