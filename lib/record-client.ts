import { request } from './api';
import type { AppRecord, RecordInput } from './records';
export function saveRecord(path: string, input: RecordInput, record?: AppRecord) {
  return request(path + '/records' + (record ? '/' + record.id : ''), {
    method: record ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(record ? { revision: record.revision, record: input } : input),
  });
}
export function deleteRecord(path: string, record: AppRecord) {
  return request(`${path}/records/${record.id}?revision=${record.revision}`, { method: 'DELETE' });
}
