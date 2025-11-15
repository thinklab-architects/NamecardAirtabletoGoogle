
import type { AirtableConfig, AirtableRecord } from '../types';

const BASE_URL = 'https://api.airtable.com/v0';

async function makeAirtableRequest<T,>(config: AirtableConfig, path: string): Promise<T> {
  const url = `${BASE_URL}/${config.baseId}/${config.tableId}${path}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(`Airtable API Error: ${errorData.error?.message || response.statusText}`);
  }

  return response.json();
}

export async function fetchAirtableFields(config: AirtableConfig): Promise<string[]> {
  const data = await makeAirtableRequest<{ records: AirtableRecord[] }>(config, '?maxRecords=1');
  if (data.records.length === 0) {
    throw new Error("No records found in the table. Please add at least one record to detect fields.");
  }
  return Object.keys(data.records[0].fields);
}

export async function fetchAirtableRecords(config: AirtableConfig): Promise<AirtableRecord[]> {
  let allRecords: AirtableRecord[] = [];
  let offset: string | undefined = undefined;

  do {
    const path = `?${offset ? `offset=${offset}` : ''}`;
    const data = await makeAirtableRequest<{ records: AirtableRecord[]; offset?: string }>(config, path);
    allRecords = allRecords.concat(data.records);
    offset = data.offset;
  } while (offset);

  return allRecords;
}
